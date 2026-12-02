// SPDX-License-Identifier: GPL-3.0-or-later

// The generator's rules one by one (docs/web/dome-generator-v1.md): the time scale, the hole rules, the surface, the
// text rules and the STL.

import Module, { type ManifoldToplevel } from "manifold-3d";
import { beforeAll, describe, expect, it } from "vitest";
import { dateSky } from "../../src/dome/compute";
import { buildDome, mergeClose } from "../../src/dome/geometry/build";
import { E_CONE, E_FILLET, R, holeCenter, surfaceDistance } from "../../src/dome/geometry/dome";
import { STL_HEADER, writeStl } from "../../src/dome/geometry/stl";
import { TEXT_LINE_WIDTH, checkText, textWidth } from "../../src/dome/geometry/text";
import { DATE_DEFAULTS, fraction, moonState, placeHoles, priority, type Candidate } from "../../src/dome/holes/date";
import { deltaT, skyTime, taiMinusUtc } from "../../src/dome/sky/time";
import { skyData, textFont } from "./sky-data";

const J2000_MS = Date.UTC(2000, 0, 1, 12);

describe("the time scale", () => {
  it("keeps TAI - UTC at 10 s before 1972 and follows the leap seconds after", () => {
    expect(taiMinusUtc(Date.UTC(1900, 0, 1))).toBe(10);
    expect(taiMinusUtc(Date.UTC(1971, 11, 31, 23, 59, 59))).toBe(10);
    expect(taiMinusUtc(Date.UTC(1972, 6, 1))).toBe(11);
    expect(taiMinusUtc(Date.UTC(2016, 11, 31, 23, 59, 59))).toBe(36);
    expect(taiMinusUtc(Date.UTC(2050, 11, 31))).toBe(37);
  });

  it("gives Terrestrial Time as UTC + 32.184 s + TAI - UTC", () => {
    // At J2000.0 TAI - UTC was 32 s, so TT is 64.184 s ahead of UTC.
    expect(skyTime(J2000_MS).tt * 86_400).toBeCloseTo(64.184, 3);
    expect(skyTime(Date.UTC(1950, 0, 1)).tt).toBeCloseTo(
      (Date.UTC(1950, 0, 1) - J2000_MS) / 86_400_000 + 42.184 / 86_400,
      9,
    );
  });

  it("covers every local time of the first and the last date in every zone", () => {
    // 1900-01-01 00:00 at UTC+14 and 2050-12-31 23:59 at UTC-12
    expect(() => skyTime(Date.UTC(1899, 11, 31, 10, 0))).not.toThrow();
    expect(() => skyTime(Date.UTC(2051, 0, 1, 11, 59))).not.toThrow();
    for (const utcMs of [Date.UTC(1899, 11, 31, 10, 0), Date.UTC(2051, 0, 1, 11, 59)]) {
      const sky = dateSky(
        {
          utcMs,
          latitude: 0,
          longitude: 0,
          planets: true,
          moon: true,
          trueSky: false,
          figureSet: "full",
          parameters: DATE_DEFAULTS,
        },
        skyData(),
      );
      expect(sky.planetsComputed).toHaveLength(7);
    }
  });

  it("refuses a day outside the Delta T table", () => {
    expect(() => deltaT(-40_000)).toThrow(RangeError);
    expect(() => deltaT(20_000)).toThrow(RangeError);
    expect(deltaT(0)).toBeCloseTo(63.8, 0);
  });
});

const star = (name: string, mag: number, alt: number, az: number, figure = ""): Candidate => ({
  type: "star",
  name,
  figure,
  mag,
  alt,
  az,
});

describe("the hole rules of a date", () => {
  it("scales brightness between the limit and the bright magnitude", () => {
    expect(fraction(5.0, 5.0, 0.0, 1.0)).toBe(0);
    expect(fraction(-1.0, 5.0, 0.0, 1.0)).toBe(1);
    expect(fraction(2.5, 5.0, 0.0, 2.0)).toBeCloseTo(0.25, 12);
  });

  it("puts the Moon first, then planets, then figure stars, then the brightest", () => {
    expect(priority({ type: "moon", figure: "", mag: -12 })).toBe(-112);
    expect(priority({ type: "planet", figure: "", mag: Number.NaN })).toBe(-50);
    expect(priority({ type: "star", figure: "Orion", mag: 1.5 })).toBe(-18.5);
    expect(priority({ type: "star", figure: "", mag: 1.5 })).toBe(1.5);
  });

  it("removes rows above 82 degrees and keeps the first of two equal stars too close together", () => {
    const result = placeHoles(
      [star("first", 3.0, 30, 10), star("second", 3.0, 30, 10.5), star("high", 1.0, 82.5, 0), star("far", 4.0, 30, 90)],
      DATE_DEFAULTS,
    );
    expect(result.holes.map((h) => h.name)).toEqual(["first", "far"]);
    expect(result.aboveMax).toEqual(["high"]);
    expect(result.dropped).toBe(1);
  });

  it("keeps a figure star over a brighter star next to it", () => {
    const result = placeHoles([star("bright", 1.0, 30, 10), star("figure", 3.0, 30, 10.5, "Orion")], DATE_DEFAULTS);
    expect(result.holes.map((h) => h.name)).toEqual(["figure"]);
  });

  it("tells why the Moon is off the dome", () => {
    expect(moonState({ alt: -0.1, az: 0 }, 20).off).toBe("below-horizon");
    expect(moonState({ alt: 19.9, az: 0 }, 20).off).toBe("too-low");
    expect(moonState({ alt: 20, az: 0 }, 20).off).toBeNull();
    expect(moonState({ alt: 82, az: 0 }, 20).off).toBeNull();
    expect(moonState({ alt: 82.1, az: 0 }, 20).off).toBe("too-high");
  });
});

