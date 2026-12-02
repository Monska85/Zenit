// SPDX-License-Identifier: GPL-3.0-or-later

// Apparent elevation and azimuth of catalog stars, as skyfield's Star observed from a place on the Earth computes them
// (docs/web/dome-generator-v1.md#stars): the J2000 position moved by the proper motion, then gravitational deflection
// by the Sun, annual and diurnal aberration, and the rotation from the J2000 equator to the observer's horizon
// (precession, nutation, Earth rotation). No refraction.

import {
  AstroTime,
  BaryState,
  Body,
  GeoVector,
  ObserverState,
  Observer,
  Rotation_EQJ_HOR,
  type RotationMatrix,
} from "astronomy-engine";
import { DEG, add, dot, norm, scale, unit, type Vec } from "./vector";

/** A star of the catalog: right ascension in hours, declination in degrees, proper motions in milliarcseconds per
 * year (`pmra` along the parallel, already multiplied by cos(dec)); a missing proper motion is 0. */
export interface CatalogStar {
  ra: number;
  dec: number;
  pmra: number | null;
  pmdec: number | null;
}

export interface AltAz {
  /** Elevation above the horizon, degrees. */
  alt: number;
  /** Azimuth from north through east, 0 to 360 degrees. */
  az: number;
}

const MAS = DEG / 3_600_000;
/** Speed of light in AU per day. */
export const C_AU_DAY = 173.1446326846693;
/** 2 G M_sun / c^2 in AU. */
const SUN_SCHWARZSCHILD_AU = 1.97412574336e-8;
/** J2000.0 as astronomy-engine's TT day number. */
const J2000 = 0;

export function rotate(m: RotationMatrix, v: Vec): Vec {
  const [r0, r1, r2] = m.rot as [Vec, Vec, Vec];
  return [
    r0[0] * v[0] + r1[0] * v[1] + r2[0] * v[2],
    r0[1] * v[0] + r1[1] * v[1] + r2[1] * v[2],
    r0[2] * v[0] + r1[2] * v[1] + r2[2] * v[2],
  ];
}

/** Unit vector of a star in the J2000 equator at Terrestrial Time `tt` (days from J2000.0), with its proper motion
 * applied linearly in space from the epoch J2000.0, as skyfield does for a star with no parallax. */
export function starDirection(star: CatalogStar, tt: number, withProperMotion = true): Vec {
  const ra = star.ra * 15 * DEG;
  const dec = star.dec * DEG;
  const p: Vec = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  if (!withProperMotion) return p;
  const years = (tt - J2000) / 365.25;
  const eRa: Vec = [-Math.sin(ra), Math.cos(ra), 0];
  const eDec: Vec = [-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)];
  const motion = add(scale(eRa, (star.pmra ?? 0) * MAS * years), scale(eDec, (star.pmdec ?? 0) * MAS * years));
  return unit(add(p, motion));
}

/** What every star of one sky shares: the observer's barycentric velocity, the Sun's direction and distance from the
 * observer, and the rotation to the horizon. */
export interface StarFrame {
  tt: number;
  /** The observer's geocentric position in the J2000 equator, AU. */
  site: Vec;
  velocity: Vec;
  sunFromObserver: Vec;
  toHorizon: RotationMatrix;
}

export function starFrame(time: AstroTime, observer: Observer): StarFrame {
  const earth = BaryState(Body.Earth, time);
  const site = ObserverState(time, observer, false);
  const velocity: Vec = [earth.vx + site.vx, earth.vy + site.vy, earth.vz + site.vz];
  const sun = GeoVector(Body.Sun, time, false);
  const sunFromObserver: Vec = [sun.x - site.x, sun.y - site.y, sun.z - site.z];
  return {
    tt: time.tt,
    site: [site.x, site.y, site.z],
    velocity,
    sunFromObserver,
    toHorizon: Rotation_EQJ_HOR(time, observer),
  };
}

/** Light from a distant source bent by the Sun's gravity, seen from the observer (the standard formula for a source
 * at infinite distance; for the planets the difference is far below the tolerance). */
export function deflect(p: Vec, sunFromObserver: Vec): Vec {
  const distance = norm(sunFromObserver);
  const e = scale(sunFromObserver, -1 / distance); // from the Sun toward the observer
  const pe = dot(p, e);
  const k = SUN_SCHWARZSCHILD_AU / distance / (1 + pe);
  return unit(add(p, scale(add(e, scale(p, -pe)), k)));
}

/** Relativistic aberration of the unit direction `p` for an observer moving at `velocity` (AU per day), as
 * skyfield's add_aberration. */
export function aberrate(p: Vec, velocity: Vec): Vec {
  const v = scale(velocity, 1 / C_AU_DAY);
  const p1 = dot(p, v);
  const beta = norm(v);
  const gammaInverse = Math.sqrt(1 - beta * beta);
  const q = (1 + p1 / (1 + gammaInverse)) / (1 + p1);
  const r = add(scale(p, gammaInverse / (1 + p1)), scale(v, q));
  return unit(r);
}

/** Elevation and azimuth of a direction given in the observer's horizon frame (x north, y west, z zenith). */
export function altAzOf(h: Vec): AltAz {
  const alt = Math.atan2(h[2], Math.hypot(h[0], h[1])) / DEG;
  let az = Math.atan2(-h[1], h[0]) / DEG;
  if (az < 0) az += 360;
  return { alt, az };
}

/** Apparent elevation and azimuth of a star, without refraction. */
export function starAltAz(star: CatalogStar, frame: StarFrame, withProperMotion = true): AltAz {
  const p = starDirection(star, frame.tt, withProperMotion);
  const apparent = aberrate(deflect(p, frame.sunFromObserver), frame.velocity);
  return altAzOf(rotate(frame.toHorizon, apparent));
}
