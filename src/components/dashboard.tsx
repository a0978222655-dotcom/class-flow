"use client";
import Link from "next/link";
import { useState } from "react";
import {
  Plus,
  CalendarDays,
  Wallet,
  Clock3,
  TrendingUp,
  UserPlus,
  MapPin,
  Receipt,
  FileImage,
  AlertCircle,
  CheckCircle2,
  Bell,
  Sparkles,
} from "lucide-react";
import { useApp } from "./provider";
import { Metric, PageTitle, Button, Empty, Badge, statusLabels } from "./ui";
import { money, sum } from "@/lib/money";
import {
  dateLabel,
  localDate,
  minutes,
  rangeFor,
  timeLabel,
  today,
} from "@/lib/dates";
import { allocated, report } from "@/lib/finance";
import type { Lesson } from "@/lib/types";
import { LessonForm } from "./lesson-form";
import { LessonDetail } from "./lesson-detail";
import { EntityEditor } from "./entities";
import { PaymentForm } from "./payment-form";
import { InvoiceBuilder } from "./invoices";
import { ExpenseForm, monthlySeries } from "./reports";
import { CashChart } from "./charts";
import { useClock } from "@/lib/hooks";
export function Dashboard() {
  const now = useClock();
  const { data, profile } = useApp(),
    [action, setAction] = useState(""),
    [detail, setDetail] = useState<Lesson | null>(null);
  const day = today(),
    [from, to] = rangeFor("month"),
    r = report(data, from, to),
    todays = data.lessons
      .filter((l) => localDate(l.starts_at) === day)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    activeToday = todays.filter(
      (l) => !["cancelled", "rescheduled"].includes(l.status),
    );
  const next = data.lessons
    .filter((l) => l.status === "scheduled" && Date.parse(l.ends_at) > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const overdue = data.invoices.filter(
    (i) =>
      !i.voided_at &&
      i.due_on < day &&
      i.total >
        sum(
          data.invoice_items
            .filter((it) => it.invoice_id === i.id)
            .map((it) => allocated(data, it.receivable_id)),
        ),
  );
  const modified = data.lesson_change_logs.filter(
    (l) =>
      l.entity === "lessons" &&
      l.action === "UPDATE" &&
      l.created_at >= from &&
      (l.after_data as Record<string, unknown>)?.status === "cancelled",
  );
  const quick = [
    { label: "新增課程", icon: CalendarDays, key: "lesson" },
    { label: "新增學生", icon: UserPlus, key: "student" },
    { label: "新增場地", icon: MapPin, key: "venue" },
    { label: "登記收款", icon: Wallet, key: "payment" },
    { label: "新增支出", icon: Receipt, key: "expense" },
    { label: "產生帳單", icon: FileImage, key: "invoice" },
  ];
  return (
    <>
      <PageTitle
        eyebrow="A LITTLE CLARITY, EVERY DAY"
        title={`${profile?.name ?? "教練"}，今天也順順的。`}
        description={`${dateLabel(day)} · 你的教學日常，一目了然。`}
      >
        <Button variant="secondary" onClick={() => setAction("payment")}>
          <Wallet size={16} />
          登記收款
        </Button>
        <Button onClick={() => setAction("lesson")}>
          <Plus size={17} />
          新增課程
        </Button>
      </PageTitle>
      <div className="metrics">
        <Metric
          label="本月已完成課程應收"
          value={money(r.earned)}
          detail={`已完成 ${r.count} 堂 · ${r.hours.toFixed(1)} 小時`}
          icon={<Wallet size={18} />}
        />
        <Metric
          label="本月實際收款"
          value={money(r.receipts)}
          detail="按實際入帳日，已扣除退款"
          icon={<CheckCircle2 size={18} />}
          tone="green"
        />
        <Metric
          label="目前尚未收款"
          value={money(r.outstanding)}
          detail="已產生應收，扣除已分配款項"
          icon={<Clock3 size={18} />}
          tone="orange"
        />
        <Metric
          label="本月實收減支出"
          value={money(r.net)}
          detail={`本月支出 ${money(r.costs)}`}
          icon={<TrendingUp size={18} />}
          tone="purple"
        />
      </div>
      <div className="dashboard-grid">
        <div className="dashboard-main">
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2>
                  今天的課程 <Badge tone="blue">{activeToday.length} 堂</Badge>
                </h2>
                <p>
                  {activeToday.reduce(
                    (a, l) => a + minutes(l.starts_at, l.ends_at),
                    0,
                  ) / 60}{" "}
                  小時的教學時光
                </p>
              </div>
              <Link className="text-btn" href="/calendar/">
                查看行事曆
              </Link>
            </div>
            {todays.length ? (
              todays.map((l) => (
                <button
                  key={l.id}
                  className="lesson-row"
                  onClick={() => setDetail(l)}
                >
                  <span className="lesson-time">
                    {timeLabel(l.starts_at)}
                    <small>{timeLabel(l.ends_at)}</small>
                  </span>
                  <i
                    className="lesson-marker"
                    style={{
                      background:
                        data.venues.find((v) => v.id === l.venue_id)?.color ??
                        "#3478f6",
                    }}
                  />
                  <span className="lesson-info">
                    <strong>{l.name}</strong>
                    <small>
                      <MapPin size={11} />
                      {data.venues.find((v) => v.id === l.venue_id)?.name ??
                        "未指定場地"}
                    </small>
                  </span>
                  <Badge
                    tone={
                      l.status === "completed"
                        ? "green"
                        : l.status === "cancelled"
                          ? "gray"
                          : "blue"
                    }
                  >
                    {statusLabels[l.status]}
                  </Badge>
                </button>
              ))
            ) : (
              <Empty
                title="今天沒有排定課程"
                text="留點空間給備課，或安排下一堂充滿可能的課。"
                action="安排課程"
                onAction={() => setAction("lesson")}
              />
            )}
          </section>
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2>收支趨勢</h2>
                <p>每一份努力，都清楚記錄</p>
              </div>
              <Link href="/reports/" className="text-btn">
                完整報表
              </Link>
            </div>
            <CashChart values={monthlySeries(data, to)} />
          </section>
          <div className="info-box">
            <Sparkles size={18} />
            <span>
              已完成課程的應收與實際入帳分開計算，預收款也能安心追蹤。
            </span>
          </div>
        </div>
        <aside className="dashboard-aside">
          <section className="panel">
            <div className="panel-header">
              <h2>快速開始</h2>
              <Plus size={16} className="muted" />
            </div>
            <div className="quick-grid">
              {quick.map((q) => (
                <button
                  key={q.key}
                  className="quick-action"
                  onClick={() => setAction(q.key)}
                >
                  <q.icon size={18} />
                  {q.label}
                </button>
              ))}
            </div>
          </section>
          <section className="panel">
            <div className="panel-header">
              <h2>待辦與提醒</h2>
              <Bell size={16} className="muted" />
            </div>
            {next ? (
              <button
                className="reminder"
                style={{
                  borderTop: 0,
                  borderLeft: 0,
                  borderRight: 0,
                  background: "none",
                  textAlign: "left",
                  width: "100%",
                }}
                onClick={() => setDetail(next)}
              >
                <CalendarDays size={17} />
                <span>
                  <p>下一堂：{next.name}</p>
                  <small>
                    {dateLabel(next.starts_at)} {timeLabel(next.starts_at)} ·{" "}
                    {data.venues.find((v) => v.id === next.venue_id)?.name ??
                      "未指定場地"}
                  </small>
                </span>
              </button>
            ) : (
              <div className="reminder">
                <CalendarDays size={17} />
                <span>
                  <p>接下來的時間由你安排</p>
                  <small>新增課程後，會在這裡提醒你。</small>
                </span>
              </div>
            )}
            <Link href="/payments/" className="reminder">
              <Clock3 size={17} />
              <span>
                <p>
                  {r.outstanding > 0
                    ? `尚有 ${money(r.outstanding)} 待收款`
                    : "目前沒有尚欠的已完成課程費用"}
                </p>
                <small>課程完成與款項入帳分開追蹤</small>
              </span>
            </Link>
            <Link href="/payments/" className="reminder">
              <AlertCircle size={17} />
              <span>
                <p>
                  {overdue.length
                    ? `${overdue.length} 張帳單已超過付款期限`
                    : "沒有逾期未付的帳單"}
                </p>
                <small>
                  {modified.length
                    ? `本月有 ${modified.length} 筆取消相關異動，可至課程查看`
                    : "給忙碌的你，一份安心的清單"}
                </small>
              </span>
            </Link>
          </section>
          <section className="note-card">
            <span className="eyebrow">A NOTE FOR YOU</span>
            <h3>
              教學的熱情，
              <br />
              值得被好好照顧。
            </h3>
            <p>
              把瑣事整理好，
              <br />
              就能更專心，做好你喜歡的事。
            </p>
          </section>
        </aside>
      </div>
      {action === "lesson" && <LessonForm onClose={() => setAction("")} />}
      {action === "student" && (
        <EntityEditor table="students" onClose={() => setAction("")} />
      )}
      {action === "venue" && (
        <EntityEditor table="venues" onClose={() => setAction("")} />
      )}
      {action === "payment" && <PaymentForm onClose={() => setAction("")} />}
      {action === "invoice" && <InvoiceBuilder onClose={() => setAction("")} />}
      {action === "expense" && <ExpenseForm onClose={() => setAction("")} />}
      {detail && (
        <LessonDetail lesson={detail} onClose={() => setDetail(null)} />
      )}
    </>
  );
}
