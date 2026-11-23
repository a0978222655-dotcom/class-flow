"use client";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import type { Lesson, Attendee } from "@/lib/types";
import { cents, decimal, money, pricing } from "@/lib/money";
import { isoTaipei, minutes, overlaps, today, toLocalInput } from "@/lib/dates";
import { useApp, rpc } from "./provider";
import { Modal, Field, Button, billingLabels, statusLabels } from "./ui";
interface Fields {
  name: string;
  category: string;
  kind: string;
  venue_id: string;
  payer_id: string;
  organization_id: string;
  temporary_client: string;
  starts_at: string;
  ends_at: string;
  status: string;
  billing: string;
  unit_price: string;
  headcount: number;
  collection: string;
  rent: string;
  commission: string;
  other_cost: string;
  cancellation_fee: string;
  waived: boolean;
  notes: string;
  use_attendance: boolean;
}
type Person = Pick<Attendee, "student_id" | "attendance" | "billable">;
export function LessonForm({
  lesson,
  date,
  onClose,
}: {
  lesson?: Lesson;
  date?: string;
  onClose: () => void;
}) {
  const { data, profile, busy, run } = useApp();
  const [requestId] = useState(() => crypto.randomUUID());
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
    [weekdays, setWeekdays] = useState<number[]>([
      new Date((date ?? today()).slice(0, 10) + "T12:00:00").getDay(),
    ]);
  const [until, setUntil] = useState(""),
    [scope, setScope] = useState("single"),
    [allow, setAllow] = useState(false),
    [localError, setLocalError] = useState("");
  const start = date?.includes("T")
    ? date.slice(0, 16)
    : `${date ?? today()}T09:00`;
  const end = new Date(Date.parse(start + ":00+08:00") + 3600000).toISOString();
  const { register, control, setValue, handleSubmit } = useForm<Fields>({
    defaultValues: lesson
      ? {
          ...lesson,
          venue_id: lesson.venue_id ?? "",
          payer_id: lesson.payer_id ?? "",
          organization_id: lesson.organization_id ?? "",
          starts_at: toLocalInput(lesson.starts_at),
          ends_at: toLocalInput(lesson.ends_at),
          unit_price: decimal(lesson.unit_price),
          rent: decimal(lesson.rent),
          commission: decimal(lesson.commission_bps),
          other_cost: decimal(lesson.other_cost),
          cancellation_fee: decimal(lesson.cancellation_fee),
        }
      : {
          name: "",
          category: "",
          kind: "individual",
          venue_id: "",
          payer_id: "",
          organization_id: "",
          temporary_client: "",
          starts_at: start,
          ends_at: toLocalInput(end),
          status: "scheduled",
          billing: "hourly",
          unit_price: decimal(profile?.default_rate ?? 0),
          headcount: 1,
          collection: "self",
          rent: "0",
          commission: "0",
          other_cost: "0",
          cancellation_fee: "0",
          waived: false,
          notes: "",
          use_attendance: false,
        },
  });
  const v = useWatch({ control }) as Fields;
  let preview = {
      gross: 0,
      commission: 0,
      teacher_due: 0,
      cash_cost: 0,
      net: 0,
    },
    conflict = false;
  try {
    const s = isoTaipei(v.starts_at),
      e = isoTaipei(v.ends_at);
    preview = pricing({
      billing: v.billing,
      unit_price: v.waived ? 0 : cents(v.unit_price || "0"),
      minutes: Math.max(1, minutes(s, e)),
      headcount: v.use_attendance
        ? people.filter((p) => p.attendance === "present" && p.billable).length
        : Number(v.headcount),
      commission_bps: cents(v.commission || "0"),
      rent: cents(v.rent || "0"),
      other_cost: cents(v.other_cost || "0"),
      collection: v.collection,
    });
    conflict = data.lessons.some(
      (l) =>
        l.id !== lesson?.id &&
        ["scheduled", "completed"].includes(l.status) &&
        overlaps(l, { starts_at: s, ends_at: e }),
    );
  } catch {
    /* Empty intermediate input is validated on submit. */
  }
  const chooseVenue = (id: string) => {
    const venue = data.venues.find((v) => v.id === id);
    if (!venue) return;
    setValue("billing", venue.billing);
    setValue(
      "unit_price",
      decimal(
        ["session", "person"].includes(venue.billing)
          ? venue.default_session_rate
          : venue.default_rate,
      ),
    );
    setValue("rent", decimal(venue.rent));
    setValue("commission", decimal(venue.commission_bps));
    setValue("collection", venue.collection);
    setValue("payer_id", venue.payer_id ?? "");
    setValue("organization_id", venue.organization_id ?? "");
    try {
      setValue(
        "ends_at",
        toLocalInput(
          new Date(
            Date.parse(isoTaipei(v.starts_at)) + venue.default_minutes * 60000,
          ).toISOString(),
        ),
      );
    } catch {
      /* Start is still being entered. */
    }
  };
  const submit = handleSubmit(async (values) => {
    setLocalError("");
    try {
      z.string().trim().min(1, "請填寫課程名稱").max(100).parse(values.name);
      const starts_at = isoTaipei(values.starts_at),
        ends_at = isoTaipei(values.ends_at);
      if (
        minutes(starts_at, ends_at) <= 0 ||
        minutes(starts_at, ends_at) > 1440
      )
        throw new Error("結束時間必須晚於開始時間，課程最長 24 小時");
      if (conflict && !allow && values.status === "scheduled")
        throw new Error("此時段已有課程。請調整時間，或勾選確認重疊。");
      if (
        !people.length &&
        !values.organization_id &&
        !values.temporary_client.trim()
      )
        throw new Error("請選擇學生、合作單位，或填寫臨時授課對象");
      if (repeat && (!until || !weekdays.length))
        throw new Error("請選擇重複星期與結束日期");
      const payload = {
        ...values,
        starts_at,
        ends_at,
        name: values.name.trim(),
        unit_price: cents(values.unit_price),
        rent: cents(values.rent),
        commission_bps: cents(values.commission),
        other_cost: cents(values.other_cost),
        cancellation_fee: cents(values.cancellation_fee),
        headcount: Number(values.headcount),
        recurrence_id: lesson?.recurrence_id ?? null,
      };
      const ok = await run(
        async () => {
          if (repeat && !lesson)
            return rpc("save_series", {
              p_request_id: requestId,
              p_data: payload,
              p_attendees: people,
              p_weekdays: weekdays,
              p_until: until,
              p_allow_conflicts: allow,
            });
          if (scope === "future" && lesson)
            return rpc("update_future_lessons", {
              p_lesson_id: lesson.id,
              p_data: payload,
              p_attendees: people,
              p_version: lesson.version,
              p_allow_conflicts: allow,
            });
          return rpc("save_lesson", {
            p_id: lesson?.id ?? requestId,
            p_data: payload,
            p_attendees: people,
            p_version: lesson?.version ?? null,
            p_allow_conflicts: allow,
          });
        },
        lesson ? "課程已更新" : "課程已建立",
      );
      if (ok) onClose();
    } catch (e) {
      setLocalError(
        e instanceof z.ZodError
          ? e.issues[0].message
          : e instanceof Error
            ? e.message
            : "請確認課程資料",
      );
    }
  });
  return (
    <Modal
      title={lesson ? "編輯課程／改期" : "安排一堂新課程"}
      onClose={onClose}
      wide
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="課程名稱 *">
            <input
              {...register("name")}
              placeholder="例如：社區團體肌力訓練"
              required
              maxLength={100}
            />
          </Field>
          <Field label="課程種類">
            <input
              {...register("category")}
              placeholder="肌力、瑜珈、游泳…"
              maxLength={100}
            />
          </Field>
          <Field label="課程類型">
            <select {...register("kind")}>
              <option value="individual">個人課程</option>
              <option value="group">團體課程</option>
              <option value="organization">合作單位課程</option>
            </select>
          </Field>
          <Field label="授課場地">
            <select
              {...register("venue_id", {
                onChange: (e) => chooseVenue(e.target.value),
              })}
            >
              <option value="">未指定場地</option>
              {data.venues
                .filter((x) => !x.archived || x.id === v.venue_id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="開始時間（台北時間）*">
            <input type="datetime-local" {...register("starts_at")} required />
          </Field>
          <Field label="結束時間（台北時間）*">
            <input type="datetime-local" {...register("ends_at")} required />
          </Field>
          <Field label="合作單位">
            <select {...register("organization_id")}>
              <option value="">未指定</option>
              {data.organizations
                .filter((x) => !x.archived || x.id === v.organization_id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="臨時授課對象">
            <input
              {...register("temporary_client")}
              placeholder="不需建檔時可直接填寫"
              maxLength={100}
            />
          </Field>
          {lesson && (
            <Field label="課程狀態">
              <select {...register("status")}>
                {Object.entries(statusLabels).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {lesson?.recurrence_id && (
            <Field label="套用範圍">
              <select value={scope} onChange={(e) => setScope(e.target.value)}>
                <option value="single">僅這一堂課</option>
                <option value="future">這堂與之後尚未開始的同系列課程</option>
              </select>
            </Field>
          )}
        </div>
        <section className="form-section">
          <h3>學生名單與出席</h3>
          <div className="attendees">
            {data.students
              .filter(
                (s) => !s.archived || people.some((p) => p.student_id === s.id),
              )
              .map((s) => {
                const p = people.find((p) => p.student_id === s.id);
                return (
                  <div className="attendee" key={s.id}>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={!!p}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setPeople([
                              ...people,
                              {
                                student_id: s.id,
                                attendance: "pending",
                                billable: true,
                              },
                            ]);
                            if (!people.length && !lesson) {
                              if (s.default_rate) {
                                setValue("unit_price", decimal(s.default_rate));
                                setValue("billing", "session");
                              }
                              const link = data.student_payers.find(
                                (p) => p.student_id === s.id,
                              );
                              if (link) setValue("payer_id", link.payer_id);
                              if (s.venue_id && !v.venue_id)
                                setValue("venue_id", s.venue_id);
                            }
                          } else
                            setPeople(
                              people.filter((p) => p.student_id !== s.id),
                            );
                        }}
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
            {!data.students.length && (
              <p className="notice-muted">
                尚未建立學生，可先填寫合作單位或臨時授課對象。
              </p>
            )}
          </div>
        </section>
        <section className="form-section">
          <h3>計費與付款</h3>
          <div className="form-grid">
            <Field label="計費方式">
              <select {...register("billing")}>
                {Object.entries(billingLabels).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="單價（NT$）*">
              <input
                type="number"
                min="0"
                step="0.01"
                {...register("unit_price")}
                required
              />
            </Field>
            <Field label="付款對象" hint="收款與帳單會以此付款人為準。">
              <select {...register("payer_id")}>
                <option value="">暫未指定（收款前須指定）</option>
                {data.payers
                  .filter((p) => !p.archived || p.id === v.payer_id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="收款模式">
              <select {...register("collection")}>
                <option value="self">老師自行收款</option>
                <option value="agency">工作室代收後匯入分潤</option>
              </select>
            </Field>
            {v.billing === "person" && (
              <>
                <Field label="實際計費人數">
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    step="1"
                    {...register("headcount")}
                    required
                  />
                </Field>
                <label className="checkbox-label">
                  <input type="checkbox" {...register("use_attendance")} />
                  依「出席且計費」學生自動計算人數
                </label>
              </>
            )}
            <Field label="場地租金（NT$）">
              <input
                type="number"
                min="0"
                step="0.01"
                {...register("rent")}
                required
              />
            </Field>
            <Field label="工作室抽成（%）">
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                {...register("commission")}
                required
              />
            </Field>
            <Field label="其他課程成本（NT$）">
              <input
                type="number"
                min="0"
                step="0.01"
                {...register("other_cost")}
                required
              />
            </Field>
            <Field label="取消時對外收費（NT$）">
              <input
                type="number"
                min="0"
                step="0.01"
                {...register("cancellation_fee")}
                required
              />
            </Field>
            <label className="checkbox-label">
              <input type="checkbox" {...register("waived")} />
              免收／取消收費（須先處理已收款）
            </label>
          </div>
          <div className="price-preview">
            <div>
              <small>對外總收費</small>
              <strong>{money(preview.gross)}</strong>
            </div>
            <div>
              <small>老師應收</small>
              <strong>{money(preview.teacher_due)}</strong>
            </div>
            <div>
              <small>現金成本</small>
              <strong>{money(preview.cash_cost)}</strong>
            </div>
            <div>
              <small>預計收益</small>
              <strong>{money(preview.net)}</strong>
            </div>
          </div>
          <p className="notice-muted">
            以上為一般上課預估。取消與免收依設定另計。已建立課程會保留當時價格，後續調整預設價格不會改動歷史。
          </p>
        </section>
        {!lesson && (
          <section className="form-section">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={repeat}
                onChange={(e) => setRepeat(e.target.checked)}
              />
              每週固定重複排課
            </label>
            {repeat && (
              <div className="stack" style={{ marginTop: 15 }}>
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
                              : weekdays.filter((n) => n !== i),
                          )
                        }
                      />
                      週{s}
                    </label>
                  ))}
                </div>
                <Field label="重複結束日期（最長一年）">
                  <input
                    type="date"
                    value={until}
                    min={v.starts_at?.slice(0, 10)}
                    onChange={(e) => setUntil(e.target.value)}
                    required
                  />
                </Field>
              </div>
            )}
          </section>
        )}
        <section className="form-section">
          <Field label="課程備註">
            <textarea
              {...register("notes")}
              maxLength={4000}
              placeholder="教學重點、學生狀況或付款約定…"
            />
          </Field>
          <label className="checkbox-label" style={{ marginTop: 15 }}>
            <input
              type="checkbox"
              checked={allow}
              onChange={(e) => setAllow(e.target.checked)}
            />
            {conflict
              ? "此時段已有課程；我已確認仍要安排重疊課程"
              : "若系列排課遇到重疊，仍確認安排"}
          </label>
          {conflict && !allow && (
            <div className="info-box">
              目前時間與既有課程重疊，請調整或勾選確認。
            </div>
          )}
        </section>
        {localError && (
          <div role="alert" className="error-box" style={{ marginTop: 15 }}>
            {localError}
          </div>
        )}
        <div className="form-actions">
          <Button variant="secondary" type="button" onClick={onClose}>
            取消
          </Button>
          <Button busy={busy} type="submit">
            {lesson ? "儲存變更" : repeat ? "建立重複課程" : "建立課程"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
