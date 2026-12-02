// SPDX-License-Identifier: GPL-3.0-or-later

// Small 3D vector helpers for the sky computations.

export type Vec = [number, number, number];

export const DEG = Math.PI / 180;

export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec): number => Math.sqrt(dot(a, a));
export const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const unit = (a: Vec): Vec => scale(a, 1 / norm(a));

/** The angle between two vectors in radians, with the formula skyfield's angle_between uses (precise near 0 and pi). */
export function angleBetween(u: Vec, v: Vec): number {
  const a = scale(u, norm(v));
  const b = scale(v, norm(u));
  return 2 * Math.atan2(norm(sub(a, b)), norm(add(a, b)));
}
