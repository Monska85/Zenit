// SPDX-License-Identifier: GPL-3.0-or-later

// The hole rules of the two hemisphere presets, Northern sky and Southern sky
// (docs/web/dome-generator-v1.md#hole-rules-of-the-two-hemisphere-presets).

import { MAX_ELEVATION, holeCenter, surfaceDistance, zoneOf } from "../geometry/dome";
import { fraction, zoneRange, type Hole } from "./date";

export type Hemisphere = "north" | "south";

export interface PresetParameters {
  magScale: number;
  magBackground: number;
  brightMag: number;
  gamma: number;
  figureFactor: number;
  dMinSphere: number;
  dMaxSphere: number;
  dMinCone: number;
  dMaxCone: number;
  minWall: number;
  figureWall: number;
  rotation: number;
  belt: number;
}

export interface Projection {
  shift: number;
  direction: number;
  k: number;
}

export const PRESET_DEFAULTS: PresetParameters = {
  magScale: 4.0,
  magBackground: 3.75,
  brightMag: 0.0,
  gamma: 1.0,
  figureFactor: 1.25,
  dMinSphere: 1.0,
  dMaxSphere: 3.0,
  dMinCone: 1.8,
  dMaxCone: 3.0,
  minWall: 1.0,
  figureWall: 1.0,
  rotation: 0.0,
  belt: 2.2,
};

export const PRESETS: Record<Hemisphere, { text: string; latitude: number; projection: Projection }> = {
  north: { text: "NORTHERN SKY", latitude: 89.9999, projection: { shift: 9.0, direction: 150.0, k: 0.65 } },
  south: { text: "SOUTHERN SKY", latitude: -89.9999, projection: { shift: 14.5, direction: 55.0, k: 0.83 } },
};

/** The instant of the pole view, 2026-12-25 21:00 UTC. */
export const PRESET_INSTANT = Date.UTC(2026, 11, 25, 21, 0);

const DEG = Math.PI / 180;
const BELT = ["Alnilam", "Alnitak", "Mintaka"] as const;

/** A star in the pole view: elevation and azimuth for the observer at the pole, before the planisphere. */
export interface PoleStar {
  name: string;
  figure: string;
  mag: number;
  alt: number;
  az: number;
}

export interface PresetResult {
  holes: Hole[];
  aboveMax: string[];
  dropped: number;
  droppedFigureStars: { star: string; figure: string; near: string }[];
  shrunk: { star: string; fromMm: number; toMm: number }[];
  belt: { star: string; fromMm: number; toMm: number }[];
}

/** The planisphere: the pole view moved to the dome's band. */
export function planisphere(alt: number, az: number, projection: Projection, rotation: number): [number, number] {
  const p = 90.0 - alt;
  const a = (az + rotation) * DEG;
  const b = (projection.direction + rotation) * DEG;
  const fx = projection.k * p * Math.sin(a) - projection.shift * Math.sin(b);
  const fy = projection.k * p * Math.cos(a) - projection.shift * Math.cos(b);
  let azOut = Math.atan2(fx, fy) / DEG;
  azOut = ((azOut % 360) + 360) % 360;
  return [90.0 - Math.hypot(fx, fy), azOut];
}

interface Row extends PoleStar {
  zone: "sphere" | "cone";
  dist: number;
  diam: number;
  x: number;
  y: number;
  z: number;
}

