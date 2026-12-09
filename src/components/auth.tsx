"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  CalendarDays,
  ShieldCheck,
  Wallet,
  UsersRound,
  Check,
  Mail,
  Settings2,
} from "lucide-react";
import {
  configured,
  supabase,
  errorText,
  checkConnection,
} from "@/lib/supabase";
import { useApp } from "./provider";
import { Button, Field } from "./ui";
import { InstallAppButton } from "./pwa";
const schema = z.object({
  email: z.string().trim().pipe(z.email("請輸入有效 Email")),
  password: z.string(),
});
type AuthInput = z.infer<typeof schema>;
export function Auth() {
  const { user, ready, error: connectionError } = useApp(),
    router = useRouter();
  const [mode, setMode] = useState<"login" | "signup" | "forgot" | "reset">(
      "login",
    ),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  const [checking, setChecking] = useState(false),
    [connection, setConnection] = useState("");
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<AuthInput>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });
  useEffect(() => {
    if (!configured) return;
    const timer = setTimeout(() => {
      if (new URLSearchParams(location.search).has("reset")) setMode("reset");
    }, 0);
    const {
      data: { subscription },
    } = supabase().auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") setMode("reset");
      if (session?.user.email) setValue("email", session.user.email);
    });
    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [setValue]);
  useEffect(() => {
    if (
      ready &&
      user &&
      mode !== "reset" &&
      !new URLSearchParams(location.search).has("reset")
    )
      router.replace("/dashboard/");
  }, [ready, user, mode, router]);
  const submit = handleSubmit(async (v) => {
    if (!configured) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (["signup", "reset"].includes(mode) && v.password.length < 10)
        throw new Error("密碼至少需要 10 個字元");
      if (mode === "login") {
        const { error } = await supabase().auth.signInWithPassword(v);
        if (error) throw error;
        router.replace("/dashboard/");
      }
      if (mode === "signup") {
        const { error } = await supabase().auth.signUp({
          ...v,
          options: { emailRedirectTo: location.origin + (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/" },
        });
        if (error) throw error;
        setNotice("已送出註冊申請，請前往信箱完成驗證後登入。");
      }
      if (mode === "forgot") {
        const { error } = await supabase().auth.resetPasswordForEmail(v.email, {
          redirectTo: location.origin + (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/?reset=1",
        });
        if (error) throw error;
        setNotice("若此 Email 有註冊帳號，將收到重設密碼信。");
      }
      if (mode === "reset") {
        const { error } = await supabase().auth.updateUser({
          password: v.password,
        });
        if (error) throw error;
        setNotice("密碼已更新，請使用新密碼登入。");
        await supabase().auth.signOut();
        history.replaceState({}, "", (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/");
        setMode("login");
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  });
  return (
    <main className="auth-page">
      <div className="auth-story">
        <Link className="brand" href="/">
          <span className="brand-mark">
            <CalendarDays />
          </span>
          <span>
            Class<span className="brand-light">Flow</span>
            <small>教學日常，有條不紊。</small>
          </span>
        </Link>
        <div className="auth-story-content">
          <span className="eyebrow">YOUR TEACHING, IN FLOW</span>
          <h1>
            把時間留給教學，
            <br />
            把日常交給 <em>ClassFlow。</em>
          </h1>
          <p>
            從每一堂課到每一筆收入，
            <br />
            為獨立老師與教練，整理好所有大小事。
          </p>
          <div className="flow-illustration" aria-hidden="true">
            <div className="illustration-bar">
              <i />
              <i />
              <i />
              <span>我的教學日常</span>
            </div>
            <div className="illustration-grid">
              {Array.from({ length: 15 }, (_, i) => (
                <div
                  key={i}
                  className={
                    [3, 7, 11].includes(i)
                      ? `illustration-lesson color-${i}`
                      : ""
                  }
                >
                  {[3, 7, 11].includes(i) && (
                    <>
                      <span />
                      <span />
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="illustration-float">
              <span className="success-icon">
                <Check size={19} />
              </span>
              <div>
                每一份投入，都清楚記錄<small>排課・收款・財務，一站完成</small>
              </div>
            </div>
          </div>
          <div className="story-features">
            <span>
              <CalendarDays size={17} />
              彈性排課
            </span>
            <span>
              <Wallet size={17} />
              收款清楚
            </span>
            <span>
              <ShieldCheck size={17} />
              私人雲端資料
            </span>
          </div>
        </div>
        <footer>專注你的專業，其餘交給 ClassFlow。</footer>
      </div>
      <div className="auth-form-side">
        <div className="auth-mobile-brand brand">
          <CalendarDays />
          ClassFlow
        </div>
        <div className="auth-form-card">
          <div className="auth-icon">
            <UsersRound size={26} />
          </div>
          <h2>
            {
              {
                login: "歡迎回來",
                signup: "開啟你的教學新日常",
                forgot: "找回你的帳號",
                reset: "設定新密碼",
              }[mode]
            }
          </h2>
          <p>
            {mode === "login"
              ? "登入帳號，讓今天的教學更從容。"
              : mode === "signup"
                ? "建立帳號，開始管理課程與收款。"
                : "我們協助你安全地回到教學日常。"}
          </p>
          {!configured && (
            <div className="setup-note">
              <Settings2 size={20} />
              <div>
                <strong>雲端服務尚待設定</strong>
                <p>
                  請在專案的 .env.local 填入 Supabase URL
                  與公開金鑰，並執行資料庫 Migration 後重新建置。設定方式見
                  README。
                </p>
                <small>完成設定後即可註冊。這裡不會建立臨時或示範帳目。</small>
              </div>
            </div>
          )}
          {connectionError && (
            <div className="error-box" role="alert">
              {connectionError}
            </div>
          )}
          <form onSubmit={submit} className="stack">
            <Field label="Email">
              <input
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                {...register("email")}
                aria-invalid={!!errors.email}
              />
              {errors.email && (
                <small className="error-text">{errors.email.message}</small>
              )}
            </Field>
            {mode !== "forgot" && (
              <Field
                label="密碼"
                hint={
                  mode !== "login"
                    ? "至少 10 個字元，建議搭配大小寫與數字。"
                    : undefined
                }
              >
                <input
                  type="password"
                  placeholder="輸入你的密碼"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  {...register("password")}
                  required
                />
              </Field>
            )}
            {mode === "login" && (
              <div className="form-between">
                <span className="muted">
                  <ShieldCheck size={14} />
                  安全保持登入
                </span>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    setMode("forgot");
                    setError("");
                  }}
                >
                  忘記密碼？
                </button>
              </div>
            )}
            {error && (
              <div className="error-box" role="alert">
                {error}
              </div>
            )}
            {notice && (
              <div className="success-box" role="status">
                <Mail size={18} />
                {notice}
              </div>
            )}
            <Button
              type="submit"
              busy={busy || !ready}
              disabled={!configured}
              className="full-width"
            >
              {
                {
                  login: "登入 ClassFlow",
                  signup: "建立帳號",
                  forgot: "寄送重設密碼信",
                  reset: "儲存新密碼",
                }[mode]
              }
            </Button>
          </form>
          <Button
            type="button"
            variant="ghost"
            busy={checking}
            onClick={async () => {
              setChecking(true);
              setConnection("");
              try {
                await checkConnection();
                setConnection("雲端連線正常，可使用原帳號登入。");
              } catch (e) {
                setError(errorText(e));
              } finally {
                setChecking(false);
              }
            }}
          >
            重新檢查連線
          </Button>
          {connection && (
            <p className="success-box" role="status">
              {connection}
            </p>
          )}
          <div className="auth-switch">
            {mode === "login" ? (
              <>
                還沒有帳號？{" "}
                <button
                  className="text-btn"
                  onClick={() => {
                    setMode("signup");
                    setError("");
                  }}
                >
                  免費建立帳號
                </button>
              </>
            ) : (
              <button
                className="text-btn"
                onClick={() => {
                  setMode("login");
                  setError("");
                }}
              >
                返回登入
              </button>
            )}
          </div>
          <div className="auth-install">
            <InstallAppButton fullWidth />
          </div>
          <div className="privacy-line">
            <ShieldCheck size={16} />
            <span>你的課程與財務資料，只屬於你。</span>
          </div>
        </div>
        <footer>ClassFlow · 個人老師／教練的專屬工作空間</footer>
      </div>
    </main>
  );
}
