"use client";
import { useState } from "react";
import type { Payer, Venue, SettlementDefaults } from "@/lib/types";
import { cents, decimal } from "@/lib/money";
import { supabase, errorText } from "@/lib/supabase";
import { useApp, rpc } from "./provider";
import { Modal, Field, Button, venueLabels } from "./ui";
import { ColorPicker, SettlementFields } from "./settlement-fields";
export function PlaceEditor({
  table,
  entity,
  onClose,
}: {
  table: "venues" | "payers";
  entity?: Venue | Payer;
  onClose: () => void;
}) {
  const { data, user, busy, run } = useApp();
  const venue = table === "venues" ? (entity as Venue | undefined) : undefined;
  const [id] = useState(() => entity?.id ?? crypto.randomUUID()),
    [error, setError] = useState("");
  const [color, setColor] = useState(venue?.color ?? "#3469ef"),
    [billing, setBilling] = useState<string>(
      venue?.billing === "organization"
        ? "hourly"
        : (venue?.billing ?? "session"),
    ),
    [rules, setRules] = useState<SettlementDefaults>(entity ?? {});
  const categories = data.venue_categories.filter(
    (c) => c.is_active || c.id === venue?.category_id,
  );
  return (
    <Modal
      title={`${entity ? "編輯" : "新增"}${table === "venues" ? "場地" : "付款人"}`}
      wide
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          const f = new FormData(e.currentTarget);
          try {
            const name = String(f.get("name")).trim();
            if (!name) throw new Error("請填寫名稱");
            const common = {
              ...entity,
              ...rules,
              id,
              user_id: user!.id,
              name,
              notes: String(f.get("notes") ?? ""),
              archived: f.get("archived") === "on",
            };
            const ok = await run(async () => {
              if (table === "payers") {
                const { error } = await supabase()
                  .from("payers")
                  .upsert({
                    ...common,
                    kind: f.get("kind"),
                    contact: f.get("contact"),
                  });
                if (error) throw error;
                return;
              }
              const cat = String(f.get("category")),
                category = categories.find((c) => c.id === cat),
                price = cents(String(f.get("price")));
              return rpc("save_venue", {
                p_id: id,
                p_data: {
                  ...common,
                  kind:
                    category?.legacy_kind ?? cat.replace("__", "") ?? "other",
                  category_id: cat.startsWith("__") ? null : cat,
                  color,
                  billing,
                  address: f.get("address"),
                  payer_id: f.get("payer_id") || null,
                  organization_id: f.get("organization_id") || null,
                  default_rate:
                    billing === "hourly"
                      ? price
                      : (venue?.default_rate ?? price),
                  default_session_rate:
                    billing !== "hourly"
                      ? price
                      : (venue?.default_session_rate ?? price),
                  default_minutes: Number(f.get("minutes") || 60),
                  collection: venue?.collection ?? "self",
                  rent: venue?.rent ?? 0,
                  commission_bps: venue?.commission_bps ?? 0,
                },
              });
            }, "已儲存");
            if (ok) onClose();
          } catch (e) {
            setError(errorText(e));
          }
        }}
      >
        <div className="form-grid">
          <Field label={table === "venues" ? "場地名稱 *" : "付款人名稱 *"}>
            <input
              name="name"
              defaultValue={entity?.name}
              maxLength={100}
              required
            />
          </Field>
          {table === "venues" ? (
            <>
              <Field label="場地分類">
                <select
                  name="category"
                  defaultValue={
                    venue?.category_id ??
                    categories.find(
                      (c) => c.legacy_kind === (venue?.kind ?? "community"),
                    )?.id ??
                    `__${venue?.kind ?? "community"}`
                  }
                >
                  {Object.entries(venueLabels)
                    .filter(
                      ([k]) =>
                        !data.venue_categories.length ||
                        (venue &&
                          !venue.category_id &&
                          venue.kind === k &&
                          !categories.some((c) => c.legacy_kind === k)),
                    )
                    .map(([k, v]) => (
                      <option key={k} value={`__${k}`}>
                        {v}
                      </option>
                    ))}
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {!c.is_active ? "（已停用）" : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="span-2">
                <Field label="授課地址">
                  <input
                    name="address"
                    maxLength={500}
                    defaultValue={venue?.address}
                  />
                </Field>
              </div>
              <Field label="預設付款人">
                <select name="payer_id" defaultValue={venue?.payer_id ?? ""}>
                  <option value="">自動使用場地名稱</option>
                  {data.payers
                    .filter((p) => !p.archived || p.id === venue?.payer_id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="合作單位（選填）">
                <select
                  name="organization_id"
                  defaultValue={venue?.organization_id ?? ""}
                >
                  <option value="">無</option>
                  {data.organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="預設計費方式">
                <select
                  value={billing}
                  onChange={(e) => setBilling(e.target.value)}
                >
                  <option value="session">按堂計費</option>
                  <option value="person">按人數計費</option>
                  <option value="hourly">鐘點費</option>
                </select>
              </Field>
              <Field label="預設課程費用（NT$）*">
                <input
                  name="price"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  defaultValue={decimal(
                    venue
                      ? ["session", "person"].includes(venue.billing)
                        ? venue.default_session_rate
                        : venue.default_rate
                      : 0,
                  )}
                />
              </Field>
              <Field label="預設課程分鐘數">
                <input
                  name="minutes"
                  type="number"
                  min={1}
                  max={1440}
                  defaultValue={venue?.default_minutes ?? 60}
                />
              </Field>
              <ColorPicker label="場地顏色" value={color} onChange={setColor} />
            </>
          ) : (
            <>
              <Field label="付款人類型">
                <select name="kind" defaultValue={entity?.kind ?? "person"}>
                  <option value="person">個人／家長</option>
                  <option value="organization">單位</option>
                </select>
              </Field>
              <div className="span-2">
                <Field label="聯絡方式">
                  <input
                    name="contact"
                    maxLength={500}
                    defaultValue={
                      entity && "contact" in entity ? entity.contact : ""
                    }
                  />
                </Field>
              </div>
            </>
          )}
        </div>
        <details className="advanced-section" open={!entity}>
          <summary>結算與提醒預設</summary>
          <SettlementFields value={rules} onChange={setRules} />
        </details>
        <Field label="備註">
          <textarea
            name="notes"
            defaultValue={entity?.notes}
            maxLength={4000}
          />
        </Field>
        {entity && (
          <label className="checkbox-label">
            <input
              name="archived"
              type="checkbox"
              defaultChecked={entity.archived}
            />
            停用，保留歷史紀錄
          </label>
        )}
        {error && (
          <div className="error-box" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button busy={busy}>
            儲存{table === "venues" ? "場地" : "付款人"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
