"use client";
import { useRef, useState } from "react";
import {
  Pencil,
  CheckCircle2,
  Ban,
  Wallet,
  FileImage,
  History,
  CalendarDays,
  RefreshCw,
} from "lucide-react";
import type { Lesson } from "@/lib/types";
import { dateLabel, timeLabel } from "@/lib/dates";
import { useClock } from "@/lib/hooks";
import { courseKindLabels, dueDate, settlementLabels } from "@/lib/settlement";
import { lessonPaid, paymentCredit } from "@/lib/finance";
import { money, sum } from "@/lib/money";
import { useApp, rpc } from "./provider";
import { Modal, Button, Badge, billingLabels, statusLabels } from "./ui";
import { LessonForm } from "./lesson-form";
import { PaymentForm } from "./payment-form";
import { InvoiceBuilder } from "./invoices";
export function LessonDetail({
  lesson: incoming,
  onClose,
}: {
  lesson: Lesson;
  onClose: () => void;
}) {
  const { data, busy, run, refresh } = useApp(),
    [mode, setMode] = useState("detail");
  const [feedback, setFeedback] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const confirmationLock = useRef(false);
  const now = useClock();
  const lesson = data.lessons.find((l) => l.id === incoming.id) ?? incoming;
  const attendees = data.lesson_attendees.filter(
      (a) => a.lesson_id === lesson.id && !a.archived,
    ),
    paid = lessonPaid(data, lesson);
  const availableCredit = lesson.payer_id
    ? sum(
        data.payments
          .filter((p) => p.payer_id === lesson.payer_id)
          .map((p) => paymentCredit(data, p.id)),
      )
    : 0;
  const status = async (next: string) => {
    if (busy || checking || pending) return;
    if (next === "completed" && Date.parse(lesson.ends_at) > Date.now()) {
      setFeedback({
        error: true,
        message: `這堂課預定於 ${dateLabel(lesson.ends_at)} ${timeLabel(lesson.ends_at)} 結束，目前尚未結束。若已上完，請先用「編輯／改期」修正實際日期與時間。`,
      });
      return;
    }
    if (
      next === "cancelled" &&
      !window.confirm(
        "確定取消這堂課？課程將從行事曆移除，歷史紀錄仍可查閱，並依已設定的取消費計算應收款。",
      )
    )
      return;
    setFeedback({ message: "正在儲存並確認雲端結果…" });
    setSaving(next);
    const saved = await run(
      () =>
        rpc("save_lesson", {
          p_id: lesson.id,
          p_data: { ...lesson, status: next },
          p_attendees: attendees.map((a) => ({
            student_id: a.student_id,
            attendance: a.attendance,
            billable: a.billable,
          })),
          p_version: lesson.version,
          p_allow_conflicts: true,
        }),
      next === "completed" ? "已標記完成，應收與成本已更新" : "課程已取消",
      {
        verify: (snapshot) =>
          snapshot.data.lessons.some(
            (l) => l.id === lesson.id && l.status === next,
          ),
        onError: (message, needsConfirmation) => {
          setFeedback({ message, error: true });
          if (needsConfirmation) setPending(next);
        },
      },
    );
    setSaving(null);
    if (saved)
      setFeedback({
        message:
          next === "completed"
            ? "已確認雲端儲存：課程已完成，應收資料已更新。"
            : "已確認雲端儲存：課程已取消，並從行事曆移除。",
      });
  };
  const confirmResult = async () => {
    if (confirmationLock.current || !pending) return;
    confirmationLock.current = true;
    setChecking(true);
    try {
      const snapshot = await refresh();
      if (!snapshot) {
        setFeedback({
          error: true,
          message:
            "目前無法確認雲端結果。請檢查網路後再按「重新確認」，不會重複送出變更。",
        });
        return;
      }
      const current = snapshot.data.lessons.find((l) => l.id === lesson.id);
      setFeedback(
        current?.status === pending
          ? { message: `已確認雲端儲存：課程${statusLabels[pending]}。` }
          : {
              error: true,
              message: `雲端目前為「${current ? statusLabels[current.status] : "找不到課程"}」，已載入最新資料，請確認後再操作。`,
            },
      );
      setPending(null);
    } finally {
      setChecking(false);
      confirmationLock.current = false;
    }
  };
  if (mode === "edit")
    return <LessonForm lesson={lesson} onClose={() => setMode("detail")} />;
  if (mode === "payment")
    return (
      <PaymentForm lessonId={lesson.id} onClose={() => setMode("detail")} />
    );
  if (mode === "invoice")
    return (
      <InvoiceBuilder lessonId={lesson.id} onClose={() => setMode("detail")} />
    );
  const logs = data.lesson_change_logs
    .filter((l) => l.lesson_id === lesson.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <Modal
      title={lesson.name}
      wide
      onClose={onClose}
      footer={
        <>
          <div
            className={`lesson-feedback ${feedback?.error ? "notice-error" : ""}`}
            role="status"
            aria-live="polite"
          >
            {feedback?.message ??
              (lesson.status === "scheduled" && Date.parse(lesson.ends_at) > now
                ? `預定 ${dateLabel(lesson.ends_at)} ${timeLabel(lesson.ends_at)} 結束；結束後可標記完成。`
                : "操作後會重新讀取雲端，確認儲存結果。")}
          </div>
          <div className="lesson-actions">
            <Button
              variant="secondary"
              disabled={busy || checking || !!pending}
              onClick={() => setMode("edit")}
            >
              <Pencil size={15} />
              編輯／改期
            </Button>
            {pending ? (
              <Button
                variant="secondary"
                busy={checking}
                disabled={busy}
                onClick={confirmResult}
              >
                <RefreshCw size={15} />
                重新確認
              </Button>
            ) : (
              <Button
                variant="secondary"
                busy={busy && saving === "completed"}
                disabled={busy || checking || lesson.status !== "scheduled"}
                onClick={() => status("completed")}
              >
                <CheckCircle2 size={15} />
                {lesson.status === "completed" ? "已完成" : "標記完成"}
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={busy || checking || !!pending}
              onClick={() => setMode("payment")}
            >
              <Wallet size={15} />
              登記收款
            </Button>
            <Button
              variant="secondary"
              disabled={busy || checking || !!pending || !lesson.payer_id}
              onClick={() => setMode("invoice")}
            >
              <FileImage size={15} />
              產生帳單
            </Button>
            <Button
              variant="danger"
              busy={busy && saving === "cancelled"}
              disabled={
                busy || checking || !!pending || lesson.status === "cancelled"
              }
              onClick={() => status("cancelled")}
            >
              <Ban size={15} />
              {lesson.status === "cancelled" ? "已取消" : "取消課程"}
            </Button>
            <Button
              variant="ghost"
              disabled={busy || checking}
              onClick={onClose}
            >
              關閉視窗
            </Button>
          </div>
        </>
      }
    >
      <div className="actions" style={{ marginBottom: 22 }}>
        <Badge
          tone={
            lesson.status === "completed"
              ? "green"
              : lesson.status === "cancelled"
                ? "gray"
                : "blue"
          }
        >
          {statusLabels[lesson.status]}
        </Badge>
        <Badge
          tone={
            lesson.waived
              ? "gray"
              : paid >= lesson.teacher_due
                ? "green"
                : paid > 0
                  ? "orange"
                  : "blue"
          }
        >
          {lesson.waived
            ? "免收"
            : paid >= lesson.teacher_due
              ? "已收款"
              : "未收款"}
        </Badge>
      </div>
      {!lesson.payer_id && (
        <p className="info-box">
          尚未指定付款人。點「登記收款」即可選擇或新增付款人；課程開始前也能預收。
        </p>
      )}
      {availableCredit > 0 && paid < lesson.teacher_due && (
        <p className="info-box">
          此付款人尚有 {money(availableCredit)}{" "}
          預收款未分配。點「登記收款」，在「款項來源」選擇既有預收款，即可分配到這堂課並更新已收金額。
        </p>
      )}
      <div className="detail-grid">
        {[
          ["上課日期", dateLabel(lesson.starts_at)],
          [
            "上課時間",
            `${timeLabel(lesson.starts_at)}–${timeLabel(lesson.ends_at)}`,
          ],
          [
            "授課場地",
            data.venues.find((v) => v.id === lesson.venue_id)?.name ?? "未指定",
          ],
          [
            "付款對象",
            data.payers.find((p) => p.id === lesson.payer_id)?.name ?? "未指定",
          ],
          [
            "結算方式",
            lesson.settlement_type
              ? settlementLabels[lesson.settlement_type]
              : "原有課程",
          ],
          [
            "收款期限",
            dueDate(
              lesson,
              data.receivables.find((r) => r.lesson_id === lesson.id),
            ),
          ],
          [
            "計費方式",
            `${billingLabels[lesson.billing]} · ${money(lesson.unit_price)}`,
          ],
          [
            "課程種類",
            lesson.course_kind
              ? courseKindLabels[lesson.course_kind]
              : lesson.category || "未分類",
          ],
          [
            "課程類型",
            data.class_types.find((t) => t.id === lesson.class_type_id)?.name ??
              "原課程類型",
          ],
        ].map(([label, value]) => (
          <div className="detail-item" key={label}>
            <small>{label}</small>
            <span>{value}</span>
          </div>
        ))}
      </div>
      <div className="detail-summary">
        <div>
          <small>課程金額</small>
          <strong>{money(lesson.teacher_due)}</strong>
        </div>
        <div>
          <small>已收款</small>
          <strong>{money(paid)}</strong>
        </div>
        <div>
          <small>未收款</small>
          <strong style={{ color: "#c9954b" }}>
            {money(Math.max(0, lesson.teacher_due - paid))}
          </strong>
        </div>
      </div>
      {attendees.length > 0 && (
        <details className="advanced-section">
          <summary>原學生名單與出席</summary>
          <div className="attendees">
            {attendees.map((a) => (
              <div className="attendee" key={a.id}>
                <span>
                  {data.students.find((s) => s.id === a.student_id)?.name ??
                    "學生"}
                </span>
                <span style={{ marginLeft: "auto" }}>
                  <Badge
                    tone={
                      a.attendance === "present"
                        ? "green"
                        : a.attendance === "absent"
                          ? "gray"
                          : "blue"
                    }
                  >
                    {
                      { pending: "待點名", present: "出席", absent: "缺席" }[
                        a.attendance
                      ]
                    }
                  </Badge>
                </span>
                <small className="muted">
                  {a.billable ? "計費" : "不計費"}
                </small>
              </div>
            ))}
            {!attendees.length && (
              <p className="notice-muted">此課程未建立個別學生名單。</p>
            )}
          </div>
        </details>
      )}
      {lesson.notes && (
        <section className="form-section">
          <h3>課程備註</h3>
          <p className="notice-muted" style={{ whiteSpace: "pre-wrap" }}>
            {lesson.notes || "尚無備註"}
          </p>
        </section>
      )}
      <details className="advanced-section">
        <summary>歷史異動與原有設定</summary>
        <section>
          <h3 style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <History size={17} />
            歷史異動
          </h3>
          <div className="history-list">
            {logs.map((l) => (
              <div key={l.id} className="history-item">
                <span>
                  {l.entity === "lesson_attendees" ? "出席紀錄" : "課程資料"} ·{" "}
                  {l.action === "INSERT" ? "建立" : "更新"}
                </span>
                <small>
                  {new Date(l.created_at).toLocaleString("zh-TW", {
                    timeZone: "Asia/Taipei",
                  })}
                </small>
                <details>
                  <summary>查看異動內容</summary>
                  <pre
                    style={{
                      fontSize: 10,
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {JSON.stringify(
                      { 變更前: l.before_data, 變更後: l.after_data },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              </div>
            ))}
          </div>
        </section>
        <p>
          合作單位：
          {data.organizations.find((o) => o.id === lesson.organization_id)
            ?.name ?? "無"}{" "}
          · 原授課對象：{lesson.temporary_client || "無"}
        </p>
        <p>
          課程成本：{money(lesson.cash_cost)} ·{" "}
          {lesson.collection === "agency" ? "工作室代收" : "自行收款"}
        </p>
      </details>
      {lesson.recurrence_id && (
        <p className="notice-muted">
          <CalendarDays size={13} style={{ display: "inline" }} />{" "}
          此課程屬於每週重複系列，可在編輯時選擇套用未來課程。
        </p>
      )}
    </Modal>
  );
}
