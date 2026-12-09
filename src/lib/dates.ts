import { addDays, format, startOfWeek } from "date-fns";
export const TZ = "Asia/Taipei";
export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function localDate(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}
export function dateLabel(value: string) {
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: TZ,
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).format(new Date(value.length === 10 ? value + "T12:00:00+08:00" : value));
}
export function timeLabel(value: string) {
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}
export function minutes(start: string, end: string) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 60_000);
}
export function toLocalInput(value: string) {
  return `${localDate(value)}T${timeLabel(value)}`;
}
export function isoTaipei(value: string) {
  return new Date(value + ":00+08:00").toISOString();
}
export function recurrenceDates(
  start: string,
  until: string,
  weekdays: number[],
): string[] {
  const first = new Date(start + "T12:00:00+08:00"),
    last = new Date(until + "T12:00:00+08:00");
  if (
    !weekdays.length ||
    last < first ||
    (last.getTime() - first.getTime()) / 86400000 > 366
  )
    throw new Error("重複排課須選擇星期，範圍不得超過一年");
  const dates: string[] = [];
  for (
    let d = start;
    d <= until;
    d = format(addDays(new Date(d + "T12:00:00"), 1), "yyyy-MM-dd")
  ) {
    if (weekdays.includes(new Date(d + "T12:00:00").getDay())) dates.push(d);
  }
  return dates;
}
export function rangeFor(preset: string): [string, string] {
  const day = today(),
    d = new Date(day + "T12:00:00"),
    y = d.getFullYear(),
    m = d.getMonth();
  if (preset === "today") return [day, day];
  if (preset === "week") {
    const start = startOfWeek(d, { weekStartsOn: 1 });
    return [
      format(start, "yyyy-MM-dd"),
      format(addDays(start, 6), "yyyy-MM-dd"),
    ];
  }
  if (preset === "year") return [`${y}-01-01`, `${y}-12-31`];
  if (preset === "quarter") {
    const first = Math.floor(m / 3) * 3;
    return [
      format(new Date(y, first, 1), "yyyy-MM-dd"),
      format(new Date(y, first + 3, 0), "yyyy-MM-dd"),
    ];
  }
  if (preset === "last")
    return [
      format(new Date(y, m - 1, 1), "yyyy-MM-dd"),
      format(new Date(y, m, 0), "yyyy-MM-dd"),
    ];
  return [
    format(new Date(y, m, 1), "yyyy-MM-dd"),
    format(new Date(y, m + 1, 0), "yyyy-MM-dd"),
  ];
}
export function overlaps(
  a: { starts_at: string; ends_at: string },
  b: { starts_at: string; ends_at: string },
) {
  return (
    Date.parse(a.starts_at) < Date.parse(b.ends_at) &&
    Date.parse(a.ends_at) > Date.parse(b.starts_at)
  );
}
