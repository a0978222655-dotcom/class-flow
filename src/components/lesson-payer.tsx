"use client";
import { useRef, useState } from "react";
import type { Lesson } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { useApp, rpc } from "./provider";
import { Button, Field, Modal } from "./ui";

export function LessonPayer({
  lesson,
  onClose,
}: {
  lesson: Lesson;
  onClose: () => void;
}) {
  const { data, user, busy, run, refresh } = useApp();
  const organization = data.organizations.find(
    (o) => o.id === lesson.organization_id,
  );
  const candidates = data.payers.filter((p) => !p.archived);
  const [mode, setMode] = useState(candidates.length ? "existing" : "new");
  const [payer, setPayer] = useState(organization?.payer_id ?? "");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const requestedPayer = useRef<string | null>(null);
  const newId = useRef(crypto.randomUUID());
  return (
    <Modal title="指定這堂課的付款人" onClose={onClose}>
      <p className="notice-muted">
        「{lesson.name}
        」尚未指定付款人。請選擇實際付款的學生、家長或合作單位，設定後即可在上課前登記預收款。
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (uncertain) return;
          const f = new FormData(e.currentTarget);
          const selected = mode === "new" ? newId.current : payer;
          const name = String(f.get("name") ?? "").trim();
          if (!selected || (mode === "new" && !name)) {
            setError("請選擇付款人或填寫新付款人名稱。");
            return;
          }
          setError("");
          requestedPayer.current = selected;
          await run(
            async () => {
              if (mode === "new") {
                const { error } = await supabase()
                  .from("payers")
                  .upsert({
                    id: newId.current,
                    user_id: user!.id,
                    name,
                    kind: f.get("kind"),
                  });
                if (error) throw error;
              }
              return rpc("save_lesson", {
                p_id: lesson.id,
                p_data: { ...lesson, payer_id: selected },
                p_version: lesson.version,
                p_allow_conflicts: true,
                p_attendees: data.lesson_attendees
                  .filter((a) => a.lesson_id === lesson.id && !a.archived)
                  .map((a) => ({
                    student_id: a.student_id,
                    attendance: a.attendance,
                    billable: a.billable,
                  })),
              });
            },
            "付款人已設定，可繼續登記收款",
            {
              verify: (s) =>
                s.data.lessons.some(
                  (l) => l.id === lesson.id && l.payer_id === selected,
                ) &&
                s.data.receivables.some(
                  (r) => r.lesson_id === lesson.id && r.payer_id === selected,
                ),
              onError: (message, needsConfirmation) => {
                setError(message);
                setUncertain(needsConfirmation);
              },
            },
          );
        }}
      >
        <fieldset disabled={busy || uncertain || confirming} className="stack">
          <Field label="付款人來源">
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="existing">選擇既有付款人</option>
              <option value="new">新增付款人</option>
            </select>
          </Field>
          {mode === "existing" ? (
            <Field label="這堂課的付款人 *">
              <select
                value={payer}
                required
                onChange={(e) => setPayer(e.target.value)}
              >
                <option value="">請選擇付款人</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {!candidates.length && (
                <small>尚無付款人，請切換為「新增付款人」。</small>
              )}
            </Field>
          ) : (
            <>
              <Field label="新付款人名稱 *">
                <input
                  name="name"
                  required
                  maxLength={100}
                  placeholder="填寫實際付款人或單位名稱"
                />
              </Field>
              <Field label="付款人類型">
                <select
                  name="kind"
                  defaultValue={organization ? "organization" : "person"}
                >
                  <option value="person">個人／家長</option>
                  <option value="organization">組織／單位</option>
                </select>
              </Field>
            </>
          )}
          <p className="notice-muted">
            此步驟只設定付款對象，不會登記收款或將課程標記完成。
          </p>
        </fieldset>
        {error && (
          <div className="error-box" role="alert" style={{ marginTop: 16 }}>
            {error}
          </div>
        )}
        <div className="form-actions">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={busy || confirming}
          >
            返回課程
          </Button>
          {uncertain ? (
            <Button
              type="button"
              busy={confirming}
              onClick={async () => {
                setConfirming(true);
                try {
                  const s = await refresh();
                  if (!s) {
                    setError("暫時無法讀取付款人設定，請連線後重新確認。");
                    return;
                  }
                  if (
                    !s.data.lessons.some(
                      (l) =>
                        l.id === lesson.id &&
                        l.payer_id === requestedPayer.current,
                    )
                  ) {
                    setUncertain(false);
                    setError("已載入最新課程，請重新確認付款人後儲存。");
                  }
                } finally {
                  setConfirming(false);
                }
              }}
            >
              重新確認
            </Button>
          ) : (
            <Button type="submit" busy={busy}>
              儲存付款人並繼續
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
