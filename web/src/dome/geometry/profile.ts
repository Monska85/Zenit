// SPDX-License-Identifier: GPL-3.0-or-later

// The dome's half profile in the (r, z) plane (docs/web/dome-generator-v1.md#profile), with the rim's chamfers
// (docs/web/dome-generator-v1.md#chamfers), as a closed polygon whose arcs are cut fine enough for the chord error.

import {
  CHAMFER,
  E_BAND,
  E_CONE,
  K_INNER,
  R,
  RIM,
  R_TIP,
  WALL,
  WALL_BAND,
  Z_CEILING,
  Z_TIP_CENTER,
  Z_TOP,
} from "./dome";

export type Point = [number, number];

const DEG = Math.PI / 180;

/** The largest chord of an arc of radius `radius` for a surface error of `sag` mm once it is also cut around the axis
 * (a triangle's error is a quarter of its squared circumradius over the radius, so the chord is sqrt(4 R sag)). */
export const chordFor = (radius: number, sag: number): number => Math.sqrt(4 * radius * sag);

/** Points of an arc around `center` from angle `from` to `to` (degrees), without the first point. */
function arc(center: Point, radius: number, from: number, to: number, sag: number): Point[] {
  const span = Math.abs(to - from) * DEG;
  const n = Math.max(1, Math.ceil((span * radius) / chordFor(radius, sag)));
  const out: Point[] = [];
  for (let i = 1; i <= n; i++) {
    const a = (from + ((to - from) * i) / n) * DEG;
    out.push([center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)]);
  }
  return out;
}

/** The closed profile, counterclockwise in the (r, z) plane, starting at the rim's bottom face. */
export function profile(sag: number): Point[] {
  const rIn = R - WALL;
  const rBand = R - WALL_BAND;
  const zBand = rBand * Math.sin(E_BAND * DEG);
  const aInBand = Math.asin(zBand / rIn) / DEG;
  const c45 = Math.cos(45 * DEG);
  const pts: Point[] = [
    [rBand + CHAMFER, -RIM],
    [R - CHAMFER, -RIM],
    [R, -RIM + CHAMFER],
    [R, 0],
  ];
  pts.push(...arc([0, 0], R, 0, E_CONE, sag));
  pts.push([R_TIP * c45, Z_TIP_CENTER + R_TIP * Math.sin(45 * DEG)]);
  pts.push(...arc([0, Z_TIP_CENTER], R_TIP, 45, 90, sag));
  pts[pts.length - 1] = [0, Z_TOP];
  pts.push([0, Z_CEILING]);
  pts.push([K_INNER - Z_CEILING, Z_CEILING]);
  pts.push([K_INNER / 2, K_INNER / 2]);
  pts.push(...arc([0, 0], rIn, 45, aInBand, sag));
  pts.push([rBand * Math.cos(E_BAND * DEG), zBand]);
  pts.push(...arc([0, 0], rBand, E_BAND, 0, sag));
  pts[pts.length - 1] = [rBand, 0];
  pts.push([rBand, -RIM + CHAMFER]);
  return pts;
}
