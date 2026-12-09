"use client";
import { useState } from "react";
import Link from "next/link";
import type { CatalogItem } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { useApp } from "./provider";
import { Button, Field, Modal } from "./ui";
type Table = "class_types" | "venue_categories" | "expense_categories";
const labels: Record<Table, string> = {
  class_types: "課程類型",
  venue_categories: "場地分類",
  expense_categories: "支出類別",
};
export function CatalogSettings() {
  const { data, user, busy, run } = useApp();
  const [table, setTable] = useState<Table>("class_types"),
    [editing, setEditing] = useState<CatalogItem | "new" | null>(null),
    [id, setId] = useState("");
  const rows = [...data[table]].sort((a, b) => a.sort_order - b.sort_order);
  return (
    <section className="panel" id="categories">
      <div className="panel-header">
        <h2>常用分類</h2>
        <Button
          variant="secondary"
          onClick={() => {
            setEditing("new");
            setId(crypto.randomUUID());
          }}
        >
          新增{labels[table]}
        </Button>
      </div>
      <div className="panel-body">
        <div className="tabs">
          {Object.entries(labels).map(([key, label]) => (
            <button
              key={key}
              className={key === table ? "active" : ""}
              onClick={() => setTable(key as Table)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="catalog-list">
          {rows.map((item) => (
            <button
              className="catalog-row"
              key={item.id}
              onClick={() => {
                setEditing(item);
                setId(item.id);
              }}
            >
              <span>{item.name}</span>
              <small>
                {item.is_active ? "使用中" : "已停用"} · 排序 {item.sort_order}
              </small>
            </button>
          ))}
        </div>
        <details className="advanced-section">
          <summary>舊學生與客戶資料</summary>
          <p>歷史名單、付款關聯及出席紀錄繼續保留。</p>
          <Link className="text-btn" href="/students/">
            開啟舊資料管理
          </Link>
        </details>
      </div>
      {editing && (
        <Modal
          title={`${editing === "new" ? "新增" : "編輯"}${labels[table]}`}
          onClose={() => setEditing(null)}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const record = {
                ...(editing === "new" ? {} : editing),
                id,
                user_id: user!.id,
                name: String(f.get("name")).trim(),
                sort_order: Number(f.get("order")),
                is_active: f.get("active") === "on",
              };
              const ok = await run(async () => {
                const { error } = await supabase().from(table).upsert(record);
                if (error) throw error;
              }, "分類已儲存");
              if (ok) setEditing(null);
            }}
          >
            <Field label="名稱 *">
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={editing === "new" ? "" : editing.name}
              />
            </Field>
            <Field label="排序">
              <input
                name="order"
                type="number"
                step={1}
                required
                defaultValue={
                  editing === "new" ? rows.length + 1 : editing.sort_order
                }
              />
            </Field>
            <label className="checkbox-label">
              <input
                name="active"
                type="checkbox"
                defaultChecked={editing === "new" || editing.is_active}
              />
              啟用
            </label>
            <p className="notice-muted">
              停用後不再出現於新增選單，歷史課程保留。
            </p>
            <Button busy={busy}>儲存分類</Button>
          </form>
        </Modal>
      )}
    </section>
  );
}
