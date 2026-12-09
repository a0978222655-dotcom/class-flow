import type {
  DataSet,
  Lesson,
  Receivable,
  Settlement,
  SettlementDefaults,
} from "./types";
import { allocated, paymentBalance } from "./finance";
import { localDate, today } from "./dates";
import { sum } from "./money";

export const settlementLabels: Record<Settlement, string> = {
  prepaid: "預付款",
  daily: "日結／單堂",
  monthly: "月結",
};
export const courseKindLabels = { mat: "墊上", equipment: "器械" };
export const defaultClassTypes = [
  { id: "__group", name: "團體課程", legacy_kind: "group" },
  { id: "__individual", name: "一對一", legacy_kind: "individual" },
  { id: "__pair", name: "一對二", legacy_kind: "group" },
  { id: "__community", name: "社區課程", legacy_kind: "group" },
  { id: "__trial", name: "體驗課程", legacy_kind: "group" },
  { id: "__private", name: "私人課程", legacy_kind: "individual" },
];
export const defaultExpenseCategories = [
  "交通費",
  "場地租借",
  "教學器材",
  "消耗用品",
  "停車費",
  "其他",
];
export function addDateDays(value: string, days: number) {
  if (!value) return "";
  const d = new Date(value + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function calculateDue(
  day: string,
  type: Settlement,
  defaults: SettlementDefaults = {},
) {
  if (type !== "monthly")
    return addDateDays(
      day,
      (type === "prepaid" ? -1 : 1) * (defaults.due_days ?? 0),
    );
  const d = new Date(day + "T12:00:00Z");
  const first = new Date(
    Date.UTC(
      d.getUTCFullYear(),
      d.getUTCMonth() + (defaults.monthly_months ?? 1),
      1,
      12,
    ),
  );
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0, 12),
  ).getUTCDate();
  first.setUTCDate(Math.min(defaults.monthly_day ?? 5, last));
  return first.toISOString().slice(0, 10);
}
export function dueDate(l: Lesson, r?: Receivable) {
  return l.due_date ?? r?.recognized_on ?? localDate(l.starts_at);
}
export function paymentState(d: DataSet, l: Lesson) {
  if (l.waived) return "waived";
  const r = d.receivables.find((r) => r.lesson_id === l.id);
  return r && allocated(d, r.id) >= r.amount ? "paid" : "unpaid";
}
export function validReceivables(d: DataSet) {
  return d.receivables.filter(
    (r) =>
      r.amount > 0 &&
      d.lessons.some(
        (l) => l.id === r.lesson_id && !l.waived && l.status !== "rescheduled",
      ),
  );
}
export function dueRows(d: DataSet, asOf = today()) {
  return validReceivables(d).flatMap((r) => {
    const lesson = d.lessons.find((l) => l.id === r.lesson_id)!;
    const remaining = Math.max(0, r.amount - allocated(d, r.id, asOf));
    return remaining
      ? [
          {
            lesson,
            receivable: r,
            remaining,
            due: dueDate(lesson, r),
            reminder:
              lesson.reminder_date ?? addDateDays(dueDate(lesson, r), -3),
          },
        ]
      : [];
  });
}
export function cashReport(d: DataSet, from: string, to: string, venue = "") {
  const active = (p: DataSet["payments"][number]) =>
    !p.voided_at || localDate(p.voided_at) > to;
  const inside = (day: string) => day >= from && day <= to;
  const venueReceivables = new Set(
    d.receivables
      .filter((r) =>
        d.lessons.some((l) => l.id === r.lesson_id && l.venue_id === venue),
      )
      .map((r) => r.id),
  );
  const receipts = !venue
    ? sum(
        d.payments
          .filter((p) => active(p) && inside(p.paid_on))
          .map((p) => p.amount),
      ) -
      sum(
        d.refunds
          .filter(
            (f) =>
              inside(f.refunded_on) &&
              d.payments.some((p) => p.id === f.payment_id && active(p)),
          )
          .map((f) => f.amount),
      )
    : sum(
        d.payment_allocations
          .filter(
            (a) =>
              venueReceivables.has(a.receivable_id) &&
              d.payments.some(
                (p) =>
                  p.id === a.payment_id &&
                  active(p) &&
                  inside(p.paid_on) &&
                  (a.allocated_on ?? p.paid_on) <= to,
              ),
          )
          .map((a) => a.amount),
      ) -
      sum(
        d.refunds
          .filter(
            (f) =>
              inside(f.refunded_on) &&
              d.payment_allocations.some(
                (a) =>
                  a.id === f.allocation_id &&
                  venueReceivables.has(a.receivable_id),
              ) &&
              d.payments.some((p) => p.id === f.payment_id && active(p)),
          )
          .map((f) => f.amount),
      );
  const outstanding = sum(
    dueRows(d, to)
      .filter((x) => inside(x.due) && (!venue || x.lesson.venue_id === venue))
      .map((x) => x.remaining),
  );
  const costs = sum(
    d.expenses
      .filter(
        (e) =>
          inside(e.incurred_on) &&
          (!e.voided_at || localDate(e.voided_at) > to) &&
          (!venue || e.venue_id === venue),
      )
      .map((e) => e.amount),
  );
  return { receipts, outstanding, costs, net: receipts - costs };
}
export function collectionSummary(d: DataSet) {
  const paid = sum(d.payments.map((p) => paymentBalance(d, p.id)));
  const unpaid = sum(dueRows(d).map((x) => x.remaining));
  return { total: paid + unpaid, paid, unpaid };
}
export function cashDistribution(
  d: DataSet,
  from: string,
  to: string,
  by: "venue" | "payer" | "kind",
  venue = "",
) {
  const values = new Map<string, number>(),
    add = (key: string, value: number) =>
      values.set(key, (values.get(key) ?? 0) + value);
  const active = (p: DataSet["payments"][number]) =>
    !p.voided_at || localDate(p.voided_at) > to;
  const inside = (day: string) => day >= from && day <= to;
  if (by === "payer" && !venue) {
    for (const p of d.payments.filter((p) => active(p) && inside(p.paid_on)))
      add(
        d.payers.find((x) => x.id === p.payer_id)?.name ?? "未指定付款人",
        p.amount,
      );
    for (const f of d.refunds.filter((f) => inside(f.refunded_on))) {
      const p = d.payments.find((p) => p.id === f.payment_id && active(p));
      if (p)
        add(
          d.payers.find((x) => x.id === p.payer_id)?.name ?? "未指定付款人",
          -f.amount,
        );
    }
  } else {
    for (const a of d.payment_allocations) {
      const r = d.receivables.find((r) => r.id === a.receivable_id),
        l = d.lessons.find((l) => l.id === r?.lesson_id),
        p = d.payments.find((p) => p.id === a.payment_id);
      if (
        !l ||
        !p ||
        !active(p) ||
        (venue && l.venue_id !== venue) ||
        (a.allocated_on ?? p.paid_on) > to
      )
        continue;
      const key =
        by === "venue"
          ? (d.venues.find((v) => v.id === l.venue_id)?.name ?? "未指定場地")
          : by === "payer"
            ? (d.payers.find((x) => x.id === p.payer_id)?.name ??
              "未指定付款人")
            : l.course_kind
              ? courseKindLabels[l.course_kind]
              : "舊課程分類";
      if (inside(p.paid_on)) add(key, a.amount);
      for (const f of d.refunds.filter(
        (f) => f.allocation_id === a.id && inside(f.refunded_on),
      ))
        add(key, -f.amount);
    }
    const difference =
      cashReport(d, from, to, venue).receipts - sum([...values.values()]);
    if (difference) add("未分配／未指定", difference);
  }
  return [...values]
    .map(([name, value]) => ({ name, value }))
    .filter((x) => x.value !== 0);
}
export function monthlyGroups(d: DataSet) {
  const groups = new Map<
    string,
    {
      id: string;
      payerId: string;
      month: string;
      due: string;
      reminder: string;
      rows: ReturnType<typeof dueRows>;
      remaining: number;
    }
  >();
  for (const row of dueRows(d)) {
    if (row.lesson.settlement_type !== "monthly" || !row.receivable.payer_id)
      continue;
    const month = localDate(row.lesson.starts_at).slice(0, 7),
      id = `${row.receivable.payer_id}:${month}`;
    let group = groups.get(id);
    if (!group) {
      group = {
        id,
        payerId: row.receivable.payer_id,
        month,
        due: row.due,
        reminder: row.reminder,
        rows: [],
        remaining: 0,
      };
      groups.set(id, group);
    }
    group.rows.push(row);
    group.remaining += row.remaining;
    if (row.due < group.due) group.due = row.due;
    if (row.reminder < group.reminder) group.reminder = row.reminder;
  }
  return [...groups.values()].sort((a, b) => a.due.localeCompare(b.due));
}
