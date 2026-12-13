"use client";
import { useRef, useState } from "react";
import type {
  Attendee,
  DataSet,
  Lesson,
  Settlement,
  SettlementDefaults,
} from "@/lib/types";
import { cents, decimal, money, pricing, sum } from "@/lib/money";
import {
  isoTaipei,
  localDate,
  minutes,
  overlaps,
  recurrenceDates,
  timeLabel,
  today,
} from "@/lib/dates";
import { allocated } from "@/lib/finance";
import {
  addDateDays,
  calculateDue,
  courseKindLabels,
  defaultClassTypes,
  paymentState,
  settlementLabels,
} from "@/lib/settlement";
import { errorText } from "@/lib/supabase";
import { useApp, rpc } from "./provider";
import { Modal, Field, Button, statusLabels } from "./ui";
import { ColorPicker } from "./settlement-fields";
type Person = Pick<Attendee, "student_id" | "attendance" | "billable">;
interface Values {
  name: string;
  date: string;
  start: string;
  end: string;
  overnight: boolean;
  venue: string;
  payer: string;
  organization: string;
  course_kind: string;
  class_type: string;
  billing: string;
  price: string;
  headcount: number;
  status: string;
  payment: string;
  settlement: Settlement;
  due: string;
  reminder: string;
  notes: string;
  inheritColor: boolean;
  color: string;
  collection: string;
  rent: string;
  commission: string;
  cost: string;
  cancellation: string;
  use_attendance: boolean;
}
export function LessonForm({
  lesson,
  date,
  onClose,
}: {
  lesson?: Lesson;
  date?: string;
  onClose: () => void;
}) {
  const { data, profile, busy, run, refresh } = useApp();
  const [requestId] = useState(() => crypto.randomUUID()),
    [lessonId] = useState(() => lesson?.id ?? crypto.randomUUID()),
    [paymentId] = useState(() => crypto.randomUUID());
  const originalVenue = data.venues.find((x) => x.id === lesson?.venue_id),
    originalPayer = data.payers.find((x) => x.id === lesson?.payer_id);
  const [rules, setRules] = useState<SettlementDefaults>(
    originalVenue ?? originalPayer ?? {},
  );
  const initialDate = lesson
      ? localDate(lesson.starts_at)
      : (date || today()).slice(0, 10),
    initialStart = lesson
      ? timeLabel(lesson.starts_at)
      : date?.includes("T")
        ? date.slice(11, 16)
        : "09:00";
  const [v, setV] = useState<Values>({
    name: lesson?.name ?? "",
    date: initialDate,
    start: initialStart,
    end: lesson
      ? timeLabel(lesson.ends_at)
      : timeLabel(
          new Date(
            Date.parse(isoTaipei(`${initialDate}T${initialStart}`)) + 3600000,
          ).toISOString(),
        ),
    overnight: lesson ? localDate(lesson.ends_at) !== initialDate : false,
    venue: lesson?.venue_id ?? "",
    payer: lesson?.payer_id ?? "",
    organization: lesson?.organization_id ?? "",
    course_kind: lesson ? (lesson.course_kind ?? "") : "mat",
    class_type:
      lesson?.class_type_id ??
      (lesson
        ? "__legacy"
        : (data.class_types.find((x) => x.is_active)?.id ?? "__group")),
    billing: lesson?.billing ?? "session",
    price: decimal(lesson?.unit_price ?? profile?.default_rate ?? 0),
    headcount: lesson?.headcount ?? 1,
    status: lesson?.status ?? "scheduled",
    payment: lesson ? paymentState(data, lesson) : "unpaid",
    settlement:
      lesson?.settlement_type ??
      originalVenue?.default_settlement ??
      originalPayer?.default_settlement ??
      "prepaid",
    due:
      lesson?.due_date ??
      calculateDue(
        initialDate,
        originalVenue?.default_settlement ??
          originalPayer?.default_settlement ??
          "prepaid",
        originalVenue ?? originalPayer,
      ),
    reminder:
      lesson?.reminder_date ?? addDateDays(lesson?.due_date ?? initialDate, -3),
    notes: lesson?.notes ?? "",
    inheritColor: !lesson?.color,
    color: lesson?.color ?? originalVenue?.color ?? "#3469ef",
    collection: lesson?.collection ?? "self",
    rent: decimal(lesson?.rent ?? 0),
    commission: decimal(lesson?.commission_bps ?? 0),
    cost: decimal(lesson?.other_cost ?? 0),
    cancellation: decimal(lesson?.cancellation_fee ?? 0),
    use_attendance: lesson?.use_attendance ?? false,
  });
  const [people, setPeople] = useState<Person[]>(
    data.lesson_attendees
      .filter((a) => a.lesson_id === lesson?.id && !a.archived)
      .map((a) => ({
        student_id: a.student_id,
        attendance: a.attendance,
        billable: a.billable,
      })),
  );
  const [repeat, setRepeat] = useState(false),
    [until, setUntil] = useState(""),
    [weekdays, setWeekdays] = useState([
      new Date(initialDate + "T12:00:00").getDay(),
    ]),
    [scope, setScope] = useState("single"),
    [allow, setAllow] = useState(false),
    [error, setError] = useState(""),
    [paidOn, setPaidOn] = useState(today()),
    [method, setMethod] = useState("transfer"),
    [confirmed, setConfirmed] = useState(false),
    [awaiting, setAwaiting] = useState(false),
    [checking, setChecking] = useState(false);
  const verification = useRef<((d: DataSet) => boolean) | null>(null);
  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setV((x) => ({ ...x, [key]: value }));
  const changeDates = (day: string, type: Settlement) => {
    if (!day) {
      set("date", day);
      return;
    }
    const due = calculateDue(day, type, rules);
    setV((x) => ({
      ...x,
      date: day,
      settlement: type,
      due,
      reminder: addDateDays(due, -(rules.reminder_days ?? 3)),
    }));
  };
  const chooseVenue = (id: string) => {
    const venue = data.venues.find((x) => x.id === id);
    if (!venue) {
      set("venue", id);
      return;
    }
    const day = v.date || today();
    const type = venue.default_settlement ?? "prepaid",
      due = calculateDue(day, type, venue),
      end = new Date(
        Date.parse(isoTaipei(`${day}T${v.start || "09:00"}`)) +
          venue.default_minutes * 60000,
      ).toISOString();
    setRules(venue);
    setV((x) => ({
      ...x,
      date: day,
      venue: id,
      payer: venue.payer_id ?? "",
      organization: venue.organization_id ?? "",
      billing: venue.billing === "organization" ? "hourly" : venue.billing,
      price: decimal(
        ["session", "person"].includes(venue.billing)
          ? venue.default_session_rate
          : venue.default_rate,
      ),
      settlement: type,
      due,
      reminder: addDateDays(due, -(venue.reminder_days ?? 3)),
      color: x.inheritColor ? venue.color : x.color,
      collection: venue.collection,
      rent: decimal(venue.rent),
      commission: decimal(venue.commission_bps),
      end: timeLabel(end),
      overnight: localDate(end) !== x.date,
    }));
  };
  let preview = {
      gross: 0,
      commission: 0,
      teacher_due: 0,
      cash_cost: 0,
      net: 0,
    },
    conflict = false,
    occurrences = 1;
  try {
    const s = isoTaipei(`${v.date}T${v.start}`),
      e = isoTaipei(
        `${v.overnight ? addDateDays(v.date, 1) : v.date}T${v.end}`,
      );
    preview = pricing({
      billing: v.billing,
      unit_price: v.payment === "waived" ? 0 : cents(v.price || "0"),
      minutes: Math.max(1, minutes(s, e)),
      headcount: v.use_attendance
        ? people.filter((p) => p.attendance === "present" && p.billable).length
        : v.headcount,
      collection: v.collection,
      rent: cents(v.rent || "0"),
      commission_bps: cents(v.commission || "0"),
      other_cost: cents(v.cost || "0"),
    });
    conflict = data.lessons.some(
      (l) =>
        l.id !== lesson?.id &&
        ["scheduled", "completed"].includes(l.status) &&
        overlaps(l, { starts_at: s, ends_at: e }),
    );
    if (repeat && until)
      occurrences = recurrenceDates(v.date, until, weekdays).length;
  } catch {}
  const futureLessons =
    lesson && scope === "future"
      ? data.lessons.filter(
          (l) =>
            l.recurrence_id === lesson.recurrence_id &&
            l.status === "scheduled" &&
            Date.parse(l.starts_at) >= Date.parse(lesson.starts_at),
        )
      : [];
  if (scope === "future") occurrences = futureLessons.length;
  const receivable = data.receivables.find((r) => r.lesson_id === lessonId),
    paid =
      scope === "future"
        ? sum(
            data.receivables
              .filter((r) => futureLessons.some((l) => l.id === r.lesson_id))
              .map((r) => allocated(data, r.id)),
          )
        : receivable
          ? allocated(data, receivable.id)
          : 0;
  const toReceive = Math.max(0, preview.teacher_due * occurrences - paid),
    needsReceipt = v.payment === "paid" && toReceive > 0;
  const classOptions = data.class_types.length
    ? data.class_types.filter((c) => c.is_active || c.id === v.class_type)
    : defaultClassTypes;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (awaiting) return;
    setError("");
    try {
      const starts_at = isoTaipei(`${v.date}T${v.start}`),
        ends_at = isoTaipei(
          `${v.overnight ? addDateDays(v.date, 1) : v.date}T${v.end}`,
        );
      if (
        minutes(starts_at, ends_at) <= 0 ||
        minutes(starts_at, ends_at) > 1440
      )
        throw new Error("請確認開始及結束時間，跨日課程可在更多設定中勾選。");
      if (conflict && !allow && v.status === "scheduled")
        throw new Error("這個時段已有課程，請調整時間或在更多設定確認重疊。");
      if (!v.venue && !v.name.trim() && !lesson)
        throw new Error("請選擇授課場地，或在更多設定填寫課程名稱。");
      if (needsReceipt && !confirmed) throw new Error("請確認款項已實際入帳。");
      const selected = classOptions.find((t) => t.id === v.class_type),
        venue = data.venues.find((x) => x.id === v.venue),
        title =
          v.name.trim() ||
          `${venue?.name ?? "私人課程"}｜${courseKindLabels[v.course_kind as keyof typeof courseKindLabels] ?? "課程"}`;
      const payload = {
        ...lesson,
        name: title,
        category:
          lesson?.category ??
          courseKindLabels[v.course_kind as keyof typeof courseKindLabels] ??
          "墊上",
        kind: selected?.legacy_kind ?? lesson?.kind ?? "group",
        venue_id: v.venue || null,
        payer_id: v.payer || null,
        organization_id: v.organization || null,
        temporary_client: lesson?.temporary_client ?? "",
        starts_at,
        ends_at,
        status: v.status,
        billing: v.billing,
        unit_price: cents(v.price),
        headcount: Number(v.headcount),
        use_attendance: v.use_attendance,
        collection: v.collection,
        rent: cents(v.rent),
        commission_bps: cents(v.commission),
        other_cost: cents(v.cost),
        cancellation_fee: cents(v.cancellation),
        waived: v.payment === "waived",
        payment_status: v.payment,
        notes: v.notes,
        course_kind: v.course_kind || null,
        class_type_id: v.class_type.startsWith("__") ? null : v.class_type,
        color: v.inheritColor ? null : v.color,
        settlement_type: v.settlement,
        due_date: v.due,
        reminder_date: v.reminder,
        due_days: rules.due_days ?? 0,
        monthly_day: rules.monthly_day ?? 5,
        monthly_months: rules.monthly_months ?? 1,
        reminder_days: rules.reminder_days ?? 3,
      };
      verification.current = (d) => {
        const saved = d.lessons.find((l) => l.id === lessonId);
        const matches = (
          l: Lesson,
          start: string,
          end: string,
          version: number,
        ) =>
          l.version > version &&
          l.name === title &&
          Date.parse(l.starts_at) === Date.parse(start) &&
          Date.parse(l.ends_at) === Date.parse(end) &&
          l.status === payload.status &&
          l.billing === payload.billing &&
          l.unit_price === payload.unit_price &&
          l.notes === payload.notes &&
          l.headcount === payload.headcount &&
          l.collection === payload.collection &&
          l.rent === payload.rent &&
          l.other_cost === payload.other_cost &&
          l.commission_bps === payload.commission_bps &&
          l.cancellation_fee === payload.cancellation_fee &&
          l.use_attendance === payload.use_attendance &&
          l.organization_id === payload.organization_id &&
          l.venue_id === payload.venue_id &&
          l.waived === payload.waived &&
          (l.color ?? null) === payload.color &&
          (l.class_type_id ?? null) === payload.class_type_id &&
          (l.course_kind ?? null) === payload.course_kind &&
          l.settlement_type === payload.settlement_type &&
          (!payload.payer_id || l.payer_id === payload.payer_id);
        if (scope === "future") {
          const delta = Date.parse(starts_at) - Date.parse(lesson!.starts_at),
            duration = Date.parse(ends_at) - Date.parse(starts_at);
          if (
            !futureLessons.length ||
            !futureLessons.every((old) => {
              const l = d.lessons.find((x) => x.id === old.id);
              return (
                l &&
                matches(
                  l,
                  new Date(Date.parse(old.starts_at) + delta).toISOString(),
                  new Date(
                    Date.parse(old.starts_at) + delta + duration,
                  ).toISOString(),
                  old.version,
                )
              );
            })
          )
            return false;
        } else {
          const firstDay = repeat
            ? recurrenceDates(v.date, until, weekdays)[0]
            : v.date;
          const expectedStart = isoTaipei(`${firstDay}T${v.start}`),
            expectedEnd = isoTaipei(
              `${v.overnight ? addDateDays(firstDay, 1) : firstDay}T${v.end}`,
            );
          if (
            !saved ||
            !matches(saved, expectedStart, expectedEnd, lesson?.version ?? 0) ||
            (!repeat && saved.due_date !== payload.due_date)
          )
            return false;
          if (
            repeat &&
            d.lessons.filter((l) => l.recurrence_id === requestId).length !==
              occurrences
          )
            return false;
        }
        if (v.payment === "paid") {
          const rs = d.receivables.filter((r) =>
            repeat
              ? d.lessons.some(
                  (l) => l.id === r.lesson_id && l.recurrence_id === requestId,
                )
              : scope === "future"
                ? futureLessons.some((l) => l.id === r.lesson_id)
                : r.lesson_id === lessonId,
          );
          return (
            rs.length > 0 && rs.every((r) => allocated(d, r.id) >= r.amount)
          );
        }
        return true;
      };
      const ok = await run(
        () =>
          rpc("save_course", {
            p_request_id: requestId,
            p_lesson_id: lessonId,
            p_data: payload,
            p_attendees: people,
            p_version: lesson?.version ?? null,
            p_allow_conflicts: allow,
            p_payment_id: paymentId,
            p_paid_on: needsReceipt ? paidOn : null,
            p_method: method,
            p_weekdays: repeat ? weekdays : null,
            p_until: repeat ? until : null,
            p_scope: repeat ? "repeat" : scope,
          }),
        lesson ? "課程已更新" : "課程已儲存",
        {
          verify: (s) => verification.current?.(s.data) ?? false,
          onError: (message, uncertain) => {
            setError(message);
            setAwaiting(uncertain);
          },
        },
      );
      if (ok) onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Modal
      title={lesson ? "編輯課程／改期" : "新增課程"}
      wide
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset disabled={busy || awaiting || checking}>
          <div className="form-grid">
            <Field label="課程日期 *">
              <input
                type="date"
                value={v.date}
                required
                onChange={(e) => changeDates(e.target.value, v.settlement)}
              />
            </Field>
            <Field label="授課場地">
              <select
                value={v.venue}
                onChange={(e) => chooseVenue(e.target.value)}
              >
                <option value="">私人課程／未指定場地</option>
                {data.venues
                  .filter((x) => !x.archived || x.id === v.venue)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="開始時間 *">
              <input
                type="time"
                value={v.start}
                required
                onChange={(e) => set("start", e.target.value)}
              />
            </Field>
            <Field
              label="結束時間 *"
              hint={v.overnight ? "結束日期為隔天" : undefined}
            >
              <input
                type="time"
                value={v.end}
                required
                onChange={(e) => set("end", e.target.value)}
              />
            </Field>
            <Field label="課程種類">
              <select
                value={v.course_kind}
                onChange={(e) => set("course_kind", e.target.value)}
              >
                {lesson && !lesson.course_kind && (
                  <option value="">
                    保留舊分類：{lesson.category || "未分類"}
                  </option>
                )}
                <option value="mat">墊上</option>
                <option value="equipment">器械</option>
              </select>
            </Field>
            <Field label="課程類型">
              <select
                value={v.class_type}
                onChange={(e) => set("class_type", e.target.value)}
              >
                {v.class_type === "__legacy" && (
                  <option value="__legacy">保留原課程類型</option>
                )}
                {classOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {"is_active" in c && !c.is_active ? "（已停用）" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="計費方式">
              <select
                value={v.billing}
                onChange={(e) => set("billing", e.target.value)}
              >
                <option value="session">按堂計費</option>
                <option value="person">按人數計費</option>
                <option value="hourly">鐘點費</option>
                {lesson?.billing === "organization" && (
                  <option value="organization">原計費：單位鐘點費</option>
                )}
              </select>
            </Field>
            <Field
              label={
                v.billing === "person"
                  ? "每人費用（NT$）*"
                  : v.billing === "hourly" || v.billing === "organization"
                    ? "每小時費用（NT$）*"
                    : "每堂費用（NT$）*"
              }
            >
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={v.price}
                onChange={(e) => set("price", e.target.value)}
              />
            </Field>
            {v.billing === "person" && (
              <Field label="計費人數 *">
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step={1}
                  required
                  value={v.headcount}
                  onChange={(e) => set("headcount", Number(e.target.value))}
                />
              </Field>
            )}
          </div>
          <div className="price-preview compact-price">
            <span>課程金額</span>
            <strong>{money(preview.teacher_due)}</strong>
          </div>
          <section className="form-section">
            <div className="form-grid">
              <Field label="收款狀態">
                <select
                  value={v.payment}
                  onChange={(e) => {
                    set("payment", e.target.value);
                    setConfirmed(false);
                  }}
                >
                  <option value="paid">已收款</option>
                  <option value="unpaid">未收款</option>
                  <option value="waived">免收</option>
                </select>
              </Field>
              <Field label="結算方式">
                <select
                  value={v.settlement}
                  onChange={(e) =>
                    changeDates(v.date, e.target.value as Settlement)
                  }
                >
                  {Object.entries(settlementLabels).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              {v.payment !== "waived" && (
                <Field label="收款期限">
                  <input
                    type="date"
                    value={v.due}
                    required
                    onChange={(e) => {
                      set("due", e.target.value);
                      set(
                        "reminder",
                        addDateDays(
                          e.target.value,
                          -(rules.reminder_days ?? 3),
                        ),
                      );
                    }}
                  />
                </Field>
              )}
              {lesson && (
                <Field label="課程狀態">
                  <select
                    value={v.status}
                    onChange={(e) => set("status", e.target.value)}
                  >
                    {[
                      "scheduled",
                      "completed",
                      "cancelled",
                      ...(lesson.status === "rescheduled"
                        ? ["rescheduled"]
                        : []),
                    ].map((k) => (
                      <option key={k} value={k}>
                        {statusLabels[k]}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {needsReceipt && (
                <>
                  <Field label="實際收款日期 *">
                    <input
                      type="date"
                      max={today()}
                      value={paidOn}
                      required
                      onChange={(e) => setPaidOn(e.target.value)}
                    />
                  </Field>
                  <Field label="收款方式">
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                    >
                      <option value="transfer">銀行轉帳</option>
                      <option value="cash">現金</option>
                      <option value="line_pay">LINE Pay</option>
                      <option value="other">其他</option>
                    </select>
                  </Field>
                </>
              )}
            </div>
            {needsReceipt && (
              <label className="checkbox-label receipt-confirm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  required
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                已實際收到 {money(toReceive)}
                {repeat || scope === "future" ? `（共 ${occurrences} 堂）` : ""}
                ，儲存時一併登記。
              </label>
            )}
            {paid > 0 && (
              <p className="notice-muted">
                原已收款 {money(paid)}
                。費用降低或取消時，請先處理退款；原紀錄會保留。
              </p>
            )}
          </section>
          <Field label="備註">
            <textarea
              value={v.notes}
              maxLength={4000}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Field>
          <details className="advanced-section">
            <summary>付款人、顏色與更多設定</summary>
            <div className="stack">
              <div className="form-grid">
                <Field label="課程名稱">
                  <input
                    value={v.name}
                    maxLength={100}
                    placeholder="未填時使用場地與課程種類"
                    onChange={(e) => set("name", e.target.value)}
                  />
                </Field>
                <Field label="付款對象">
                  <select
                    value={v.payer}
                    onChange={(e) => set("payer", e.target.value)}
                  >
                    <option value="">使用場地付款人／場地名稱</option>
                    {data.payers
                      .filter((p) => !p.archived || p.id === v.payer)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="合作單位（選填）">
                  <select
                    value={v.organization}
                    onChange={(e) => set("organization", e.target.value)}
                  >
                    <option value="">無</option>
                    {data.organizations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="收款提醒日期">
                  <input
                    type="date"
                    value={v.reminder}
                    onChange={(e) => set("reminder", e.target.value)}
                  />
                </Field>
              </div>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={v.inheritColor}
                  onChange={(e) => set("inheritColor", e.target.checked)}
                />
                使用場地顏色
              </label>
              {!v.inheritColor && (
                <ColorPicker
                  label="課程顏色"
                  value={v.color}
                  onChange={(c) => set("color", c)}
                />
              )}
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={v.overnight}
                  onChange={(e) => set("overnight", e.target.checked)}
                />
                跨日課程，結束時間為隔天
              </label>
              {!lesson && (
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={repeat}
                    onChange={(e) => setRepeat(e.target.checked)}
                  />
                  每週重複排課
                </label>
              )}
              {repeat && (
                <>
                  <div className="weekday-pills">
                    {["日", "一", "二", "三", "四", "五", "六"].map((s, i) => (
                      <label key={s}>
                        <input
                          type="checkbox"
                          checked={weekdays.includes(i)}
                          onChange={(e) =>
                            setWeekdays(
                              e.target.checked
                                ? [...weekdays, i]
                                : weekdays.filter((x) => x !== i),
                            )
                          }
                        />
                        週{s}
                      </label>
                    ))}
                  </div>
                  <Field label="重複結束日期">
                    <input
                      type="date"
                      required
                      min={v.date}
                      value={until}
                      onChange={(e) => setUntil(e.target.value)}
                    />
                  </Field>
                </>
              )}
              {lesson?.recurrence_id && (
                <Field label="修改範圍">
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                  >
                    <option value="single">只修改這堂</option>
                    <option value="future">這堂與未來未開始課程</option>
                  </select>
                </Field>
              )}
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={allow}
                  onChange={(e) => setAllow(e.target.checked)}
                />
                {conflict
                  ? "此時段已有課程，確認仍要安排"
                  : "遇到重疊時仍確認安排"}
              </label>
              <details>
                <summary>課程成本與原有學生紀錄</summary>
                <div className="form-grid">
                  <Field label="收款模式">
                    <select
                      value={v.collection}
                      onChange={(e) => set("collection", e.target.value)}
                    >
                      <option value="self">老師自行收款</option>
                      <option value="agency">工作室代收後匯入</option>
                    </select>
                  </Field>
                  {(
                    [
                      ["rent", "場地租金"],
                      ["commission", "工作室抽成（%）"],
                      ["cost", "其他成本"],
                      ["cancellation", "取消收費"],
                    ] as const
                  ).map(([key, label]) => (
                    <Field key={key} label={label}>
                      <input
                        type="number"
                        min={0}
                        max={key === "commission" ? 100 : undefined}
                        step="0.01"
                        value={v[key]}
                        onChange={(e) => set(key, e.target.value)}
                      />
                    </Field>
                  ))}
                </div>
                {v.billing === "person" && (
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={v.use_attendance}
                      onChange={(e) => set("use_attendance", e.target.checked)}
                    />
                    依出席且計費的學生人數計算
                  </label>
                )}
                {data.students.map((s) => {
                  const p = people.find((p) => p.student_id === s.id);
                  return (
                    <div className="attendee" key={s.id}>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={!!p}
                          onChange={(e) =>
                            setPeople(
                              e.target.checked
                                ? [
                                    ...people,
                                    {
                                      student_id: s.id,
                                      attendance: "pending",
                                      billable: true,
                                    },
                                  ]
                                : people.filter((p) => p.student_id !== s.id),
                            )
                          }
                        />
                        {s.name}
                      </label>
                      {p && (
                        <>
                          <select
                            aria-label={`${s.name}出席狀態`}
                            value={p.attendance}
                            onChange={(e) =>
                              setPeople(
                                people.map((a) =>
                                  a.student_id === s.id
                                    ? {
                                        ...a,
                                        attendance: e.target
                                          .value as Person["attendance"],
                                      }
                                    : a,
                                ),
                              )
                            }
                          >
                            <option value="pending">待點名</option>
                            <option value="present">出席</option>
                            <option value="absent">缺席</option>
                          </select>
                          <label className="checkbox-label">
                            <input
                              type="checkbox"
                              checked={p.billable}
                              onChange={(e) =>
                                setPeople(
                                  people.map((a) =>
                                    a.student_id === s.id
                                      ? { ...a, billable: e.target.checked }
                                      : a,
                                  ),
                                )
                              }
                            />
                            計費
                          </label>
                        </>
                      )}
                    </div>
                  );
                })}
              </details>
            </div>
          </details>
        </fieldset>
        {error && (
          <div className="error-box" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={busy || checking}
          >
            取消
          </Button>
          {awaiting ? (
            <Button
              type="button"
              busy={checking}
              onClick={async () => {
                setChecking(true);
                try {
                  const s = await refresh();
                  if (s && verification.current?.(s.data)) onClose();
                  else
                    setError(
                      "尚未確認雲端結果，請稍後重新確認，不會重複送出。",
                    );
                } finally {
                  setChecking(false);
                }
              }}
            >
              重新確認
            </Button>
          ) : (
            <Button busy={busy} type="submit">
              {lesson ? "儲存變更" : repeat ? "建立重複課程" : "儲存課程"}
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
