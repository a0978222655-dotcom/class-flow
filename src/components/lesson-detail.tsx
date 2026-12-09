"use client";
import { useRef, useState } from "react";
import {
  Pencil,
  CheckCircle2,
  Ban,
  Wallet,
  FileImage,
  History,
  CalendarDays,
  RefreshCw,
  Receipt,
} from "lucide-react";
import type { DataSet, Invoice, Lesson, Payment } from "@/lib/types";
import { dateLabel, timeLabel } from "@/lib/dates";
import { useClock } from "@/lib/hooks";
import { courseKindLabels, dueDate, settlementLabels } from "@/lib/settlement";
import { lessonPaid, paymentCredit } from "@/lib/finance";
import { money, sum } from "@/lib/money";
import { useApp, rpc } from "./provider";
import { Modal, Button, Badge, Field, billingLabels, statusLabels } from "./ui";
import { LessonForm } from "./lesson-form";
import { PaymentForm } from "./payment-form";
import { InvoiceBuilder } from "./invoices";
// Only allow this shortcut for a whole, erroneous receipt exclusively
// allocated to this lesson. Shared monthly receipts and refunds need the ledger.
function lessonPaymentOptions(data: DataSet, lessonId: string) {
  const ids = new Set(
    data.receivables.filter((r) => r.lesson_id === lessonId).map((r) => r.id),
  );
  return data.payments
    .filter(
      (p) =>
        !p.voided_at &&
        data.payment_allocations.some(
          (a) => a.payment_id === p.id && ids.has(a.receivable_id),
        ),
    )
    .map((payment) => {
      const allocations = data.payment_allocations.filter(
        (a) => a.payment_id === payment.id,
      );
      const hasRefund = data.refunds.some((r) => r.payment_id === payment.id);
      const exclusive =
        allocations.every((a) => ids.has(a.receivable_id)) &&
        sum(allocations.map((a) => a.amount)) === payment.amount;
      return {
        payment,
        reason: hasRefund
          ? "已有退款，請至收款與帳單處理。"
          : !exclusive
            ? "包含其他課程或未分配預收款，請至收款與帳單處理。"
            : "",
      };
    });
}
function LessonVoidPayment({
  lesson,
  onClose,
  onSaved,
}: {
  lesson: Lesson;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data, busy, run, refresh } = useApp();
  const [selected, setSelected] = useState<Payment | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const options = lessonPaymentOptions(data, lesson.id);
  const current = options.find((x) => x.payment.id === selected?.id);
  return (
    <Modal title="作廢錯誤收款" onClose={onClose}>
      <p className="notice-muted">
        僅適用於誤登記的收款。作廢會取消整筆收款的付款分配，但保留原始紀錄。
        若實際已收錢並退還，請在收款與帳單登記退款。
      </p>
      <div className="form-section">
        {options.map(({ payment, reason }) => (
          <div key={payment.id} className="form-section">
            <label className="checkbox-label">
              <input
                type="radio"
                name="lesson-void-payment"
                checked={selected?.id === payment.id}
                disabled={!!reason || busy || pending || checking}
                onChange={() => {
                  setSelected(payment);
                  setMessage("");
                }}
              />
              {payment.paid_on} · {money(payment.amount)}
            </label>
            {reason && <p className="notice-muted">{reason}</p>}
          </div>
        ))}
        {!options.length && !pending && (
          <p className="notice-muted">此課程沒有可作廢的有效收款。</p>
        )}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!selected || !current || current.reason || pending || checking || busy) return;
          const id = selected.id;
          const reason = String(new FormData(e.currentTarget).get("reason") ?? "").trim();
          if (!reason) return;
          setMessage("");
          const ok = await run(
            async () => {
              const snapshot = await refresh();
              if (!snapshot) throw new Error("無法確認最新收款資料，請重新連線。");
              const latest = lessonPaymentOptions(snapshot.data, lesson.id).find(
                (x) => x.payment.id === id,
              );
              if (!latest || latest.reason || latest.payment.amount !== selected.amount)
                throw new Error("收款資料已變更，請重新選擇並確認。");
              return rpc("void_record", {
                p_table: "payments",
                p_id: id,
                p_reason: reason,
              });
            },
            "收款已作廢，可返回取消課程。",
            {
              verify: (snapshot) =>
                snapshot.data.payments.some((p) => p.id === id && !!p.voided_at),
              onError: (error, needsConfirmation) => {
                setMessage(error);
                setPending(needsConfirmation);
              },
            },
          );
          if (ok) onSaved();
        }}
      >
        <Field label="作廢原因 *">
          <textarea name="reason" required maxLength={1000} disabled={pending || checking || busy} />
        </Field>
        <label className="checkbox-label" style={{ marginTop: 12 }}>
          <input type="checkbox" required disabled={pending || checking || busy} />
          確認整筆為錯誤收款，並非實際退款。
        </label>
        {message && <p role="status" className="notice-error">{message}</p>}
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy || checking}>
            返回課程
          </Button>
          {pending ? (
            <Button
              type="button"
              busy={checking}
              onClick={async () => {
                if (!selected || checking) return;
                setChecking(true);
                try {
                  const snapshot = await refresh();
                  if (!snapshot) {
                    setMessage("仍無法確認雲端狀態，請稍後重新確認。");
                    return;
                  }
                  if (snapshot.data.payments.some((p) => p.id === selected.id && !!p.voided_at)) {
                    onSaved();
                  } else {
                    setPending(false);
                    setSelected(null);
                    setMessage("已重新讀取雲端資料，請確認後再操作。");
                  }
                } finally {
                  setChecking(false);
                }
              }}
            >
              重新確認
            </Button>
          ) : (
            <Button type="submit" variant="danger" busy={busy} disabled={!current || !!current.reason || checking}>
              確認作廢
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
function lessonInvoiceOptions(data: DataSet, lessonId: string) {
  const ids = new Set(
    data.receivables.filter((r) => r.lesson_id === lessonId).map((r) => r.id),
  );
  const belongs = (item: DataSet["invoice_items"][number]) =>
    item.lesson_id === lessonId || ids.has(item.receivable_id);
  return data.invoices
    .filter((invoice) => !invoice.voided_at &&
      data.invoice_items.some((item) => item.invoice_id === invoice.id && belongs(item)))
    .map((invoice) => ({
      invoice,
      shared: data.invoice_items.some(
        (item) => item.invoice_id === invoice.id && !belongs(item),
      ),
    }));
}
function LessonVoidInvoice({
  lesson, onClose, onSaved,
}: {
  lesson: Lesson;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data, busy, run, refresh } = useApp();
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const lock = useRef(false);
  const options = lessonInvoiceOptions(data, lesson.id);
  const current = options.find((x) => x.invoice.id === selected?.id);
  return (
    <Modal title="作廢帳單" onClose={onClose}>
      <p className="notice-muted">
        作廢帳單只會讓原帳單失效，不會退款或作廢收款。原始帳單仍保留供查詢。
        若已將帳單傳給付款人，請通知對方不要再使用。
      </p>
      <div className="form-section">
        {options.map(({ invoice, shared }) => (
          <div key={invoice.id} className="form-section">
            <label className="checkbox-label">
              <input type="radio" name="lesson-void-invoice"
                checked={selected?.id === invoice.id}
                disabled={shared || busy || pending || checking}
                onChange={() => { setSelected(invoice); setMessage(""); }}
              />
              {invoice.title} · {invoice.number} · {money(invoice.total)}
            </label>
            {shared && <p className="notice-muted">此帳單包含其他課程，請至收款與帳單的歷史帳單確認整張帳單，再作廢並重開其餘課程。</p>}
          </div>
        ))}
        {!options.length && !pending && <p>此課程沒有有效帳單。</p>}
      </div>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (!selected || !current || current.shared || busy || pending || checking || lock.current) return;
        const id = selected.id;
        const reason = String(new FormData(e.currentTarget).get("reason") ?? "").trim();
        if (!reason) return;
        lock.current = true;
        setMessage("");
        try {
          const ok = await run(async () => {
            const snapshot = await refresh();
            if (!snapshot) throw new Error("無法確認最新帳單，請重新連線。");
            const latest = lessonInvoiceOptions(snapshot.data, lesson.id).find((x) => x.invoice.id === id);
            if (!latest || latest.shared || latest.invoice.total !== selected.total)
              throw new Error("帳單資料已變更，請重新確認。");
            return rpc("void_record", { p_table: "invoices", p_id: id, p_reason: reason });
          }, "帳單已作廢", {
            verify: (snapshot) => snapshot.data.invoices.some((i) => i.id === id && !!i.voided_at),
            onError: (error, needsConfirmation) => { setMessage(error); setPending(needsConfirmation); },
          });
          if (ok) onSaved();
        } finally { lock.current = false; }
      }}>
        <Field label="作廢原因 *">
          <textarea name="reason" defaultValue="取消課程／帳單不再使用" required maxLength={1000} disabled={busy || pending || checking} />
        </Field>
        <label className="checkbox-label" style={{ marginTop: 12 }}>
          <input type="checkbox" required disabled={busy || pending || checking} />
          確認此帳單不再有效。
        </label>
        {message && <p role="status" className="notice-error">{message}</p>}
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy || checking}>返回課程</Button>
          {pending ? (
            <Button type="button" busy={checking} onClick={async () => {
              if (!selected || lock.current) return;
              lock.current = true;
              setChecking(true);
              try {
                const snapshot = await refresh();
                if (!snapshot) { setMessage("仍無法確認雲端狀態，請重新確認。"); return; }
                if (snapshot.data.invoices.some((i) => i.id === selected.id && !!i.voided_at)) onSaved();
                else { setPending(false); setSelected(null); setMessage("已重新讀取最新帳單，請確認後再操作。"); }
              } finally { setChecking(false); lock.current = false; }
            }}>重新確認</Button>
          ) : (
            <Button type="submit" variant="danger" busy={busy} disabled={!current || current.shared || checking}>確認作廢帳單</Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
export function LessonDetail({
  lesson: incoming,
  onClose,
}: {
  lesson: Lesson;
  onClose: () => void;
}) {
  const { data, busy, run, refresh } = useApp(),
    [mode, setMode] = useState("detail");
  const [feedback, setFeedback] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const confirmationLock = useRef(false);
  const now = useClock();
  const lesson = data.lessons.find((l) => l.id === incoming.id) ?? incoming;
  const attendees = data.lesson_attendees.filter(
      (a) => a.lesson_id === lesson.id && !a.archived,
    ),
    paid = lessonPaid(data, lesson);
  const hasRelatedPayments = lessonPaymentOptions(data, lesson.id).length > 0;
  const relatedInvoices = lessonInvoiceOptions(data, lesson.id);
  const availableCredit = lesson.payer_id
    ? sum(
        data.payments
          .filter((p) => p.payer_id === lesson.payer_id)
          .map((p) => paymentCredit(data, p.id)),
      )
    : 0;
  const status = async (next: string) => {
    if (busy || checking || pending) return;
    if (next === "cancelled" && paid > (lesson.waived ? 0 : lesson.cancellation_fee)) {
      setFeedback({ error: true, message: "此課程仍有超過取消費的已收款。若為誤登記，請作廢收款；若實際退錢，請登記退款。" });
      if (hasRelatedPayments) setMode("void-payment");
      return;
    }
    if (next === "cancelled" && relatedInvoices.length) {
      setMode("void-invoice");
      return;
    }
    if (next === "completed" && Date.parse(lesson.ends_at) > Date.now()) {
      setFeedback({
        error: true,
        message: `這堂課預定於 ${dateLabel(lesson.ends_at)} ${timeLabel(lesson.ends_at)} 結束，目前尚未結束。若已上完，請先用「編輯／改期」修正實際日期與時間。`,
      });
      return;
    }
    if (
      next === "cancelled" &&
      !window.confirm(
        "確定取消這堂課？課程將從行事曆移除，歷史紀錄仍可查閱，並依已設定的取消費計算應收款。",
      )
    )
      return;
    setFeedback({ message: "正在儲存並確認雲端結果…" });
    setSaving(next);
    const saved = await run(
      () =>
        rpc("save_lesson", {
          p_id: lesson.id,
          p_data: { ...lesson, status: next },
          p_attendees: attendees.map((a) => ({
            student_id: a.student_id,
            attendance: a.attendance,
            billable: a.billable,
          })),
          p_version: lesson.version,
          p_allow_conflicts: true,
        }),
      next === "completed" ? "已標記完成，應收與成本已更新" : "課程已取消",
      {
        verify: (snapshot) =>
          snapshot.data.lessons.some(
            (l) => l.id === lesson.id && l.status === next,
          ),
        onError: (message, needsConfirmation) => {
          setFeedback({ message, error: true });
          if (needsConfirmation) setPending(next);
        },
      },
    );
    setSaving(null);
    if (saved)
      setFeedback({
        message:
          next === "completed"
            ? "已確認雲端儲存：課程已完成，應收資料已更新。"
            : "已確認雲端儲存：課程已取消，並從行事曆移除。",
      });
  };
  const confirmResult = async () => {
    if (confirmationLock.current || !pending) return;
    confirmationLock.current = true;
    setChecking(true);
    try {
      const snapshot = await refresh();
      if (!snapshot) {
        setFeedback({
          error: true,
          message:
            "目前無法確認雲端結果。請檢查網路後再按「重新確認」，不會重複送出變更。",
        });
        return;
      }
      const current = snapshot.data.lessons.find((l) => l.id === lesson.id);
      setFeedback(
        current?.status === pending
          ? { message: `已確認雲端儲存：課程${statusLabels[pending]}。` }
          : {
              error: true,
              message: `雲端目前為「${current ? statusLabels[current.status] : "找不到課程"}」，已載入最新資料，請確認後再操作。`,
            },
      );
      setPending(null);
    } finally {
      setChecking(false);
      confirmationLock.current = false;
    }
  };
  if (mode === "edit")
    return <LessonForm lesson={lesson} onClose={() => setMode("detail")} />;
  if (mode === "payment")
    return (
      <PaymentForm lessonId={lesson.id} onClose={() => setMode("detail")} />
    );
  if (mode === "void-payment")
    return (
      <LessonVoidPayment
        lesson={lesson}
        onClose={() => setMode("detail")}
        onSaved={() => {
          setFeedback({ message: "收款已作廢，可再按取消課程。" });
          setMode("detail");
        }}
      />
    );
  if (mode === "void-invoice")
    return (
      <LessonVoidInvoice
        lesson={lesson}
        onClose={() => setMode("detail")}
        onSaved={() => {
          setFeedback({ message: "帳單已作廢，請再按取消課程。若仍有其他有效帳單，請先處理。" });
          setMode("detail");
        }}
      />
    );
  if (mode === "invoice")
    return (
      <InvoiceBuilder lessonId={lesson.id} onClose={() => setMode("detail")} />
    );
  const logs = data.lesson_change_logs
    .filter((l) => l.lesson_id === lesson.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <Modal
      title={lesson.name}
      wide
      onClose={onClose}
      footer={
        <>
          <div
            className={`lesson-feedback ${feedback?.error ? "notice-error" : ""}`}
            role="status"
            aria-live="polite"
          >
            {feedback?.message ??
              (lesson.status === "scheduled" && Date.parse(lesson.ends_at) > now
                ? `預定 ${dateLabel(lesson.ends_at)} ${timeLabel(lesson.ends_at)} 結束；結束後可標記完成。`
                : "操作後會重新讀取雲端，確認儲存結果。")}
          </div>
          <div className="lesson-actions">
            <Button
              variant="secondary"
              disabled={busy || checking || !!pending}
              onClick={() => setMode("edit")}
            >
              <Pencil size={15} />
              編輯／改期
            </Button>
            {pending ? (
              <Button
                variant="secondary"
                busy={checking}
                disabled={busy}
                onClick={confirmResult}
              >
                <RefreshCw size={15} />
                重新確認
              </Button>
            ) : (
              <Button
                variant="secondary"
                busy={busy && saving === "completed"}
                disabled={busy || checking || lesson.status !== "scheduled"}
                onClick={() => status("completed")}
              >
                <CheckCircle2 size={15} />
                {lesson.status === "completed" ? "已完成" : "標記完成"}
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={busy || checking || !!pending}
              onClick={() => setMode("payment")}
            >
              <Wallet size={15} />
              登記收款
            </Button>
            <Button
              variant="secondary"
              disabled={busy || checking || !!pending || !lesson.payer_id}
              onClick={() => setMode("invoice")}
            >
              <FileImage size={15} />
              產生帳單
            </Button>
            {relatedInvoices.length > 0 && (
              <Button variant="danger" disabled={busy || checking || !!pending}
                onClick={() => setMode("void-invoice")}>
                <FileImage size={15} />
                作廢帳單
              </Button>
            )}
            {hasRelatedPayments && (
              <Button
                variant="danger"
                disabled={busy || checking || !!pending}
                onClick={() => setMode("void-payment")}
              >
                <Receipt size={15} />
                作廢收款
              </Button>
            )}
            <Button
              variant="danger"
              busy={busy && saving === "cancelled"}
              disabled={
                busy || checking || !!pending || lesson.status === "cancelled"
              }
              onClick={() => status("cancelled")}
            >
              <Ban size={15} />
              {lesson.status === "cancelled" ? "已取消" : "取消課程"}
            </Button>
            <Button
              variant="ghost"
              disabled={busy || checking}
              onClick={onClose}
            >
              關閉視窗
            </Button>
          </div>
        </>
      }
    >
      <div className="actions" style={{ marginBottom: 22 }}>
        <Badge
          tone={
            lesson.status === "completed"
              ? "green"
              : lesson.status === "cancelled"
                ? "gray"
                : "blue"
          }
        >
          {statusLabels[lesson.status]}
        </Badge>
        <Badge
          tone={
            lesson.waived
              ? "gray"
              : paid >= lesson.teacher_due
                ? "green"
                : paid > 0
                  ? "orange"
                  : "blue"
          }
        >
          {lesson.waived
            ? "免收"
            : paid >= lesson.teacher_due
              ? "已收款"
              : "未收款"}
        </Badge>
      </div>
      {relatedInvoices.length > 0 && (
        <p className="info-box">此課程有 {relatedInvoices.length} 張有效帳單。取消課程前可直接在此作廢帳單，不影響收款紀錄。</p>
      )}
      {!lesson.payer_id && (
        <p className="info-box">
          尚未指定付款人。點「登記收款」即可選擇或新增付款人；課程開始前也能預收。
        </p>
      )}
      {availableCredit > 0 && paid < lesson.teacher_due && (
        <p className="info-box">
          此付款人尚有 {money(availableCredit)}{" "}
          預收款未分配。點「登記收款」，在「款項來源」選擇既有預收款，即可分配到這堂課並更新已收金額。
        </p>
      )}
      <div className="detail-grid">
        {[
          ["上課日期", dateLabel(lesson.starts_at)],
          [
            "上課時間",
            `${timeLabel(lesson.starts_at)}–${timeLabel(lesson.ends_at)}`,
          ],
          [
            "授課場地",
            data.venues.find((v) => v.id === lesson.venue_id)?.name ?? "未指定",
          ],
          [
            "付款對象",
            data.payers.find((p) => p.id === lesson.payer_id)?.name ?? "未指定",
          ],
          [
            "結算方式",
            lesson.settlement_type
              ? settlementLabels[lesson.settlement_type]
              : "原有課程",
          ],
          [
            "收款期限",
            dueDate(
              lesson,
              data.receivables.find((r) => r.lesson_id === lesson.id),
            ),
          ],
          [
            "計費方式",
            `${billingLabels[lesson.billing]} · ${money(lesson.unit_price)}`,
          ],
          [
            "課程種類",
            lesson.course_kind
              ? courseKindLabels[lesson.course_kind]
              : lesson.category || "未分類",
          ],
          [
            "課程類型",
            data.class_types.find((t) => t.id === lesson.class_type_id)?.name ??
              "原課程類型",
          ],
        ].map(([label, value]) => (
          <div className="detail-item" key={label}>
            <small>{label}</small>
            <span>{value}</span>
          </div>
        ))}
      </div>
      <div className="detail-summary">
        <div>
          <small>課程金額</small>
          <strong>{money(lesson.teacher_due)}</strong>
        </div>
        <div>
          <small>已收款</small>
          <strong>{money(paid)}</strong>
        </div>
        <div>
          <small>未收款</small>
          <strong style={{ color: "#c9954b" }}>
            {money(Math.max(0, lesson.teacher_due - paid))}
          </strong>
        </div>
      </div>
      {attendees.length > 0 && (
        <details className="advanced-section">
          <summary>原學生名單與出席</summary>
          <div className="attendees">
            {attendees.map((a) => (
              <div className="attendee" key={a.id}>
                <span>
                  {data.students.find((s) => s.id === a.student_id)?.name ??
                    "學生"}
                </span>
                <span style={{ marginLeft: "auto" }}>
                  <Badge
                    tone={
                      a.attendance === "present"
                        ? "green"
                        : a.attendance === "absent"
                          ? "gray"
                          : "blue"
                    }
                  >
                    {
                      { pending: "待點名", present: "出席", absent: "缺席" }[
                        a.attendance
                      ]
                    }
                  </Badge>
                </span>
                <small className="muted">
                  {a.billable ? "計費" : "不計費"}
                </small>
              </div>
            ))}
            {!attendees.length && (
              <p className="notice-muted">此課程未建立個別學生名單。</p>
            )}
          </div>
        </details>
      )}
      {lesson.notes && (
        <section className="form-section">
          <h3>課程備註</h3>
          <p className="notice-muted" style={{ whiteSpace: "pre-wrap" }}>
            {lesson.notes || "尚無備註"}
          </p>
        </section>
      )}
      <details className="advanced-section">
        <summary>歷史異動與原有設定</summary>
        <section>
          <h3 style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <History size={17} />
            歷史異動
          </h3>
          <div className="history-list">
            {logs.map((l) => (
              <div key={l.id} className="history-item">
                <span>
                  {l.entity === "lesson_attendees" ? "出席紀錄" : "課程資料"} ·{" "}
                  {l.action === "INSERT" ? "建立" : "更新"}
                </span>
                <small>
                  {new Date(l.created_at).toLocaleString("zh-TW", {
                    timeZone: "Asia/Taipei",
                  })}
                </small>
                <details>
                  <summary>查看異動內容</summary>
                  <pre
                    style={{
                      fontSize: 10,
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {JSON.stringify(
                      { 變更前: l.before_data, 變更後: l.after_data },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              </div>
            ))}
          </div>
        </section>
        <p>
          合作單位：
          {data.organizations.find((o) => o.id === lesson.organization_id)
            ?.name ?? "無"}{" "}
          · 原授課對象：{lesson.temporary_client || "無"}
        </p>
        <p>
          課程成本：{money(lesson.cash_cost)} ·{" "}
          {lesson.collection === "agency" ? "工作室代收" : "自行收款"}
        </p>
      </details>
      {lesson.recurrence_id && (
        <p className="notice-muted">
          <CalendarDays size={13} style={{ display: "inline" }} />{" "}
          此課程屬於每週重複系列，可在編輯時選擇套用未來課程。
        </p>
      )}
    </Modal>
  );
}
