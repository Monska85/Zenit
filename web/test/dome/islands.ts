// SPDX-License-Identifier: GPL-3.0-or-later

// The island check of the published domes, ported (docs/web/dome-generator-v1.md#acceptance): plastic the printer would
// lay down with nothing under it. Candidates are vertices with no neighbor more than 0.0001 mm lower, above z = 1 mm,
// with the part above them; each is measured by the section of the mesh 0.2 mm above it within 4 mm, and is an island
// when that section is a closed loop wider than 0.12 mm.

import { weld, type Triangles, type V3 } from "./mesh";

const LAYER = 0.2;
const ISLAND_MIN = 0.12;
const BED = 1.0;
const RADIUS = 4.0;

type P2 = [number, number];

/** numpy's allclose on two points: |a - b| <= atol + 1e-5 * |b| on each coordinate. */
const allclose = (a: P2, b: P2, atol: number) =>
  Math.abs(a[0] - b[0]) <= atol + 1e-5 * Math.abs(b[0]) && Math.abs(a[1] - b[1]) <= atol + 1e-5 * Math.abs(b[1]);

function section(tris: V3[][], z: number): [P2, P2][] {
  const segments: [P2, P2][] = [];
  for (const t of tris) {
    const pts: P2[] = [];
    for (let i = 0; i < 3; i++) {
      const a = t[i] as V3;
      const b = t[(i + 1) % 3] as V3;
      const sa = a[2] - z;
      const sb = b[2] - z;
      if (sa < 0 !== sb < 0) {
        const k = sa / (sa - sb);
        pts.push([a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]);
      }
    }
    if (pts.length === 2) segments.push([pts[0] as P2, pts[1] as P2]);
  }
  return segments;
}

function chains(segments: [P2, P2][], tol = 1e-4): P2[][] {
  const left = segments.map((s) => [...s]);
  const out: P2[][] = [];
  while (left.length > 0) {
    const chain = left.pop() as P2[];
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < left.length && !changed; i++) {
        const s = left[i] as P2[];
        for (const [atEnd, j] of [
          [true, 0],
          [true, 1],
          [false, 0],
          [false, 1],
        ] as const) {
          const end = atEnd ? (chain[chain.length - 1] as P2) : (chain[0] as P2);
          if (allclose(end, s[j] as P2, tol)) {
            const other = s[1 - j] as P2;
            if (atEnd) chain.push(other);
            else chain.unshift(other);
            left.splice(i, 1);
            changed = true;
            break;
          }
        }
      }
    }
    out.push(chain);
  }
  return out;
}

export interface IslandReport {
  candidates: number;
  islands: { at: V3; width: number }[];
}

export function findIslands(stl: Triangles): IslandReport {
  const { vertices, faces } = weld(stl);
  const n = vertices.length;
  const lowestNeighbor = new Float64Array(n).fill(Infinity);
  const normalZ = new Float64Array(n);
  const triangles: V3[][] = [];
  const centers: V3[] = [];
  for (let f = 0; f < faces.length; f += 3) {
    const ids = [faces[f] as number, faces[f + 1] as number, faces[f + 2] as number];
    const [a, b, c] = ids.map((i) => vertices[i] as V3) as [V3, V3, V3];
    for (let k = 0; k < 3; k++) {
      const i = ids[k] as number;
      const j = ids[(k + 1) % 3] as number;
      lowestNeighbor[i] = Math.min(lowestNeighbor[i] as number, (vertices[j] as V3)[2]);
      lowestNeighbor[j] = Math.min(lowestNeighbor[j] as number, (vertices[i] as V3)[2]);
    }
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (const i of ids) normalZ[i] = (normalZ[i] as number) + nz;
    triangles.push([a, b, c]);
    centers.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]);
  }
  const report: IslandReport = { candidates: 0, islands: [] };
  for (let v = 0; v < n; v++) {
    const p = vertices[v] as V3;
    if (!((lowestNeighbor[v] as number) > p[2] - 1e-4 && p[2] > BED && (normalZ[v] as number) < 0)) continue;
    report.candidates++;
    const near = triangles.filter((_, t) => {
      const c = centers[t] as V3;
      return Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < RADIUS;
    });
    let best: P2[] | null = null;
    let bestDistance = Infinity;
    for (const chain of chains(section(near, p[2] + LAYER))) {
      const d = Math.min(...chain.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
      if (d < bestDistance) {
        best = chain;
        bestDistance = d;
      }
    }
    if (best === null || bestDistance > 1.0) continue;
    const closed = allclose(best[0] as P2, best[best.length - 1] as P2, 1e-3);
    if (!closed || best.length >= 400) continue;
    let width = 0;
    for (const a of best) for (const b of best) width = Math.max(width, Math.hypot(a[0] - b[0], a[1] - b[1]));
    if (width > ISLAND_MIN) report.islands.push({ at: p, width });
  }
  return report;
}
