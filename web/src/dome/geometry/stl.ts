// SPDX-License-Identifier: GPL-3.0-or-later

// Binary STL (docs/web/dome-generator-v1.md#the-stl): an 80-byte header, the triangle count, then per triangle its
// normal, its three vertices (32-bit little-endian floats) and a zero attribute.

import type { DomeMesh } from "./build";

export const STL_HEADER = "Zenit star dome";

export function writeStl(mesh: DomeMesh): Uint8Array {
  const count = mesh.triangles.length / 3;
  const bytes = new Uint8Array(84 + 50 * count);
  bytes.fill(0x20, 0, 80);
  for (let i = 0; i < STL_HEADER.length; i++) bytes[i] = STL_HEADER.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  view.setUint32(80, count, true);
  const p = mesh.positions;
  for (let t = 0; t < count; t++) {
    const o = 84 + 50 * t;
    const [a, b, c] = [
      mesh.triangles[3 * t] as number,
      mesh.triangles[3 * t + 1] as number,
      mesh.triangles[3 * t + 2] as number,
    ];
    const ax = p[3 * a] as number,
      ay = p[3 * a + 1] as number,
      az = p[3 * a + 2] as number;
    const bx = p[3 * b] as number,
      by = p[3 * b + 1] as number,
      bz = p[3 * b + 2] as number;
    const cx = p[3 * c] as number,
      cy = p[3 * c + 1] as number,
      cz = p[3 * c + 2] as number;
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const values = [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz];
    values.forEach((v, k) => view.setFloat32(o + 4 * k, v, true));
    view.setUint16(o + 48, 0, true);
  }
  return bytes;
}
