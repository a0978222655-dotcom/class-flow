"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { emptyData, type DataSet, type Profile } from "@/lib/types";
import { configured, errorText, supabase } from "@/lib/supabase";

interface Workspace {
  profile: Profile | null;
  data: DataSet;
}
interface Notice {
  message: string;
  isError: boolean;
}
interface RunOptions {
  allowDisconnected?: boolean;
  verify?: (snapshot: Workspace) => boolean;
  onError?: (message: string, needsConfirmation: boolean) => void;
}
interface Context {
  user: User | null;
  profile: Profile | null;
  data: DataSet;
  loading: boolean;
  ready: boolean;
  busy: boolean;
  error: string;
  loaded: boolean;
  notice: Notice | null;
  refresh: () => Promise<Workspace | null>;
  run: (
    work: () => Promise<unknown>,
    message?: string,
    options?: RunOptions,
  ) => Promise<boolean>;
  notify: (message: string, isError?: boolean) => void;
}
const AppContext = createContext<Context | null>(null);
export function useNotice() {
  return useContext(AppContext)?.notice ?? null;
}
export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error("缺少應用程式內容");
  return c;
}
export async function rpc(name: string, args: Record<string, unknown>) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const { data, error } = await supabase()
      .rpc(name, args)
      .abortSignal(controller.signal);
    if (error) throw error;
    return data;
  } finally {
    clearTimeout(timeout);
  }
}
export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [profile, setProfile] = useState<Profile | null>(null);
  const [data, setData] = useState<DataSet>(emptyData),
    [ready, setReady] = useState(!configured),
    [loading, setLoading] = useState(configured),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [toast, setToast] = useState<Notice | null>(null);
  const userId = user?.id ?? null;
  const generation = useRef(0),
    hadProfile = useRef(false),
    uid = useRef<string | null>(null),
    mutationLock = useRef(false);
  const notify = useCallback(
    (message: string, isError = false) => setToast({ message, isError }),
    [],
  );
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 6000);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    if (!configured) return;
    let alive = true;
    const {
      data: { subscription },
    } = supabase().auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      const next = session?.user ?? null;
      if (uid.current !== next?.id) {
        generation.current++;
        setData(emptyData);
        setProfile(null);
        setLoaded(false);
        hadProfile.current = false;
        setToast(null);
        setError("");
        setLoading(Boolean(next));
      }
      uid.current = next?.id ?? null;
      setUser(next);
      setReady(true);
    });
    const authTimer = setTimeout(() => {
      if (alive) {
        setReady(true);
        setError("登入連線逾時，請重新檢查連線。原帳號與雲端資料不受影響。");
      }
    }, 10000);
    supabase()
      .auth.getSession()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setError(errorText(error));
        uid.current = data.session?.user.id ?? null;
        setUser(data.session?.user ?? null);
        setReady(true);
      })
      .catch((e) => {
        if (alive) {
          setError(errorText(e));
          setReady(true);
        }
      })
      .finally(() => clearTimeout(authTimer));
    return () => {
      alive = false;
      clearTimeout(authTimer);
      subscription.unsubscribe();
    };
  }, []);
  const refresh = useCallback(async () => {
    if (!userId) return null;
    const seq = ++generation.current,
      requestedUser = userId;
    setLoading(true);
    try {
      const snapshot = (await rpc("get_workspace", {})) as Workspace;
      if (
        !snapshot ||
        !snapshot.data ||
        typeof snapshot.data !== "object" ||
        !Array.isArray(snapshot.data.lessons) ||
        !Array.isArray(snapshot.data.payments) ||
        !Array.isArray(snapshot.data.venues)
      )
        throw new Error("雲端回傳資料不完整，已保留原畫面，請重新連線。");
      if (
        (hadProfile.current && !snapshot.profile) ||
        (snapshot.profile && snapshot.profile.id !== requestedUser)
      )
        throw new Error("帳號資料未能完整讀取，已保留原資料，請重新連線。");
      for (const key of Object.keys(emptyData) as (keyof DataSet)[]) {
        if (
          snapshot.data[key] === undefined &&
          ["class_types", "venue_categories", "expense_categories"].includes(
            key,
          )
        )
          snapshot.data[key] = [];
        if (!Array.isArray(snapshot.data[key]))
          throw new Error("同步資料不完整，請重新連線；不會覆寫雲端資料。");
        if (
          snapshot.data[key].some(
            (row) => row.user_id && row.user_id !== requestedUser,
          )
        )
          throw new Error("資料帳號不符，已停止同步。");
      }
      if (seq === generation.current && uid.current === requestedUser) {
        setProfile(snapshot.profile);
        setData(snapshot.data);
        setError("");
        setLoaded(true);
        hadProfile.current = !!snapshot.profile;
        return snapshot;
      }
      return null;
    } catch (e) {
      if (seq === generation.current) setError(errorText(e));
      return null;
    } finally {
      if (seq === generation.current) setLoading(false);
    }
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [userId, refresh]);
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!mutationLock.current) void refresh();
      }, 500);
    };
    const visible = () => {
      if (document.visibilityState === "visible") schedule();
    };
    const channel = supabase().channel(`classflow-${userId}`);
    for (const table of Object.keys(emptyData))
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `user_id=eq.${userId}` },
        schedule,
      );
    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${userId}`,
        },
        schedule,
      )
      .subscribe();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") schedule();
    }, 60000);
    window.addEventListener("focus", schedule);
    window.addEventListener("online", schedule);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      void supabase().removeChannel(channel);
      window.removeEventListener("focus", schedule);
      window.removeEventListener("online", schedule);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [userId, refresh]);
  const run = async (
    work: () => Promise<unknown>,
    message = "已儲存",
    options: RunOptions = {},
  ) => {
    if (mutationLock.current) return false;
    mutationLock.current = true;
    setBusy(true);
    setToast(null);
    let attempted = false;
    try {
      if (!navigator.onLine)
        throw new Error("目前沒有網路，無法儲存變更。請連線後再試。");
      if (!options.allowDisconnected && userId && (!loaded || error))
        throw new Error(
          "尚未完成雲端同步，請先按「重新連線」確認資料，再儲存變更。",
        );
      attempted = true;
      await work();
      // Signing out intentionally clears the workspace.
      if (!uid.current) {
        notify(message);
        return true;
      }
      const snapshot = await refresh();
      if (options.verify && (!snapshot || !options.verify(snapshot))) {
        const reason = snapshot
          ? "雲端狀態與這次操作不同，請重新確認最新狀態。"
          : "變更已送出，但暫時無法讀取雲端結果。請按「重新確認」，不會重複送出。";
        options.onError?.(reason, true);
        notify(reason, true);
        return false;
      }
      if (!snapshot) {
        notify("變更已儲存，但暫時無法讀取最新資料，請重新整理。", true);
        return true;
      }
      notify(message);
      return true;
    } catch (e) {
      // A lost response may follow a committed write. Read before allowing a retry.
      const snapshot =
        options.verify && navigator.onLine ? await refresh() : null;
      if (snapshot && options.verify?.(snapshot)) {
        notify(message);
        return true;
      }
      const reason = errorText(e);
      options.onError?.(reason, attempted && !snapshot);
      notify(reason, true);
      return false;
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  };
  return (
    <AppContext.Provider
      value={{
        user,
        profile,
        data,
        ready,
        loading,
        busy,
        error,
        loaded,
        notice: toast,
        refresh,
        run,
        notify,
      }}
    >
      {children}
      {toast && (
        <div
          className={`toast global-toast ${toast.isError ? "toast-error" : ""}`}
          role="status"
        >
          {toast.isError ? (
            <AlertCircle size={21} />
          ) : (
            <CheckCircle2 size={21} />
          )}
          <span>{toast.message}</span>
          <button
            className="icon-btn"
            onClick={() => setToast(null)}
            aria-label="關閉提示"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </AppContext.Provider>
  );
}
