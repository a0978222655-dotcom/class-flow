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
import { contrastText } from "@/lib/colors";
export function CalendarPage() {
  const { data } = useApp();
  const [creating, setCreating] = useState<string | null>(null),
    [detail, setDetail] = useState<Lesson | null>(null),
    [venue, setVenue] = useState(""),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [history, setHistory] = useState(false),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const small = useMedia("(max-width:760px)");
  const isOnCalendar = (lesson: Lesson) =>
    lesson.status === "scheduled" || lesson.status === "completed";
  const lessons = data.lessons.filter(
    (l) =>
      (history || isOnCalendar(l)) &&
      (!venue || l.venue_id === venue) &&
      (!status || l.status === status) &&
      [l.name, l.category, l.temporary_client].join(" ").includes(search) &&
      (!from ||
        Date.parse(l.starts_at) >= Date.parse(from + "T00:00:00+08:00")) &&
      (!to || Date.parse(l.starts_at) <= Date.parse(to + "T23:59:59+08:00")),
  );
  return (
    <>
      <PageTitle
        eyebrow="YOUR SCHEDULE"
        title="課程日曆"
        description="點選日期排課，點選課程查看。"
      >
        <Button
          variant="secondary"
          onClick={() => {
            if (history && (status === "cancelled" || status === "rescheduled")) setStatus("");
            setHistory(!history);
          }}
        >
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
          {Object.entries(statusLabels)
            .filter(([k]) => history || k === "scheduled" || k === "completed")
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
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
                initialView="dayGridMonth"
                locale={zhTwLocale}
                timeZone="Asia/Taipei"
                headerToolbar={{
                  left: "prev,next today",
                  center: "title",
                  right: small
                    ? "dayGridMonth,listWeek,timeGridWeek,timeGridDay"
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
                fixedWeekCount={false}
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
                dayMaxEventRows={true}
                views={{ dayGridMonth: { displayEventEnd: false } }}
                eventDisplay="block"
                eventOrder="start,end,title"
                eventOrderStrict
                displayEventEnd
                eventTimeFormat={{
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                }}
                events={lessons.filter(isOnCalendar).map((l) => ({
                  id: l.id,
                  title: l.name || data.venues.find((v) => v.id === l.venue_id)?.name || "課程",
                  start: toLocalInput(l.starts_at),
                  end: toLocalInput(l.ends_at),
                  backgroundColor:
                    l.color ??
                    data.venues.find((v) => v.id === l.venue_id)?.color ??
                    "#3478f6",
                  extendedProps: {
                    venue:
                      data.venues.find((v) => v.id === l.venue_id)?.name ?? "",
                    status: statusLabels[l.status],
                    startLabel: timeLabel(l.starts_at),
                    endLabel: timeLabel(l.ends_at),
                  },
                  textColor: contrastText(
                    l.color ??
                      data.venues.find((v) => v.id === l.venue_id)?.color ??
                      "#3478f6",
                  ),
                }))}
                dateClick={(info) => setCreating(info.dateStr.slice(0, 16))}
                eventClick={(info) =>
                  setDetail(
                    data.lessons.find((l) => l.id === info.event.id && isOnCalendar(l)) ?? null,
                  )
                }
                eventContent={(info) => (
                  <div
                    className="calendar-event"
                    title={`${info.event.extendedProps.startLabel}–${info.event.extendedProps.endLabel} ${info.event.title}`}
                    aria-label={`${info.event.extendedProps.startLabel}–${info.event.extendedProps.endLabel} ${info.event.title}`}
                    style={
                      info.view.type.startsWith("list")
                        ? undefined
                        : { color: info.event.textColor || undefined }
                    }
                  >
                    <span>{info.view.type === "dayGridMonth" ? info.event.extendedProps.startLabel.replace(/^0/, "") : info.timeText}</span>
                    <strong>{info.event.title}</strong>
                  </div>
                )}
              />
            )}
          </div>
          <div className="calendar-legend">
            {data.venues
              .filter((v) => !v.archived)
              .map((v) => (
                <span key={v.id}>
                  <i style={{ background: v.color }} />
                  {v.name}
                </span>
              ))}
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
