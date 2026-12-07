// SPDX-License-Identifier: GPL-3.0-or-later

// The date engraved by default and its formats (docs/web/dome-generator-v1.md#engraved-text).

import type { LocalDate } from "./local-time";

export const DATE_FORMATS = ["browser", "dmy", "mdy", "ymd", "dots", "words"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

const two = (n: number): string => String(n).padStart(2, "0");
const four = (n: number): string => String(n).padStart(4, "0");
const utc = (d: LocalDate): number => {
  const date = new Date(Date.UTC(2000, d.month - 1, d.day));
  date.setUTCFullYear(d.year);
  return date.getTime();
};

/** Whether the locale's short date style writes a one-digit day or month with two digits ("04/07/26" in Italian). */
function padsShortDates(locale: string): { day: boolean; month: boolean } {
  const parts = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "UTC" }).formatToParts(
    Date.UTC(2001, 1, 3),
  );
  const length = (type: string): number => parts.find((p) => p.type === type)?.value.length ?? 1;
  return { day: length("day") === 2, month: length("month") === 2 };
}

/** The date in the browser's numeric format: its order and separators, the full year, and the day and month padded as
 * its short date style pads them ("04/07/2026" in Italian, "7/4/2026" in American English). */
function browserFormat(d: LocalDate, locale: string): string {
  const pads = padsShortDates(locale);
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" })
    .formatToParts(utc(d))
    .map((p) => {
      if (p.type === "day") return pads.day ? two(d.day) : String(d.day);
      if (p.type === "month") return pads.month ? two(d.month) : String(d.month);
      if (p.type === "year") return String(d.year);
      return p.value;
    })
    .join("");
}

/** The date in words in the page's language: day, month name, year ("4 July 2026", "4 luglio 2026"). */
function inWords(d: LocalDate, language: string): string {
  const month = new Intl.DateTimeFormat(language, { month: "long", timeZone: "UTC" }).format(utc(d));
  return `${d.day} ${month} ${d.year}`;
}

/** The date in a format; `browserLocale` is the browser's first language, `language` the page's. */
export function formatDate(d: LocalDate, format: DateFormat, browserLocale: string, language: string): string {
  switch (format) {
    case "browser":
      return browserFormat(d, browserLocale);
    case "dmy":
      return `${two(d.day)}/${two(d.month)}/${four(d.year)}`;
    case "mdy":
      return `${two(d.month)}/${two(d.day)}/${four(d.year)}`;
    case "ymd":
      return `${four(d.year)}-${two(d.month)}-${two(d.day)}`;
    case "dots":
      return `${two(d.day)}.${two(d.month)}.${four(d.year)}`;
    case "words":
      return inWords(d, language);
  }
}

/** The formats the menu offers for these examples: a format that writes the same text as an earlier one is left out,
 * so the browser's own format stays when it equals a fixed one ("04/07/2026" in Italian and British English). */
export function menuFormats(examples: Record<DateFormat, string>): DateFormat[] {
  const seen = new Set<string>();
  return DATE_FORMATS.filter((f) => {
    if (seen.has(examples[f])) return false;
    seen.add(examples[f]);
    return true;
  });
}

/** The menu entry that shows a format: the first one that writes the same text. */
export function menuFormat(examples: Record<DateFormat, string>, format: DateFormat): DateFormat {
  return DATE_FORMATS.find((f) => examples[f] === examples[format]) ?? format;
}
