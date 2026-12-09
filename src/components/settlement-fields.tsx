"use client";
import type { SettlementDefaults } from "@/lib/types";
import { settlementLabels } from "@/lib/settlement";
import { Field } from "./ui";
const colors = [
  "#3469ef",
  "#21876f",
  "#8454c5",
  "#c47524",
  "#c34866",
  "#527487",
];
export function ColorPicker({
  value,
  onChange,
  label = "顏色",
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  return (
    <Field label={label}>
      <div className="color-picker">
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`${label} ${c}`}
            aria-pressed={c === value}
            style={{ background: c }}
            onClick={() => onChange(c)}
          />
        ))}
        <input
          type="color"
          aria-label={`自訂${label}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </Field>
  );
}
export function SettlementFields({
  value,
  onChange,
}: {
  value: SettlementDefaults;
  onChange: (v: SettlementDefaults) => void;
}) {
  const set = (key: keyof SettlementDefaults, v: string | number) =>
    onChange({ ...value, [key]: v });
  return (
    <div className="form-grid">
      <Field label="預設結算方式">
        <select
          value={value.default_settlement ?? "prepaid"}
          onChange={(e) => set("default_settlement", e.target.value)}
        >
          {Object.entries(settlementLabels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </Field>
      {value.default_settlement === "monthly" ? (
        <>
          <Field label="結算月份">
            <select
              value={value.monthly_months ?? 1}
              onChange={(e) => set("monthly_months", Number(e.target.value))}
            >
              <option value={0}>當月</option>
              <option value={1}>下個月</option>
              <option value={2}>下下個月</option>
            </select>
          </Field>
          <Field label="每月收款日">
            <input
              type="number"
              min={1}
              max={31}
              required
              value={value.monthly_day ?? 5}
              onChange={(e) => set("monthly_day", Number(e.target.value))}
            />
            <small>31 代表月底；不存在的日期使用當月最後一天。</small>
          </Field>
        </>
      ) : (
        <Field
          label={
            value.default_settlement === "daily"
              ? "課程後幾天收款"
              : "上課前幾天付款"
          }
        >
          <input
            type="number"
            min={0}
            max={365}
            required
            value={value.due_days ?? 0}
            onChange={(e) => set("due_days", Number(e.target.value))}
          />
        </Field>
      )}
      <Field label="提前幾天提醒">
        <input
          type="number"
          min={0}
          max={365}
          required
          value={value.reminder_days ?? 3}
          onChange={(e) => set("reminder_days", Number(e.target.value))}
        />
      </Field>
    </div>
  );
}
