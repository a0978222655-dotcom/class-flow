import { test } from "node:test";
import assert from "node:assert/strict";
import { cents, decimal, money, pricing, sum } from "../src/lib/money";
import { recurrenceDates, overlaps, localDate } from "../src/lib/dates";
import { csv, report } from "../src/lib/finance";
import {
  emptyData,
  type DataSet,
  type Lesson,
  type Payment,
  type Receivable,
  type Allocation,
  type Refund,
} from "../src/lib/types";
test("金額精確到分，拒絕浮點截斷、負數與科學記號", () => {
  assert.equal(cents("0.29"), 29);
  assert.equal(sum([cents("0.1"), cents("0.2")]), 30);
  for (const input of ["1.001", "-1", "1e3", "", "NaN"])
    assert.throws(() => cents(input));
});
test("金額以整元顯示，輸入及匯出仍保留真實分數", () => {
  assert.equal(money(123400), "$1,234");
  assert.equal(money(123450), "$1,235");
  assert.equal(decimal(80000), "800");
  assert.equal(decimal(80025), "800.25");
  assert.equal(cents(decimal(80025)), 80025);
});
test("工作室自行收款與代收不重複扣抽成", () => {
  const p = {
    billing: "session",
    unit_price: 200000,
    minutes: 60,
    headcount: 8,
    commission_bps: 2000,
    rent: 0,
    other_cost: 0,
    collection: "self",
  };
  assert.deepEqual(pricing(p), {
    gross: 200000,
    commission: 40000,
    teacher_due: 200000,
    cash_cost: 40000,
    net: 160000,
  });
  assert.deepEqual(pricing({ ...p, collection: "agency" }), {
    gross: 200000,
    commission: 40000,
    teacher_due: 160000,
    cash_cost: 0,
    net: 160000,
  });
});
test("團體人頭與單位鐘點費採不同基數", () => {
  const p = {
    billing: "person",
    unit_price: 30000,
    minutes: 120,
    headcount: 8,
    commission_bps: 0,
    rent: 0,
    other_cost: 0,
    collection: "self",
  };
  assert.equal(pricing(p).gross, 240000);
  assert.equal(pricing({ ...p, headcount: 6 }).gross, 180000);
  assert.equal(
    pricing({ ...p, billing: "organization", unit_price: 80000, headcount: 15 })
      .gross,
    160000,
  );
  assert.equal(
    pricing({ ...p, billing: "hourly", unit_price: 1, minutes: 30 }).gross,
    1,
  );
});
test("每週排課跨月與指定星期；相鄰時段不視為衝突", () => {
  assert.deepEqual(recurrenceDates("2026-11-01", "2026-11-30", [1]), [
    "2026-11-02",
    "2026-11-09",
    "2026-11-16",
    "2026-11-23",
    "2026-11-30",
  ]);
  assert.throws(() => recurrenceDates("2026-11-01", "2028-01-01", [1]));
  assert.equal(
    overlaps(
      {
        starts_at: "2026-11-01T14:00:00+08:00",
        ends_at: "2026-11-01T15:00:00+08:00",
      },
      {
        starts_at: "2026-11-01T15:00:00+08:00",
        ends_at: "2026-11-01T16:00:00+08:00",
      },
    ),
    false,
  );
  assert.equal(localDate("2026-11-01T17:00:00Z"), "2026-11-02");
});
test("報表依完成日、付款日與退款日區分預收款；一筆多堂不重複計算", () => {
  const d: DataSet = {
    ...emptyData,
    lessons: [
      {
        id: "l1",
        venue_id: "v",
        status: "completed",
        completed_at: "2026-11-02T08:00:00Z",
        starts_at: "2026-11-02T06:00:00Z",
        ends_at: "2026-11-02T08:00:00Z",
      },
      { id: "l2", venue_id: "v", status: "scheduled" },
    ] as Lesson[],
    receivables: [
      {
        id: "r1",
        lesson_id: "l1",
        amount: 160000,
        recognized_on: "2026-11-02",
      },
      { id: "r2", lesson_id: "l2", amount: 160000, recognized_on: null },
    ] as Receivable[],
    payments: [
      { id: "p1", amount: 300000, paid_on: "2026-11-01", voided_at: null },
    ] as Payment[],
    payment_allocations: [
      { id: "a1", payment_id: "p1", receivable_id: "r1", amount: 160000 },
      { id: "a2", payment_id: "p1", receivable_id: "r2", amount: 140000 },
    ] as Allocation[],
    refunds: [
      {
        payment_id: "p1",
        allocation_id: "a1",
        amount: 50000,
        refunded_on: "2026-12-01",
      },
    ] as Refund[],
  };
  const nov = report(d, "2026-11-01", "2026-11-30");
  assert.equal(nov.receipts, 300000);
  assert.equal(nov.earned, 160000);
  assert.equal(nov.advances, 140000);
  assert.equal(nov.outstanding, 0);
  const dec = report(d, "2026-12-01", "2026-12-31");
  assert.equal(dec.receipts, -50000);
  assert.equal(dec.outstanding, 50000);
  assert.equal(dec.earned, 0);
});
test("CSV 有 UTF-8 BOM、引號處理與試算表公式防護", () => {
  const text = csv(["姓名"], [['=HYPERLINK("x")'], ["陳,小明"]]);
  assert.ok(text.startsWith("\uFEFF"));
  assert.ok(text.includes("'=HYPERLINK"));
  assert.ok(text.includes('"陳,小明"'));
});
test("歷史報表不提前套用日後才分配的預收款", () => {
  const d = {
    ...emptyData,
    lessons: [
      {
        id: "lesson",
        venue_id: null,
        status: "completed",
        completed_at: "2026-01-02T08:00:00Z",
        starts_at: "2026-01-02T06:00:00Z",
        ends_at: "2026-01-02T08:00:00Z",
      },
    ] as Lesson[],
    receivables: [
      {
        id: "r",
        lesson_id: "lesson",
        amount: 100000,
        recognized_on: "2026-01-02",
      },
    ] as Receivable[],
    payments: [
      { id: "p", amount: 100000, paid_on: "2026-01-01", voided_at: null },
    ] as Payment[],
    payment_allocations: [
      {
        id: "a",
        payment_id: "p",
        receivable_id: "r",
        amount: 100000,
        allocated_on: "2026-02-01",
      },
    ] as Allocation[],
  };
  assert.equal(report(d, "2026-01-01", "2026-01-31").outstanding, 100000);
  assert.equal(report(d, "2026-01-01", "2026-01-31").advances, 100000);
  assert.equal(report(d, "2026-02-01", "2026-02-28").outstanding, 0);
});
