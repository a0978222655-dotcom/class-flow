"use client";
import { useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import listPlugin from "@fullcalendar/list";
import luxonPlugin from "@fullcalendar/luxon3";
import { useMedia } from "@/lib/hooks";
import zhTwLocale from "@fullcalendar/core/locales/zh-tw";
import { Plus, Search, ListFilter } from "lucide-react";
import { useApp } from "./provider";
import { PageTitle, Button, Badge, statusLabels } from "./ui";
import { LessonForm } from "./lesson-form";
import { LessonDetail } from "./lesson-detail";
import type { Lesson } from "@/lib/types";
import { dateLabel, timeLabel, toLocalInput } from "@/lib/dates";
import { money } from "@/lib/money";
export function CalendarPage() {
  const { data } = useApp();
  const [creating, setCreating] = useState<string | null>(null),
    [detail, setDetail] = useState<Lesson | null>(null),
    [venue, setVenue] = useState(""),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [student, setStudent] = useState(""),
    [history, setHistory] = useState(false),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const small = useMedia("(max-width:760px)");
  const tablet = useMedia("(min-width:761px) and (max-width:1366px)");
  const lessons = data.lessons.filter(
    (l) =>
      (!venue || l.venue_id === venue) &&
      (!status || l.status === status) &&
      (!student ||
        data.lesson_attendees.some(
          (a) =>
            a.lesson_id === l.id && a.student_id === student && !a.archived,
        )) &&
      [l.name, l.category, l.temporary_client].join(" ").includes(search) &&
      (!from ||
        Date.parse(l.starts_at) >= Date.parse(from + "T00:00:00+08:00")) &&
      (!to || Date.parse(l.starts_at) <= Date.parse(to + "T23:59:59+08:00")),
  );
  return (
    <>
      <PageTitle
        eyebrow="YOUR SCHEDULE"
        title="行事曆排課"
        description="安排好每一堂課，留一點時間給自己。"
      >
        <Button variant="secondary" onClick={() => setHistory(!history)}>
          <ListFilter size={16} />
          {history ? "行事曆" : "歷史清單"}
        </Button>
        <Button onClick={() => setCreating("")}>
          <Plus size={17} />
          新增課程
        </Button>
      </PageTitle>
      <div className="toolbar">
        <div className="search-input">
          <Search size={16} />
          <input
            placeholder="搜尋課程…"
            aria-label="搜尋課程"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          aria-label="依場地篩選"
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
        >
          <option value="">所有場地</option>
          {data.venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <select
          aria-label="依狀態篩選"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">所有狀態</option>
          {Object.entries(statusLabels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="依學生篩選"
          value={student}
          onChange={(e) => setStudent(e.target.value)}
        >
          <option value="">所有學生</option>
          {data.students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {history && (
          <>
            <input
              aria-label="起始日期"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <input
              aria-label="結束日期"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </>
        )}
      </div>
      {history ? (
        <div className="panel table-scroll">
          <table>
            <thead>
              <tr>
                <th>日期與時間</th>
                <th>課程名稱</th>
                <th>場地</th>
                <th>狀態</th>
                <th className="right">老師應收</th>
              </tr>
            </thead>
            <tbody>
              {lessons
                .slice()
                .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
                .map((l) => (
                  <tr key={l.id}>
                    <td>
                      {dateLabel(l.starts_at)}
                      <small>
                        {timeLabel(l.starts_at)}–{timeLabel(l.ends_at)}
                      </small>
                    </td>
                    <td>
                      <button className="text-btn" onClick={() => setDetail(l)}>
                        {l.name}
                      </button>
                    </td>
                    <td>
                      {data.venues.find((v) => v.id === l.venue_id)?.name ??
                        "未指定"}
                    </td>
                    <td>
                      <Badge
                        tone={
                          l.status === "completed"
                            ? "green"
                            : l.status === "cancelled"
                              ? "gray"
                              : "blue"
                        }
                      >
                        {statusLabels[l.status]}
                      </Badge>
                    </td>
                    <td className="amount">{money(l.teacher_due)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!lessons.length && (
            <p className="empty muted">沒有符合條件的課程。</p>
          )}
        </div>
      ) : (
        <div className="panel calendar-panel">
          <div className="calendar-viewport">
            {small !== null && (
              <FullCalendar
                plugins={[
                  dayGridPlugin,
                  timeGridPlugin,
                  interactionPlugin,
                  listPlugin,
                  luxonPlugin,
                ]}
                initialView={
                  small ? "listWeek" : tablet ? "timeGridWeek" : "dayGridMonth"
                }
                locale={zhTwLocale}
                timeZone="Asia/Taipei"
                headerToolbar={{
                  left: "prev,next today",
                  center: "title",
                  right: small
                    ? "listWeek,dayGridMonth"
                    : "dayGridMonth,timeGridWeek,timeGridDay",
                }}
                buttonText={{
                  today: "今天",
                  month: "月",
                  week: "週",
                  day: "日",
                  list: "課表",
                }}
                height="100%"
                fixedWeekCount
                expandRows
                editable={false}
                selectable={false}
                dragScroll={false}
                longPressDelay={1000}
                firstDay={1}
                dayHeaderContent={(info) =>
                  info.view.type === "dayGridMonth" ? (
                    info.text
                  ) : (
                    <span className="calendar-day-heading">
                      <span>
                        {new Intl.DateTimeFormat("zh-TW", {
                          timeZone: "Asia/Taipei",
                          weekday: "short",
                        }).format(info.date)}
                      </span>
                      <strong>
                        {new Intl.DateTimeFormat("zh-TW", {
                          timeZone: "Asia/Taipei",
                          month: "numeric",
                          day: "numeric",
                        }).format(info.date)}
                      </strong>
                    </span>
                  )
                }
                allDaySlot={false}
                slotMinTime="06:00:00"
                slotMaxTime="23:00:00"
                nowIndicator
                dayMaxEventRows
                events={lessons.map((l) => ({
                  id: l.id,
                  title: l.name,
                  start: toLocalInput(l.starts_at),
                  end: toLocalInput(l.ends_at),
                  backgroundColor:
                    l.status === "cancelled"
                      ? "#a7b1c2"
                      : (data.venues.find((v) => v.id === l.venue_id)?.color ??
                        "#3478f6"),
                  extendedProps: {
                    venue:
                      data.venues.find((v) => v.id === l.venue_id)?.name ?? "",
                    status: statusLabels[l.status],
                  },
                }))}
                dateClick={(info) => setCreating(info.dateStr.slice(0, 16))}
                eventClick={(info) =>
                  setDetail(
                    data.lessons.find((l) => l.id === info.event.id) ?? null,
                  )
                }
                eventContent={(info) => (
                  <div className="calendar-event">
                    <span>{info.timeText}</span>
                    <strong>{info.event.title}</strong>
                    <span>
                      {info.event.extendedProps.venue} ·{" "}
                      {info.event.extendedProps.status}
                    </span>
                  </div>
                )}
              />
            )}
          </div>
          <div className="calendar-legend">
            {[
              { color: "#3478f6", name: "社區" },
              { color: "#46a78e", name: "體育中心" },
              { color: "#9b7acc", name: "私人工作室" },
              { color: "#da9d53", name: "其他" },
            ].map((v) => (
              <span key={v.name}>
                <i style={{ background: v.color }} />
                {v.name}
              </span>
            ))}
            <span>可在場地設定自訂顏色</span>
          </div>
        </div>
      )}
      {creating !== null && (
        <LessonForm
          date={creating || undefined}
          onClose={() => setCreating(null)}
        />
      )}
      {detail && (
        <LessonDetail lesson={detail} onClose={() => setDetail(null)} />
      )}
    </>
  );
}
