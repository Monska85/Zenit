// SPDX-License-Identifier: GPL-3.0-or-later

// Mesh helpers of the shape acceptance (docs/web/dome-generator-v1.md#acceptance): reading a binary STL, welding its
// vertices, and the distance from points to a triangle mesh through a grid of the triangles' bounding boxes.

export type V3 = [number, number, number];

export interface Triangles {
  /** 9 numbers per triangle. */
  coords: Float64Array;
  count: number;
}

export function readStl(bytes: Uint8Array): Triangles {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  if (bytes.byteLength !== 84 + 50 * count) throw new Error("not a binary STL of the size its count says");
  const coords = new Float64Array(9 * count);
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 9; k++) coords[9 * t + k] = view.getFloat32(84 + 50 * t + 12 + 4 * k, true);
  }
  return { coords, count };
}

/** The distinct vertices of a triangle soup, welded at one micrometer (as the island check of the published domes). */
export function weld(tris: Triangles): { vertices: V3[]; faces: Uint32Array } {
  const index = new Map<string, number>();
  const vertices: V3[] = [];
  const faces = new Uint32Array(3 * tris.count);
  for (let i = 0; i < 3 * tris.count; i++) {
    const x = tris.coords[3 * i] as number;
    const y = tris.coords[3 * i + 1] as number;
    const z = tris.coords[3 * i + 2] as number;
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    let n = index.get(key);
    if (n === undefined) {
      n = vertices.length;
      index.set(key, n);
      vertices.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000, Math.round(z * 1000) / 1000]);
    }
    faces[i] = n;
  }
  return { vertices, faces };
}

/** Distance from p to the triangle abc (Ericson, Real-Time Collision Detection, 5.1.5). */
export function pointTriangle(p: V3, a: V3, b: V3, c: V3): number {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const dot = (u: number[], v: number[]) =>
    (u[0] as number) * (v[0] as number) + (u[1] as number) * (v[1] as number) + (u[2] as number) * (v[2] as number);
  const dist = (q: number[]) => Math.hypot(p[0] - (q[0] as number), p[1] - (q[1] as number), p[2] - (q[2] as number));
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return dist(a);
  const bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]];
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return dist(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return dist([a[0] + v * (ab[0] as number), a[1] + v * (ab[1] as number), a[2] + v * (ab[2] as number)]);
  }
  const cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return dist(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return dist([a[0] + w * (ac[0] as number), a[1] + w * (ac[1] as number), a[2] + w * (ac[2] as number)]);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return dist([b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])]);
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return dist([
    a[0] + (ab[0] as number) * v + (ac[0] as number) * w,
    a[1] + (ab[1] as number) * v + (ac[1] as number) * w,
    a[2] + (ab[2] as number) * v + (ac[2] as number) * w,
  ]);
}

/** Answers "how far is this point from the mesh, up to `reach`" through a grid of the triangles' bounding boxes. */
export class MeshDistance {
  private readonly cells = new Map<number, number[]>();
  private readonly size: number;

  constructor(
    private readonly tris: Triangles,
    reach: number,
    size = 1.0,
  ) {
    this.size = size;
    for (let t = 0; t < tris.count; t++) {
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < 3; k++) {
        for (let axis = 0; axis < 3; axis++) {
          const v = tris.coords[9 * t + 3 * k + axis] as number;
          lo[axis] = Math.min(lo[axis] as number, v);
          hi[axis] = Math.max(hi[axis] as number, v);
        }
      }
      const [i0, j0, k0] = lo.map((v) => Math.floor((v - reach) / size)) as V3;
      const [i1, j1, k1] = hi.map((v) => Math.floor((v + reach) / size)) as V3;
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++)
          for (let k = k0; k <= k1; k++) {
            const key = this.key(i, j, k);
            const list = this.cells.get(key);
            if (list) list.push(t);
            else this.cells.set(key, [t]);
          }
    }
  }

  private key(i: number, j: number, k: number): number {
    return ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  }

  /** The distance to the nearest triangle, or Infinity when none is within `reach`. */
  distance(p: V3): number {
    const list = this.cells.get(this.key(...(p.map((v) => Math.floor(v / this.size)) as V3)));
    let best = Infinity;
    for (const t of list ?? []) {
      const c = this.tris.coords;
      const o = 9 * t;
      const d = pointTriangle(
        p,
        [c[o] as number, c[o + 1] as number, c[o + 2] as number],
        [c[o + 3] as number, c[o + 4] as number, c[o + 5] as number],
        [c[o + 6] as number, c[o + 7] as number, c[o + 8] as number],
      );
      if (d < best) best = d;
    }
    return best;
  }
}
