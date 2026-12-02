// SPDX-License-Identifier: GPL-3.0-or-later

// Hand-worked cases of the rules (docs/web/dome-generator-v1.md): the profile's points, the inclusion edges, the
// planisphere, Orion's belt, the shrink rule of the presets, the figures in the real star file, and the island check.

import { describe, expect, it } from "vitest";
import {
  E_FILLET,
  K_INNER,
  Z_APEX,
  Z_TIP_CENTER,
  Z_TOP,
  holeCenter,
  surfaceDistance,
  zoneOf,
} from "../../src/dome/geometry/dome";
import { profile } from "../../src/dome/geometry/profile";
import { figureStars } from "../../src/dome/holes/catalog";
import {
  DATE_DEFAULTS,
  highEnough,
  includesPlanet,
  includesStar,
  placeHoles,
  type Hole,
} from "../../src/dome/holes/date";
import { PRESET_DEFAULTS, planisphere, presetHoles, widenBelt, type PoleStar } from "../../src/dome/holes/preset";
import { pairHoles, tieSwaps, type ReferenceHole } from "./cases";
import { findIslands } from "./islands";
import type { Triangles } from "./mesh";
import { skyData } from "./sky-data";

const dist3 = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe("the profile", () => {
  it("has the derived values of the specification", () => {
    expect(Z_TIP_CENTER).toBeCloseTo(98.9949, 4);
    expect(Z_TOP).toBeCloseTo(118.9949, 4);
    expect(K_INNER).toBeCloseTo(125.1579, 4);
  });

  it("passes through every point of the specification's list, with the rim's chamfers", () => {
    const pts = profile(0.01);
    const points: [number, number][] = [
      [88.5, -4.0],
      [89.5, -4.0],
      [90.0, -3.5],
      [90.0, 0.0],
      [63.6396, 63.6396],
      [14.1421, 113.1371],
      [0.0, 118.9949],
      [0.0, 114.0],
      [11.1579, 114.0],
      [62.5789, 62.5789],
      [83.2248, 30.0978],
      [82.693, 30.0978],
      [88.0, 0.0],
      [88.0, -3.5],
    ];
    for (const [r, z] of points) {
      expect(Math.min(...pts.map((q) => Math.hypot(q[0] - r, q[1] - z))), `(${r}, ${z})`).toBeLessThan(1e-4);
    }
  });
});

describe("the surface distance, the zones and the hole centers", () => {
  it("has the apex and the fillet angle of the specification", () => {
    expect(Z_APEX).toBeCloseTo(127.2792, 4);
    expect(E_FILLET).toBeCloseTo(82.875, 3);
  });

  it("follows the sphere, the cone and the tip", () => {
    // Sphere: R. Cone r + z = R sqrt(2): d = R sqrt(2) / (cos e + sin e). Tip: z_c sin e + sqrt(R_tip^2 - (z_c cos e)^2).
    expect(surfaceDistance(30)).toBe(90);
    expect(surfaceDistance(60)).toBeCloseTo((90 * Math.SQRT2) / (0.5 + Math.sqrt(3) / 2), 9);
    expect(surfaceDistance(60)).toBeCloseTo(93.174856, 5);
    expect(surfaceDistance(82)).toBeCloseTo(112.692209, 5);
    expect(surfaceDistance(85)).toBeCloseTo(116.661469, 5);
  });

  it("puts 45 degrees on the sphere and anything above on the cone", () => {
    expect(zoneOf(45)).toBe("sphere");
    expect(zoneOf(45.01)).toBe("cone");
  });

  it("places a center on the ray at the surface distance", () => {
    const [x, y, z] = holeCenter(60, 120);
    expect(x).toBeCloseTo(40.345896, 5);
    expect(y).toBeCloseTo(-23.293714, 5);
    expect(z).toBeCloseTo(80.691792, 5);
  });
});

describe("the comparison with a reference", () => {
  const hole = (type: Hole["type"], name: string, x: number, mag = 3, figure = "", diam = 2): Hole => ({
    type,
    name,
    figure,
    mag,
    alt: 30,
    az: 0,
    zone: "sphere",
    dist: 90,
    diam,
    x,
    y: 77.94,
    z: 45,
  });
  const ref = (h: Hole): ReferenceHole => ({ ...h, x: h.x + 0.001 }) as unknown as ReferenceHole;

  it("pairs two holes of the same name by the nearest center", () => {
    const g = [hole("star", "Twin", 10), hole("star", "Twin", 0)];
    const { pairs, extra, missing } = pairHoles(g, [ref(hole("star", "Twin", 0)), ref(hole("star", "Twin", 10))]);
    expect(pairs.map(([a, b]) => b.x - a.x).every((d) => Math.abs(d - 0.001) < 1e-9)).toBe(true);
    expect([extra, missing]).toEqual([[], []]);
  });

  it("accepts a swap only between two equal-priority stars closer than the wall", () => {
    // 2 mm holes 2.5 mm apart: the wall between them is 0.5, under min_wall 1.0.
    expect(tieSwaps([hole("star", "A", 0)], [ref(hole("star", "B", 2.499))], 1.0)).toHaveLength(1);
    expect(tieSwaps([hole("star", "A", 0)], [ref(hole("star", "B", 2.499, 3.1))], 1.0)).toEqual([]);
    expect(tieSwaps([hole("star", "A", 0)], [ref(hole("star", "B", 2.499, 3, "Orion"))], 1.0)).toEqual([]);
    expect(tieSwaps([hole("star", "A", 0)], [ref(hole("star", "B", 3.5))], 1.0)).toEqual([]);
    expect(tieSwaps([hole("planet", "Mars", 0)], [ref(hole("star", "B", 2.499))], 1.0)).toEqual([]);
  });
});

