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

interface Context {
  user: User | null;
  profile: Profile | null;
  data: DataSet;
  loading: boolean;
  ready: boolean;
  busy: boolean;
  error: string;
  refresh: () => Promise<void>;
  run: (work: () => Promise<unknown>, message?: string) => Promise<boolean>;
  notify: (message: string, isError?: boolean) => void;
}
const AppContext = createContext<Context | null>(null);
export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error("缺少應用程式內容");
  return c;
}
export async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await supabase().rpc(name, args);
  if (error) throw error;
  return data;
}
export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [profile, setProfile] = useState<Profile | null>(null);
  const [data, setData] = useState<DataSet>(emptyData),
    [ready, setReady] = useState(!configured),
    [loading, setLoading] = useState(configured),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [toast, setToast] = useState<{
    message: string;
    isError: boolean;
  } | null>(null);
  const generation = useRef(0),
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
        setLoading(Boolean(next));
      }
      uid.current = next?.id ?? null;
      setUser(next);
      setReady(true);
    });
    supabase()
      .auth.getSession()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setError(errorText(error));
        uid.current = data.session?.user.id ?? null;
        setUser(data.session?.user ?? null);
        setReady(true);
      });
    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);
  const refresh = useCallback(async () => {
    if (!user) return;
    const seq = ++generation.current,
      requestedUser = user.id;
    setLoading(true);
    try {
      const snapshot = (await rpc("get_workspace", {})) as {
        profile: Profile | null;
        data: DataSet;
      };
      if (seq === generation.current && uid.current === requestedUser) {
        setProfile(snapshot.profile);
        setData(snapshot.data);
        setError("");
      }
    } catch (e) {
      if (seq === generation.current) setError(errorText(e));
    } finally {
      if (seq === generation.current) setLoading(false);
    }
  }, [user]);
  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [user, refresh]);
  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 500);
    };
    const visible = () => {
      if (document.visibilityState === "visible") schedule();
    };
    const channel = supabase()
      .channel(`classflow-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", filter: `user_id=eq.${user.id}` },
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
  }, [user, refresh]);
  const run = async (work: () => Promise<unknown>, message = "已儲存") => {
    if (mutationLock.current) return false;
    mutationLock.current = true;
    setBusy(true);
    try {
      if (!navigator.onLine)
        throw new Error("目前沒有網路，無法儲存變更。請連線後再試。");
      await work();
      notify(message);
      await refresh();
      return true;
    } catch (e) {
      notify(errorText(e), true);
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
        refresh,
        run,
        notify,
      }}
    >
      {children}
      {toast && (
        <div
          className={`toast ${toast.isError ? "toast-error" : ""}`}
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
