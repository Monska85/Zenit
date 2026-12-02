// SPDX-License-Identifier: GPL-3.0-or-later

// The hole rules of a dome for a date and a place (docs/web/dome-generator-v1.md#hole-rules-for-a-date-and-a-place).

import { MAX_ELEVATION, R, holeCenter, surfaceDistance, zoneOf, type Zone } from "../geometry/dome";
import type { AltAz } from "../sky/stars";

export type HoleType = "star" | "planet" | "moon";

export interface Hole {
  type: HoleType;
  name: string;
  /** The figure the star draws, or "". */
  figure: string;
  /** NaN when unknown (a planet skyfield's formulas give no magnitude). */
  mag: number;
  alt: number;
  az: number;
  zone: Zone;
  dist: number;
  diam: number;
  x: number;
  y: number;
  z: number;
}

export interface DateParameters {
  magLimit: number;
  brightMag: number;
  gamma: number;
  figureFactor: number;
  minElevation: number;
  dMinSphere: number;
  dMaxSphere: number;
  dMinCone: number;
  dMaxCone: number;
  dPlanet: number;
  dMoon: number;
  minWall: number;
}

/** The page's values (with highlighted constellations; without them `magLimit` is 5.5). */
export const DATE_DEFAULTS: DateParameters = {
  magLimit: 5.0,
  brightMag: 0.0,
  gamma: 1.0,
  figureFactor: 1.25,
  minElevation: 20.0,
  dMinSphere: 1.0,
  dMaxSphere: 3.0,
  dMinCone: 1.8,
  dMaxCone: 3.0,
  dPlanet: 3.2,
  dMoon: 3.0,
  minWall: 1.0,
};

/** A body of the sky at the chosen instant, before the rules. */
export interface Candidate extends AltAz {
  type: HoleType;
  name: string;
  figure: string;
  mag: number;
}

export interface HoleResult {
  holes: Hole[];
  /** Names of the rows removed for being above the 82-degree limit. */
  aboveMax: string[];
  /** How many rows were dropped for being too close to a kept hole. */
  dropped: number;
}

/** Rule 2: a catalog star is a candidate when it is bright enough or draws a figure. */
export const includesStar = (mag: number, figure: string, p: Pick<DateParameters, "magLimit">): boolean =>
  mag <= p.magLimit || figure !== "";

/** Rule 3: a planet is a candidate when it is bright enough or its magnitude is unknown. */
export const includesPlanet = (mag: number, p: Pick<DateParameters, "magLimit">): boolean =>
  Number.isNaN(mag) || mag <= p.magLimit;

/** Rules 2 to 4: nothing gets a hole below the minimum elevation. */
export const highEnough = (alt: number, p: Pick<DateParameters, "minElevation">): boolean => alt >= p.minElevation;

/** Brightness 0..1: 0 at `magLimit`, 1 at `brightMag` or brighter. */
export function fraction(mag: number, magLimit: number, brightMag: number, gamma: number): number {
  const f = (magLimit - mag) / (magLimit - brightMag);
  return Math.min(Math.max(f, 0), 1) ** gamma;
}

/** The diameter range of the zone at a surface distance. */
export function zoneRange(
  zone: Zone,
  dist: number,
  p: Pick<DateParameters, "dMinSphere" | "dMaxSphere" | "dMinCone" | "dMaxCone">,
): [number, number] {
  return zone === "cone" ? [p.dMinCone, p.dMaxCone] : [p.dMinSphere, p.dMaxSphere * (dist / R)];
}

function diameter(c: Candidate, zone: Zone, dist: number, p: DateParameters): number {
  if (c.type === "moon") return p.dMoon;
  const [lo, hi] = zoneRange(zone, dist, p);
  if (c.type === "planet") {
    const m = Number.isNaN(c.mag) ? 0 : c.mag;
    return m <= 0 ? p.dPlanet : hi;
  }
  let d = Math.max(lo + (hi - lo) * fraction(c.mag, p.magLimit, p.brightMag, p.gamma), lo);
  if (c.figure !== "") d = Math.min(d * p.figureFactor, hi);
  return d;
}

/** Distance between two hole centers, summed in the reference's order (x, y, z) so ties fall the same way. */
export function distance(a: Pick<Hole, "x" | "y" | "z">, b: Pick<Hole, "x" | "y" | "z">): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

const BASE: Record<HoleType, number> = { moon: -100, planet: -50, star: 0 };

/** The spacing priority of a hole: the lower goes first (rule 7). */
export const priority = (h: Pick<Hole, "type" | "figure" | "mag">): number =>
  BASE[h.type] + (h.figure !== "" ? -20 : 0) + (Number.isNaN(h.mag) ? 0 : h.mag);

/** Holes from the candidates (stars in catalog order, then planets, then the Moon), already filtered by the inclusion
 * rules 1 to 4: rules 5 to 8. */
export function placeHoles(candidates: readonly Candidate[], p: DateParameters): HoleResult {
  const aboveMax: string[] = [];
  const rows: Hole[] = [];
  for (const c of candidates) {
    if (c.alt > MAX_ELEVATION) {
      aboveMax.push(c.name);
      continue;
    }
    const dist = surfaceDistance(c.alt);
    const zone = zoneOf(c.alt);
    const [x, y, z] = holeCenter(c.alt, c.az);
    rows.push({ ...c, zone, dist, diam: diameter(c, zone, dist, p), x, y, z });
  }
  // Equal priorities keep the candidates' order: stars in catalog order, then the planets, then the Moon.
  const order = rows.map((h, i) => [priority(h), i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const kept: Hole[] = [];
  let dropped = 0;
  for (const [, i] of order) {
    const h = rows[i] as Hole;
    const tooClose = kept.some((k) => distance(k, h) - k.diam / 2 - h.diam / 2 < p.minWall);
    if (tooClose) dropped++;
    else kept.push(h);
  }
  return { holes: kept, aboveMax, dropped };
}

export interface MoonState {
  alt: number;
  az: number;
  /** Where the Moon is when it is not on the dome. */
  off: "below-horizon" | "too-low" | "too-high" | null;
}

export function moonState(moon: AltAz, minElevation: number): MoonState {
  const off =
    moon.alt < 0 ? "below-horizon" : moon.alt < minElevation ? "too-low" : moon.alt > MAX_ELEVATION ? "too-high" : null;
  return { alt: moon.alt, az: moon.az, off };
}