describe("the inclusion rules of a date", () => {
  it("takes a star at the magnitude limit exactly, and a figure star whatever its magnitude", () => {
    expect(includesStar(5.0, "", DATE_DEFAULTS)).toBe(true);
    expect(includesStar(5.0001, "", DATE_DEFAULTS)).toBe(false);
    expect(includesStar(7.5, "Orion", DATE_DEFAULTS)).toBe(true);
  });

  it("takes a planet whose magnitude is unknown", () => {
    expect(includesPlanet(Number.NaN, DATE_DEFAULTS)).toBe(true);
    expect(includesPlanet(5.0, DATE_DEFAULTS)).toBe(true);
    expect(includesPlanet(5.1, DATE_DEFAULTS)).toBe(false);
  });

  it("takes a body at 20 degrees exactly and keeps one at 82 degrees exactly", () => {
    expect(highEnough(20, DATE_DEFAULTS)).toBe(true);
    expect(highEnough(19.9999, DATE_DEFAULTS)).toBe(false);
    const result = placeHoles([{ type: "star", name: "top", figure: "", mag: 1, alt: 82, az: 0 }], DATE_DEFAULTS);
    expect(result.holes.map((h) => h.name)).toEqual(["top"]);
  });

  it("gives an unknown planet magnitude the planet's largest hole", () => {
    const result = placeHoles(
      [{ type: "planet", name: "Uranus", figure: "", mag: Number.NaN, alt: 40, az: 0 }],
      DATE_DEFAULTS,
    );
    expect(result.holes[0]?.diam).toBe(DATE_DEFAULTS.dPlanet);
  });
});

describe("the planisphere of the presets", () => {
  const north = { shift: 9.0, direction: 150.0, k: 0.65 };
  it("moves the pole by the shift toward the direction's opposite", () => {
    const [alt, az] = planisphere(90, 0, north, 0);
    expect(alt).toBeCloseTo(81.0, 9);
    expect(az).toBeCloseTo(330.0, 9);
  });

  it("scales the polar distance by k and adds the shift", () => {
    // p = 30, fx = -9 sin 150, fy = 0.65 * 30 - 9 cos 150
    const [alt, az] = planisphere(60, 0, north, 0);
    expect(alt).toBeCloseTo(90 - Math.hypot(4.5, 19.5 + 9 * Math.cos((30 * Math.PI) / 180)), 9);
    expect(az).toBeCloseTo(350.637865, 5);
  });
});

describe("Orion's belt", () => {
  it("moves Alnitak and Mintaka along their own direction to the belt distance from Alnilam", () => {
    const rows: PoleStar[] = [
      { name: "Alnilam", figure: "Orion", mag: 1.7, alt: 30, az: 100 },
      { name: "Alnitak", figure: "Orion", mag: 1.8, alt: 29.2, az: 101.0 },
      { name: "Mintaka", figure: "Orion", mag: 2.2, alt: 30.7, az: 99.1 },
    ];
    const moves = widenBelt(rows, 2.2);
    const center = holeCenter(30, 100);
    for (const row of rows.slice(1)) {
      expect(dist3(holeCenter(row.alt, row.az), center)).toBeCloseTo(2.2, 6);
    }
    expect((rows[1]!.alt - 30) / (rows[1]!.az - 100)).toBeCloseTo(-0.8, 3);
    expect(moves.map((m) => m.star)).toEqual(["Alnitak", "Mintaka"]);
    expect(moves.every((m) => m.fromMm < 2.2 && m.toMm === 2.2)).toBe(true);
  });
});

