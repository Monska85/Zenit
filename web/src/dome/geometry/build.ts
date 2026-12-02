// SPDX-License-Identifier: GPL-3.0-or-later

// The dome's solid with manifold-3d (docs/web/dome-generator-v1.md#the-stl): the revolved profile, minus the holes,
// minus the engraved text, minus the notches, moved to the print position.

import type { CrossSection as CrossSectionT, Manifold as ManifoldT, ManifoldToplevel, Mat4 } from "manifold-3d";
import { HOLE_IN, HOLE_OUT, R, RIM } from "./dome";
import { chordFor, profile, type Point } from "./profile";
import { TEXT_BASELINE_Z, textContours, type OutlineFont } from "./text";

/** Chord error of every curved surface, millimeters. */
export const SAG = 0.01;
/** Vertices closer than this are merged into one (millimeters). */
export const MERGE = 0.002;
/** Segments around the axis: a chord of chordFor(R) at the outer radius. */
export const REVOLVE_SEGMENTS = Math.ceil((2 * Math.PI * R) / chordFor(R, SAG));
/** Notches: azimuth from +x toward +y, width, the top of the straight flanks and the point. */
export const NOTCH_ANGLES = [60, 180, 300];
const NOTCH_WIDTH = 4.0;
const NOTCH_SHOULDER = -2.5;
const NOTCH_TIP = -0.5;
const NOTCH_RADIUS = 89.0;
const NOTCH_LENGTH = 8.0;

export interface HoleSpec {
  x: number;
  y: number;
  z: number;
  dist: number;
  diam: number;
}

/** Segments of a hole's circle for the chord error, a multiple of 4 so that one vertex is at the hole's top and one
 * at its bottom. With an edge there instead, two rim vertices mirrored across the hole's vertical plane would have
 * exactly the same height, and the flat top of the hole would count as an island in the island check. */
export function holeSegments(radius: number, sag = SAG): number {
  return 4 * Math.max(2, Math.ceil(Math.PI / Math.acos(1 - sag / radius) / 4));
}

/** A rotation taking +z to the unit vector u (never vertical: holes stop at 82 degrees) with local x horizontal, so
 * the cylinder's vertices at local +y and -y are its top and bottom, plus a translation; column-major 4x4. */
function alignZ(u: [number, number, number], t: [number, number, number]): Mat4 {
  const h = Math.hypot(u[0], u[1]);
  const e1: [number, number, number] = [-u[1] / h, u[0] / h, 0];
  const e2: [number, number, number] = [
    u[1] * e1[2] - u[2] * e1[1],
    u[2] * e1[0] - u[0] * e1[2],
    u[0] * e1[1] - u[1] * e1[0],
  ];
  return [e1[0], e1[1], e1[2], 0, e2[0], e2[1], e2[2], 0, u[0], u[1], u[2], 0, t[0], t[1], t[2], 1];
}

