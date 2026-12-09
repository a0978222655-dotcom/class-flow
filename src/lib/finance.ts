import type { DataSet, Lesson } from "./types";
import { localDate, minutes } from "./dates";
import { sum } from "./money";
export function allocated(
  d: DataSet,
  receivableId: string,
  asOf = "9999-12-31",
): number {
  return sum(
    d.payment_allocations
      .filter((a) => a.receivable_id === receivableId)
      .map((a) => {
        const p = d.payments.find((p) => p.id === a.payment_id);
        if (
          !p ||
          (p.voided_at && localDate(p.voided_at) <= asOf) ||
          p.paid_on > asOf ||
          (a.allocated_on ?? p.paid_on) > asOf
        )
          return 0;
        return (
          a.amount -
          sum(
            d.refunds
              .filter((r) => r.allocation_id === a.id && r.refunded_on <= asOf)
              .map((r) => r.amount),
          )
        );
      }),
  );
}
export function lessonPaid(d: DataSet, lesson: Lesson) {
  const r = d.receivables.find((r) => r.lesson_id === lesson.id);
  return r ? allocated(d, r.id) : 0;
}
export function paymentBalance(d: DataSet, paymentId: string) {
  const p = d.payments.find((p) => p.id === paymentId);
  if (!p || p.voided_at) return 0;
  return (
    p.amount -
    sum(d.refunds.filter((r) => r.payment_id === p.id).map((r) => r.amount))
  );
}
export function paymentCredit(d: DataSet, paymentId: string) {
  const payment = d.payments.find((p) => p.id === paymentId);
  if (!payment || payment.voided_at) return 0;
  return (
    paymentBalance(d, paymentId) -
    sum(
      d.payment_allocations
        .filter((a) => a.payment_id === paymentId)
        .map(
          (a) =>
            a.amount -
            sum(
              d.refunds
                .filter((r) => r.allocation_id === a.id)
                .map((r) => r.amount),
            ),
        ),
    )
  );
}
export function report(d: DataSet, from: string, to: string, venueId = "") {
  const inside = (date: string) => date >= from && date <= to;
  const lessons = d.lessons.filter((l) => !venueId || l.venue_id === venueId);
  const lessonIds = new Set(lessons.map((l) => l.id));
  const receivables = d.receivables.filter((r) => lessonIds.has(r.lesson_id));
  const recognized = receivables.filter(
    (r) => r.recognized_on && inside(r.recognized_on),
  );
  const earned = sum(recognized.map((r) => r.amount));
  // Global cash uses payments once. A venue view uses allocated cash for its lessons.
  const receipts = venueId
    ? sum(
        d.payment_allocations
          .filter((a) => receivables.some((r) => r.id === a.receivable_id))
          .map((a) => {
            const p = d.payments.find((p) => p.id === a.payment_id);
            return p && !p.voided_at && inside(p.paid_on) ? a.amount : 0;
          }),
      ) -
      sum(
        d.refunds
          .filter(
            (r) =>
              inside(r.refunded_on) &&
              r.allocation_id &&
              d.payment_allocations.some(
                (a) =>
                  a.id === r.allocation_id &&
                  receivables.some((x) => x.id === a.receivable_id),
              ) &&
              d.payments.some((p) => p.id === r.payment_id && !p.voided_at),
          )
          .map((r) => r.amount),
      )
    : sum(
        d.payments
          .filter((p) => !p.voided_at && inside(p.paid_on))
          .map((p) => p.amount),
      ) -
      sum(
        d.refunds
          .filter(
            (r) =>
              inside(r.refunded_on) &&
              d.payments.some((p) => p.id === r.payment_id && !p.voided_at),
          )
          .map((r) => r.amount),
      );
  const costs = sum(
    d.expenses
      .filter(
        (e) =>
          !e.voided_at &&
          inside(e.incurred_on) &&
          (!venueId || e.venue_id === venueId),
      )
      .map((e) => e.amount),
  );
  const outstanding = sum(
    receivables
      .filter((r) => r.recognized_on && r.recognized_on <= to)
      .map((r) => Math.max(0, r.amount - allocated(d, r.id, to))),
  );
  const advances =
    sum(
      receivables
        .filter((r) => !r.recognized_on || r.recognized_on > to)
        .map((r) => allocated(d, r.id, to)),
    ) +
    (venueId
      ? 0
      : sum(
          d.payments
            .filter((p) => !p.voided_at && p.paid_on <= to)
            .map((p) => {
              const refunds = sum(
                d.refunds
                  .filter((r) => r.payment_id === p.id && r.refunded_on <= to)
                  .map((r) => r.amount),
              );
              const used = sum(
                d.payment_allocations
                  .filter(
                    (a) =>
                      a.payment_id === p.id &&
                      (a.allocated_on ?? p.paid_on) <= to,
                  )
                  .map(
                    (a) =>
                      a.amount -
                      sum(
                        d.refunds
                          .filter(
                            (r) =>
                              r.allocation_id === a.id && r.refunded_on <= to,
                          )
                          .map((r) => r.amount),
                      ),
                  ),
              );
              return p.amount - refunds - used;
            }),
        ));
  const completed = lessons.filter(
    (l) =>
      l.status === "completed" &&
      l.completed_at &&
      inside(localDate(l.completed_at)),
  );
  const duration = completed.reduce(
    (a, l) => a + minutes(l.starts_at, l.ends_at),
    0,
  );
  return {
    earned,
    receipts,
    costs,
    outstanding,
    advances,
    net: receipts - costs,
    count: completed.length,
    hours: duration / 60,
    average: completed.length ? Math.round(earned / completed.length) : 0,
    hourly: duration ? Math.round((earned * 60) / duration) : 0,
  };
}
export function csv(headers: string[], rows: (string | number | null)[][]) {
  const escape = (v: string | number | null) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return (
    "\uFEFF" +
    [headers, ...rows].map((row) => row.map(escape).join(",")).join("\r\n")
  );
}
export function download(name: string, data: Blob) {
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
