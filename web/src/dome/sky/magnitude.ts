// SPDX-License-Identifier: GPL-3.0-or-later

// Planet magnitudes from Mallama and Hilton (2018), as skyfield 1.55's planetary_magnitude computes them
// (docs/web/dome-generator-v1.md#planets). Ported from skyfield, Copyright Brandon Rhodes, MIT license.
// NaN where skyfield returns NaN: Saturn beyond 6.5 degrees of phase angle, Neptune beyond 1.9 degrees before 2000.

import type { PlanetName } from "./ephemeris";
import { angleBetween, norm, type Vec } from "./vector";

const RAD2DEG = 180 / Math.PI;
const SATURN_POLE: Vec = [0.08547883, 0.07323576, 0.99364475];
const URANUS_POLE: Vec = [-0.21199958, -0.94155916, -0.26176809];

const log10 = Math.log10;

function mercury(r: number, delta: number, ph: number): number {
  const phase =
    6.328e-2 * ph -
    1.6336e-3 * ph ** 2 +
    3.3644e-5 * ph ** 3 -
    3.4265e-7 * ph ** 4 +
    1.6893e-9 * ph ** 5 -
    3.0334e-12 * ph ** 6;
  return -0.613 + 5 * log10(r * delta) + phase;
}

function venus(r: number, delta: number, ph: number): number {
  const low = ph < 163.7;
  const a0 = low ? 0.0 : 236.05828 + 4.384;
  const a1 = low ? -1.044e-3 : -2.81914;
  const a2 = low ? 3.687e-4 : 8.39034e-3;
  const a3 = low ? -2.814e-6 : 0.0;
  const a4 = low ? 8.938e-9 : 0.0;
  let phase = a4;
  for (const a of [a3, a2, a1, a0]) phase = phase * ph + a;
  return -4.384 + 5 * log10(r * delta) + phase;
}

function mars(r: number, delta: number, ph: number): number {
  const distance = 2.5 * log10(r * r) + 2.5 * log10(delta * delta);
  const low = ph <= 50.0;
  const a = low ? 2.267e-2 : -0.02573;
  const b = low ? -1.302e-4 : 0.0003445;
  return (low ? -1.601 : -0.367) + distance + a * ph + b * ph ** 2;
}

function jupiter(r: number, delta: number, ph: number): number {
  const distance = 5 * log10(r * delta);
  if (ph <= 12.0) return -9.395 + distance + (6.16e-4 * ph - 3.7e-4) * ph;
  const p = ph / 180.0;
  const phase = -2.5 * log10(((((-1.876 * p + 2.809) * p - 0.062) * p - 0.363) * p - 1.507) * p + 1.0);
  return -9.428 + distance + phase;
}

function saturn(r: number, delta: number, ph: number, sunSubLat: number, earthSubLat: number): number {
  const distance = 2.5 * log10(r * r) + 2.5 * log10(delta * delta);
  const product = sunSubLat * earthSubLat;
  const subLat = product >= 0 ? Math.sqrt(product) : 0.0;
  if (ph <= 6.5 && subLat <= 27.0) {
    const s = Math.sin(subLat / RAD2DEG);
    return -8.914 - 1.825 * s + 0.026 * ph - 0.378 * s * Math.exp(-2.25 * ph) + distance;
  }
  return NaN;
}

function uranus(r: number, delta: number, ph: number, sunSubLat: number, earthSubLat: number): number {
  const subLat = (Math.abs(sunSubLat) + Math.abs(earthSubLat)) / 2.0;
  let mag = -7.11 + 5.0 * log10(r * delta) - 0.00084 * subLat;
  if (ph > 3.1) mag += (1.045e-4 * ph + 6.587e-3) * ph;
  return mag;
}

function neptune(r: number, delta: number, ph: number, year: number): number {
  const distance = 2.5 * log10(r * r) + 2.5 * log10(delta * delta);
  const mag = Math.min(Math.max(-6.89 - 0.0054 * (year - 1980.0), -7.0), -6.89) + distance;
  if (ph <= 1.9) return mag;
  return year >= 2000.0 ? mag + 7.944e-3 * ph + 9.617e-5 * ph ** 2 : NaN;
}

/** The magnitude of a planet from the Sun-to-observer vector and the observer-to-planet vector (the geocentric
 * astrometric position, in AU; skyfield puts the Sun at the barycenter), and the Julian year in TT. */
export function planetMagnitude(planet: PlanetName, sunToObserver: Vec, observerToPlanet: Vec, year: number): number {
  const sunToPlanet: Vec = [
    sunToObserver[0] + observerToPlanet[0],
    sunToObserver[1] + observerToPlanet[1],
    sunToObserver[2] + observerToPlanet[2],
  ];
  const r = norm(sunToPlanet);
  const delta = norm(observerToPlanet);
  const ph = angleBetween(sunToPlanet, observerToPlanet) * RAD2DEG;
  const subLats = (pole: Vec): [number, number] => [
    angleBetween(pole, sunToPlanet) * RAD2DEG - 90.0,
    angleBetween(pole, observerToPlanet) * RAD2DEG - 90.0,
  ];
  switch (planet) {
    case "Mercury":
      return mercury(r, delta, ph);
    case "Venus":
      return venus(r, delta, ph);
    case "Mars":
      return mars(r, delta, ph);
    case "Jupiter":
      return jupiter(r, delta, ph);
    case "Saturn":
      return saturn(r, delta, ph, ...subLats(SATURN_POLE));
    case "Uranus":
      return uranus(r, delta, ph, ...subLats(URANUS_POLE));
    case "Neptune":
      return neptune(r, delta, ph, year);
  }
}
