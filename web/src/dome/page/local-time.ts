// SPDX-License-Identifier: GPL-3.0-or-later

// Local time of the place to UTC (docs/web/dome-generator-v1.md#inputs-defaults-and-limits), through the browser's
// Intl time zone data. A local time that does not exist (a spring-forward gap) or exists twice (an autumn fold) is read
// with the offset in force before the transition, as Python's zoneinfo does with fold=0.

export interface LocalDate {
  year: number;
  month: number;
  day: number;
}

export interface LocalTime {
  hour: number;
  minute: number;
}

export interface Instant {
  utcMs: number;
  /** The offset used, minutes east of UTC. */
  offset: number;
  /** "gap": the local time does not exist; "fold": it exists twice; null: it exists once. */
  transition: "gap" | "fold" | null;
}

export const FIRST_DATE: LocalDate = { year: 1900, month: 1, day: 1 };
export const LAST_DATE: LocalDate = { year: 2050, month: 12, day: 31 };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (f === undefined) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      era: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(zone, f);
  }
  return f;
}

/** Whether the browser knows the zone. */
export function knownZone(zone: string): boolean {
  try {
    formatter(zone);
    return true;
  } catch {
    return false;
  }
}

/** The zone's offset from UTC at an instant, in minutes east of UTC (seconds of old local mean times included). */
export function zoneOffset(zone: string, utcMs: number): number {
  const at = Math.floor(utcMs / 1000) * 1000;
  const parts: Record<string, string> = {};
  for (const p of formatter(zone).formatToParts(at)) parts[p.type] = p.value;
  let year = Number(parts["year"]);
  if (parts["era"] === "BC" || parts["era"] === "B") year = 1 - year;
  const local = Date.UTC(
    year,
    Number(parts["month"]) - 1,
    Number(parts["day"]),
    Number(parts["hour"]),
    Number(parts["minute"]),
    Number(parts["second"]),
  );
  return (local - at) / MINUTE;
}

/** The instant of a local date and time at a zone. */
export function localToUtc(date: LocalDate, time: LocalTime, zone: string): Instant {
  const local = Date.UTC(date.year, date.month - 1, date.day, time.hour, time.minute);
  const offsets = new Set([
    zoneOffset(zone, local - 30 * HOUR),
    zoneOffset(zone, local + 30 * HOUR),
    zoneOffset(zone, local),
  ]);
  offsets.add(zoneOffset(zone, local - [...offsets][0]! * MINUTE));
  const valid = [...offsets]
    .map((offset) => ({ offset, utcMs: local - offset * MINUTE }))
    .filter((c) => zoneOffset(zone, c.utcMs) === c.offset)
    .sort((a, b) => a.utcMs - b.utcMs);
  if (valid.length === 1) return { ...valid[0]!, transition: null };
  if (valid.length > 1) return { ...valid[0]!, transition: "fold" };
  // A gap: the offset of the instants before it
  const earliest = local - Math.max(...offsets) * MINUTE;
  const offset = zoneOffset(zone, earliest - 3 * HOUR);
  return { utcMs: local - offset * MINUTE, offset, transition: "gap" };
}

/** "UTC+01:00", "UTC-03:30", "UTC" for 0; seconds of old local mean times are left out. */
export function offsetLabel(offset: number): string {
  if (offset === 0) return "UTC";
  const sign = offset < 0 ? "-" : "+";
  const minutes = Math.floor(Math.abs(offset));
  return `UTC${sign}${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

const value = (d: LocalDate): number => d.year * 10_000 + d.month * 100 + d.day;

/** Whether a date exists and is in the page's range, 1900-01-01 to 2050-12-31. */
export function dateInRange(d: LocalDate): boolean {
  const check = new Date(Date.UTC(2000, d.month - 1, d.day));
  check.setUTCFullYear(d.year);
  const exists =
    Number.isInteger(d.year) &&
    check.getUTCFullYear() === d.year &&
    check.getUTCMonth() === d.month - 1 &&
    check.getUTCDate() === d.day;
  return exists && value(d) >= value(FIRST_DATE) && value(d) <= value(LAST_DATE);
}

/** "2026-07-04" to a date, or null. */
export function parseDate(text: string): LocalDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return m ? { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) } : null;
}

/** "21:00" to a time, or null. */
export function parseTime(text: string): LocalTime | null {
  const m = /^(\d{2}):(\d{2})$/.exec(text);
  if (!m) return null;
  const t = { hour: Number(m[1]), minute: Number(m[2]) };
  return t.hour < 24 && t.minute < 60 ? t : null;
}

export const isoDate = (d: LocalDate): string =>
  `${String(d.year).padStart(4, "0")}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

/** Today in the browser's own zone. */
export function today(now: Date = new Date()): LocalDate {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}
