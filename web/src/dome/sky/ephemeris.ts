// SPDX-License-Identifier: GPL-3.0-or-later

// The compact planet ephemeris made by tools/dome_ephemeris.py from JPL's DE421 (docs/web/dome-generator-v1.md#planets):
// Chebyshev series of barycentric positions in AU, by Terrestrial Time days from J2000.0.

import type { Vec } from "./vector";

interface BodyHeader {
  name: string;
  center: number;
  target: number;
  first: number;
  interval: number;
  count: number;
  degree: number;
  offset: number;
}

interface Series {
  header: BodyHeader;
  coefficients: Float32Array;
}

/** NAIF ids of the bodies the file holds. */
export const SUN = 10;
export const EMB = 3;
export const EARTH = 399;
export const PLANET_IDS = { Mercury: 1, Venus: 2, Mars: 4, Jupiter: 5, Saturn: 6, Uranus: 7, Neptune: 8 } as const;
export type PlanetName = keyof typeof PLANET_IDS;
export const PLANETS = Object.keys(PLANET_IDS) as PlanetName[];

export class Ephemeris {
  readonly first: number;
  readonly last: number;
  private readonly series = new Map<number, Series>();

  constructor(data: ArrayBuffer) {
    const bytes = new Uint8Array(data);
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== "ZEP1") throw new Error("not an ephemeris file");
    const length = new DataView(data).getUint32(4, true);
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length))) as { bodies: BodyHeader[] };
    const floats = new Float32Array(data, 8 + length);
    let first = -Infinity;
    let last = Infinity;
    for (const body of header.bodies) {
      const size = body.count * 3 * (body.degree + 1);
      this.series.set(body.target, { header: body, coefficients: floats.subarray(body.offset, body.offset + size) });
      first = Math.max(first, body.first);
      last = Math.min(last, body.first + body.count * body.interval);
    }
    this.first = first;
    this.last = last;
  }

  /** Position of a body relative to its center in the file (the solar system barycenter, or the Earth-Moon
   * barycenter for the Earth), AU, at `day` TT days from J2000.0. */
  private raw(target: number, day: number): Vec {
    const s = this.series.get(target);
    if (s === undefined) throw new Error(`no body ${target}`);
    if (day < this.first || day > this.last) throw new RangeError(`day ${day} is outside the ephemeris`);
    const { first, interval, count, degree } = s.header;
    const index = Math.min(Math.floor((day - first) / interval), count - 1);
    const x = (2 * (day - (first + index * interval))) / interval - 1;
    const out: Vec = [0, 0, 0];
    const n = degree + 1;
    for (let axis = 0; axis < 3; axis++) {
      const base = (index * 3 + axis) * n;
      let b1 = 0;
      let b2 = 0;
      for (let j = degree; j > 0; j--) {
        const b0 = 2 * x * b1 - b2 + (s.coefficients[base + j] as number);
        b2 = b1;
        b1 = b0;
      }
      out[axis] = x * b1 - b2 + (s.coefficients[base] as number);
    }
    return out;
  }

  /** Barycentric position (AU) of a body: the Sun, a planet's system, the Earth-Moon barycenter or the Earth. */
  barycentric(target: number, day: number): Vec {
    if (target === EARTH) {
      const emb = this.raw(EMB, day);
      const earth = this.raw(EARTH, day);
      return [emb[0] + earth[0], emb[1] + earth[1], emb[2] + earth[2]];
    }
    return this.raw(target, day);
  }
}
