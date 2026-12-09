import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyData,
  type DataSet,
  type Lesson,
  type Receivable,
  type Payment,
  type Allocation,
} from "../src/lib/types";
import {
  cashReport,
  calculateDue,
  dueRows,
  collectionSummary,
} from "../src/lib/settlement";
import { paymentCredit } from "../src/lib/finance";
const fixture = () =>
  ({
    ...structuredClone(emptyData),
    lessons: [
      {
        id: "l",
        starts_at: "2026-01-20T01:00:00Z",
        ends_at: "2026-01-20T02:00:00Z",
        status: "scheduled",
        waived: false,
        teacher_due: 50000,
        due_date: "2026-01-15",
        reminder_date: "2026-01-12",
        settlement_type: "prepaid",
      } as Lesson,
    ],
    receivables: [
      {
        id: "r",
        lesson_id: "l",
        payer_id: "payer",
        amount: 50000,
        recognized_on: null,
      } as Receivable,
    ],
    payments: [
      {
        id: "p",
        payer_id: "payer",
        amount: 50000,
        paid_on: "2026-01-15",
        voided_at: null,
      } as Payment,
    ],
    payment_allocations: [
      {
        id: "a",
        payment_id: "p",
        receivable_id: "r",
        amount: 50000,
        allocated_on: "2026-01-15",
      } as Allocation,
    ],
  }) satisfies DataSet;
test("V2：尚未上課的預付款按實收日計入，完成不再增加，已收不催款", () => {
  const d = fixture();
  assert.deepEqual(cashReport(d, "2026-01-01", "2026-01-31"), {
    receipts: 50000,
    outstanding: 0,
    costs: 0,
    net: 50000,
  });
  assert.equal(dueRows(d, "2026-01-20").length, 0);
  d.lessons[0].status = "completed";
  assert.equal(cashReport(d, "2026-01-01", "2026-01-31").receipts, 50000);
});
test("V2：12月課程1月5日月結，依期限統計且不以目前已付狀態覆蓋歷史", () => {
  const d = fixture();
  d.lessons[0].starts_at = "2025-12-20T01:00:00Z";
  d.lessons[0].due_date = "2026-01-05";
  d.payments[0].paid_on = "2026-02-01";
  d.payment_allocations[0].allocated_on = "2026-02-01";
  assert.equal(cashReport(d, "2025-12-01", "2025-12-31").outstanding, 0);
  assert.equal(cashReport(d, "2026-01-01", "2026-01-31").outstanding, 50000);
  assert.equal(cashReport(d, "2026-02-01", "2026-02-28").receipts, 50000);
});
test("V2：作廢收款的保留分配不會變成負預收款；免收不列入未收款", () => {
  const d = fixture();
  d.payments[0].voided_at = "2026-02-10T00:00:00Z";
  assert.equal(paymentCredit(d, "p"), 0);
  assert.equal(cashReport(d, "2026-01-01", "2026-01-31").receipts, 50000);
  d.lessons[0].waived = true;
  assert.equal(collectionSummary(d).unpaid, 0);
});
test("V2：月底規則、跨年、提前及延後付款日", () => {
  assert.equal(
    calculateDue("2026-12-10", "monthly", {
      monthly_day: 5,
      monthly_months: 1,
    }),
    "2027-01-05",
  );
  assert.equal(
    calculateDue("2027-01-10", "monthly", { monthly_day: 30 }),
    "2027-02-28",
  );
  assert.equal(
    calculateDue("2028-01-10", "monthly", { monthly_day: 31 }),
    "2028-02-29",
  );
  assert.equal(
    calculateDue("2026-01-20", "prepaid", { due_days: 5 }),
    "2026-01-15",
  );
  assert.equal(
    calculateDue("2026-01-20", "daily", { due_days: 2 }),
    "2026-01-22",
  );
});