const gap = (a: [number, number, number], b: [number, number, number]): number => {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

/** Orion's belt: Alnitak and Mintaka move away from Alnilam along their own direction until their centers are `belt`
 * millimeters from Alnilam's. Changes the rows in place and reports the moves. */
export function widenBelt(rows: Row[] | PoleStar[], belt: number): { star: string; fromMm: number; toMm: number }[] {
  const find = (name: string) => rows.findIndex((r) => r.name === name);
  const [c, ...others] = BELT.map(find);
  if (c === undefined || c < 0 || others.some((i) => i < 0)) return [];
  const center = rows[c] as PoleStar;
  const alt0 = center.alt;
  const az0 = center.az;
  const p0 = holeCenter(alt0, az0);
  const moves = [];
  for (const i of others) {
    const row = rows[i] as PoleStar;
    const dAlt = row.alt - alt0;
    const dAz = ((((row.az - az0 + 180) % 360) + 360) % 360) - 180;
    const before = gap(holeCenter(alt0 + dAlt, az0 + dAz), p0);
    let f = 1.0;
    for (let n = 0; n < 6; n++) f *= belt / gap(holeCenter(alt0 + f * dAlt, az0 + f * dAz), p0);
    row.alt = alt0 + f * dAlt;
    row.az = (((az0 + f * dAz) % 360) + 360) % 360;
    moves.push({ star: row.name, fromMm: before, toMm: belt });
  }
  return moves;
}

/** Rules 3 to 6: the planisphere, the elevation limits, Orion's belt and each star's diameter. */
function poleRows(
  stars: readonly PoleStar[],
  projection: Projection,
  p: PresetParameters,
): { rows: Row[]; aboveMax: string[]; belt: PresetResult["belt"] } {
  const aboveMax: string[] = [];
  const pole: PoleStar[] = [];
  for (const s of stars) {
    const [alt, az] = planisphere(s.alt, s.az, projection, p.rotation);
    if (alt < 20.0) continue;
    if (alt > MAX_ELEVATION) {
      aboveMax.push(s.name);
      continue;
    }
    pole.push({ ...s, alt, az });
  }
  const belt = p.belt > 0 ? widenBelt(pole, p.belt) : [];
  const rows: Row[] = pole.map((s) => {
    const dist = surfaceDistance(s.alt);
    const zone = zoneOf(s.alt);
    const [lo, hi] = zoneRange(zone, dist, p);
    let d = Math.max(lo + (hi - lo) * fraction(s.mag, p.magScale, p.brightMag, p.gamma), lo);
    if (s.figure !== "") d = Math.min(Math.max(d * p.figureFactor, lo), hi);
    const [x, y, z] = holeCenter(s.alt, s.az);
    return { ...s, zone, dist, diam: d, x, y, z };
  });
  if (belt.length > 0) {
    for (const r of rows) if ((BELT as readonly string[]).includes(r.name)) r.diam = p.belt - p.figureWall - 0.01;
  }
  return { rows, aboveMax, belt };
}

/** Rule 7: figure stars first, then by magnitude; equal priorities keep the catalog order. */
function spacingOrder(rows: readonly Row[]): Row[] {
  return rows
    .map((r, i) => [(r.figure !== "" ? -20 : 0) + r.mag, i] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([, i]) => rows[i] as Row);
}

/** The holes kept so far and their radii, during the spacing of rule 8. */
interface Spacing {
  kept: Row[];
  radius: Map<Row, number>;
}

/** The shrink rule of rule 8 for a figure star `cand` too close to kept holes: the new radii of the kept holes it
 * shrinks and its own, or null when no radius at or above the minimums leaves every wall. `dist` and `gaps` are the
 * center distances and walls to each kept hole at the candidate's full radius. */
function shrinkFor(
  cand: Row,
  s: Spacing,
  dist: readonly number[],
  gaps: readonly number[],
  p: PresetParameters,
): { r: number; next: Map<Row, number> } | null {
  const minOf = (r: Row) => (r.zone === "cone" ? p.dMinCone : p.dMinSphere) / 2;
  const wallOf = (r: Row) => (r.figure !== "" ? p.figureWall : p.minWall);
  const next = new Map<Row, number>();
  const loI = minOf(cand);
  let r = cand.diam / 2;
  for (let j = 0; j < s.kept.length; j++) {
    if (!((gaps[j] as number) < p.minWall)) continue;
    const k = s.kept[j] as Row;
    const room = (dist[j] as number) - wallOf(k);
    const rK = next.get(k) ?? (s.radius.get(k) as number);
    if (r + rK <= room) continue;
    const loK = k.figure !== "" ? minOf(k) : rK;
    const f = room / (r + rK);
    r = Math.max(loI, Math.min(r, r * f));
    let rK2 = room - r;
    if (rK2 < loK - 1e-9) {
      rK2 = loK;
      r = Math.min(r, room - loK);
      if (r < loI - 1e-9) return null;
    }
    next.set(k, Math.min(rK, rK2));
  }
  const clear = s.kept.every((k, j) => {
    const rk = next.get(k) ?? (s.radius.get(k) as number);
    return (dist[j] as number) - rk - r >= wallOf(k) - 1e-9;
  });
  return clear ? { r, next } : null;
}

/** Holes of a preset from the pole view of its stars (in catalog order, already limited to the background stars and
 * the figure stars): rules 3 to 8. */
export function presetHoles(stars: readonly PoleStar[], projection: Projection, p: PresetParameters): PresetResult {
  const { rows, aboveMax, belt } = poleRows(stars, projection, p);
  const s: Spacing = { kept: [], radius: new Map() };
  const { kept, radius } = s;
  const droppedFigureStars: PresetResult["droppedFigureStars"] = [];
  const shrunk: PresetResult["shrunk"] = [];
  let dropped = 0;
  for (const cand of spacingOrder(rows)) {
    const rI = cand.diam / 2;
    const dist = kept.map((k) => gap([k.x, k.y, k.z], [cand.x, cand.y, cand.z]));
    const gaps = kept.map((k, j) => (dist[j] as number) - (radius.get(k) as number) - rI);
    if (!gaps.some((g) => g < p.minWall)) {
      kept.push(cand);
      radius.set(cand, rI);
      continue;
    }
    // Only a figure star may shrink itself and its neighbors to fit; any other star too close is dropped.
    const shrink = cand.figure !== "" ? shrinkFor(cand, s, dist, gaps, p) : null;
    if (shrink === null) {
      dropped++;
      if (cand.figure !== "") {
        let nearest = 0;
        gaps.forEach((g, j) => {
          if (g < (gaps[nearest] as number)) nearest = j;
        });
        droppedFigureStars.push({ star: cand.name, figure: cand.figure, near: (kept[nearest] as Row).name });
      }
      continue;
    }
    for (const [k, v] of [...shrink.next.entries(), [cand, shrink.r] as [Row, number]]) {
      const before = k === cand ? rI : (radius.get(k) as number);
      if (Math.abs(v - before) > 1e-6) shrunk.push({ star: k.name, fromMm: 2 * before, toMm: 2 * v });
      radius.set(k, v);
      k.diam = 2 * v;
    }
    kept.push(cand);
  }
  const holes: Hole[] = kept.map((k) => ({
    type: "star",
    name: k.name,
    figure: k.figure,
    mag: k.mag,
    alt: k.alt,
    az: k.az,
    zone: k.zone,
    dist: k.dist,
    diam: k.diam,
    x: k.x,
    y: k.y,
    z: k.z,
  }));
  return { holes, aboveMax, dropped, droppedFigureStars, shrunk, belt };
}
