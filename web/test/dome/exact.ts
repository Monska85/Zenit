// SPDX-License-Identifier: GPL-3.0-or-later

// The exact surface of a dome as the specification defines it (docs/web/dome-generator-v1.md#geometry), for the check
// that every generated vertex lies on it: the distance from a point (model coordinates, LED at the origin) to the
// nearest surface piece of the solid. Each piece is bounded to its patch, so a point near the extension of a surface
// does not count as on it.

import {
  CHAMFER,
  E_BAND,
  E_CONE,
  HOLE_IN,
  HOLE_OUT,
  K_INNER,
  R,
  RIM,
  R_TIP,
  WALL,
  WALL_BAND,
  Z_CEILING,
  Z_TIP_CENTER,
} from "../../src/dome/geometry/dome";
import type { Point } from "../../src/dome/geometry/profile";
import type { V3 } from "./mesh";

const DEG = Math.PI / 180;

type Piece2 = { kind: "segment"; a: Point; b: Point } | { kind: "arc"; c: Point; r: number; from: number; to: number };

/** The profile's pieces in the (r, z) plane, with exact arcs. */
function profilePieces(): Piece2[] {
  const rIn = R - WALL;
  const rBand = R - WALL_BAND;
  const zBand = rBand * Math.sin(E_BAND * DEG);
  const c45 = Math.cos(45 * DEG);
  const seg = (a: Point, b: Point): Piece2 => ({ kind: "segment", a, b });
  return [
    seg([rBand + CHAMFER, -RIM], [R - CHAMFER, -RIM]),
    seg([R - CHAMFER, -RIM], [R, -RIM + CHAMFER]),
    seg([R, -RIM + CHAMFER], [R, 0]),
    { kind: "arc", c: [0, 0], r: R, from: 0, to: E_CONE },
    seg([R * c45, R * c45], [R_TIP * c45, Z_TIP_CENTER + R_TIP * c45]),
    { kind: "arc", c: [0, Z_TIP_CENTER], r: R_TIP, from: 45, to: 90 },
    seg([0, Z_CEILING], [K_INNER - Z_CEILING, Z_CEILING]),
    seg([K_INNER - Z_CEILING, Z_CEILING], [K_INNER / 2, K_INNER / 2]),
    { kind: "arc", c: [0, 0], r: rIn, from: Math.asin(zBand / rIn) / DEG, to: 45 },
    seg([Math.sqrt(rIn * rIn - zBand * zBand), zBand], [rBand * Math.cos(E_BAND * DEG), zBand]),
    { kind: "arc", c: [0, 0], r: rBand, from: 0, to: E_BAND },
    seg([rBand, 0], [rBand, -RIM + CHAMFER]),
    seg([rBand, -RIM + CHAMFER], [rBand + CHAMFER, -RIM]),
  ];
}

export function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length2 = dx * dx + dy * dy;
  if (length2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function pieceDistance(p: Point, piece: Piece2): number {
  if (piece.kind === "segment") return segmentDistance(p, piece.a, piece.b);
  const angle = Math.atan2(p[1] - piece.c[1], p[0] - piece.c[0]) / DEG;
  if (angle >= piece.from - 1e-9 && angle <= piece.to + 1e-9) {
    return Math.abs(Math.hypot(p[0] - piece.c[0], p[1] - piece.c[1]) - piece.r);
  }
  const end = (deg: number): Point => [
    piece.c[0] + piece.r * Math.cos(deg * DEG),
    piece.c[1] + piece.r * Math.sin(deg * DEG),
  ];
  const [a, b] = [end(piece.from), end(piece.to)];
  return Math.min(Math.hypot(p[0] - a[0], p[1] - a[1]), Math.hypot(p[0] - b[0], p[1] - b[1]));
}

export interface ExactHole {
  x: number;
  y: number;
  z: number;
  dist: number;
  diam: number;
}

export class ExactSurface {
  private readonly pieces = profilePieces();

  /** `letters`: the text's outline in the (y, z) plane, flattened much finer than the mesh; empty for no text. */
  constructor(
    private readonly holes: readonly ExactHole[],
    private readonly letters: readonly Point[][],
    private readonly notchAngles: readonly number[],
  ) {}

  distance(p: V3): number {
    const r = Math.hypot(p[0], p[1]);
    let best = Infinity;
    for (const piece of this.pieces) best = Math.min(best, pieceDistance([r, p[2]], piece));
    for (const h of this.holes) {
      const u: V3 = [h.x / h.dist, h.y / h.dist, h.z / h.dist];
      const along = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
      if (along < h.dist - HOLE_IN - 0.05 || along > h.dist + HOLE_OUT + 0.05) continue;
      const off = Math.hypot(p[0] - along * u[0], p[1] - along * u[1], p[2] - along * u[2]);
      best = Math.min(best, Math.abs(off - h.diam / 2));
    }
    for (const angle of this.notchAngles) {
      // The notch frame: u radial, t tangent.
      const a = angle * DEG;
      const ru = p[0] * Math.cos(a) + p[1] * Math.sin(a);
      const t = -p[0] * Math.sin(a) + p[1] * Math.cos(a);
      if (ru < 85 || ru > 93 || p[2] > 0) continue;
      if (p[2] <= -2.5 + 0.05) best = Math.min(best, Math.abs(Math.abs(t) - 2.0));
      if (Math.abs(t) <= 2.05) best = Math.min(best, Math.abs(p[2] - (-0.5 - Math.abs(t))) / Math.SQRT2);
    }
    if (this.letters.length > 0 && p[0] > 80 && Math.abs(p[1]) < 30 && p[2] > 5 && p[2] < 20) {
      // The letters' floor (the outer sphere moved by -0.5 along x) and their walls (parallel to x).
      best = Math.min(best, Math.abs(Math.hypot(p[0] + 0.5, p[1], p[2]) - R));
      for (const contour of this.letters) {
        for (let i = 0; i < contour.length; i++) {
          best = Math.min(
            best,
            segmentDistance([p[1], p[2]], contour[i] as Point, contour[(i + 1) % contour.length] as Point),
          );
        }
      }
    }
    return best;
  }
}