const signedArea = (pts: readonly Point[]): number =>
  pts.reduce((s, p, i) => {
    const q = pts[(i + 1) % pts.length] as Point;
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;

/** Runs `f` and frees every manifold-3d object made through `keep` afterwards, except the one returned. */
function scoped<T extends { delete(): void }>(f: (keep: <U extends { delete(): void }>(o: U) => U) => T): T {
  const made: { delete(): void }[] = [];
  const result = f((o) => {
    made.push(o);
    return o;
  });
  for (const o of made) if (o !== result) o.delete();
  return result;
}

export interface DomeInput {
  holes: readonly HoleSpec[];
  text: string;
  font: OutlineFont;
}

/** The triangles of the dome in the print position: z = 0 on the rim's bottom, the LED at z = RIM. */
export interface DomeMesh {
  /** x, y, z of each vertex, as 32-bit floats. */
  positions: Float32Array;
  /** Three vertex indices per triangle, counterclockwise seen from outside. */
  triangles: Uint32Array;
}

export function buildDome(m: ManifoldToplevel, input: DomeInput): DomeMesh {
  const { Manifold, CrossSection } = m;
  const solid = scoped((keep) => {
    const outline = profile(SAG);
    if (signedArea(outline) < 0) outline.reverse();
    const section: CrossSectionT = keep(new CrossSection([outline], "Positive"));
    let dome: ManifoldT = keep(section.revolve(REVOLVE_SEGMENTS));

    if (input.holes.length > 0) {
      const cylinders = input.holes.map((h) => {
        const u: [number, number, number] = [h.x / h.dist, h.y / h.dist, h.z / h.dist];
        const start = h.dist - HOLE_IN;
        const c = keep(Manifold.cylinder(HOLE_IN + HOLE_OUT, h.diam / 2, h.diam / 2, holeSegments(h.diam / 2)));
        return keep(c.transform(alignZ(u, [u[0] * start, u[1] * start, u[2] * start])));
      });
      dome = keep(dome.subtract(keep(Manifold.union(cylinders))));
    }

    const contours = textContours(input.font, input.text, SAG);
    if (contours.length > 0) {
      const letters = keep(new CrossSection(contours, "NonZero"));
      // The letters' plane (y, z) extruded along +x from x = 80 to 100.
      const prism = keep(keep(letters.extrude(20)).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 80, 0, 0, 1]));
      // The floor: the outer sphere moved by -0.5 along x, cut down to the text's neighborhood first.
      const ballSegments = REVOLVE_SEGMENTS;
      const ball = keep(keep(Manifold.sphere(R, ballSegments)).translate([-0.5, 0, 0]));
      const box = keep(Manifold.cube([30, 60, TEXT_BASELINE_Z + 20], false).translate([70, -30, 0]));
      const floor = keep(ball.intersect(box));
      dome = keep(dome.subtract(keep(prism.subtract(floor))));
    }

    const notches = NOTCH_ANGLES.map((angle) => {
      const flanks = keep(
        Manifold.cube([NOTCH_LENGTH, NOTCH_WIDTH, NOTCH_SHOULDER + RIM + 1], false).translate([
          NOTCH_RADIUS - NOTCH_LENGTH / 2,
          -NOTCH_WIDTH / 2,
          -RIM - 1,
        ]),
      );
      const side = (NOTCH_TIP - NOTCH_SHOULDER) * Math.SQRT2;
      const point = keep(
        keep(keep(Manifold.cube([NOTCH_LENGTH, side, side], true)).rotate([45, 0, 0])).translate([
          NOTCH_RADIUS,
          0,
          NOTCH_SHOULDER,
        ]),
      );
      return keep(keep(flanks.add(point)).rotate([0, 0, angle]));
    });
    dome = keep(dome.subtract(keep(Manifold.union(notches))));
    return dome.translate([0, 0, RIM]);
  });
  try {
    const mesh = solid.getMesh();
    const n = mesh.numProp;
    const count = mesh.vertProperties.length / n;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[3 * i] = mesh.vertProperties[n * i] as number;
      positions[3 * i + 1] = mesh.vertProperties[n * i + 1] as number;
      positions[3 * i + 2] = mesh.vertProperties[n * i + 2] as number;
    }
    return mergeClose(positions, mesh.triVerts, MERGE);
  } finally {
    solid.delete();
  }
}

/** Merges vertices closer than `tolerance` and drops the triangles that collapse. The booleans leave such pairs where a
 * hole's edge meets a mesh edge at the same place (a hole at the azimuth of a revolve meridian); kept apart, the pair
 * gives a vertex with no lower neighbor, which the island check counts. */
export function mergeClose(positions: Float32Array, triangles: Uint32Array, tolerance: number): DomeMesh {
  const count = positions.length / 3;
  const cells = new Map<string, number[]>();
  const target = new Int32Array(count);
  const kept: number[] = [];
  const cell = (v: number) => Math.floor(v / tolerance);
  for (let i = 0; i < count; i++) {
    const x = positions[3 * i] as number;
    const y = positions[3 * i + 1] as number;
    const z = positions[3 * i + 2] as number;
    let found = -1;
    for (let dx = -1; dx <= 1 && found < 0; dx++)
      for (let dy = -1; dy <= 1 && found < 0; dy++)
        for (let dz = -1; dz <= 1 && found < 0; dz++) {
          for (const j of cells.get(`${cell(x) + dx},${cell(y) + dy},${cell(z) + dz}`) ?? []) {
            const k = kept[j] as number;
            const ddx = (positions[3 * k] as number) - x;
            const ddy = (positions[3 * k + 1] as number) - y;
            const ddz = (positions[3 * k + 2] as number) - z;
            if (ddx * ddx + ddy * ddy + ddz * ddz < tolerance * tolerance) {
              found = j;
              break;
            }
          }
        }
    if (found < 0) {
      found = kept.length;
      kept.push(i);
      const key = `${cell(x)},${cell(y)},${cell(z)}`;
      const list = cells.get(key);
      if (list) list.push(found);
      else cells.set(key, [found]);
    }
    target[i] = found;
  }
  const out = new Float32Array(3 * kept.length);
  kept.forEach((k, j) => out.set(positions.subarray(3 * k, 3 * k + 3), 3 * j));
  const tris: number[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const a = target[triangles[t] as number] as number;
    const b = target[triangles[t + 1] as number] as number;
    const c = target[triangles[t + 2] as number] as number;
    if (a !== b && b !== c && a !== c) tris.push(a, b, c);
  }
  return { positions: out, triangles: Uint32Array.from(tris) };
}
