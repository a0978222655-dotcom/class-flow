"use client";
import { useRef, useState } from "react";
import type { Payment } from "@/lib/types";
import { allocated, paymentCredit } from "@/lib/finance";
import { cents, decimal, money, sum } from "@/lib/money";
import { dateLabel, today } from "@/lib/dates";
import { errorText } from "@/lib/supabase";
import { uploadImage } from "@/lib/storage";
import { useApp, rpc } from "./provider";
import { Button, Field, Modal, Badge } from "./ui";
export function PaymentForm({
  lessonId,
  creditPayment,
  onClose,
}: {
  lessonId?: string;
  creditPayment?: Payment;
  onClose: () => void;
}) {
  const { data, user, busy, run } = useApp(),
    id = useRef(crypto.randomUUID());
  const lesson = data.lessons.find((l) => l.id === lessonId),
    target = data.receivables.find((r) => r.lesson_id === lessonId);
  const [payer, setPayer] = useState(
      creditPayment?.payer_id ?? lesson?.payer_id ?? "",
    ),
    [amount, setAmount] = useState(
      target
        ? decimal(Math.max(0, target.amount - allocated(data, target.id)))
        : "",
    ),
    [allocations, setAllocations] = useState<Record<string, string>>(
      target
        ? {
            [target.id]: decimal(
              Math.max(0, target.amount - allocated(data, target.id)),
            ),
          }
        : {},
    ),
    [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null),
    uploaded = useRef<string | null>(null);
  const rs = data.receivables
    .filter((r) => r.payer_id === payer && r.amount > allocated(data, r.id))
    .sort((a, b) => {
      const la = data.lessons.find((l) => l.id === a.lesson_id)!,
        lb = data.lessons.find((l) => l.id === b.lesson_id)!;
      return la.starts_at.localeCompare(lb.starts_at);
    });
  let selected = 0;
  try {
    selected = sum(Object.values(allocations).filter(Boolean).map(cents));
  } catch {
    /* Validate on submit. */
  }
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    try {
      if (!payer) throw new Error("請選擇付款人");
      const total = creditPayment
        ? paymentCredit(data, creditPayment.id)
        : cents(amount);
      if (total <= 0) throw new Error("收款金額必須大於零");
      const items = Object.entries(allocations)
        .filter(([, v]) => v && cents(v) > 0)
        .map(([receivable_id, v]) => ({ receivable_id, amount: cents(v) }));
      if (sum(items.map((a) => a.amount)) > total)
        throw new Error("分配金額超過收款金額");
      const ok = await run(
        async () => {
          if (creditPayment)
            return rpc("allocate_credit", {
              p_payment_id: creditPayment.id,
              p_allocations: items,
            });
          if (file && !uploaded.current)
            uploaded.current = await uploadImage(user!.id, "proof", file);
          return rpc("record_payment", {
            p_id: id.current,
            p_payer_id: payer,
            p_amount: total,
            p_paid_on: f.get("date"),
            p_method: f.get("method"),
            p_notes: f.get("notes"),
            p_proof_path: uploaded.current,
            p_allocations: items,
          });
        },
        creditPayment ? "預收款已分配，未增加一筆收入" : "收款已確認入帳",
      );
      if (ok) onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const autoAllocate = () => {
    let left: number;
    try {
      left = creditPayment
        ? paymentCredit(data, creditPayment.id)
        : cents(amount);
    } catch {
      return;
    }
    const next: Record<string, string> = {};
    for (const r of rs) {
      const take = Math.min(left, r.amount - allocated(data, r.id));
      if (take > 0) next[r.id] = decimal(take);
      left -= take;
    }
    setAllocations(next);
  };
  return (
    <Modal
      title={creditPayment ? "分配既有預收款" : "登記一筆收款"}
      wide
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="付款人 *">
            <select
              value={payer}
              disabled={!!creditPayment}
              onChange={(e) => {
                setPayer(e.target.value);
                setAllocations({});
              }}
              required
            >
              <option value="">請選擇付款人</option>
              {data.payers
                .filter((p) => !p.archived || p.id === payer)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field
            label={creditPayment ? "可分配預收款" : "實際收到金額（NT$）*"}
          >
            <input
              value={
                creditPayment
                  ? decimal(paymentCredit(data, creditPayment.id))
                  : amount
              }
              onChange={(e) => setAmount(e.target.value)}
              type="number"
              min="0.01"
              step="0.01"
              disabled={!!creditPayment}
              required
            />
          </Field>
          {!creditPayment && (
            <>
              <Field label="收款日期 *">
                <input
                  name="date"
                  type="date"
                  max={today()}
                  defaultValue={today()}
                  required
                />
              </Field>
              <Field label="收款方式">
                <select name="method">
                  <option value="transfer">銀行轉帳</option>
                  <option value="cash">現金</option>
                  <option value="other">其他</option>
                </select>
              </Field>
            </>
          )}
        </div>
        <section className="form-section">
          <div
            className="actions"
            style={{ justifyContent: "space-between", marginBottom: 12 }}
          >
            <h3 style={{ margin: 0 }}>分配至課程</h3>
            <Button variant="ghost" type="button" onClick={autoAllocate}>
              依課程順序自動分配
            </Button>
          </div>
          <p className="notice-muted">
            同一筆付款可分配到多堂課；未分配的差額保留為預收款。尚未完成的課程不會因此計入已完成課程收入。
          </p>
          <div className="invoice-select">
            {rs.map((r) => {
              const l = data.lessons.find((l) => l.id === r.lesson_id)!;
              const due = r.amount - allocated(data, r.id);
              return (
                <label key={r.id}>
                  <span>
                    {l.name}{" "}
                    <Badge tone={r.recognized_on ? "green" : "orange"}>
                      {r.recognized_on ? "已產生應收" : "未完成／預收"}
                    </Badge>
                    <small>
                      {dateLabel(l.starts_at)} · 尚欠 {money(due)}
                    </small>
                  </span>
                  <input
                    className="allocation-input"
                    aria-label={`${l.name}分配金額`}
                    type="number"
                    min="0"
                    max={decimal(due)}
                    step="0.01"
                    placeholder="0.00"
                    value={allocations[r.id] ?? ""}
                    onChange={(e) =>
                      setAllocations({ ...allocations, [r.id]: e.target.value })
                    }
                  />
                </label>
              );
            })}
            {!rs.length && (
              <p className="empty muted">
                {payer
                  ? "這位付款人目前沒有待收課程，可先登記為預收款。"
                  : "請先選擇付款人。"}
              </p>
            )}
          </div>
          <div className="price-preview">
            <div>
              <small>已分配</small>
              <strong>{money(selected)}</strong>
            </div>
            <div>
              <small>未分配預收款</small>
              <strong>
                {(() => {
                  try {
                    return money(
                      (creditPayment
                        ? paymentCredit(data, creditPayment.id)
                        : cents(amount || "0")) - selected,
                    );
                  } catch {
                    return "—";
                  }
                })()}
              </strong>
            </div>
          </div>
        </section>
        {!creditPayment && (
          <section className="form-section">
            <div className="form-grid">
              <Field label="備註">
                <textarea name="notes" maxLength={4000} />
              </Field>
              <Field
                label="轉帳證明（選填，5 MB 內）"
                hint="私人儲存。上傳證明本身不代表收到款項。"
              >
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    uploaded.current = null;
                  }}
                />
              </Field>
            </div>
            <label className="checkbox-label" style={{ marginTop: 15 }}>
              <input type="checkbox" required />
              我已確認款項實際入帳，並確認以上付款人及金額。
            </label>
          </section>
        )}
        {error && (
          <div className="error-box" role="alert" style={{ marginTop: 16 }}>
            {error}
          </div>
        )}
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy}>
            {creditPayment ? "確認分配" : "確認登記收款"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
