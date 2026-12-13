"use client";
import { useState, type MouseEvent } from "react";
import {
  Plus,
  FileImage,
  Search,
  Clock3,
  CircleCheck,
  RotateCcw,
  Receipt,
  ExternalLink,
} from "lucide-react";
import { useApp, rpc } from "./provider";
import { PageTitle, Button, Metric, Badge, Empty, Modal, Field } from "./ui";
import { PaymentForm } from "./payment-form";
import { InvoiceBuilder, InvoiceDetailContent } from "./invoices";
import { LessonDetail } from "./lesson-detail";
import type { Invoice, Lesson, Payment } from "@/lib/types";
import {
  allocated,
  lessonPaid,
  paymentBalance,
  paymentCredit,
} from "@/lib/finance";
import { cents, decimal, money, sum } from "@/lib/money";
import { dateLabel, today } from "@/lib/dates";
import { signedImage } from "@/lib/storage";
import {
  collectionSummary,
  dueDate,
  monthlyGroups,
  settlementLabels,
} from "@/lib/settlement";
import { MonthlyCollection, type MonthlyGroup } from "./monthly-collection";
const methods: Record<string, string> = {
  transfer: "銀行轉帳",
  cash: "現金",
  line_pay: "LINE Pay",
  other: "其他",
};
// Keep native table semantics and the existing keyboard-accessible detail buttons.
function openRowDetail(
  event: MouseEvent<HTMLTableRowElement>,
  open: () => void,
) {
  if (
    event.target instanceof Element &&
    event.target.closest("button, a, input, select, textarea")
  ) {
    return;
  }
  open();
}
function VoidDialog({
  table,
  id,
  onClose,
}: {
  table: string;
  id: string;
  onClose: () => void;
}) {
  const { busy, run } = useApp();
  return (
    <Modal title="確認作廢紀錄" onClose={onClose}>
      <p className="notice-muted">
        作廢後保留原紀錄與原因，並重新計算相關帳目。作廢收款會一併取消其所有課程付款分配。若實際有金錢退還，請改用退款。
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const ok = await run(
            () =>
              rpc("void_record", {
                p_table: table,
                p_id: id,
                p_reason: String(f.get("reason")).trim(),
              }),
            "紀錄已作廢，原始資料與異動仍保留",
          );
          if (ok) onClose();
        }}
      >
        <Field label="作廢原因 *">
          <textarea name="reason" required maxLength={1000} />
        </Field>
        <label className="checkbox-label" style={{ marginTop: 12 }}>
          <input type="checkbox" required />
          我已確認作廢對象與帳目影響。
        </label>
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            返回
          </Button>
          <Button type="submit" busy={busy} variant="danger">
            確認作廢
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export { VoidDialog };
function RefundForm({
  payment,
  onClose,
}: {
  payment: Payment;
  onClose: () => void;
}) {
  const { data, busy, run } = useApp(),
    [allocation, setAllocation] = useState(""),
    [error, setError] = useState("");
  const options = data.payment_allocations
    .filter((a) => a.payment_id === payment.id)
    .map((a) => ({
      ...a,
      refundable:
        a.amount -
        sum(
          data.refunds
            .filter((r) => r.allocation_id === a.id)
            .map((r) => r.amount),
        ),
    }))
    .filter((a) => a.refundable > 0);
  const available = allocation
    ? (options.find((a) => a.id === allocation)?.refundable ?? 0)
    : paymentCredit(data, payment.id);
  const [request] = useState(() => crypto.randomUUID());
  return (
    <Modal title="登記退款" onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setError("");
          try {
            const amount = cents(String(f.get("amount")));
            if (amount > available) throw new Error("退款金額超過此筆可退餘額");
            const ok = await run(
              () =>
                rpc("refund_payment", {
                  p_id: request,
                  p_payment_id: payment.id,
                  p_allocation_id: allocation || null,
                  p_amount: amount,
                  p_date: f.get("date"),
                  p_reason: String(f.get("reason")).trim(),
                }),
              "退款已登記，原始收款與退款紀錄均保留",
            );
            if (ok) onClose();
          } catch (e) {
            setError(e instanceof Error ? e.message : "請確認退款資料");
          }
        }}
      >
        <p className="notice-muted">
          此操作記錄已實際發生的退款。選擇課程退款時，該課程的未收款會重新增加；若應收亦需調整，請再修改課程。
        </p>
        <Field label="退款來源">
          <select
            value={allocation}
            onChange={(e) => setAllocation(e.target.value)}
          >
            <option value="">
              未分配預收款（{money(paymentCredit(data, payment.id))}）
            </option>
            {options.map((a) => {
              const r = data.receivables.find((r) => r.id === a.receivable_id)!,
                l = data.lessons.find((l) => l.id === r.lesson_id)!;
              return (
                <option key={a.id} value={a.id}>
                  {l.name} · 可退 {money(a.refundable)}
                </option>
              );
            })}
          </select>
        </Field>
        <Field label="退款金額（NT$）*" hint={`可退款 ${money(available)}`}>
          <input
            name="amount"
            type="number"
            step="0.01"
            min="0.01"
            max={decimal(available)}
            required
          />
        </Field>
        <Field label="實際退款日期 *">
          <input
            name="date"
            type="date"
            min={payment.paid_on}
            max={today()}
            defaultValue={today()}
            required
          />
        </Field>
        <Field label="退款原因 *">
          <textarea name="reason" required maxLength={1000} />
        </Field>
        {error && (
          <div role="alert" className="error-box">
            {error}
          </div>
        )}
        <label className="checkbox-label">
          <input type="checkbox" required />
          我已確認實際退款及金額。
        </label>
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            返回
          </Button>
          <Button type="submit" busy={busy} disabled={available <= 0}>
            確認登記退款
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function PaymentRecordDetail({ paymentId, onClose }: { paymentId: string; onClose: () => void }) {
  const { data, run } = useApp();
  const [mode, setMode] = useState<"detail" | "refund" | "credit" | "void">("detail");
  const [lessonId, setLessonId] = useState<string | null>(null);
  const relatedLesson = data.lessons.find((l) => l.id === lessonId);
  const payment = data.payments.find((p) => p.id === paymentId);
  if (relatedLesson) return <LessonDetail lesson={relatedLesson} onClose={() => setLessonId(null)} />;
  if (!payment) return <Modal title="收款明細" onClose={onClose}><Empty title="找不到收款紀錄" /></Modal>;
  if (mode === "refund" && !payment.voided_at) return <RefundForm payment={payment} onClose={() => setMode("detail")} />;
  if (mode === "credit" && !payment.voided_at) return <PaymentForm creditPayment={payment} onClose={() => setMode("detail")} />;
  if (mode === "void" && !payment.voided_at) return <VoidDialog table="payments" id={payment.id} onClose={() => setMode("detail")} />;
  return (
    <Modal title="收款明細" wide onClose={onClose}>
      <p className="notice-muted">付款對象：{data.payers.find((p) => p.id === payment.payer_id)?.name ?? "未指定"} · {payment.voided_at ? "已作廢" : "有效收款"}</p>
      <div className="detail-summary">
        <div>
          <small>原始收款</small>
          <strong>{money(payment.amount)}</strong>
        </div>
        <div>
          <small>目前淨收</small>
          <strong>{money(paymentBalance(data, payment.id))}</strong>
        </div>
        <div>
          <small>未分配預收</small>
          <strong>{money(paymentCredit(data, payment.id))}</strong>
        </div>
      </div>
      <p className="notice-muted">
        {payment.paid_on} · {methods[payment.method]} ·{" "}
        {payment.notes || "無備註"}
      </p>
      {payment.proof_path && (
        <Button
          variant="secondary"
          onClick={() =>
            run(async () => {
              const url = await signedImage(payment.proof_path!);
              window.open(url, "_blank", "noopener,noreferrer");
            }, "已開啟私人證明圖片")
          }
        >
          <ExternalLink size={15} />
          查看付款證明
        </Button>
      )}
      <section className="form-section">
        <h3>付款分配</h3>
        {data.payment_allocations
          .filter((a) => a.payment_id === payment.id)
          .map((a) => {
            const lesson = data.lessons.find((l) => l.id === data.receivables.find((r) => r.id === a.receivable_id)?.lesson_id);
            return (
              <p key={a.id} className="notice-muted">
                {lesson ? <button type="button" className="text-btn" onClick={() => setLessonId(lesson.id)}>{lesson.name}</button> : "未指定課程"} · {money(a.amount)}
                {data.refunds.some((r) => r.allocation_id === a.id)
                  ? `（已退款 ${money(sum(data.refunds.filter((r) => r.allocation_id === a.id).map((r) => r.amount)))}）`
                  : ""}
              </p>
            );
          })}
      </section>
      <section className="form-section">
        <h3>退款紀錄</h3>
        {data.refunds.filter((r) => r.payment_id === payment.id).map((r) => (
          <p key={r.id} className="notice-muted">{r.refunded_on} · {money(r.amount)} · {r.reason}</p>
        ))}
        {!data.refunds.some((r) => r.payment_id === payment.id) && <p className="notice-muted">尚無退款</p>}
      </section>
      <Button variant="secondary" onClick={onClose}>返回明細清單</Button>
      {!payment.voided_at && (
        <div className="actions">
          {paymentCredit(data, payment.id) > 0 && (
            <Button onClick={() => setMode("credit")}>分配預收款</Button>
          )}
          <Button variant="secondary" onClick={() => setMode("refund")}>
            <RotateCcw size={15} />
            退款
          </Button>
          <Button
            variant="danger"
            onClick={() =>
              setMode("void")
            }
          >
            作廢錯誤收款
          </Button>
        </div>
      )}
    </Modal>
  );
}
export function PaymentsPage() {
  const { data, run } = useApp(),
    [tab, setTab] = useState("receivables"),
    [search, setSearch] = useState(""),
    [payer, setPayer] = useState("");
  const [paymentForm, setPaymentForm] = useState(false),
    [invoiceForm, setInvoiceForm] = useState(false),
    [detail, setDetail] = useState<Lesson | null>(null),
    [invoice, setInvoice] = useState<Invoice | null>(null),
    [payment, setPayment] = useState<Payment | null>(null),
    [refund, setRefund] = useState<Payment | null>(null),
    [credit, setCredit] = useState<Payment | null>(null),
    [voiding, setVoiding] = useState<{ table: string; id: string } | null>(
      null,
    );
  const [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const matches = (name: string) =>
    name.toLowerCase().includes(search.toLowerCase());
  const [venueFilter, setVenueFilter] = useState("");
  const [settlementFilter, setSettlementFilter] = useState("");
  const rs = data.receivables.filter(
    (r) =>
      (!payer || r.payer_id === payer) &&
      data.lessons.some(
        (l) =>
          l.id === r.lesson_id &&
          (!venueFilter || l.venue_id === venueFilter) &&
          (!settlementFilter || l.settlement_type === settlementFilter) &&
          (!from || dueDate(l, r) >= from) &&
          (!to || dueDate(l, r) <= to) &&
          !l.waived &&
          l.status !== "rescheduled" &&
          matches(
            l.name +
              " " +
              (data.payers.find((p) => p.id === r.payer_id)?.name ?? ""),
          ),
      ) &&
      r.amount > allocated(data, r.id),
  );
  const ps = data.payments
    .filter(
      (p) =>
        (!payer || p.payer_id === payer) &&
        (!from || p.paid_on >= from) &&
        (!to || p.paid_on <= to) &&
        matches(data.payers.find((x) => x.id === p.payer_id)?.name ?? ""),
    )
    .sort((a, b) => b.paid_on.localeCompare(a.paid_on));
  const invoices = data.invoices
    .filter(
      (i) =>
        (!payer || i.payer_id === payer) &&
        matches(i.title + " " + i.payer_name) &&
        (!from || i.created_at.slice(0, 10) >= from) &&
        (!to || i.created_at.slice(0, 10) <= to),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const totals = collectionSummary(data);
  const [venue, setVenue] = useState(""),
    [settlement, setSettlement] = useState(""),
    [monthly, setMonthly] = useState<MonthlyGroup | null>(null);
  const groups = monthlyGroups(data).filter(
    (g) =>
      (!payer || g.payerId === payer) &&
      (!from || g.due >= from) &&
      (!to || g.due <= to) &&
      (!venue || g.rows.some((x) => x.lesson.venue_id === venue)) &&
      (!settlement || settlement === "monthly"),
  );
  return (
    <>
      <PageTitle
        eyebrow="PAYMENTS & INVOICES"
        title="收款與帳單"
        description="讓每一筆付出，都有清楚的著落。"
      >
        <Button variant="secondary" onClick={() => setInvoiceForm(true)}>
          <FileImage size={17} />
          產生帳單
        </Button>
        <Button onClick={() => setPaymentForm(true)}>
          <Plus size={17} />
          登記收款
        </Button>
      </PageTitle>
      <div className="metrics metrics-three">
        <Metric
          label="累積收款"
          value={money(totals.total)}
          detail="已收＋未收"
          icon={<Receipt size={18} />}
        />
        <Metric
          label="已收款"
          value={money(totals.paid)}
          detail="實際收款扣除退款及作廢"
          tone="green"
          icon={<CircleCheck size={18} />}
        />
        <Metric
          label="未收款"
          value={money(totals.unpaid)}
          detail="有效課程尚未收到的款項"
          tone="orange"
          icon={<Clock3 size={18} />}
        />
      </div>
      {data.payments.some(
        (p) => !p.voided_at && paymentCredit(data, p.id) < 0,
      ) && (
        <div className="error-box" role="alert">
          收款分配與退款餘額不一致，請核對財務異動；未更動原有帳目。
        </div>
      )}
      <div className="tabs">
        {[
          ["receivables", "待收款"],
          ["payments", "收款紀錄"],
          ["invoices", "歷史帳單"],
          ["refunds", "退款紀錄"],
          ["history", "財務異動"],
        ].map(([k, label]) => (
          <button
            key={k}
            className={tab === k ? "active" : ""}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="toolbar">
        <div className="search-input">
          <Search size={16} />
          <input
            aria-label="搜尋收款"
            placeholder="搜尋付款人、課程或帳單…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          aria-label="付款人篩選"
          value={payer}
          onChange={(e) => setPayer(e.target.value)}
        >
          <option value="">所有付款人</option>
          {data.payers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {
          <>
            <input
              type="date"
              aria-label="起始日期"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <input
              type="date"
              aria-label="結束日期"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </>
        }
      </div>
      {tab === "receivables" && (
        <div className="toolbar">
          <select
            aria-label="依場地篩選待收款"
            value={venueFilter}
            onChange={(e) => {
              setVenueFilter(e.target.value);
              setVenue(e.target.value);
            }}
          >
            <option value="">所有場地</option>
            {data.venues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          <select
            aria-label="依結算方式篩選"
            value={settlementFilter}
            onChange={(e) => {
              setSettlementFilter(e.target.value);
              setSettlement(e.target.value);
            }}
          >
            <option value="">所有結算方式</option>
            {Object.entries(settlementLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      )}
      {tab === "receivables" && groups.length > 0 && (
        <section className="panel monthly-panel">
          <div className="panel-header">
            <h2>月結彙整</h2>
          </div>
          {groups.map((g) => (
            <button
              className="reminder-row"
              key={g.id}
              onClick={() => setMonthly(g)}
            >
              <span>
                <strong>
                  {data.payers.find((p) => p.id === g.payerId)?.name} ·{" "}
                  {g.month}
                </strong>
                <small>
                  {g.rows.length} 堂 · 期限 {g.due}
                </small>
              </span>
              <strong>{money(g.remaining)}</strong>
            </button>
          ))}
        </section>
      )}
      <div className="panel table-scroll">
        {tab === "receivables" &&
          (rs.length ? (
            <table>
              <thead>
                <tr>
                  <th>課程</th>
                  <th>付款對象</th>
                  <th>收款期限</th>
                  <th className="right">應收</th>
                  <th className="right">已收</th>
                  <th className="right">尚欠</th>
                </tr>
              </thead>
              <tbody>
                {rs.map((r) => {
                  const l = data.lessons.find((l) => l.id === r.lesson_id)!;
                  return (
                    <tr
                      key={r.id}
                      className="detail-clickable-row"
                      onClick={(event) => openRowDetail(event, () => setDetail(l))}
                    >
                      <td>
                        <button
                          className="text-btn"
                          onClick={() => setDetail(l)}
                        >
                          {l.name}
                        </button>
                        <small>{dateLabel(l.starts_at)}</small>
                      </td>
                      <td>
                        {data.payers.find((p) => p.id === r.payer_id)?.name ??
                          "未指定"}
                      </td>
                      <td>
                        <Badge tone={r.recognized_on ? "orange" : "blue"}>
                          {dueDate(l, r)}
                        </Badge>
                      </td>
                      <td className="amount">{money(r.amount)}</td>
                      <td className="amount">{money(lessonPaid(data, l))}</td>
                      <td className="amount">
                        {money(r.amount - allocated(data, r.id))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty
              title="目前沒有待收款課程"
              text="完成課程後可追蹤應收，也可提前登記預收款。"
            />
          ))}
        {tab === "payments" &&
          (ps.length ? (
            <table>
              <thead>
                <tr>
                  <th>收款日期</th>
                  <th>付款人</th>
                  <th>方式／狀態</th>
                  <th className="right">原始收款</th>
                  <th className="right">目前淨收</th>
                  <th className="right">未分配</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {ps.map((p) => (
                  <tr
                    key={p.id}
                    className="detail-clickable-row"
                    onClick={(event) => openRowDetail(event, () => setPayment(p))}
                  >
                    <td>{p.paid_on}</td>
                    <td>
                      <button
                        className="text-btn"
                        onClick={() => setPayment(p)}
                      >
                        {data.payers.find((x) => x.id === p.payer_id)?.name}
                      </button>
                    </td>
                    <td>
                      {p.voided_at ? (
                        <Badge tone="gray">已作廢</Badge>
                      ) : (
                        methods[p.method]
                      )}
                    </td>
                    <td className="amount">{money(p.amount)}</td>
                    <td className="amount">
                      {money(paymentBalance(data, p.id))}
                    </td>
                    <td className="amount">
                      {money(paymentCredit(data, p.id))}
                    </td>
                    <td>
                      <button
                        className="text-btn"
                        onClick={() => setPayment(p)}
                      >
                        明細
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty
              title="尚未登記收款"
              action="登記收款"
              onAction={() => setPaymentForm(true)}
            />
          ))}
        {tab === "invoices" &&
          (invoices.length ? (
            <table>
              <thead>
                <tr>
                  <th>帳單</th>
                  <th>付款人</th>
                  <th>期限／狀態</th>
                  <th className="right">應收金額</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => {
                  const items = data.invoice_items.filter(
                      (x) => x.invoice_id === i.id,
                    ),
                    outstanding =
                      i.total -
                      sum(items.map((x) => allocated(data, x.receivable_id)));
                  return (
                    <tr
                      key={i.id}
                      className="detail-clickable-row"
                      onClick={(event) => openRowDetail(event, () => setInvoice(i))}
                    >
                      <td>
                        <button
                          className="text-btn"
                          onClick={() => setInvoice(i)}
                        >
                          {i.title}
                        </button>
                        <small>{i.number}</small>
                      </td>
                      <td>{i.payer_name}</td>
                      <td>
                        {i.due_on}
                        <small>
                          <Badge
                            tone={
                              i.voided_at
                                ? "gray"
                                : outstanding <= 0
                                  ? "green"
                                  : i.due_on < today()
                                    ? "red"
                                    : "blue"
                            }
                          >
                            {i.voided_at
                              ? "已作廢"
                              : outstanding <= 0
                                ? "已收款"
                                : i.due_on < today()
                                  ? "已逾期"
                                  : "待收款"}
                          </Badge>
                        </small>
                      </td>
                      <td className="amount">{money(i.total)}</td>
                      <td>
                        {!i.voided_at && (
                          <button
                            className="text-btn danger-text"
                            onClick={() =>
                              setVoiding({ table: "invoices", id: i.id })
                            }
                          >
                            作廢
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty
              title="還沒有帳單"
              action="產生帳單"
              onAction={() => setInvoiceForm(true)}
            />
          ))}
        {tab === "refunds" && (
          <table>
            <thead>
              <tr>
                <th>退款日期</th>
                <th>付款人</th>
                <th>原因</th>
                <th className="right">退款金額</th>
              </tr>
            </thead>
            <tbody>
              {data.refunds
                .filter((r) => {
                  const p = data.payments.find((p) => p.id === r.payment_id);
                  return (
                    p &&
                    (!payer || p.payer_id === payer) &&
                    (!from || r.refunded_on >= from) &&
                    (!to || r.refunded_on <= to) &&
                    matches(
                      r.reason +
                        (data.payers.find((x) => x.id === p.payer_id)?.name ??
                          ""),
                    )
                  );
                })
                .map((r) => (
                  <tr key={r.id}>
                    <td>{r.refunded_on}</td>
                    <td>
                      {
                        data.payers.find(
                          (p) =>
                            p.id ===
                            data.payments.find((p) => p.id === r.payment_id)
                              ?.payer_id,
                        )?.name
                      }
                    </td>
                    <td>{r.reason}</td>
                    <td className="amount">{money(r.amount)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
        {tab === "history" && (
          <div className="panel-body history-list">
            {data.lesson_change_logs
              .filter(
                (l) =>
                  [
                    "payments",
                    "refunds",
                    "invoices",
                    "expenses",
                    "payment_methods",
                  ].includes(l.entity) &&
                  (!from || l.created_at.slice(0, 10) >= from) &&
                  (!to || l.created_at.slice(0, 10) <= to),
              )
              .slice()
              .reverse()
              .map((l) => (
                <details key={l.id} className="history-item">
                  <summary>
                    {
                      (
                        {
                          payments: "收款",
                          refunds: "退款",
                          invoices: "帳單",
                          expenses: "支出",
                          payment_methods: "銀行設定",
                        } as Record<string, string>
                      )[l.entity]
                    }{" "}
                    · {l.action === "INSERT" ? "建立" : "變更"} ·{" "}
                    {new Date(l.created_at).toLocaleString("zh-TW", {
                      timeZone: "Asia/Taipei",
                    })}
                  </summary>
                  <pre
                    style={{
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                      fontSize: 11,
                    }}
                  >
                    {JSON.stringify(
                      { 變更前: l.before_data, 變更後: l.after_data },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              ))}
          </div>
        )}
      </div>
      {paymentForm && <PaymentForm onClose={() => setPaymentForm(false)} />}
      {invoiceForm && <InvoiceBuilder onClose={() => setInvoiceForm(false)} />}
      {detail && (
        <LessonDetail lesson={detail} onClose={() => setDetail(null)} />
      )}
      {invoice && (
        <Modal title={invoice.title} wide onClose={() => setInvoice(null)}>
          <InvoiceDetailContent
            invoice={data.invoices.find((i) => i.id === invoice.id) ?? invoice}
          />
        </Modal>
      )}
      {payment && !refund && !credit && !voiding && (
        <Modal title="收款明細" wide onClose={() => setPayment(null)}>
          <div className="detail-summary">
            <div>
              <small>原始收款</small>
              <strong>{money(payment.amount)}</strong>
            </div>
            <div>
              <small>目前淨收</small>
              <strong>{money(paymentBalance(data, payment.id))}</strong>
            </div>
            <div>
              <small>未分配預收</small>
              <strong>{money(paymentCredit(data, payment.id))}</strong>
            </div>
          </div>
          <p className="notice-muted">
            {payment.paid_on} · {methods[payment.method]} ·{" "}
            {payment.notes || "無備註"}
          </p>
          {payment.proof_path && (
            <Button
              variant="secondary"
              onClick={() =>
                run(async () => {
                  const url = await signedImage(payment.proof_path!);
                  window.open(url, "_blank", "noopener,noreferrer");
                }, "已開啟私人證明圖片")
              }
            >
              <ExternalLink size={15} />
              查看付款證明
            </Button>
          )}
          <section className="form-section">
            <h3>付款分配</h3>
            {data.payment_allocations
              .filter((a) => a.payment_id === payment.id)
              .map((a) => (
                <p key={a.id} className="notice-muted">
                  {
                    data.lessons.find(
                      (l) =>
                        l.id ===
                        data.receivables.find((r) => r.id === a.receivable_id)
                          ?.lesson_id,
                    )?.name
                  }{" "}
                  · {money(a.amount)}
                  {data.refunds.some((r) => r.allocation_id === a.id)
                    ? `（已退款 ${money(sum(data.refunds.filter((r) => r.allocation_id === a.id).map((r) => r.amount)))}）`
                    : ""}
                </p>
              ))}
          </section>
          {!payment.voided_at && (
            <div className="actions">
              {paymentCredit(data, payment.id) > 0 && (
                <Button onClick={() => setCredit(payment)}>分配預收款</Button>
              )}
              <Button variant="secondary" onClick={() => setRefund(payment)}>
                <RotateCcw size={15} />
                退款
              </Button>
              <Button
                variant="danger"
                onClick={() =>
                  setVoiding({ table: "payments", id: payment.id })
                }
              >
                作廢錯誤收款
              </Button>
            </div>
          )}
        </Modal>
      )}
      {refund && (
        <RefundForm payment={refund} onClose={() => setRefund(null)} />
      )}
      {credit && (
        <PaymentForm creditPayment={credit} onClose={() => setCredit(null)} />
      )}
      {voiding && (
        <VoidDialog
          {...voiding}
          onClose={() => {
            setVoiding(null);
            setPayment(null);
          }}
        />
      )}
      {monthly && (
        <MonthlyCollection group={monthly} onClose={() => setMonthly(null)} />
      )}
    </>
  );
}
