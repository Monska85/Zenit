// SPDX-License-Identifier: GPL-3.0-or-later

// The generator page's own rules: local time to UTC, the date formats, the city search.

import { describe, expect, it } from "vitest";
import {
  cityLabel,
  fold,
  indexCities,
  readCities,
  searchCities,
  type City,
  type CityFile,
} from "../../src/dome/page/cities";
import { DATE_FORMATS, formatDate, menuFormat, menuFormats } from "../../src/dome/page/date-format";
import { dateInRange, localToUtc, offsetLabel, parseDate, parseTime, zoneOffset } from "../../src/dome/page/local-time";

const at = (iso: string): number => Date.parse(iso);

describe("local time to UTC", () => {
  it("reads an ordinary time with the zone's offset of that day", () => {
    expect(localToUtc({ year: 2026, month: 1, day: 15 }, { hour: 21, minute: 0 }, "Europe/Rome")).toEqual({
      utcMs: at("2026-01-15T20:00:00Z"),
      offset: 60,
      transition: null,
    });
    expect(localToUtc({ year: 2026, month: 7, day: 4 }, { hour: 21, minute: 0 }, "America/New_York")).toEqual({
      utcMs: at("2026-07-05T01:00:00Z"),
      offset: -240,
      transition: null,
    });
  });

  it("reads a time of a spring-forward gap with the offset before it", () => {
    // 2026-03-29 02:30 does not exist in Rome: the clocks go from 02:00 +01:00 to 03:00 +02:00
    expect(localToUtc({ year: 2026, month: 3, day: 29 }, { hour: 2, minute: 30 }, "Europe/Rome")).toEqual({
      utcMs: at("2026-03-29T01:30:00Z"),
      offset: 60,
      transition: "gap",
    });
  });

  it("reads a time of an autumn fold with the offset before it, the first of the two", () => {
    // 2026-10-25 02:30 happens twice in Rome, at +02:00 and then at +01:00
    expect(localToUtc({ year: 2026, month: 10, day: 25 }, { hour: 2, minute: 30 }, "Europe/Rome")).toEqual({
      utcMs: at("2026-10-25T00:30:00Z"),
      offset: 120,
      transition: "fold",
    });
  });

  it("uses the zone's historical offsets", () => {
    // Italy kept summer time in 1969; Tokyo has had none since 1951
    expect(localToUtc({ year: 1969, month: 7, day: 17 }, { hour: 21, minute: 0 }, "Asia/Tokyo").offset).toBe(540);
    expect(localToUtc({ year: 1969, month: 7, day: 17 }, { hour: 21, minute: 0 }, "Europe/Rome").offset).toBe(120);
    // A day Samoa skipped: 2011-12-30 does not exist there
    expect(localToUtc({ year: 2011, month: 12, day: 30 }, { hour: 12, minute: 0 }, "Pacific/Apia")).toEqual({
      utcMs: at("2011-12-30T22:00:00Z"),
      offset: -600,
      transition: "gap",
    });
  });

  it("reads the date limits", () => {
    expect(localToUtc({ year: 1900, month: 1, day: 1 }, { hour: 0, minute: 0 }, "UTC").utcMs).toBe(
      at("1900-01-01T00:00:00Z"),
    );
    expect(localToUtc({ year: 2050, month: 12, day: 31 }, { hour: 23, minute: 59 }, "Pacific/Honolulu").utcMs).toBe(
      at("2051-01-01T09:59:00Z"),
    );
    expect(dateInRange({ year: 1900, month: 1, day: 1 })).toBe(true);
    expect(dateInRange({ year: 2050, month: 12, day: 31 })).toBe(true);
    expect(dateInRange({ year: 1899, month: 12, day: 31 })).toBe(false);
    expect(dateInRange({ year: 2051, month: 1, day: 1 })).toBe(false);
    expect(dateInRange({ year: 2026, month: 2, day: 29 })).toBe(false);
    expect(dateInRange({ year: 2028, month: 2, day: 29 })).toBe(true);
  });

  it("writes offsets and parses the fields' values", () => {
    expect(offsetLabel(60)).toBe("UTC+01:00");
    expect(offsetLabel(-210)).toBe("UTC-03:30");
    expect(offsetLabel(0)).toBe("UTC");
    expect(zoneOffset("Asia/Kolkata", at("2026-01-01T00:00:00Z"))).toBe(330);
    expect(parseDate("2026-07-04")).toEqual({ year: 2026, month: 7, day: 4 });
    expect(parseDate("4/7/2026")).toBeNull();
    expect(parseTime("21:00")).toEqual({ hour: 21, minute: 0 });
    expect(parseTime("24:00")).toBeNull();
  });
});

