"use client";
import { useState } from "react";
import {
  Pencil,
  CheckCircle2,
  Ban,
  Wallet,
  FileImage,
  History,
  CalendarDays,
} from "lucide-react";
import type { Lesson } from "@/lib/types";
import { dateLabel, timeLabel } from "@/lib/dates";
import { lessonPaid } from "@/lib/finance";
import { money } from "@/lib/money";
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
  const { data, busy, run } = useApp(),
    [mode, setMode] = useState("detail");
  const lesson = data.lessons.find((l) => l.id === incoming.id) ?? incoming;
  const attendees = data.lesson_attendees.filter(
      (a) => a.lesson_id === lesson.id && !a.archived,
    ),
    paid = lessonPaid(data, lesson);
  const status = async (next: string) => {
    if (
      next === "cancelled" &&
      !window.confirm(
        "確定取消這堂課？將保留課程紀錄，並依已設定的取消費計算應收款。",
      )
    )
      return;
    await run(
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
    );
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
    <Modal title={lesson.name} wide onClose={onClose}>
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
            ? "已免收"
            : paid >= lesson.teacher_due
              ? "已收款"
              : paid > 0
                ? "部分收款"
                : "未收款"}
        </Badge>
      </div>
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
            "合作單位",
            data.organizations.find((o) => o.id === lesson.organization_id)
              ?.name ?? "未指定",
          ],
          [
            "計費方式",
            `${billingLabels[lesson.billing]} · ${money(lesson.unit_price)}`,
          ],
          ["課程種類", lesson.category || "未指定"],
          ["臨時授課對象", lesson.temporary_client || "無"],
          [
            "收款模式",
            lesson.collection === "agency"
              ? "工作室代收後匯入分潤"
              : "老師自行收款",
          ],
          ["預計現金成本", money(lesson.cash_cost)],
        ].map(([label, value]) => (
          <div className="detail-item" key={label}>
            <small>{label}</small>
            <span>{value}</span>
          </div>
        ))}
      </div>
      <div className="detail-summary">
        <div>
          <small>老師應收</small>
          <strong>{money(lesson.teacher_due)}</strong>
        </div>
        <div>
          <small>已實際收到</small>
          <strong>{money(paid)}</strong>
        </div>
        <div>
          <small>尚未收款</small>
          <strong style={{ color: "#c9954b" }}>
            {money(Math.max(0, lesson.teacher_due - paid))}
          </strong>
        </div>
      </div>
      <h3>學生與出席</h3>
      <div className="attendees">
        {attendees.map((a) => (
          <div className="attendee" key={a.id}>
            <span>
              {data.students.find((s) => s.id === a.student_id)?.name ?? "學生"}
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
            <small className="muted">{a.billable ? "計費" : "不計費"}</small>
          </div>
        ))}
        {!attendees.length && (
          <p className="notice-muted">此課程未建立個別學生名單。</p>
        )}
      </div>
      <section className="form-section">
        <h3>課程備註</h3>
        <p className="notice-muted" style={{ whiteSpace: "pre-wrap" }}>
          {lesson.notes || "尚無備註"}
        </p>
      </section>
      <div className="actions">
        <Button variant="secondary" onClick={() => setMode("edit")}>
          <Pencil size={15} />
          編輯／改期
        </Button>
        {lesson.status === "scheduled" && (
          <Button
            variant="secondary"
            busy={busy}
            onClick={() => status("completed")}
          >
            <CheckCircle2 size={15} />
            標記完成
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() => setMode("payment")}
          disabled={!lesson.payer_id}
        >
          <Wallet size={15} />
          登記收款
        </Button>
        <Button
          variant="secondary"
          onClick={() => setMode("invoice")}
          disabled={!lesson.payer_id}
        >
          <FileImage size={15} />
          產生帳單
        </Button>
        {lesson.status !== "cancelled" && (
          <Button
            variant="danger"
            busy={busy}
            onClick={() => status("cancelled")}
          >
            <Ban size={15} />
            取消課程
          </Button>
        )}
      </div>
      <section className="form-section">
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
      {lesson.recurrence_id && (
        <p className="notice-muted">
          <CalendarDays size={13} style={{ display: "inline" }} />{" "}
          此課程屬於每週重複系列，可在編輯時選擇套用未來課程。
        </p>
      )}
    </Modal>
  );
}
