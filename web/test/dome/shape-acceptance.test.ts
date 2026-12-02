// SPDX-License-Identifier: GPL-3.0-or-later

// The solids of the reference cases (docs/web/dome-generator-v1.md#acceptance): every vertex of a reference STL within
// 0.03 mm of the generated STL, every generated vertex within 0.03 mm of the exact surface, and no island. Letters
// engraved in Arial (the published presets and the private domes) are compared by placement and size instead.

import Module, { type ManifoldToplevel } from "manifold-3d";
import { beforeAll, describe, expect, it } from "vitest";
import { NOTCH_ANGLES, buildDome } from "../../src/dome/geometry/build";
import { RIM, R } from "../../src/dome/geometry/dome";
import { writeStl } from "../../src/dome/geometry/stl";
import { textContours } from "../../src/dome/geometry/text";
import { caseSwaps, holesOf, readCases, report, type ReferenceCase } from "./cases";
import { ExactSurface } from "./exact";
import { findIslands } from "./islands";
import { MeshDistance, readStl, weld, type Triangles, type V3 } from "./mesh";
import { textFont } from "./sky-data";

const TOLERANCE = 0.03;
/** A dome takes about a second to build and a few to measure; slow machines take several times longer. */
const SLOW = 120_000;
/** Width of a Liberation Sans line over the same line in Arial at the same capital height: Arial's capitals are 1467
 * units high, Liberation Sans's 1409, with the same advances. */
const ARIAL_WIDTH_RATIO = 1467 / 1409;

let manifold: ManifoldToplevel;
beforeAll(async () => {
  manifold = await Module();
  manifold.setup();
});

/** In the text area of the model (LED coordinates). */
const inTextArea = (p: V3) => p[0] > 80 && Math.abs(p[1]) <= 27 && p[2] >= 7 && p[2] <= 16;

/** Vertices on the letters' floor: the outer sphere moved by -0.5 along x. */
function floorExtent(vertices: V3[]): { yMin: number; yMax: number; zMin: number; zMax: number } {
  const floor = vertices.filter((p) => inTextArea(p) && Math.abs(Math.hypot(p[0] + 0.5, p[1], p[2]) - R) < 0.015);
  return {
    yMin: Math.min(...floor.map((p) => p[1])),
    yMax: Math.max(...floor.map((p) => p[1])),
    zMin: Math.min(...floor.map((p) => p[2])),
    zMax: Math.max(...floor.map((p) => p[2])),
  };
}

const toModel = (tris: Triangles): V3[] => weld(tris).vertices.map(([x, y, z]) => [x, y, z - RIM]);

function build(c: ReferenceCase): Uint8Array {
  return writeStl(buildDome(manifold, { holes: holesOf(c).holes, text: c.json.text, font: textFont() }));
}

describe.each(readCases().map((c, i) => [process.env.DOME_CASES ? `case ${i + 1}` : c.id, c] as const))(
  "solid of %s",
  (label, c) => {
    let generated: Triangles;
    let vertices: V3[];
    beforeAll(() => {
      generated = readStl(build(c));
      vertices = toModel(generated);
    }, SLOW);

    it(
      "puts every generated vertex within 0.03 mm of the exact surface",
      () => {
        const exact = new ExactSurface(holesOf(c).holes, textContours(textFont(), c.json.text, 0.0005), NOTCH_ANGLES);
        const worst = Math.max(...vertices.map((p) => exact.distance(p)));
        report(`${label} shape`, { "largest distance from the exact surface mm": worst });
        expect(worst).toBeLessThanOrEqual(TOLERANCE);
      },
      SLOW,
    );

    it(
      "has no island",
      () => {
        const { islands } = findIslands(generated);
        report(`${label} islands`, { islands: islands.length });
        expect(islands).toEqual([]);
      },
      SLOW,
    );

    it.runIf(c.stl !== null)(
      "puts every reference vertex within 0.03 mm of the generated STL",
      () => {
        const arial = c.json.text_font !== "Liberation Sans";
        const mesh = new MeshDistance(generated, 0.1);
        const reference = toModel(readStl(c.stl as Buffer));
        // Around an accepted tie swap the two domes have a different hole on purpose.
        const swapped = caseSwaps(c).flatMap(([g, r]) => [g, r]);
        const nearSwap = (p: V3) =>
          swapped.some((h) => Math.hypot(p[0] - h.x, p[1] - h.y, p[2] - h.z) < h.diam / 2 + 4.5);
        const worst = Math.max(
          0,
          ...reference
            .filter((p) => !(arial && inTextArea(p)) && !nearSwap(p))
            .map((p) => mesh.distance([p[0], p[1], p[2] + RIM])),
        );
        report(`${label} shape`, { "largest reference vertex distance mm": worst });
        expect(worst).toBeLessThanOrEqual(TOLERANCE);
      },
      SLOW,
    );

    it.runIf(c.stl !== null && c.json.text_font !== "Liberation Sans")(
      "places Arial letters like the reference: each end scaled, baseline and top within 0.2 mm",
      () => {
        const ref = floorExtent(toModel(readStl(c.stl as Buffer)));
        const gen = floorExtent(vertices);
        // Liberation Sans's "1" has a foot that Arial's has none of, so an end drawn by a "1" is not compared.
        const text = c.json.text.trim();
        if (!text.startsWith("1")) expect(Math.abs(gen.yMin / ARIAL_WIDTH_RATIO - ref.yMin)).toBeLessThanOrEqual(0.2);
        if (!text.endsWith("1")) expect(Math.abs(gen.yMax / ARIAL_WIDTH_RATIO - ref.yMax)).toBeLessThanOrEqual(0.2);
        expect(Math.abs(gen.zMin - ref.zMin)).toBeLessThanOrEqual(0.2);
        expect(Math.abs(gen.zMax - ref.zMax)).toBeLessThanOrEqual(0.2);
      },
      SLOW,
    );
  },
);

describe("the STL", () => {
  it(
    "is the same bytes for the same input",
    () => {
      const c = readCases().find((x) => x.id === "border") ?? (readCases()[0] as ReferenceCase);
      expect(Buffer.from(build(c)).equals(Buffer.from(build(c)))).toBe(true);
    },
    SLOW,
  );
});
