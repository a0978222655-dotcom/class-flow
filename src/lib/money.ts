// Every public value is an integer number of cents. BigInt keeps products exact.
const MAX_CENTS = 100_000_000_000;
export function cents(input: string): number {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(input.trim()))
    throw new Error("請輸入有效金額，最多兩位小數");
  const [whole, fraction = ""] = input.trim().split(".");
  const result = Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0")));
  if (result > MAX_CENTS) throw new Error("金額超過上限");
  return result;
}
export function decimal(value: number): string {
  // Keep exact fractional amounts in editable fields and CSV, but omit .00.
  return (value / 100).toFixed(2).replace(/\.00$/, "");
}
export function money(value: number): string {
  return new Intl.NumberFormat("zh-TW", {
    style: "currency",
    currency: "TWD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value / 100);
}
export function sum(values: number[]): number {
  const result = Number(values.reduce((a, b) => a + BigInt(b), 0n));
  if (!Number.isSafeInteger(result))
    throw new Error("累積金額超過安全計算上限，請縮小查詢範圍");
  return result;
}
export function roundedRatio(
  value: number,
  numerator: number,
  denominator: number,
): number {
  if (
    ![value, numerator, denominator].every(Number.isSafeInteger) ||
    value < 0 ||
    numerator < 0 ||
    denominator <= 0
  )
    throw new Error("無效計費數值");
  const result = Number(
    (BigInt(value) * BigInt(numerator) + BigInt(Math.floor(denominator / 2))) /
      BigInt(denominator),
  );
  if (!Number.isSafeInteger(result) || result > MAX_CENTS)
    throw new Error("計算金額超過上限");
  return result;
}
export interface Pricing {
  billing: string;
  unit_price: number;
  minutes: number;
  headcount: number;
  commission_bps: number;
  rent: number;
  other_cost: number;
  collection: string;
}
export function pricing(p: Pricing) {
  const gross =
    p.billing === "person"
      ? roundedRatio(p.unit_price, p.headcount, 1)
      : ["hourly", "organization"].includes(p.billing)
        ? roundedRatio(p.unit_price, p.minutes, 60)
        : p.unit_price;
  const commission = roundedRatio(gross, p.commission_bps, 10_000);
  const teacher_due = p.collection === "agency" ? gross - commission : gross;
  const cash_cost = sum([
    p.rent,
    p.other_cost,
    p.collection === "self" ? commission : 0,
  ]);
  return {
    gross,
    commission,
    teacher_due,
    cash_cost,
    net: teacher_due - cash_cost,
  };
}
