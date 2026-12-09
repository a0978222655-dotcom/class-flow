"use client";
import { useState } from "react";
import { Plus, Download, Wallet, Clock3 } from "lucide-react";
import type { Expense } from "@/lib/types";
import { report, csv, download } from "@/lib/finance";
import { cents, decimal, money } from "@/lib/money";
import { localDate, rangeFor, today } from "@/lib/dates";
import { useApp, rpc } from "./provider";
import { Button, Field, Modal, PageTitle, Metric, Empty, Badge } from "./ui";
import { CashChart, DistributionChart } from "./charts";
import { VoidDialog } from "./payments";
import {
  cashReport,
  cashDistribution,
  dueRows,
  defaultExpenseCategories,
} from "@/lib/settlement";
import { reportImage } from "@/lib/report-image";
export function ExpenseForm({
  expense,
  onClose,
}: {
  expense?: Expense;
  onClose: () => void;
}) {
  const { data, busy, run, notify } = useApp();
  const [id] = useState(() => expense?.id ?? crypto.randomUUID());
  return (
    <Modal title={expense ? "編輯支出" : "記錄一筆支出"} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          try {
            const payload = {
              name: String(f.get("name")).trim(),
              amount: cents(String(f.get("amount"))),
              incurred_on: f.get("date"),
              category: f.get("category"),
              venue_id: f.get("venue_id") || null,
              lesson_id: f.get("lesson_id") || null,
              notes: f.get("notes"),
            };
            const ok = await run(
              () => rpc("save_expense", { p_id: id, p_data: payload }),
              "支出已記錄",
            );
            if (ok) onClose();
          } catch (e) {
            notify(e instanceof Error ? e.message : "請確認支出資料", true);
          }
        }}
      >
        <div className="form-grid">
          <Field label="支出名稱 *">
            <input
              name="name"
              defaultValue={expense?.name}
              required
              maxLength={100}
            />
          </Field>
          <Field label="金額（NT$）*">
            <input
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              defaultValue={expense ? decimal(expense.amount) : ""}
              required
            />
          </Field>
          <Field label="發生日期 *">
            <input
              name="date"
              type="date"
              defaultValue={expense?.incurred_on ?? today()}
              required
            />
          </Field>
          <Field label="支出類別">
            <select
              name="category"
              defaultValue={expense?.category ?? "交通費"}
            >
              {Array.from(
                new Set([
                  ...(data.expense_categories.length
                    ? data.expense_categories
                        .filter((x) => x.is_active)
                        .map((x) => x.name)
                    : defaultExpenseCategories),
                  ...(expense?.category ? [expense.category] : []),
                ]),
              ).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="相關場地">
            <select name="venue_id" defaultValue={expense?.venue_id ?? ""}>
              <option value="">未指定</option>
              {data.venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="相關課程">
            <select name="lesson_id" defaultValue={expense?.lesson_id ?? ""}>
              <option value="">未指定</option>
              {data.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {localDate(l.starts_at)} · {l.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="span-2">
            <Field label="備註">
              <textarea
                name="notes"
                maxLength={4000}
                defaultValue={expense?.notes}
              />
            </Field>
          </div>
        </div>
        <p className="notice-muted" style={{ marginTop: 15 }}>
          已在課程填寫的場租、抽成與其他成本，完成課程後會自動入帳。請勿再手動新增相同成本。
        </p>
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy}>
            儲存支出
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function monthlySeries(
  data: Parameters<typeof report>[0],
  to: string,
  venue = "",
  from?: string,
) {
  if (
    (!from && !to) ||
    !to ||
    (from && (!/^\d{4}-\d{2}-\d{2}$/.test(from) || from > to))
  )
    return [];
  const end = new Date(to + "T12:00:00");
  const first = from
    ? new Date(from + "T12:00:00")
    : new Date(end.getFullYear(), end.getMonth() - 5, 1);
  const count = Math.max(
    1,
    (end.getFullYear() - first.getFullYear()) * 12 +
      end.getMonth() -
      first.getMonth() +
      1,
  );
  return Array.from({ length: count }, (_, i) => {
    const start = new Date(first.getFullYear(), first.getMonth() + i, 1),
      finish = new Date(start.getFullYear(), start.getMonth() + 1, 0),
      fmt = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const r = cashReport(
      data,
      from && from > fmt(start) ? from : fmt(start),
      to < fmt(finish) ? to : fmt(finish),
      venue,
    );
    return {
      name: `${start.getMonth() + 1} 月`,
      receipts: r.receipts,
      costs: r.costs,
      earned: r.net,
    };
  });
}
export function ReportsPage() {
  const { data, notify } = useApp();
  const [from, setFrom] = useState(rangeFor("month")[0]),
    [to, setTo] = useState(rangeFor("month")[1]),
    [preset, setPreset] = useState("month"),
    [venue, setVenue] = useState(""),
    [tab, setTab] = useState("overview"),
    [editing, setEditing] = useState<Expense | "new" | null>(null),
    [voiding, setVoiding] = useState<string | null>(null),
    [exportKind, setExportKind] = useState("summary"),
    [imageBusy, setImageBusy] = useState(false),
    [showUnpaid, setShowUnpaid] = useState(false);
  const r = cashReport(data, from, to, venue),
    series = monthlySeries(data, to, venue, from),
    unpaid = dueRows(data, to).filter(
      (x) =>
        x.due >= from && x.due <= to && (!venue || x.lesson.venue_id === venue),
    );
  const unpaidDetails = unpaid.length ? (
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
          {unpaid.map((x) => (
            <tr key={x.receivable.id}>
              <td>
                {x.lesson.name}
                <small>{localDate(x.lesson.starts_at)}</small>
              </td>
              <td>
                {data.venues.find((v) => v.id === x.lesson.venue_id)?.name ??
                  "未指定"}
              </td>
              <td>
                {data.payers.find((p) => p.id === x.receivable.payer_id)?.name ??
                  "未指定"}
              </td>
              <td>{x.due}</td>
              <td className="amount">{money(x.receivable.amount)}</td>
              <td className="amount">
                {money(x.receivable.amount - x.remaining)}
              </td>
              <td className="amount">{money(x.remaining)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty title="期間沒有未收款" text="依所選收款期限計算。" />
  );
  const expenses = data.expenses
    .filter(
      (e) =>
        e.incurred_on >= from &&
        e.incurred_on <= to &&
        (!venue || e.venue_id === venue),
    )
    .sort((a, b) => b.incurred_on.localeCompare(a.incurred_on));
  const exportCsv = () => {
    let text = "";
    if (exportKind === "summary")
      text = csv(
        [
          "期間",
          "已收款項（元）",
          "未收款項（元）",
          "雜物支出（元）",
          "淨收入（元）",
        ],
        [
          [
            from + " 至 " + to,
            decimal(r.receipts),
            decimal(r.outstanding),
            decimal(r.costs),
            decimal(r.net),
          ],
        ],
      );
    if (exportKind === "unpaid")
      text = csv(
        ["課程", "付款人", "收款期限", "未收款（元）"],
        unpaid.map((x) => [
          x.lesson.name,
          data.payers.find((p) => p.id === x.receivable.payer_id)?.name ?? "",
          x.due,
          decimal(x.remaining),
        ]),
      );
    if (exportKind === "expenses")
      text = csv(
        ["名稱", "支出日期", "類別", "金額（元）", "狀態"],
        expenses.map((e) => [
          e.name,
          e.incurred_on,
          e.category,
          decimal(e.amount),
          e.voided_at ? "作廢" : "有效",
        ]),
      );
    if (exportKind === "payments")
      text = csv(
        ["收款ID", "付款人", "實際收款日", "金額（元）", "狀態"],
        data.payments
          .filter(
            (p) =>
              p.paid_on >= from &&
              p.paid_on <= to &&
              (!venue ||
                data.payment_allocations.some(
                  (a) =>
                    a.payment_id === p.id &&
                    data.receivables.some(
                      (r) =>
                        r.id === a.receivable_id &&
                        data.lessons.some(
                          (l) => l.id === r.lesson_id && l.venue_id === venue,
                        ),
                    ),
                )),
          )
          .map((p) => [
            p.id,
            data.payers.find((x) => x.id === p.payer_id)?.name ?? "",
            p.paid_on,
            decimal(p.amount),
            p.voided_at ? "作廢" : "有效",
          ]),
      );
    if (exportKind === "refunds")
      text = csv(
        ["收款ID", "退款日期", "金額（元）", "原因"],
        data.refunds
          .filter(
            (f) =>
              f.refunded_on >= from &&
              f.refunded_on <= to &&
              (!venue ||
                data.payment_allocations.some(
                  (a) =>
                    a.id === f.allocation_id &&
                    data.receivables.some(
                      (r) =>
                        r.id === a.receivable_id &&
                        data.lessons.some(
                          (l) => l.id === r.lesson_id && l.venue_id === venue,
                        ),
                    ),
                )),
          )
          .map((f) => [
            f.payment_id,
            f.refunded_on,
            decimal(f.amount),
            f.reason,
          ]),
      );
    if (exportKind === "lessons")
      text = csv(
        ["課程", "日期", "收款期限", "費用（元）", "狀態"],
        data.lessons
          .filter(
            (l) =>
              localDate(l.starts_at) >= from &&
              localDate(l.starts_at) <= to &&
              (!venue || l.venue_id === venue),
          )
          .map((l) => [
            l.name,
            localDate(l.starts_at),
            l.due_date ?? "",
            decimal(l.teacher_due),
            l.status,
          ]),
      );
    download(
      `ClassFlow-${exportKind}-${from}-${to}.csv`,
      new Blob([text], { type: "text/csv;charset=utf-8" }),
    );
  };
  return (
    <>
      <PageTitle
        eyebrow=""
        title="財務報表"
        description="依收款日期與到期期限查看。"
      >
        <Button onClick={() => setEditing("new")}>
          <Plus size={18} />
          新增支出
        </Button>
      </PageTitle>
      <div className="toolbar">
        <select
          aria-label="日期區間"
          value={preset}
          onChange={(e) => {
            setPreset(e.target.value);
            if (e.target.value !== "custom") {
              const [a, b] = rangeFor(e.target.value);
              setFrom(a);
              setTo(b);
            }
          }}
        >
          {[
            ["week", "本週"],
            ["month", "本月"],
            ["last", "上個月"],
            ["quarter", "本季"],
            ["year", "本年度"],
            ["custom", "自訂區間"],
          ].map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label="起始日期"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPreset("custom");
          }}
        />
        <input
          type="date"
          aria-label="結束日期"
          value={to}
          min={from}
          onChange={(e) => {
            setTo(e.target.value);
            setPreset("custom");
          }}
        />
        <select
          aria-label="依場地篩選報表"
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
        >
          <option value="">所有場地</option>
          {data.venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </div>
      <div className="metrics metrics-three">
        <Metric
          label="期間已收款項"
          value={money(r.receipts)}
          detail="實際收款減期間退款"
          tone="green"
          icon={<Wallet size={18} />}
        />
        <Metric
          label="期間未收款項"
          value={money(r.outstanding)}
          detail="依收款期限，計算至期間結束日・點擊查看明細"
          onClick={() => setShowUnpaid(true)}
          tone="orange"
          icon={<Clock3 size={18} />}
        />
        <Metric label="期間雜物支出" value={money(r.costs)} />
      </div>
      <div className="tabs">
        <button
          className={tab === "overview" ? "active" : ""}
          onClick={() => setTab("overview")}
        >
          收支概況
        </button>
        <button
          className={tab === "expenses" ? "active" : ""}
          onClick={() => setTab("expenses")}
        >
          支出紀錄
        </button>
        <button
          className={tab === "unpaid" ? "active" : ""}
          onClick={() => setTab("unpaid")}
        >
          未收款明細
        </button>
      </div>
      {tab === "overview" && (
        <>
          <section className="panel">
            <div className="panel-header">
              <h2>每月收支趨勢</h2>
              <span>期間淨收入 {money(r.net)}</span>
            </div>
            <CashChart values={series} />
          </section>
          <div className="report-charts">
            {(
              [
                ["venue", "各場地收入"],
                ["payer", "各付款人收入"],
                ["kind", "各課程種類收入"],
              ] as const
            ).map(([key, label]) => {
              const values = cashDistribution(data, from, to, key, venue);
              return (
                <section className="panel" key={key}>
                  <div className="panel-header">
                    <h2>{label}</h2>
                  </div>
                  <DistributionChart values={values} />
                  <div className="panel-body">
                    {values.map((v) => (
                      <p className="report-breakdown" key={v.name}>
                        <span>{v.name}</span>
                        <strong>{money(v.value)}</strong>
                      </p>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
      {tab === "expenses" && (
        <section className="panel table-scroll">
          {expenses.length ? (
            <table>
              <thead>
                <tr>
                  <th>日期</th>
                  <th>支出</th>
                  <th>類別</th>
                  <th className="right">金額</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td>{e.incurred_on}</td>
                    <td>
                      {e.name}
                      {e.voided_at && <Badge tone="gray">已作廢</Badge>}
                    </td>
                    <td>{e.category}</td>
                    <td className="amount">{money(e.amount)}</td>
                    <td>
                      {!e.voided_at && !e.auto_generated && (
                        <div className="actions">
                          <Button variant="ghost" onClick={() => setEditing(e)}>
                            編輯
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() => setVoiding(e.id)}
                          >
                            作廢
                          </Button>
                        </div>
                      )}
                      {e.auto_generated && <small>課程自動成本</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty title="期間沒有支出" text="可記錄交通、器材、租借等支出。" />
          )}
        </section>
      )}
      {tab === "unpaid" && (
        <section className="panel">{unpaidDetails}</section>
      )}
      <details className="advanced-section export-panel">
        <summary>匯出報表</summary>
        <div className="actions">
          <select
            aria-label="匯出內容"
            value={exportKind}
            onChange={(e) => setExportKind(e.target.value)}
          >
            {[
              ["summary", "期間摘要"],
              ["unpaid", "未收款明細"],
              ["payments", "收款紀錄"],
              ["refunds", "退款紀錄"],
              ["expenses", "支出紀錄"],
              ["lessons", "課程明細"],
            ].map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Button variant="secondary" onClick={exportCsv}>
            <Download size={18} />
            匯出 CSV
          </Button>
          <Button
            variant="secondary"
            busy={imageBusy}
            onClick={async () => {
              setImageBusy(true);
              try {
                download(
                  `ClassFlow-report-${from}-${to}.png`,
                  await reportImage({
                    from,
                    to,
                    venue:
                      data.venues.find((v) => v.id === venue)?.name ??
                      "所有場地",
                    metrics: r,
                    series,
                  }),
                );
              } catch (e) {
                notify(e instanceof Error ? e.message : "匯出失敗", true);
              } finally {
                setImageBusy(false);
              }
            }}
          >
            匯出報表圖片
          </Button>
        </div>
      </details>
      {showUnpaid && (
        <Modal
          title="期間未收款項明細"
          wide
          onClose={() => setShowUnpaid(false)}
        >
          <p className="unpaid-summary">
            {from} 至 {to} · {data.venues.find((v) => v.id === venue)?.name ?? "所有場地"}
          </p>
          <p className="unpaid-summary">
            共 {unpaid.length} 筆 · 尚欠 {money(r.outstanding)}
          </p>
          {unpaidDetails}
        </Modal>
      )}
      {editing && (
        <ExpenseForm
          expense={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {voiding && (
        <VoidDialog
          table="expenses"
          id={voiding}
          onClose={() => setVoiding(null)}
        />
      )}
    </>
  );
}