describe("date formats", () => {
  const d = { year: 2026, month: 7, day: 4 };

  it("follows the browser's numeric format first", () => {
    expect(formatDate(d, "browser", "it-IT", "it")).toBe("04/07/2026");
    expect(formatDate(d, "browser", "en-US", "en")).toBe("7/4/2026");
    expect(formatDate(d, "browser", "en-GB", "en")).toBe("04/07/2026");
  });

  it("offers the fixed numeric formats", () => {
    expect(formatDate(d, "dmy", "en-US", "en")).toBe("04/07/2026");
    expect(formatDate(d, "mdy", "en-US", "en")).toBe("07/04/2026");
    expect(formatDate(d, "ymd", "en-US", "en")).toBe("2026-07-04");
    expect(formatDate(d, "dots", "en-US", "en")).toBe("04.07.2026");
  });

  it("writes the date in words in the page's language", () => {
    expect(formatDate(d, "words", "en-US", "en")).toBe("4 July 2026");
    expect(formatDate(d, "words", "en-US", "it")).toBe("4 luglio 2026");
    expect(formatDate({ year: 1900, month: 1, day: 1 }, "words", "en-US", "en")).toBe("1 January 1900");
  });

  it("offers a text once, keeping the browser's format first", () => {
    const examples = (date: typeof d, locale: string, language: string) =>
      Object.fromEntries(DATE_FORMATS.map((f) => [f, formatDate(date, f, locale, language)])) as Record<
        (typeof DATE_FORMATS)[number],
        string
      >;
    for (const [locale, language] of [
      ["it-IT", "it"],
      ["en-GB", "en"],
    ] as const) {
      const shown = examples({ year: 2026, month: 12, day: 3 }, locale, language);
      expect(menuFormats(shown)).toEqual(["browser", "mdy", "ymd", "dots", "words"]);
      expect(menuFormats(shown).map((f) => shown[f])).toContain("03/12/2026");
      expect(menuFormat(shown, "dmy")).toBe("browser");
      expect(menuFormat(shown, "mdy")).toBe("mdy");
    }
    expect(menuFormats(examples(d, "en-US", "en"))).toEqual(DATE_FORMATS);
    const american = examples({ year: 2026, month: 12, day: 10 }, "en-US", "en");
    expect(menuFormats(american)).toEqual(["browser", "dmy", "ymd", "dots", "words"]);
    expect(menuFormat(american, "mdy")).toBe("browser");
  });
});

describe("city search", () => {
  const places: [number, string, number, string[]][] = [
    [1, "São Paulo", 12_000_000, []],
    [2, "Santos", 400_000, []],
    [3, "Paulo Afonso", 100_000, []],
    [4, "Small Town", 20_000, ["Cittadina"]],
    [5, "Salto", 100_000, []],
  ];
  const file = (rows: typeof places): CityFile => ({
    format: 1,
    regions: [["BR", "Region"]],
    runs: [rows.length],
    zones: ["America/Sao_Paulo"],
    id: rows.map(([id], i) => id - (i === 0 ? 0 : (rows[i - 1] as (typeof places)[number])[0])),
    name: rows.map((p) => p[1]),
    names: rows.map((p) => p[3]),
    lat: rows.map((_, i) => (i === 0 ? -235_000 : 0)),
    lon: rows.map((_, i) => (i === 0 ? -466_000 : 0)),
    zone: rows.map(() => 0),
    population: rows.map((p) => p[2]),
  });
  const cities = readCities(file(places));
  const index = indexCities(cities);
  const names = (q: string): string[] => searchCities(index, q).map((c: City) => c.name);

  it("matches the start of any word, ignoring case and accents, the most populous first", () => {
    expect(names("sao")).toEqual(["São Paulo"]);
    expect(names("PAULO")).toEqual(["São Paulo", "Paulo Afonso"]);
    expect(names("s")).toEqual(["São Paulo", "Santos", "Salto", "Small Town"]);
    expect(names("aulo")).toEqual([]);
    expect(names("são p")).toEqual(["São Paulo"]);
  });

  it("matches alternate names and offers at most 8", () => {
    expect(names("citta")).toEqual(["Small Town"]);
    const many = indexCities(Array.from({ length: 20 }, (_, i) => ({ ...(cities[1] as City), id: 10 + i })));
    expect(searchCities(many, "san")).toHaveLength(8);
    expect(names("  ")).toEqual([]);
  });

  it("folds and labels", () => {
    expect(fold("  Ñuñoa  ")).toBe("nunoa");
    expect(cityLabel(cities[0] as City, "en")).toBe("São Paulo, Region, Brazil");
    expect(cityLabel(cities[0] as City, "it")).toBe("São Paulo, Region, Brasile");
    expect(cities[4]).toMatchObject({ id: 5, lat: -23.5, lon: -46.6, zone: "America/Sao_Paulo", region: "Region" });
    expect(() => readCities({ ...file(places), format: 2 })).toThrow();
    expect(() => readCities({ ...file(places), runs: [2] })).toThrow();
  });
});
