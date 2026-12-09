"use client";
import { useEffect, useState } from "react";
import { Download, Image as ImageIcon, FileCheck2 } from "lucide-react";
import type { Invoice, InvoiceItem } from "@/lib/types";
import { money, sum } from "@/lib/money";
import { allocated, download } from "@/lib/finance";
import { dateLabel, localDate, minutes, rangeFor, today } from "@/lib/dates";
import { invoiceImages } from "@/lib/invoice-image";
import { errorText } from "@/lib/supabase";
import { useApp, rpc } from "./provider";
import { Modal, Field, Button } from "./ui";
export function InvoicePictures({
  invoice,
  items,
}: {
  invoice: Invoice;
  items: InvoiceItem[];
}) {
  const { data } = useApp();
  const [blobs, setBlobs] = useState<Blob[]>([]),
    [urls, setUrls] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(
    () => () => urls.forEach((url) => URL.revokeObjectURL(url)),
    [urls],
  );
  const generate = async () => {
    setBusy(true);
    setError("");
    try {
      const images = await invoiceImages({ invoice, items, data });
      setBlobs(images);
      setUrls(images.map((blob) => URL.createObjectURL(blob)));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack" style={{ marginTop: 20 }}>
      <div className="actions">
        <Button
          type="button"
          variant="secondary"
          busy={busy}
          onClick={generate}
        >
          <ImageIcon size={16} />
          {blobs.length ? "重新產生圖片" : "產生 PNG 預覽"}
        </Button>
        {blobs.map((blob, i) => (
          <Button
            type="button"
            key={i}
            onClick={() =>
              download(
                `${invoice.number}${blobs.length > 1 ? `-${i + 1}` : ""}.png`,
                blob,
              )
            }
          >
            <Download size={16} />
            下載 PNG{blobs.length > 1 ? ` ${i + 1}` : ""}
          </Button>
        ))}
      </div>
      {error && (
        <div role="alert" className="error-box">
          {error}
        </div>
      )}
      {urls.map((url, i) => (
        <div key={url} className="invoice-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={`收款帳單預覽，第 ${i + 1} 頁`} />
        </div>
      ))}
      <p className="notice-muted">
        只包含此付款人的課程與收款資訊。長帳單每 35
        堂分成一張圖片，圖片不包含網站導覽列。手機可下載後傳送至 LINE。
      </p>
    </div>
  );
}
export function InvoiceBuilder({
  lessonId,
  payerId,
  receivableIds,
  dueOn,
  initialTitle,
  onClose,
}: {
  lessonId?: string;
  payerId?: string;
  receivableIds?: string[];
  dueOn?: string;
  initialTitle?: string;
  onClose: () => void;
}) {
  const { data, profile, user, run, busy } = useApp();
  const [requestId] = useState(() => crypto.randomUUID());
  const lesson = data.lessons.find((l) => l.id === lessonId),
    initial = data.receivables.find((r) => r.lesson_id === lessonId);
  const targetDates = data.lessons
    .filter((l) =>
      data.receivables.some(
        (r) => r.lesson_id === l.id && receivableIds?.includes(r.id),
      ),
    )
    .map((l) => localDate(l.starts_at))
    .sort();
  const [payer, setPayer] = useState(payerId ?? lesson?.payer_id ?? ""),
    [from, setFrom] = useState(
      lesson
        ? localDate(lesson.starts_at)
        : (targetDates[0] ?? rangeFor("month")[0]),
    ),
    [to, setTo] = useState(
      lesson
        ? localDate(lesson.starts_at)
        : (targetDates.at(-1) ?? rangeFor("month")[1]),
    );
  const [student, setStudent] = useState(""),
    [organization, setOrganization] = useState(""),
    [selected, setSelected] = useState<string[]>(
      initial ? [initial.id] : (receivableIds ?? []),
    ),
    [title, setTitle] = useState(
      initialTitle ?? lesson?.name ?? "課程月結收款通知",
    ),
    [due, setDue] = useState(dueOn ?? lesson?.due_date ?? today()),
    [notes, setNotes] = useState(""),
    [bankId, setBankId] = useState(
      data.payment_methods.find((m) => m.is_default && !m.archived)?.id ?? "",
    ),
    [saved, setSaved] = useState(false);
  const eligible = data.receivables
    .filter(
      (r) =>
        r.payer_id === payer &&
        data.lessons.some(
          (l) =>
            l.id === r.lesson_id &&
            localDate(l.starts_at) >= from &&
            localDate(l.starts_at) <= to &&
            (!organization || l.organization_id === organization) &&
            (!student ||
              data.lesson_attendees.some(
                (a) =>
                  a.lesson_id === l.id &&
                  a.student_id === student &&
                  !a.archived,
              )),
        ),
    )
    .sort((a, b) =>
      data.lessons
        .find((l) => l.id === a.lesson_id)!
        .starts_at.localeCompare(
          data.lessons.find((l) => l.id === b.lesson_id)!.starts_at,
        ),
    );
  const isBilled = (id: string) =>
    data.invoice_items.some(
      (i) =>
        i.receivable_id === id &&
        data.invoices.some((inv) => inv.id === i.invoice_id && !inv.voided_at),
    );
  const chosen = eligible.filter((r) => selected.includes(r.id));
  const preview: Invoice = {
    id: requestId,
    user_id: user!.id,
    created_at: new Date().toISOString(),
    updated_at: "",
    number: "CF-PREVIEW",
    payer_id: payer,
    title,
    due_on: due,
    total: sum(chosen.map((r) => r.amount)),
    teacher_name: profile!.name,
    payer_name: data.payers.find((p) => p.id === payer)?.name ?? "",
    bank_snapshot: data.payment_methods.find((m) => m.id === bankId) ?? null,
    notes,
    voided_at: null,
  };
  const items: InvoiceItem[] = chosen.map((r) => {
    const l = data.lessons.find((l) => l.id === r.lesson_id)!;
    return {
      id: r.id,
      user_id: user!.id,
      created_at: "",
      updated_at: "",
      invoice_id: requestId,
      receivable_id: r.id,
      lesson_id: l.id,
      description: l.name,
      starts_at: l.starts_at,
      minutes: minutes(l.starts_at, l.ends_at),
      amount: r.amount,
    };
  });
  const fingerprint = JSON.stringify([
    payer,
    from,
    to,
    selected,
    title,
    due,
    notes,
    bankId,
    chosen.map((r) => [r.id, r.amount]),
  ]);
  if (saved) {
    const invoice = data.invoices.find((i) => i.id === requestId);
    return (
      <Modal title="帳單已儲存" wide onClose={onClose}>
        {invoice ? (
          <InvoiceDetailContent invoice={invoice} />
        ) : (
          <p className="info-box">帳單已儲存，請關閉並重新整理後查看。</p>
        )}
      </Modal>
    );
  }
  return (
    <Modal
      title={lessonId ? "單堂課收款帳單" : "產生月結／自訂帳單"}
      wide
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!chosen.length) return;
          const ok = await run(
            () =>
              rpc("create_invoice", {
                p_id: requestId,
                p_payer_id: payer,
                p_title: title,
                p_due_on: due,
                p_receivable_ids: chosen.map((r) => r.id),
                p_bank_id: bankId || null,
                p_notes: notes,
              }),
            "帳單已儲存，明細價格已保留",
          );
          if (ok) setSaved(true);
        }}
      >
        <div className="form-grid">
          <Field label="付款人 *">
            <select
              value={payer}
              onChange={(e) => {
                setPayer(e.target.value);
                setSelected([]);
              }}
              required
            >
              <option value="">請選擇付款人</option>
              {data.payers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="帳單名稱 *">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
              required
            />
          </Field>
          <Field label="起始日期">
            <input
              type="date"
              value={from}
              max={to}
              onChange={(e) => {
                setFrom(e.target.value);
                setSelected([]);
              }}
              required
            />
          </Field>
          <Field label="結束日期">
            <input
              type="date"
              value={to}
              min={from}
              onChange={(e) => {
                setTo(e.target.value);
                setSelected([]);
              }}
              required
            />
          </Field>
          <details className="advanced-section span-2">
            <summary>舊學生與合作單位篩選</summary>
            <div className="form-grid">
              <Field label="學生篩選">
                <select
                  value={student}
                  onChange={(e) => {
                    setStudent(e.target.value);
                    setSelected([]);
                  }}
                >
                  <option value="">所有學生</option>
                  {data.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="合作單位篩選">
                <select
                  value={organization}
                  onChange={(e) => {
                    setOrganization(e.target.value);
                    setSelected([]);
                  }}
                >
                  <option value="">所有單位</option>
                  {data.organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </details>
          <Field label="收款銀行">
            <select value={bankId} onChange={(e) => setBankId(e.target.value)}>
              <option value="">暫不附銀行資料</option>
              {data.payment_methods
                .filter((m) => !m.archived)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.bank_name} · {m.account_name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="繳款期限 *">
            <input
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              required
            />
          </Field>
        </div>
        <section className="form-section">
          <div className="actions" style={{ justifyContent: "space-between" }}>
            <h3>選擇課程明細</h3>
            <Button
              type="button"
              variant="ghost"
              onClick={() =>
                setSelected(
                  eligible.filter((r) => !isBilled(r.id)).map((r) => r.id),
                )
              }
            >
              全選可開立課程
            </Button>
          </div>
          <div className="invoice-select">
            {eligible.map((r) => {
              const l = data.lessons.find((l) => l.id === r.lesson_id)!,
                billed = isBilled(r.id);
              return (
                <label key={r.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(r.id) && !billed}
                    disabled={billed}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, r.id]
                          : selected.filter((id) => id !== r.id),
                      )
                    }
                  />
                  <span>
                    {l.name}
                    <small>
                      {dateLabel(l.starts_at)} ·{" "}
                      {minutes(l.starts_at, l.ends_at) / 60} 小時
                      {billed
                        ? " · 已有有效帳單"
                        : !r.recognized_on
                          ? " · 尚未完成（預收）"
                          : ""}
                    </small>
                  </span>
                  <strong>{money(r.amount)}</strong>
                </label>
              );
            })}
            {!eligible.length && (
              <p className="empty muted">請選擇付款人或調整日期範圍。</p>
            )}
          </div>
          <div className="detail-summary">
            <div>
              <small>應收金額</small>
              <strong>{money(preview.total)}</strong>
            </div>
            <div>
              <small>已收金額</small>
              <strong>
                {money(sum(chosen.map((r) => allocated(data, r.id))))}
              </strong>
            </div>
            <div>
              <small>待收金額</small>
              <strong>
                {money(
                  preview.total - sum(chosen.map((r) => allocated(data, r.id))),
                )}
              </strong>
            </div>
          </div>
        </section>
        <Field label="帳單備註">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={4000}
          />
        </Field>
        {chosen.length > 0 && (
          <div key={fingerprint}>
            <InvoicePictures invoice={preview} items={items} />
            <p className="notice-muted">
              以上為尚未儲存的預覽。儲存後可在歷史帳單中重新查看與下載。
            </p>
          </div>
        )}
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            關閉
          </Button>
          <Button
            type="submit"
            busy={busy}
            disabled={!chosen.length || chosen.some((r) => isBilled(r.id))}
          >
            <FileCheck2 size={16} />
            儲存帳單
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function InvoiceDetailContent({ invoice }: { invoice: Invoice }) {
  const { data } = useApp();
  // Stable reference avoids discarding a generated preview on unrelated state changes.
  const items = data.invoice_items
    .filter((i) => i.invoice_id === invoice.id)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return (
    <>
      <div className="detail-grid">
        <div className="detail-item">
          <small>帳單編號</small>
          <span>{invoice.number}</span>
        </div>
        <div className="detail-item">
          <small>付款人</small>
          <span>{invoice.payer_name}</span>
        </div>
        <div className="detail-item">
          <small>繳款期限</small>
          <span>{invoice.due_on}</span>
        </div>
        <div className="detail-item">
          <small>狀態</small>
          <span>
            {invoice.voided_at ? "已作廢（僅供歷史查詢）" : "有效帳單"}
          </span>
        </div>
      </div>
      <div className="table-scroll" style={{ marginTop: 20 }}>
        <table>
          <thead>
            <tr>
              <th>課程</th>
              <th>日期</th>
              <th className="right">應收</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td>{i.description}</td>
                <td>{dateLabel(i.starts_at)}</td>
                <td className="amount">{money(i.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="detail-summary">
        <div>
          <small>帳單總額</small>
          <strong>{money(invoice.total)}</strong>
        </div>
        <div>
          <small>目前已收</small>
          <strong>
            {money(sum(items.map((i) => allocated(data, i.receivable_id))))}
          </strong>
        </div>
      </div>
      {invoice.voided_at ? (
        <p className="error-box">此帳單已作廢，請勿使用舊圖片收款。</p>
      ) : (
        <InvoicePictures invoice={invoice} items={items} />
      )}
    </>
  );
}
