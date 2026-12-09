"use client";
import { useState } from "react";
import {
  Plus,
  Search,
  UsersRound,
  MapPin,
  Phone,
  Archive,
  Pencil,
  Building2,
  Wallet,
} from "lucide-react";
import { z } from "zod";
import { supabase } from "@/lib/supabase";
import type { Student, Venue, Payer, Organization, Lesson } from "@/lib/types";
import { cents, decimal, money, sum } from "@/lib/money";
import { dateLabel, timeLabel, minutes } from "@/lib/dates";
import { lessonPaid } from "@/lib/finance";
import { useApp, rpc } from "./provider";
import {
  Button,
  Field,
  Modal,
  Empty,
  PageTitle,
  Badge,
  venueLabels,
  billingLabels,
  statusLabels,
} from "./ui";
import { LessonDetail } from "./lesson-detail";
import { PlaceEditor } from "./place-editor";
type Entity = Student | Venue | Payer | Organization;
type EntityTable = "students" | "venues" | "payers" | "organizations";
const labels = {
  students: "學生",
  venues: "場地",
  payers: "付款人",
  organizations: "合作單位",
};
type Definition = {
  key: string;
  label: string;
  type?: string;
  options?: Record<string, string>;
  required?: boolean;
  value?: string;
};
const definitions: Record<EntityTable, Definition[]> = {
  students: [
    { key: "name", label: "姓名", required: true },
    { key: "phone", label: "電話", type: "tel" },
    { key: "line", label: "LINE 聯絡資訊" },
    { key: "category", label: "課程種類" },
    { key: "default_rate", label: "預設單堂費（NT$）", type: "money" },
    { key: "venue_id", label: "預設上課場地", type: "venues" },
  ],
  payers: [
    { key: "name", label: "付款人名稱", required: true },
    {
      key: "kind",
      label: "付款人類型",
      options: { person: "個人／家長", organization: "組織／單位" },
    },
    { key: "contact", label: "聯絡方式" },
  ],
  organizations: [
    { key: "name", label: "合作單位名稱", required: true },
    { key: "contact", label: "聯絡方式" },
    { key: "payer_id", label: "對應付款人", type: "payers" },
  ],
  venues: [
    { key: "name", label: "場地名稱", required: true },
    { key: "kind", label: "場地類型", options: venueLabels },
    { key: "city", label: "縣市" },
    { key: "address", label: "詳細地址" },
    { key: "contact", label: "聯絡人" },
    { key: "phone", label: "聯絡電話", type: "tel" },
    { key: "color", label: "行事曆顏色", type: "color", value: "#3478f6" },
    { key: "organization_id", label: "管理合作單位", type: "organizations" },
    { key: "payer_id", label: "預設付款對象", type: "payers" },
    { key: "billing", label: "預設計費方式", options: billingLabels },
    { key: "default_rate", label: "預設鐘點費（NT$）", type: "money" },
    {
      key: "default_session_rate",
      label: "預設單堂／人頭費（NT$）",
      type: "money",
    },
    {
      key: "default_minutes",
      label: "預設上課分鐘數",
      type: "number",
      value: "60",
    },
    {
      key: "collection",
      label: "收款模式",
      options: { self: "老師自行收款", agency: "工作室代收後匯入分潤" },
    },
    { key: "rent", label: "每堂場租（NT$）", type: "money" },
    { key: "commission_bps", label: "工作室抽成（%）", type: "percent" },
  ],
};
export function EntityEditor({
  table,
  entity,
  onClose,
}: {
  table: EntityTable;
  entity?: Entity;
  onClose: () => void;
}) {
  if (table === "venues" || table === "payers")
    return (
      <PlaceEditor
        table={table}
        entity={entity as Venue | Payer | undefined}
        onClose={onClose}
      />
    );
  return <LegacyEntityEditor table={table} entity={entity} onClose={onClose} />;
}
function LegacyEntityEditor({
  table,
  entity,
  onClose,
}: {
  table: EntityTable;
  entity?: Entity;
  onClose: () => void;
}) {
  const { data, user, busy, run } = useApp();
  const [entityId] = useState(() => entity?.id ?? crypto.randomUUID());
  const original = (entity ?? {}) as unknown as Record<string, unknown>;
  const [selectedPayers, setSelectedPayers] = useState(
    data.student_payers
      .filter((p) => p.student_id === entity?.id)
      .map((p) => p.payer_id),
  );
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await run(async () => {
      const record: Record<string, unknown> = {
        id: entityId,
        user_id: user!.id,
        archived: f.get("archived") === "on",
        notes: String(f.get("notes") ?? "").trim(),
      };
      for (const field of definitions[table]) {
        const value = String(f.get(field.key) ?? "").trim();
        if (field.required)
          z.string().min(1, "請填寫名稱").max(100).parse(value);
        record[field.key] =
          field.type === "money"
            ? cents(value || "0")
            : field.type === "percent"
              ? cents(value || "0")
              : field.type === "number"
                ? Number(value)
                : ["venues", "organizations", "payers"].includes(
                      field.type ?? "",
                    )
                  ? value || null
                  : value;
      }
      if (table === "students") {
        await rpc("save_student", {
          p_id: record.id,
          p_data: record,
          p_payer_ids: selectedPayers,
        });
      } else {
        const { error } = await supabase().from(table).upsert(record);
        if (error) throw error;
      }
    }, `已儲存${labels[table]}`);
    if (ok) onClose();
  };
  return (
    <Modal
      title={`${entity ? "編輯" : "新增"}${labels[table]}`}
      onClose={onClose}
      wide={table === "venues"}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          {definitions[table].map((field) => {
            const stored = original[field.key];
            const value =
              stored == null
                ? (field.value ??
                  (["money", "percent"].includes(field.type ?? "") ? "0" : ""))
                : ["money", "percent"].includes(field.type ?? "")
                  ? decimal(Number(stored))
                  : String(stored);
            const source =
              field.type === "venues"
                ? data.venues
                : field.type === "payers"
                  ? data.payers
                  : field.type === "organizations"
                    ? data.organizations
                    : null;
            return (
              <Field
                label={field.label + (field.required ? " *" : "")}
                key={field.key}
              >
                {field.options ? (
                  <select
                    name={field.key}
                    defaultValue={value || Object.keys(field.options)[0]}
                    onChange={
                      table === "venues" && field.key === "kind" && !entity
                        ? (e) => {
                            const input =
                              e.currentTarget.form?.elements.namedItem("color");
                            if (input instanceof HTMLInputElement)
                              input.value = (
                                {
                                  community: "#3478f6",
                                  center: "#46a78e",
                                  studio: "#9b7acc",
                                  other: "#da9d53",
                                } as Record<string, string>
                              )[e.target.value];
                          }
                        : undefined
                    }
                  >
                    {Object.entries(field.options).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                ) : source ? (
                  <select name={field.key} defaultValue={value}>
                    <option value="">未指定</option>
                    {source
                      .filter((v) => !v.archived || v.id === value)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                  </select>
                ) : (
                  <input
                    name={field.key}
                    defaultValue={value}
                    type={
                      ["money", "percent", "number"].includes(field.type ?? "")
                        ? "number"
                        : (field.type ?? "text")
                    }
                    min={field.type === "number" ? 1 : 0}
                    max={
                      field.type === "percent"
                        ? 100
                        : field.type === "number"
                          ? 1440
                          : undefined
                    }
                    step={field.type === "number" ? "1" : "0.01"}
                    required={field.required}
                    maxLength={field.key === "address" ? 500 : 100}
                  />
                )}
              </Field>
            );
          })}
          <Field label="備註">
            <textarea
              name="notes"
              defaultValue={String(original.notes ?? "")}
              maxLength={4000}
            />
          </Field>
          {table === "students" && (
            <Field
              label="關聯付款人"
              hint="可連結多位付款人；課程仍可指定其他付款人。"
            >
              <div className="attendees">
                {data.payers
                  .filter((p) => !p.archived || selectedPayers.includes(p.id))
                  .map((p) => (
                    <label key={p.id} className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={selectedPayers.includes(p.id)}
                        onChange={(e) =>
                          setSelectedPayers(
                            e.target.checked
                              ? [...selectedPayers, p.id]
                              : selectedPayers.filter((x) => x !== p.id),
                          )
                        }
                      />
                      {p.name}
                    </label>
                  ))}
                {!data.payers.length && (
                  <small className="muted">可先從付款人分頁建立資料。</small>
                )}
              </div>
            </Field>
          )}
          {entity && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                name="archived"
                defaultChecked={entity.archived}
              />
              封存（保留所有歷史課程與帳目）
            </label>
          )}
        </div>
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy}>
            儲存{labels[table]}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function EntitiesPage({
  initialTable,
}: {
  initialTable: "students" | "venues";
}) {
  const { data, user, busy, run } = useApp();
  const [table, setTable] = useState<EntityTable>(initialTable),
    [search, setSearch] = useState(""),
    [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Entity | "new" | null>(null),
    [detail, setDetail] = useState<Entity | null>(null),
    [lesson, setLesson] = useState<Lesson | null>(null);
  const sources: EntityTable[] =
    initialTable === "students"
      ? ["students", "payers"]
      : ["venues", "payers", "organizations"];
  const items = data[table].filter(
    (v) =>
      (showArchived || !v.archived) &&
      [v.name, "phone" in v ? v.phone : "", "contact" in v ? v.contact : ""]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const lessonList = detail
    ? data.lessons
        .filter((l) =>
          table === "students"
            ? data.lesson_attendees.some(
                (a) =>
                  a.lesson_id === l.id &&
                  a.student_id === detail.id &&
                  !a.archived,
              )
            : table === "venues"
              ? l.venue_id === detail.id
              : table === "payers"
                ? l.payer_id === detail.id
                : l.organization_id === detail.id,
        )
        .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
    : [];
  const archive = async () => {
    if (
      !detail ||
      !window.confirm(
        `確定${detail.archived ? "恢復" : "封存"}「${detail.name}」？歷史課程與帳目都會保留。`,
      )
    )
      return;
    const ok = await run(
      async () => {
        const { error } = await supabase()
          .from(table)
          .update({ archived: !detail.archived })
          .eq("id", detail.id)
          .eq("user_id", user!.id);
        if (error) throw error;
      },
      detail.archived ? "已恢復" : "已封存",
    );
    if (ok) setDetail(null);
  };
  return (
    <>
      <PageTitle
        eyebrow={
          initialTable === "students"
            ? "PEOPLE & CONNECTIONS"
            : "PLACES & PARTNERS"
        }
        title={
          initialTable === "students" ? "舊學生與客戶紀錄" : "場地與付款人"
        }
        description={
          initialTable === "students"
            ? "每一段教學關係，都值得好好記錄。"
            : "不論在哪裡上課，都有條不紊。"
        }
      >
        <Button onClick={() => setEditing("new")}>
          <Plus size={17} />
          新增{labels[table]}
        </Button>
      </PageTitle>
      <div className="tabs">
        {sources.map((t) => (
          <button
            key={t}
            className={t === table ? "active" : ""}
            onClick={() => {
              setTable(t);
              setSearch("");
            }}
          >
            {labels[t]}
            {t === "students" ? "與客戶" : "管理"}{" "}
            <span className="muted">
              {data[t].filter((x) => !x.archived).length}
            </span>
          </button>
        ))}
      </div>
      <div className="toolbar">
        <div className="search-input">
          <Search size={17} />
          <input
            aria-label={`搜尋${labels[table]}`}
            placeholder={`搜尋${labels[table]}名稱、聯絡資訊…`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <label className="checkbox-label muted">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          顯示封存資料
        </label>
        <span className="inline-total">共 {items.length} 筆資料</span>
      </div>
      {!items.length ? (
        <div className="panel">
          <Empty
            title={`還沒有${labels[table]}資料`}
            text={
              search
                ? "試著調整搜尋條件。"
                : `新增${labels[table]}，讓排課與收款更方便。`
            }
            action={`新增${labels[table]}`}
            onAction={() => setEditing("new")}
          />
        </div>
      ) : (
        <div className="card-grid">
          {items.map((v) => (
            <button
              key={v.id}
              className="entity-card"
              onClick={() => setDetail(v)}
            >
              <div className="entity-card-head">
                <div
                  className="avatar"
                  style={
                    "color" in v
                      ? {
                          background: v.color + "16",
                          color: v.color,
                          borderColor: v.color + "22",
                          borderRadius: 11,
                        }
                      : { borderRadius: 11 }
                  }
                >
                  {table === "venues" ? (
                    <MapPin size={21} />
                  ) : table === "organizations" ? (
                    <Building2 size={21} />
                  ) : table === "payers" ? (
                    <Wallet size={21} />
                  ) : (
                    <UsersRound size={21} />
                  )}
                </div>
                <div>
                  <h3>{v.name}</h3>
                  <small>
                    {table === "venues"
                      ? (data.venue_categories.find(
                          (c) => c.id === (v as Venue).category_id,
                        )?.name ?? venueLabels[(v as Venue).kind])
                      : table === "students"
                        ? (v as Student).category || "尚未設定課程種類"
                        : table === "payers"
                          ? (v as Payer).kind === "person"
                            ? "個人／家長"
                            : "組織／單位"
                          : "合作夥伴"}
                  </small>
                </div>
                {v.archived && <Badge tone="gray">已封存</Badge>}
              </div>
              <p>
                <Phone size={13} />
                {"phone" in v
                  ? v.phone || "尚未填寫電話"
                  : v.contact || "尚未填寫聯絡資訊"}
              </p>
              {table === "venues" && (
                <p>
                  <MapPin size={13} />
                  {(v as Venue).city} {(v as Venue).address || "尚未填寫地址"}
                </p>
              )}
              <div className="entity-card-footer">
                <span>
                  {table === "students"
                    ? "預設單堂費"
                    : table === "venues"
                      ? "預設鐘點費"
                      : "保留獨立付款與聯絡資訊"}
                </span>
                <strong>
                  {"default_rate" in v ? money(v.default_rate) : "查看詳細資料"}
                </strong>
              </div>
            </button>
          ))}
        </div>
      )}
      {editing && (
        <EntityEditor
          key={editing === "new" ? "new" : editing.id}
          table={table}
          entity={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {detail && !editing && !lesson && (
        <Modal title={detail.name} wide onClose={() => setDetail(null)}>
          <div className="actions">
            <Button variant="secondary" onClick={() => setEditing(detail)}>
              <Pencil size={15} />
              編輯資料
            </Button>
            <Button variant="ghost" busy={busy} onClick={archive}>
              <Archive size={15} />
              {detail.archived ? "恢復" : "封存"}
            </Button>
          </div>
          <p
            className="notice-muted"
            style={{ marginTop: 18, whiteSpace: "pre-wrap" }}
          >
            {detail.notes || "尚無備註"}
          </p>
          <div className="detail-summary">
            <div>
              <small>累積已完成課程</small>
              <strong>
                {lessonList.filter((l) => l.status === "completed").length} 堂
              </strong>
            </div>
            <div>
              <small>累積授課時數</small>
              <strong>
                {lessonList
                  .filter((l) => l.status === "completed")
                  .reduce((a, l) => a + minutes(l.starts_at, l.ends_at), 0) /
                  60}{" "}
                小時
              </strong>
            </div>
            <div>
              <small>目前已收款</small>
              <strong>
                {money(sum(lessonList.map((l) => lessonPaid(data, l))))}
              </strong>
            </div>
          </div>
          <div className="detail-summary">
            <div>
              <small>已產生應收</small>
              <strong>
                {money(
                  sum(
                    data.receivables
                      .filter(
                        (r) =>
                          r.recognized_on &&
                          lessonList.some((l) => l.id === r.lesson_id),
                      )
                      .map((r) => r.amount),
                  ),
                )}
              </strong>
            </div>
            <div>
              <small>尚未收款</small>
              <strong>
                {money(
                  sum(
                    data.receivables
                      .filter(
                        (r) =>
                          r.recognized_on &&
                          lessonList.some((l) => l.id === r.lesson_id),
                      )
                      .map((r) =>
                        Math.max(
                          0,
                          r.amount -
                            lessonPaid(
                              data,
                              lessonList.find((l) => l.id === r.lesson_id)!,
                            ),
                        ),
                      ),
                  ),
                )}
              </strong>
            </div>
          </div>
          <h3>課程紀錄與未來排課</h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>課程</th>
                  <th>日期</th>
                  <th>狀態</th>
                  <th className="right">應收</th>
                </tr>
              </thead>
              <tbody>
                {lessonList.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <button className="text-btn" onClick={() => setLesson(l)}>
                        {l.name}
                      </button>
                    </td>
                    <td>
                      {dateLabel(l.starts_at)}
                      <small>
                        {timeLabel(l.starts_at)}–{timeLabel(l.ends_at)}
                      </small>
                    </td>
                    <td>
                      <Badge tone={l.status === "completed" ? "green" : "blue"}>
                        {statusLabels[l.status]}
                      </Badge>
                    </td>
                    <td className="amount">{money(l.teacher_due)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!lessonList.length && (
              <Empty
                title="還沒有課程紀錄"
                text="新增相關課程後，紀錄與統計會自動顯示在這裡。"
              />
            )}
          </div>
          <p className="notice-muted">
            團體課的應收與已收款為整堂課總額；個別學生不會各自重複計算一筆收入。
          </p>
        </Modal>
      )}
      {lesson && (
        <LessonDetail
          lesson={data.lessons.find((l) => l.id === lesson.id) ?? lesson}
          onClose={() => setLesson(null)}
        />
      )}
    </>
  );
}
