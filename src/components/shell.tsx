"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  CalendarDays,
  LayoutDashboard,
  MapPin,
  Wallet,
  ChartNoAxesCombined,
  Settings,
  LogOut,
  RefreshCw,
  Menu,
  X,
  PanelLeftClose,
  ShieldCheck,
} from "lucide-react";
import { useApp } from "./provider";
import { configured, supabase } from "@/lib/supabase";
import { cents } from "@/lib/money";
import { today, dateLabel } from "@/lib/dates";
import { Button, Field } from "./ui";
const nav = [
  {
    href: "/dashboard/",
    label: "總覽",
    icon: LayoutDashboard,
    sub: "工作空間",
  },
  { href: "/calendar/", label: "課程日曆", icon: CalendarDays },
  { href: "/venues/", label: "場地與付款人", icon: MapPin },
  { href: "/payments/", label: "收款與帳單", icon: Wallet, sub: "財務管理" },
  { href: "/reports/", label: "財務報表", icon: ChartNoAxesCombined },
  { href: "/settings/", label: "設定", icon: Settings, sub: "偏好設定" },
];
export function Shell({ children }: { children: ReactNode }) {
  const { ready, user, profile, loading, loaded, busy, error, refresh, run } =
      useApp(),
    path = usePathname(),
    router = useRouter();
  const [open, setOpen] = useState(false),
    [compact, setCompact] = useState(false);
  useEffect(() => {
    if (ready && !user) router.replace("/");
  }, [ready, user, router]);
  if (!ready || !user)
    return (
      <div className="loading-page">
        <RefreshCw className="spin" />
        <p>{configured ? "正在讀取你的工作空間…" : "正在前往雲端設定頁…"}</p>
      </div>
    );
  const title = nav.find((n) => n.href === path)?.label ?? "ClassFlow";
  return (
    <div className={`app-layout ${compact ? "sidebar-compact" : ""}`}>
      <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <Link className="brand" href="/dashboard/">
          <span className="brand-mark">
            <CalendarDays />
          </span>
          <span className="brand-copy">
            Class<span className="brand-light">Flow</span>
            <small>教學日常，有條不紊。</small>
          </span>
        </Link>
        <button
          className="mobile-close icon-btn"
          aria-label="關閉導覽"
          onClick={() => setOpen(false)}
        >
          <X />
        </button>
        <nav>
          {nav.map((n) => (
            <div key={n.href}>
              {n.sub && <small className="nav-section">{n.sub}</small>}
              <Link
                href={n.href}
                onClick={() => setOpen(false)}
                className={`nav-link ${path === n.href ? "active" : ""}`}
                title={n.label}
              >
                <n.icon size={20} />
                <span>{n.label}</span>
                {path === n.href && <i />}
              </Link>
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="cloud-note">
            <ShieldCheck size={19} />
            <div>
              安心的私人工作空間<small>資料僅供你的帳號存取</small>
            </div>
          </div>
          <div className="sidebar-user">
            <div className="avatar">{profile?.name.slice(0, 1) || "我"}</div>
            <div className="user-copy">
              <strong>{profile?.name || "新朋友"}</strong>
              <Link href="/settings/">帳號設定</Link>
            </div>
            <button
              className="icon-btn"
              title="登出"
              aria-label="登出"
              disabled={busy}
              onClick={() =>
                run(
                  async () => {
                    const { error } = await supabase().auth.signOut();
                    if (error) throw error;
                    router.replace("/");
                  },
                  "已登出",
                  { allowDisconnected: true },
                )
              }
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
      {open && (
        <div className="sidebar-overlay" onClick={() => setOpen(false)} />
      )}
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-btn desktop-collapse"
              aria-label="切換側欄寬度"
              onClick={() => setCompact(!compact)}
            >
              <PanelLeftClose size={19} />
            </button>
            <button
              className="icon-btn mobile-menu"
              aria-label="開啟導覽"
              onClick={() => setOpen(true)}
            >
              <Menu size={21} />
            </button>
            <span className="muted">我的工作空間</span>
            <span className="breadcrumb-sep">/</span>
            <strong>{title}</strong>
          </div>
          <div className="topbar-right">
            <span className="today-label">{dateLabel(today())}</span>
            <button
              className="icon-btn"
              onClick={() => void refresh()}
              disabled={loading || busy}
              aria-label="重新整理雲端資料"
              title="重新整理雲端資料"
            >
              <RefreshCw size={17} className={loading ? "spin" : ""} />
            </button>
            <span className="avatar small">
              {profile?.name.slice(0, 1) || "我"}
            </span>
          </div>
        </header>
        <main className="content">
          {error && (
            <div className="error-box workspace-error" role="alert">
              連線異常，已保留目前資料：{error}
              <Button variant="ghost" onClick={() => void refresh()}>
                重新連線
              </Button>
            </div>
          )}
          {!loaded && !error ? (
            <div className="loading-page">
              <RefreshCw className="spin" />
              正在讀取雲端資料…
            </div>
          ) : loaded && !profile ? (
            <section className="onboarding panel">
              <span className="eyebrow">LET’S GET STARTED</span>
              <h1>很高興認識你</h1>
              <p>先完成基本資料，再開始你的教學日常。</p>
              <form
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  await run(async () => {
                    const { error } = await supabase()
                      .from("profiles")
                      .upsert({
                        id: user.id,
                        name: String(f.get("name")).trim(),
                        phone: String(f.get("phone")),
                        default_rate: cents(String(f.get("rate") || "0")),
                      });
                    if (error) throw error;
                  }, "設定完成，歡迎使用 ClassFlow");
                }}
              >
                <Field label="你的姓名 *">
                  <input
                    name="name"
                    required
                    maxLength={100}
                    autoComplete="name"
                  />
                </Field>
                <Field label="電話">
                  <input name="phone" maxLength={100} type="tel" />
                </Field>
                <Field label="預設鐘點費（NT$）">
                  <input
                    name="rate"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue="800"
                  />
                </Field>
                <p className="muted">
                  銀行帳號與 QR Code 可稍後在「個人設定」新增。
                </p>
                <Button busy={busy}>開始使用</Button>
              </form>
            </section>
          ) : profile ? (
            children
          ) : null}
        </main>
        <footer className="app-footer">
          <span>ClassFlow · 專注教學，好好生活。</span>
          <span>Asia/Taipei · TWD</span>
        </footer>
      </div>
      <nav className="bottom-nav">
        {nav
          .filter((_, i) => [0, 1, 2, 3].includes(i))
          .map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={path === n.href ? "active" : ""}
            >
              <n.icon size={21} />
              <span>
                {n.label === "課程日曆"
                  ? "排課"
                  : n.label === "場地與付款人"
                    ? "場地"
                    : n.label === "收款與帳單"
                      ? "收款"
                      : n.label}
              </span>
            </Link>
          ))}
        <button onClick={() => setOpen(true)}>
          <Menu size={21} />
          <span>更多</span>
        </button>
      </nav>
    </div>
  );
}
