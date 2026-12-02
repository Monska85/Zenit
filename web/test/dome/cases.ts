// SPDX-License-Identifier: GPL-3.0-or-later

// The reference cases of the star dome generator (docs/web/dome-generator-v1.md#test-cases): the committed ones under
// test/fixtures/dome, or, for the local acceptance of the private domes, the folder in DOME_CASES.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { dateSky, presetSky } from "../../src/dome/compute";
import { distance, priority, type DateParameters, type Hole, type HoleType } from "../../src/dome/holes/date";

const HOLE_TYPES: readonly HoleType[] = ["star", "planet", "moon"];
import type { PresetParameters } from "../../src/dome/holes/preset";
import { skyData } from "./sky-data";

/** A relative DOME_CASES is read from the repository's root, where `just dome-acceptance` runs. */
export const CASES_FOLDER = process.env.DOME_CASES
  ? resolve(import.meta.dirname, "..", "..", "..", process.env.DOME_CASES)
  : join(import.meta.dirname, "..", "fixtures", "dome");

export interface ReferenceHole {
  type: HoleType;
  name: string;
  figure: string;
  mag: number;
  alt: number;
  az: number;
  zone: string;
  dist: number;
  diam: number;
  x: number;
  y: number;
  z: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the case files are read as plain JSON */
export interface ReferenceCase {
  id: string;
  folder: string;
  json: any;
  holes: ReferenceHole[];
  stl: Buffer | null;
}

export function readHoles(text: string): ReferenceHole[] {
  const [head, ...lines] = text.trim().split("\n");
  if (head !== "type,name,figure,mag,alt_deg,az_deg,zone,dist_mm,diam_mm,x_mm,y_mm,z_mm") {
    throw new Error("holes.csv has other columns");
  }
  return lines.map((line) => {
    const f = line.split(",");
    if (f.length !== 12) throw new Error(`holes.csv: a line with ${f.length} fields`);
    const n = (i: number) => (f[i] === "" || f[i] === "nan" ? NaN : Number(f[i]));
    if (!HOLE_TYPES.includes(f[0] as HoleType)) throw new Error(`holes.csv: the type '${f[0]}'`);
    return {
      type: f[0] as HoleType,
      name: f[1] as string,
      figure: f[2] as string,
      mag: n(3),
      alt: n(4),
      az: n(5),
      zone: f[6] as string,
      dist: n(7),
      diam: n(8),
      x: n(9),
      y: n(10),
      z: n(11),
    };
  });
}

export function readCases(folder = CASES_FOLDER): ReferenceCase[] {
  return readdirSync(folder)
    .filter((id) => existsSync(join(folder, id, "case.json")))
    .sort()
    .map((id) => {
      const dir = join(folder, id);
      const stl = join(dir, "dome.stl.br");
      return {
        id,
        folder: dir,
        json: JSON.parse(readFileSync(join(dir, "case.json"), "utf8")),
        holes: readHoles(readFileSync(join(dir, "holes.csv"), "utf8")),
        stl: existsSync(stl) ? brotliDecompressSync(readFileSync(stl)) : null,
      };
    });
}

export function dateParameters(p: any): DateParameters {
  return {
    magLimit: p.mag_limit,
    brightMag: p.bright_mag,
    gamma: p.gamma,
    figureFactor: p.figure_factor,
    minElevation: p.min_elevation,
    dMinSphere: p.d_min_sphere,
    dMaxSphere: p.d_max_sphere,
    dMinCone: p.d_min_cone,
    dMaxCone: p.d_max_cone,
    dPlanet: p.d_planet,
    dMoon: p.d_moon,
    minWall: p.min_wall,
  };
}

export function presetParameters(p: any): PresetParameters {
  return {
    magScale: p.mag_scale,
    magBackground: p.mag_background,
    brightMag: p.bright_mag,
    gamma: p.gamma,
    figureFactor: p.figure_factor,
    dMinSphere: p.d_min_sphere,
    dMaxSphere: p.d_max_sphere,
    dMinCone: p.d_min_cone,
    dMaxCone: p.d_max_cone,
    minWall: p.min_wall,
    figureWall: p.figure_wall,
    rotation: p.rotation,
    belt: p.belt,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Pairs generated holes with reference holes by type and name; holes of the same type and name are paired by the
 * smallest distance between centers. Returns the pairs and the holes left on either side. */
export function pairHoles<T extends { type: string; name: string; x: number; y: number; z: number }>(
  generated: readonly T[],
  reference: readonly ReferenceHole[],
): { pairs: [T, ReferenceHole][]; extra: T[]; missing: ReferenceHole[] } {
  const left = [...reference];
  const pairs: [T, ReferenceHole][] = [];
  const extra: T[] = [];
  for (const g of generated) {
    let best = -1;
    let bestDistance = Infinity;
    left.forEach((r, i) => {
      if (r.type !== g.type || r.name !== g.name) return;
      const d = Math.hypot(r.x - g.x, r.y - g.y, r.z - g.z);
      if (d < bestDistance) {
        best = i;
        bestDistance = d;
      }
    });
    if (best < 0) extra.push(g);
    else pairs.push([g, left.splice(best, 1)[0] as ReferenceHole]);
  }
  return { pairs, extra, missing: left };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** The generator's holes and counts for a case, with the case's own parameters. */
/** To 0.1, a tie to the even digit, as Python's round() that wrote the reference's shrink report. */
function round1(v: number): number {
  const x = v * 10;
  const f = Math.floor(x);
  if (Math.abs(x - f - 0.5) < 1e-9) return (f % 2 === 0 ? f : f + 1) / 10;
  return Math.round(x) / 10;
}

export function holesOf(c: ReferenceCase): { holes: Hole[]; counts: Record<string, unknown> } {
  const data = skyData();
  if (c.json.kind === "hemisphere") {
    const r = presetSky(c.json.hemisphere, presetParameters(c.json.parameters), data);
    return {
      holes: r.holes,
      counts: {
        dropped: r.dropped,
        above_max: r.aboveMax,
        dropped_figure_stars: r.droppedFigureStars,
        belt: r.belt.map((b) => ({ star: b.star, from_mm: round2(b.fromMm), to_mm: b.toMm })),
        // The reference reports shrinks to 0.1 mm; the holes themselves are compared to 0.01 mm.
        shrunk: r.shrunk.map((b) => ({ star: b.star, from_mm: round1(b.fromMm), to_mm: round1(b.toMm) })),
      },
    };
  }
  const p = c.json.parameters;
  const r = dateSky(
    {
      utcMs: Date.parse(c.json.utc),
      latitude: c.json.latitude,
      longitude: c.json.longitude,
      planets: p.planets,
      moon: p.moon,
      trueSky: p.true_sky,
      figureSet: p.figures,
      parameters: dateParameters(p),
    },
    data,
  );
  return { holes: r.holes, counts: { dropped: r.dropped, above_max: r.aboveMax } };
}

/** Pairs of an extra generated hole and a missing reference hole that are two stars of equal priority too close for
 * both to be kept: the reference broke that tie the other way. */
export function tieSwaps(extra: Hole[], missing: ReferenceHole[], minWall: number): [Hole, ReferenceHole][] {
  const left = [...missing];
  const swaps: [Hole, ReferenceHole][] = [];
  for (const g of extra) {
    const i = left.findIndex(
      (r) =>
        g.type === "star" &&
        r.type === "star" &&
        priority(g) === priority(r) &&
        distance(g, r) - g.diam / 2 - r.diam / 2 < minWall,
    );
    if (i >= 0) swaps.push([g, left.splice(i, 1)[0] as ReferenceHole]);
  }
  return swaps;
}

/** The tie swaps of a case: generated and reference holes are paired first, and the leftovers matched as swaps. */
export function caseSwaps(c: ReferenceCase): [Hole, ReferenceHole][] {
  const paired = pairHoles(holesOf(c).holes, c.holes);
  return tieSwaps(paired.extra, paired.missing, c.json.parameters.min_wall as number);
}

/** For the local acceptance of private domes (`just dome-acceptance`): one line of numbers per check, never a name, a
 * date, a place or a text. */
export function report(label: string, numbers: Record<string, number>): void {
  if (!process.env.DOME_CASES) return;
  const parts = Object.entries(numbers).map(([k, v]) => `${k} ${Number.isInteger(v) ? v : v.toFixed(4)}`);
  console.log(`${label}: ${parts.join(", ")}`);
}
