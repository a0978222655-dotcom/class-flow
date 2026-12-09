"use client";
import { useState } from "react";
import { Plus, Wallet, CalendarDays, Bell } from "lucide-react";
import { useApp } from "./provider";
import { Metric, PageTitle, Button, Empty, Badge, Modal, statusLabels } from "./ui";
import { money } from "@/lib/money";
import { dateLabel, localDate, rangeFor, timeLabel, today } from "@/lib/dates";
import { cashReport, dueRows, monthlyGroups } from "@/lib/settlement";
import type { Lesson } from "@/lib/types";
import { LessonForm } from "./lesson-form";
import { LessonDetail } from "./lesson-detail";
import { PaymentForm } from "./payment-form";
import { MonthlyCollection, type MonthlyGroup } from "./monthly-collection";
export function Dashboard() {
  const { data } = useApp(),
    [creating, setCreating] = useState(false),
    [payment, setPayment] = useState(false),
    [showUnpaid, setShowUnpaid] = useState(false),
    [detail, setDetail] = useState<Lesson | null>(null),
    [monthly, setMonthly] = useState<MonthlyGroup | null>(null);
  const day = today(),
    [from, to] = rangeFor("month"),
    r = cashReport(data, from, to);
  // Match cashReport's due-date and period-end allocation rules exactly.
  const unpaid = dueRows(data, to)
    .filter((row) => row.due >= from && row.due <= to)
    .sort((a, b) => a.due.localeCompare(b.due));
  const all = [...data.lessons].sort((a, b) =>
    a.starts_at.localeCompare(b.starts_at),
  );
  const todays = all.filter(
    (l) =>
      localDate(l.starts_at) === day &&
      l.status !== "rescheduled" &&
      l.status !== "cancelled",
  );
  const upcoming = all
    .filter((l) => localDate(l.starts_at) > day && l.status === "scheduled")
    .slice(0, 8);
  const singles = dueRows(data)
    .filter((x) => x.lesson.settlement_type !== "monthly" && x.reminder <= day)
    .sort((a, b) => a.due.localeCompare(b.due));
  const groups = monthlyGroups(data).filter((g) => g.reminder <= day);
  const reminders = [
    ...singles.map((x) => ({
      id: x.lesson.id,
      name: x.lesson.name,
      due: x.due,
      remaining: x.remaining,
      open: () => setDetail(x.lesson),
    })),
    ...groups.map((g) => ({
      id: g.id,
      name: `${data.payers.find((p) => p.id === g.payerId)?.name ?? "付款人"} · ${g.month} 月結`,
      due: g.due,
      remaining: g.remaining,
      open: () => setMonthly(g),
    })),
  ].sort((a, b) => a.due.localeCompare(b.due));
  const list = (rows: Lesson[]) =>
    rows.length ? (
      rows.map((l) => (
        <button className="lesson-row" key={l.id} onClick={() => setDetail(l)}>
          <span
            className="lesson-marker"
            style={{
              background:
                l.color ??
                data.venues.find((v) => v.id === l.venue_id)?.color ??
                "#3469ef",
            }}
          />
          <span className="lesson-time">
            {timeLabel(l.starts_at)}
            <small>{timeLabel(l.ends_at)}</small>
          </span>
          <span className="lesson-info">
            <strong>{l.name}</strong>
            <small>
              {localDate(l.starts_at) !== day
                ? dateLabel(l.starts_at) + " · "
                : ""}
              {data.venues.find((v) => v.id === l.venue_id)?.name ?? "私人課程"}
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
      <Empty title="目前沒有課程" text="可從課程日曆安排。" />
    );
  return (
    <>
      <PageTitle eyebrow="" title="總覽" description={dateLabel(day)}>
        <Button variant="secondary" onClick={() => setPayment(true)}>
          <Wallet size={18} />
          登記收款
        </Button>
        <Button onClick={() => setCreating(true)}>
          <Plus size={18} />
          新增課程
        </Button>
      </PageTitle>
      <div className="metrics metrics-three">
        <Metric
          label="本月已完成收款"
          value={money(r.receipts)}
          detail="按實際收款日，扣除本月退款"
          tone="green"
        />
        <Metric
          label="本月未收款項"
          value={money(r.outstanding)}
          detail="本月到期，截至月底・點擊查看明細"
          onClick={() => setShowUnpaid(true)}
          tone="orange"
        />
        <Metric
          label="本月雜物支出"
          value={money(r.costs)}
          detail="按支出日期計算"
        />
      </div>
      <div className="overview-grid">
        <section className="panel">
          <div className="panel-header">
            <h2>
              <CalendarDays size={18} /> 今日課程
            </h2>
            <span className="muted">{todays.length} 堂</span>
          </div>
          {list(todays)}
        </section>
        <section className="panel">
          <div className="panel-header">
            <h2>
              <Bell size={18} /> 收款到期提醒
            </h2>
          </div>
          {reminders.length ? (
            reminders.map((x) => (
              <button className="reminder-row" key={x.id} onClick={x.open}>
                <span>
                  <strong>{x.name}</strong>
                  <small>
                    {x.due} ·{" "}
                    {x.due < day
                      ? "已逾期"
                      : x.due === day
                        ? "今天到期"
                        : "即將到期"}
                  </small>
                </span>
                <span className="amount">{money(x.remaining)}</span>
              </button>
            ))
          ) : (
            <Empty
              title="目前沒有待提醒款項"
              text="已收款與免收課程不會顯示催款提醒。"
            />
          )}
        </section>
        <section className="panel upcoming-panel">
          <div className="panel-header">
            <h2>近期課程</h2>
          </div>
          {list(upcoming)}
        </section>
      </div>
      {showUnpaid && (
        <Modal title="本月未收款項明細" wide onClose={() => setShowUnpaid(false)}>
          <p className="unpaid-summary">{from} 至 {to}</p>
          <p className="unpaid-summary">共 {unpaid.length} 筆 · 尚欠 {money(r.outstanding)}</p>
          {unpaid.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>課程／日期</th>
                    <th>場地</th>
                    <th>付款對象</th>
                    <th>收款期限</th>
                    <th className="right">應收</th>
                    <th className="right">已收</th>
                    <th className="right">尚欠</th>
                  </tr>
                </thead>
                <tbody>
                  {unpaid.map((row) => (
                    <tr key={row.receivable.id} className="detail-clickable-row"
                      onClick={() => { setShowUnpaid(false); setDetail(row.lesson); }}>
                      <td>
                        <button type="button" className="text-btn"
                          onClick={(event) => {
                            event.stopPropagation();
                            setShowUnpaid(false);
                            setDetail(row.lesson);
                          }}>{row.lesson.name}</button>
                        <small>{dateLabel(row.lesson.starts_at)}</small>
                      </td>
                      <td>{data.venues.find((v) => v.id === row.lesson.venue_id)?.name ?? "未指定"}</td>
                      <td>{data.payers.find((p) => p.id === row.receivable.payer_id)?.name ?? "未指定"}</td>
                      <td>{row.due}</td>
                      <td className="amount">{money(row.receivable.amount)}</td>
                      <td className="amount">{money(row.receivable.amount - row.remaining)}</td>
                      <td className="amount">{money(row.remaining)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="本月沒有未收款項" text="依本月收款期限統計。" />
          )}
        </Modal>
      )}
      {creating && <LessonForm onClose={() => setCreating(false)} />}
      {payment && <PaymentForm onClose={() => setPayment(false)} />}
      {detail && (
        <LessonDetail lesson={detail} onClose={() => setDetail(null)} />
      )}
      {monthly && (
        <MonthlyCollection group={monthly} onClose={() => setMonthly(null)} />
      )}
    </>
  );
}
