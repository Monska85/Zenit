// SPDX-License-Identifier: GPL-3.0-or-later

// The hole lists of the reference cases, compared as docs/web/dome-generator-v1.md#acceptance says: the same set of
// holes, each center within 0.01 mm, each diameter (rounded to 0.01 mm as the reference is) within 0.01 mm, and the
// same counts. A swap between two equal-priority stars in conflict with each other is accepted and counted: the
// reference's order of equal priorities depended on the machine that made it (docs/web/dome-generator-v1.md#ties-in-the-priority-order).

import { describe, expect, it } from "vitest";
import { holesOf, pairHoles, readCases, report, tieSwaps } from "./cases";

const TOLERANCE = 0.01;
// The reference rounds centers to 0.001 mm and diameters to 0.01 mm.
const round2 = (v: number) => Math.round(v * 100) / 100;

describe.each(readCases().map((c, i) => [process.env.DOME_CASES ? `case ${i + 1}` : c.id, c] as const))(
  "holes of %s",
  (label, c) => {
    const { holes, counts } = holesOf(c);
    const paired = pairHoles(holes, c.holes);
    const { pairs } = paired;
    const minWall = c.json.parameters.min_wall as number;
    const swaps = tieSwaps(paired.extra, paired.missing, minWall);
    const extra = paired.extra.filter((g) => !swaps.some(([s]) => s === g));
    const missing = paired.missing.filter((r) => !swaps.some(([, s]) => s === r));

    it(`has the same holes (${swaps.length} tie swaps)`, () => {
      expect(extra.map((h) => `${h.type} ${h.name}`)).toEqual([]);
      expect(missing.map((h) => `${h.type} ${h.name}`)).toEqual([]);
    });

    it("puts each center within 0.01 mm and each diameter within 0.01 mm", () => {
      const worstCenter = Math.max(0, ...pairs.map(([g, r]) => Math.hypot(g.x - r.x, g.y - r.y, g.z - r.z)));
      const worstDiameter = Math.max(0, ...pairs.map(([g, r]) => Math.abs(round2(g.diam) - r.diam)));
      report(`${label} holes`, {
        generated: holes.length,
        reference: c.holes.length,
        "tie swaps": swaps.length,
        "largest center difference mm": worstCenter,
        "largest diameter difference mm": worstDiameter,
      });
      expect(worstCenter).toBeLessThanOrEqual(TOLERANCE);
      expect(worstDiameter).toBeLessThanOrEqual(TOLERANCE + 1e-9);
    });

    it("has the same counts", () => {
      const ref = c.json.counts;
      expect(holes.length).toBe(ref.holes);
      expect(counts.dropped).toBe(ref.dropped);
      expect(counts.above_max).toEqual(ref.above_max);
      const figureStars = holes.filter((h) => h.type === "star" && h.figure !== "");
      expect(figureStars.length).toBe(ref.figure_stars);
      expect([...new Set(figureStars.map((h) => h.figure))].sort()).toEqual([...ref.figures].sort());
      if (c.json.kind !== "hemisphere") {
        const planets = holes.filter((h) => h.type === "planet").map((h) => h.name);
        expect(planets.sort()).toEqual([...ref.planets].sort());
        expect(holes.some((h) => h.type === "moon")).toBe(ref.moon);
      }
      if (c.json.kind === "hemisphere") {
        expect(counts.dropped_figure_stars).toEqual(ref.dropped_figure_stars);
        expect(counts.belt).toEqual(ref.belt);
        expect(counts.shrunk).toEqual(ref.shrunk);
      }
    });
  },
);