describe("the outer surface", () => {
  it("is continuous where the sphere meets the cone and the cone the tip", () => {
    expect(surfaceDistance(E_CONE)).toBeCloseTo(R, 9);
    expect(surfaceDistance(E_CONE + 1e-9)).toBeCloseTo(R, 6);
    expect(surfaceDistance(E_FILLET - 1e-9)).toBeCloseTo(surfaceDistance(E_FILLET), 6);
  });

  it("measures azimuth from north (+y) through east (+x)", () => {
    const north = holeCenter(0, 0);
    const east = holeCenter(0, 90);
    expect(north[1]).toBeCloseTo(R, 9);
    expect(east[0]).toBeCloseTo(R, 9);
  });
});

describe("the text rules", () => {
  it("trims spaces and accepts an empty text", () => {
    expect(checkText(textFont(), "  Sweet dreams ")).toEqual({ text: "Sweet dreams", problem: null });
    expect(checkText(textFont(), "   ").problem).toBeNull();
  });

  it("fits the presets' names in the 52 mm line", () => {
    expect(TEXT_LINE_WIDTH).toBe(52);
    expect(textWidth(textFont(), "NORTHERN SKY")).toBeCloseTo(51.97, 2);
    expect(textWidth(textFont(), "SOUTHERN SKY")).toBeCloseTo(51.61, 2);
    expect(checkText(textFont(), "NORTHERN SKY").problem).toBeNull();
    expect(checkText(textFont(), "SOUTHERN SKY").problem).toBeNull();
  });

  it("refuses a text too wide, too long, or with a character the font has not", () => {
    expect(checkText(textFont(), "NORTHERN SKY!!").problem?.kind).toBe("too-wide");
    expect(checkText(textFont(), "i".repeat(41)).problem).toEqual({ kind: "too-many-characters" });
    expect(checkText(textFont(), "a\u0007b").problem).toEqual({ kind: "missing-glyph", character: "\u0007" });
    expect(checkText(textFont(), "a b").problem).toEqual({ kind: "missing-glyph", character: " " });
    expect(checkText(textFont(), "星").problem).toEqual({ kind: "missing-glyph", character: "星" });
  });
});

describe("the STL", () => {
  let manifold: ManifoldToplevel;
  beforeAll(async () => {
    manifold = await Module();
    manifold.setup();
  });

  it("writes the header, the count and unit normals", () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const bytes = writeStl({ positions, triangles: new Uint32Array([0, 1, 2]) });
    expect(bytes.length).toBe(84 + 50);
    expect(new TextDecoder().decode(bytes.subarray(0, STL_HEADER.length))).toBe(STL_HEADER);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(80, true)).toBe(1);
    expect([view.getFloat32(84, true), view.getFloat32(88, true), view.getFloat32(92, true)]).toEqual([0, 0, 1]);
  });

  it("merges close vertices and drops the triangles that collapse", () => {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0.0005, 0, 0]);
    const merged = mergeClose(positions, new Uint32Array([0, 1, 2, 0, 3, 2]), 0.002);
    expect(merged.positions.length).toBe(9);
    expect(Array.from(merged.triangles)).toEqual([0, 1, 2]);
  });

  it("is a closed solid: every edge is shared by two triangles in opposite directions", () => {
    const hole = { x: 0, y: 63.64, z: 63.64, dist: 90, diam: 2 };
    const mesh = buildDome(manifold, { holes: [hole], text: "Ag", font: textFont() });
    const edges = new Map<string, number>();
    for (let t = 0; t < mesh.triangles.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = mesh.triangles[t + k] as number;
        const b = mesh.triangles[t + ((k + 1) % 3)] as number;
        edges.set(`${a},${b}`, (edges.get(`${a},${b}`) ?? 0) + 1);
      }
    }
    const bad = [...edges].filter(([key, n]) => {
      const [a, b] = key.split(",");
      return n !== 1 || edges.get(`${b},${a}`) !== 1;
    });
    expect(bad).toEqual([]);
  }, 120_000);
});
