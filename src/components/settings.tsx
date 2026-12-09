"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Plus,
  Landmark,
  Pencil,
  ShieldCheck,
  Image as ImageIcon,
} from "lucide-react";
import type { PaymentMethod } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { cents, decimal } from "@/lib/money";
import { uploadImage, signedImage } from "@/lib/storage";
import { useApp, rpc } from "./provider";
import { Modal, Field, Button, PageTitle, Badge, Empty } from "./ui";
import { InstallAppCard } from "./pwa";
import { CatalogSettings } from "./catalog-settings";
function PrivateQr({ path }: { path: string }) {
  const { notify } = useApp(),
    [url, setUrl] = useState("");
  useEffect(() => {
    let active = true;
    signedImage(path)
      .then((url) => {
        if (active) setUrl(url);
      })
      .catch(() => notify("QR Code 讀取失敗，請重新整理重試", true));
    return () => {
      active = false;
    };
  }, [path, notify]);
  return url ? (
    <Image
      className="qr-preview"
      src={url}
      width={130}
      height={130}
      unoptimized
      alt="私人收款 QR Code"
    />
  ) : (
    <p className="notice-muted">讀取私人 QR Code…</p>
  );
}
function BankEditor({
  method,
  onClose,
}: {
  method?: PaymentMethod;
  onClose: () => void;
}) {
  const { user, busy, run, data } = useApp(),
    [file, setFile] = useState<File | null>(null),
    uploaded = useRef<string | null>(method?.qr_path ?? null),
    [id] = useState(() => method?.id ?? crypto.randomUUID());
  return (
    <Modal title={method ? "編輯收款銀行" : "新增收款銀行"} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const ok = await run(async () => {
            if (file && !uploaded.current)
              uploaded.current = await uploadImage(user!.id, "qr", file);
            return rpc("save_payment_method", {
              p_id: id,
              p_data: {
                bank_name: String(f.get("bank_name")).trim(),
                bank_code: f.get("bank_code"),
                account_name: String(f.get("account_name")).trim(),
                account_number: String(f.get("account_number")).trim(),
                notes: f.get("notes"),
                qr_path: uploaded.current,
                is_default: f.get("is_default") === "on",
                archived: f.get("archived") === "on",
              },
            });
          }, "收款方式已儲存");
          if (ok) onClose();
        }}
      >
        <div className="form-grid">
          <Field label="銀行名稱 *">
            <input
              name="bank_name"
              required
              maxLength={100}
              defaultValue={method?.bank_name}
              placeholder="例如：國泰世華銀行"
            />
          </Field>
          <Field label="銀行代碼">
            <input
              name="bank_code"
              maxLength={20}
              defaultValue={method?.bank_code}
              placeholder="013"
            />
          </Field>
          <Field label="戶名 *">
            <input
              name="account_name"
              maxLength={100}
              required
              defaultValue={method?.account_name}
            />
          </Field>
          <Field label="銀行帳號 *">
            <input
              name="account_number"
              maxLength={50}
              required
              defaultValue={method?.account_number}
              inputMode="numeric"
            />
          </Field>
          <div className="span-2">
            <Field
              label="銀行／支付 QR Code（選填）"
              hint="PNG、JPEG 或 WebP，最大 5 MB。此圖片私人儲存，產生帳單時才嵌入圖片。"
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  uploaded.current = null;
                }}
              />
            </Field>
          </div>
          <div className="span-2">
            <Field label="付款備註">
              <textarea
                name="notes"
                defaultValue={method?.notes}
                maxLength={4000}
                placeholder="轉帳後請告知帳號末五碼，謝謝。"
              />
            </Field>
          </div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              name="is_default"
              defaultChecked={
                method?.is_default ?? !data.payment_methods.length
              }
            />
            設為預設收款方式
          </label>
          {method && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                name="archived"
                defaultChecked={method.archived}
              />
              封存此收款方式
            </label>
          )}
        </div>
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy}>
            儲存收款方式
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function SettingsPage() {
  const { user, profile, data, run, busy } = useApp(),
    [bank, setBank] = useState<PaymentMethod | "new" | null>(null),
    [showQr, setShowQr] = useState<string | null>(null);
  return (
    <>
      <PageTitle
        eyebrow="MAKE IT YOURS"
        title="設定"
        description="一點個人化，讓工作更順心。"
      />
      <div className="settings-grid">
        <section className="panel">
          <div className="panel-header">
            <h2>基本資料</h2>
            <Badge tone="blue">個人工作空間</Badge>
          </div>
          <form
            className="panel-body stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              await run(async () => {
                const { error } = await supabase()
                  .from("profiles")
                  .update({
                    name: String(f.get("name")).trim(),
                    phone: String(f.get("phone")),
                    default_rate: cents(String(f.get("rate"))),
                  })
                  .eq("id", user!.id);
                if (error) throw error;
              }, "個人資料已更新");
            }}
          >
            <Field label="Email">
              <input value={user!.email ?? ""} disabled />
            </Field>
            <Field label="姓名 *">
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={profile!.name}
              />
            </Field>
            <Field label="聯絡電話">
              <input
                name="phone"
                type="tel"
                maxLength={100}
                defaultValue={profile!.phone}
              />
            </Field>
            <Field
              label="預設鐘點費（NT$）"
              hint="只用於新課程，不會改變歷史費用。"
            >
              <input
                name="rate"
                type="number"
                min="0"
                step="0.01"
                defaultValue={decimal(profile!.default_rate)}
                required
              />
            </Field>
            <Button busy={busy} type="submit">
              儲存基本資料
            </Button>
            <div className="info-box">
              <ShieldCheck size={19} />
              <span>
                資料依帳號隔離，圖片採私人存取。預設時區為台北，幣別為新台幣。
              </span>
            </div>
          </form>
        </section>
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>收款銀行與 QR Code</h2>
              <p>讓學生或合作單位知道如何付款</p>
            </div>
            <Button variant="ghost" onClick={() => setBank("new")}>
              <Plus size={16} />
              新增
            </Button>
          </div>
          <div className="panel-body stack">
            {data.payment_methods.length ? (
              data.payment_methods.map((m) => (
                <article key={m.id} className="bank-card">
                  <div
                    className="actions"
                    style={{
                      justifyContent: "space-between",
                      marginBottom: 15,
                    }}
                  >
                    <h3 style={{ display: "flex", gap: 8, margin: 0 }}>
                      <Landmark size={18} />
                      {m.bank_name}{" "}
                      <small className="muted">{m.bank_code}</small>
                    </h3>
                    <div className="actions">
                      {m.is_default && !m.archived && (
                        <Badge tone="blue">預設</Badge>
                      )}
                      {m.archived && <Badge tone="gray">已封存</Badge>}
                      <button
                        className="icon-btn"
                        onClick={() => setBank(m)}
                        aria-label={`編輯${m.bank_name}`}
                      >
                        <Pencil size={16} />
                      </button>
                    </div>
                  </div>
                  <p className="bank-account">{m.account_number}</p>
                  <p className="notice-muted">戶名：{m.account_name}</p>
                  <p
                    className="notice-muted"
                    style={{ whiteSpace: "pre-wrap" }}
                  >
                    {m.notes}
                  </p>
                  {m.qr_path &&
                    (showQr === m.id ? (
                      <PrivateQr path={m.qr_path} />
                    ) : (
                      <Button
                        variant="secondary"
                        onClick={() => setShowQr(m.id)}
                      >
                        <ImageIcon size={15} />
                        查看 QR Code
                      </Button>
                    ))}
                </article>
              ))
            ) : (
              <Empty
                title="新增你的收款方式"
                text="填寫銀行資料，上傳現有的支付 QR Code，產生帳單時就能一併附上。"
                action="新增收款銀行"
                onAction={() => setBank("new")}
              />
            )}
          </div>
        </section>
      </div>
      <CatalogSettings />
      <InstallAppCard />
      {bank && (
        <BankEditor
          method={bank === "new" ? undefined : bank}
          onClose={() => setBank(null)}
        />
      )}
    </>
  );
}
