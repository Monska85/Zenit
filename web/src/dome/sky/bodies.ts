// SPDX-License-Identifier: GPL-3.0-or-later

// Apparent elevation, azimuth and magnitude of the planets, and the position of the Moon
// (docs/web/dome-generator-v1.md#planets): the planets from the compact DE421 ephemeris, observed as skyfield observes
// them (light time, deflection by the Sun, aberration, no refraction); the Moon from astronomy-engine, which is within a
// few arcseconds of DE421.

import { Body, Equator, Horizon, type AstroTime, type Observer } from "astronomy-engine";
import { EARTH, PLANET_IDS, PLANETS, type Ephemeris, type PlanetName } from "./ephemeris";
import { planetMagnitude } from "./magnitude";
import { C_AU_DAY, aberrate, altAzOf, deflect, rotate, type AltAz, type StarFrame } from "./stars";
import { add, norm, sub, unit, type Vec } from "./vector";

export interface PlanetPosition extends AltAz {
  name: PlanetName;
  /** NaN when skyfield's formulas give no magnitude. */
  mag: number;
}

/** The position of `target` seen from `observer` (barycentric, AU) at TT day `day`, corrected for light time as
 * skyfield does: the vector from the observer to where the target was when the light left it, and that light time. */
function lightTimeCorrected(eph: Ephemeris, target: number, observer: Vec, day: number): [Vec, number] {
  let position = eph.barycentric(target, day);
  let lightTime = 0;
  for (let i = 0; i < 10; i++) {
    const next = norm(sub(position, observer)) / C_AU_DAY;
    const done = Math.abs(next - lightTime) < 1e-12;
    lightTime = next;
    position = eph.barycentric(target, day - lightTime);
    if (done) break;
  }
  return [sub(position, observer), lightTime];
}

/** Every planet's apparent elevation, azimuth and magnitude for the observer of `frame`. */
export function planetPositions(eph: Ephemeris, frame: StarFrame): PlanetPosition[] {
  const day = frame.tt;
  const geocenter = eph.barycentric(EARTH, day);
  const observer = add(geocenter, frame.site);
  const year = 2000 + day / 365.25;
  return PLANETS.map((name) => {
    const id = PLANET_IDS[name];
    const [astrometric] = lightTimeCorrected(eph, id, observer, day);
    const apparent = aberrate(deflect(unit(astrometric), frame.sunFromObserver), frame.velocity);
    const [fromGeocenter] = lightTimeCorrected(eph, id, geocenter, day);
    return {
      name,
      ...altAzOf(rotate(frame.toHorizon, apparent)),
      mag: planetMagnitude(name, geocenter, fromGeocenter, year),
    };
  });
}

/** The Moon's apparent elevation and azimuth, without refraction. */
export function moonPosition(time: AstroTime, observer: Observer): AltAz {
  const equator = Equator(Body.Moon, time, observer, true, true);
  const horizon = Horizon(time, observer, equator.ra, equator.dec);
  return { alt: horizon.altitude, az: horizon.azimuth };
}
