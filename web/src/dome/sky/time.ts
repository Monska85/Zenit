// SPDX-License-Identifier: GPL-3.0-or-later

// The time scale of the reference domes (docs/web/dome-generator-v1.md#time): skyfield 1.55's built-in one. A UTC
// instant becomes Terrestrial Time through skyfield's leap-second table, which keeps TAI - UTC at 10 s before 1972, and
// UT1 = TT - Delta T, with Delta T interpolated from the table tools/dome_delta_t.py samples from skyfield.

import { AstroTime, SetDeltaTFunction } from "astronomy-engine";
import deltaTData from "../data/delta-t.json" with { type: "json" };

/** UTC dates (as Date.UTC milliseconds) from which TAI - UTC takes each value, in seconds. Before the first: 10 s. */
const LEAP_SECONDS: readonly (readonly [number, number])[] = [
  [Date.UTC(1972, 0, 1), 10],
  [Date.UTC(1972, 6, 1), 11],
  [Date.UTC(1973, 0, 1), 12],
  [Date.UTC(1974, 0, 1), 13],
  [Date.UTC(1975, 0, 1), 14],
  [Date.UTC(1976, 0, 1), 15],
  [Date.UTC(1977, 0, 1), 16],
  [Date.UTC(1978, 0, 1), 17],
  [Date.UTC(1979, 0, 1), 18],
  [Date.UTC(1980, 0, 1), 19],
  [Date.UTC(1981, 6, 1), 20],
  [Date.UTC(1982, 6, 1), 21],
  [Date.UTC(1983, 6, 1), 22],
  [Date.UTC(1985, 6, 1), 23],
  [Date.UTC(1988, 0, 1), 24],
  [Date.UTC(1990, 0, 1), 25],
  [Date.UTC(1991, 0, 1), 26],
  [Date.UTC(1992, 6, 1), 27],
  [Date.UTC(1993, 6, 1), 28],
  [Date.UTC(1994, 6, 1), 29],
  [Date.UTC(1996, 0, 1), 30],
  [Date.UTC(1997, 6, 1), 31],
  [Date.UTC(1999, 0, 1), 32],
  [Date.UTC(2006, 0, 1), 33],
  [Date.UTC(2009, 0, 1), 34],
  [Date.UTC(2012, 6, 1), 35],
  [Date.UTC(2015, 6, 1), 36],
  [Date.UTC(2017, 0, 1), 37],
];

/** J2000.0 (2000-01-01 12:00) as Date.UTC milliseconds: day numbers count from it. */
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const DAY_MS = 86_400_000;

const rows = (deltaTData as unknown as { rows: [number, number][] }).rows;

/** TAI - UTC at a UTC instant, seconds, as skyfield's built-in table gives it. */
export function taiMinusUtc(utcMs: number): number {
  let value = 10;
  for (const [from, seconds] of LEAP_SECONDS) {
    if (utcMs >= from) value = seconds;
    else break;
  }
  return value;
}

/** Delta T (TT - UT1) in seconds at a day number, linear between the table's monthly values. */
export function deltaT(day: number): number {
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (first === undefined || last === undefined || day < first[0] || day > last[0]) {
    throw new RangeError(`no Delta T for day ${day}`);
  }
  let lo = 0;
  let hi = rows.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((rows[mid] as [number, number])[0] <= day) lo = mid;
    else hi = mid;
  }
  const [d0, v0] = rows[lo] as [number, number];
  const [d1, v1] = rows[hi] as [number, number];
  return v0 + ((v1 - v0) * (day - d0)) / (d1 - d0);
}

// astronomy-engine asks for Delta T by UT1 day; the table is in TT days, and the 70 s between them changes Delta T by
// far less than a millisecond.
SetDeltaTFunction(deltaT);

/** The astronomy-engine time of a UTC instant, on skyfield's time scale. */
export function skyTime(utcMs: number): AstroTime {
  const utcDay = (utcMs - J2000_MS) / DAY_MS;
  const tt = utcDay + (32.184 + taiMinusUtc(utcMs)) / 86_400;
  return new AstroTime(tt - deltaT(tt) / 86_400);
}