describe("the shrink rule of the presets", () => {
  // k 1 and no shift: the planisphere leaves the pole view as it is.
  const flat = { shift: 0, direction: 0, k: 1 };
  const p = { ...PRESET_DEFAULTS, belt: 0 };
  // Two stars at 30 degrees, separated in azimuth so their centers are `d` mm apart on the sphere of 90 mm.
  const apart = (d: number) => (2 * (Math.asin(d / (2 * 90 * Math.cos(Math.PI / 6))) * 180)) / Math.PI;
  const star = (name: string, figure: string, mag: number, az: number): PoleStar => ({
    name,
    figure,
    mag,
    alt: 30,
    az,
  });

  it("lets a figure star shrink a figure neighbor and itself to fit", () => {
    // Both 3.0 mm (r 1.5), 3.5 mm apart: room 2.5 for 3.0 of radii, so both become 1.25 (2.5 mm).
    const r = presetHoles([star("A", "Fig", 0, 0), star("B", "Fig", 1, apart(3.5))], flat, p);
    expect(r.holes.map((h) => [h.name, Number(h.diam.toFixed(6))])).toEqual([
      ["A", 2.5],
      ["B", 2.5],
    ]);
    expect(r.shrunk.map((s) => s.star).sort()).toEqual(["A", "B"]);
  });

  it("drops a figure star that cannot fit at the minimum diameters, naming its neighbor", () => {
    // 1.9 mm apart leaves 0.9 of room for two radii of at least 0.5.
    const r = presetHoles([star("A", "Fig", 0, 0), star("B", "Fig", 1, apart(1.9))], flat, p);
    expect(r.holes.map((h) => h.name)).toEqual(["A"]);
    expect(r.droppedFigureStars).toEqual([{ star: "B", figure: "Fig", near: "A" }]);
  });

  it("never shrinks a background star: the figure star shrinks alone", () => {
    // The background star (mag -20, priority -20) is kept first at 3.0 mm. The figure star (mag 4, 1.25 mm) is 3.0 mm
    // away: it shrinks to its minimum, 1.0 mm, and the background star stays 3.0 mm.
    const r = presetHoles([star("Bg", "", -20, 0), star("F", "Fig", 4, apart(3.0))], flat, p);
    expect(r.holes.map((h) => [h.name, Number(h.diam.toFixed(6))])).toEqual([
      ["Bg", 3],
      ["F", 1],
    ]);
    expect(r.shrunk.map((s) => s.star)).toEqual(["F"]);
  });

  it("keeps figure_wall from a figure neighbor", () => {
    // figure_wall 1.5: room 3.5 - 1.5 = 2.0 for radii 1.5 + 1.5, so r = 1.0 and the neighbor 1.0 (2.0 mm each).
    const r = presetHoles([star("A", "Fig", 0, 0), star("B", "Fig", 1, apart(3.5))], flat, { ...p, figureWall: 1.5 });
    expect(r.holes.map((h) => [h.name, Number(h.diam.toFixed(6))])).toEqual([
      ["A", 2],
      ["B", 2],
    ]);
  });

  it("keeps min_wall from a background neighbor", () => {
    // min_wall 1.5: room 3.3 - 1.5 = 1.8 next to a background radius of 1.5 leaves 0.3, under the 0.5 minimum, so
    // the figure star is dropped (with the figure wall of 1.0 it would fit at its full 1.25 mm).
    const r = presetHoles([star("Bg", "", -20, 0), star("F", "Fig", 4, apart(3.3))], flat, { ...p, minWall: 1.5 });
    expect(r.holes.map((h) => h.name)).toEqual(["Bg"]);
    expect(r.droppedFigureStars).toEqual([{ star: "F", figure: "Fig", near: "Bg" }]);
  });

  it("drops a background star too close to a kept hole", () => {
    const r = presetHoles([star("F", "Fig", 1, 0), star("Bg", "", 0, apart(2.0))], flat, p);
    expect(r.holes.map((h) => h.name)).toEqual(["F"]);
    expect(r.dropped).toBe(1);
    expect(r.droppedFigureStars).toEqual([]);
  });
});

describe("the real star file", () => {
  it("has a star for every entry of every figure", () => {
    const data = skyData();
    const [, missing] = figureStars(data.stars, data.figures.figures);
    expect(missing).toEqual([]);
  });
});

/** Triangles of a closed solid from its faces, each a list of corners counterclockwise seen from outside. */
function solid(faces: number[][][]): Triangles {
  const coords: number[] = [];
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) coords.push(...f[0]!, ...f[i]!, ...f[i + 1]!);
  return { coords: Float64Array.from(coords), count: coords.length / 9 };
}

function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Triangles {
  const c = (i: number) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  const q = (...ids: number[]) => ids.map(c);
  return solid([q(0, 2, 3, 1), q(4, 5, 7, 6), q(0, 1, 5, 4), q(2, 6, 7, 3), q(0, 4, 6, 2), q(1, 3, 7, 5)]);
}

/** A double pyramid standing on its lower point at `z`. */
function pointed(z: number): Triangles {
  const top = [0, 0, z + 2];
  const bottom = [0, 0, z];
  const ring = [
    [1, 0, z + 1],
    [0, 1, z + 1],
    [-1, 0, z + 1],
    [0, -1, z + 1],
  ];
  const faces: number[][][] = [];
  for (let i = 0; i < 4; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % 4]!;
    faces.push([a, b, top], [b, a, bottom]);
  }
  return solid(faces);
}

describe("the island check", () => {
  it("reports a floating block with a flat bottom", () => {
    expect(findIslands(box(0, 0, 5, 2, 2, 7)).islands.length).toBeGreaterThan(0);
  });

  it("reports a floating block that hangs from a point", () => {
    const { islands } = findIslands(pointed(5));
    expect(islands.map((i) => i.at)).toEqual([[0, 0, 5]]);
  });

  it("reports nothing for a block standing on the bed", () => {
    expect(findIslands(box(0, 0, 0, 2, 2, 3)).islands).toEqual([]);
  });
});
