"use client";
import { useState } from "react";
import { localDate, dateLabel } from "@/lib/dates";
import { money, sum } from "@/lib/money";
import { allocated } from "@/lib/finance";
import { monthlyGroups } from "@/lib/settlement";
import { useApp } from "./provider";
import { Modal, Button } from "./ui";
import { PaymentForm } from "./payment-form";
import { InvoiceBuilder, InvoiceDetailContent } from "./invoices";
export type MonthlyGroup = ReturnType<typeof monthlyGroups>[number];
export function MonthlyCollection({
  group,
  onClose,
}: {
  group: MonthlyGroup;
  onClose: () => void;
}) {
  const { data } = useApp();
  const [mode, setMode] = useState("detail");
  const rows = data.receivables.filter(
    (r) =>
      r.payer_id === group.payerId &&
      data.lessons.some(
        (l) =>
          l.id === r.lesson_id &&
          l.settlement_type === "monthly" &&
          localDate(l.starts_at).slice(0, 7) === group.month &&
          !l.waived &&
          l.status !== "rescheduled",
      ),
  );
  const unpaid = rows.filter((r) => r.amount > allocated(data, r.id)),
    remaining = sum(unpaid.map((r) => r.amount - allocated(data, r.id))),
    payer = data.payers.find((p) => p.id === group.payerId)?.name ?? "付款人";
  const invoice = data.invoices.find(
    (i) =>
      !i.voided_at &&
      data.invoice_items.some(
        (item) =>
          item.invoice_id === i.id &&
          rows.some((r) => r.id === item.receivable_id),
      ),
  );
  if (mode === "payment")
    return (
      <PaymentForm
        receivableIds={unpaid.map((r) => r.id)}
        payerId={group.payerId}
        title={`${group.month} 月結收款`}
        onClose={onClose}
      />
    );
  if (mode === "invoice")
    return invoice ? (
      <Modal title={invoice.title} wide onClose={onClose}>
        <InvoiceDetailContent invoice={invoice} />
      </Modal>
    ) : (
      <InvoiceBuilder
        payerId={group.payerId}
        receivableIds={rows
          .filter(
            (r) =>
              !data.invoice_items.some(
                (it) =>
                  it.receivable_id === r.id &&
                  data.invoices.some(
                    (i) => i.id === it.invoice_id && !i.voided_at,
                  ),
              ),
          )
          .map((r) => r.id)}
        dueOn={group.due}
        initialTitle={`${payer}｜${group.month} 月結帳單`}
        onClose={onClose}
      />
    );
  return (
    <Modal
      title={`${payer}｜${group.month} 月結`}
      wide
      onClose={onClose}
      footer={
        <>
          <div className="lesson-feedback">
            共 {rows.length} 堂 · 收款期限 {group.due} · 未收款{" "}
            {money(remaining)}
          </div>
          <div className="actions">
            <Button
              disabled={remaining <= 0}
              onClick={() => setMode("payment")}
            >
              登記整月收款
            </Button>
            <Button variant="secondary" onClick={() => setMode("invoice")}>
              {invoice ? "查看月結帳單" : "建立月結帳單"}
            </Button>
          </div>
        </>
      }
    >
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>日期</th>
              <th>課程</th>
              <th className="right">金額</th>
              <th className="right">未收款</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const l = data.lessons.find((l) => l.id === r.lesson_id)!;
              return (
                <tr key={r.id}>
                  <td>{dateLabel(l.starts_at)}</td>
                  <td>{l.name}</td>
                  <td className="amount">{money(r.amount)}</td>
                  <td className="amount">
                    {money(Math.max(0, r.amount - allocated(data, r.id)))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
