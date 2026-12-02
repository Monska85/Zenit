// SPDX-License-Identifier: GPL-3.0-or-later

// The hole list of a dome from its inputs: the sky at the instant, then the rules
// (docs/web/dome-generator-v1.md#the-sky).

import { Observer } from "astronomy-engine";
import { figureStars, type FigureData, type Star } from "./holes/catalog";
import {
  highEnough,
  includesPlanet,
  includesStar,
  moonState,
  placeHoles,
  type Candidate,
  type DateParameters,
  type HoleResult,
  type MoonState,
} from "./holes/date";
import {
  PRESETS,
  PRESET_INSTANT,
  presetHoles,
  type Hemisphere,
  type PresetParameters,
  type PresetResult,
} from "./holes/preset";
import { moonPosition, planetPositions, type PlanetPosition } from "./sky/bodies";
import type { Ephemeris } from "./sky/ephemeris";
import { starAltAz, starFrame } from "./sky/stars";
import { skyTime } from "./sky/time";

export interface SkyData {
  stars: readonly Star[];
  figures: FigureData;
  ephemeris: Ephemeris;
}

export interface DateInput {
  utcMs: number;
  latitude: number;
  longitude: number;
  planets: boolean;
  moon: boolean;
  /** Highlighted constellations off: no figure stars. */
  trueSky: boolean;
  /** The figures used: the full list for new domes, the original one for the old domes' acceptance. */
  figureSet: "full" | "original";
  parameters: DateParameters;
}

export interface DateSky extends HoleResult {
  planetsComputed: PlanetPosition[];
  /** The Moon's position and whether it is on the dome; null when the Moon was not asked for. */
  moon: MoonState | null;
}

export function dateSky(input: DateInput, data: SkyData): DateSky {
  const p = input.parameters;
  const time = skyTime(input.utcMs);
  const observer = new Observer(input.latitude, input.longitude, 0);
  const frame = starFrame(time, observer);
  const figures = input.trueSky
    ? new Map<number, string>()
    : figureStars(
        data.stars,
        data.figures.figures.filter((f) => input.figureSet === "full" || f.set === "original"),
      )[0];
  const candidates: Candidate[] = [];
  data.stars.forEach((s, i) => {
    const figure = figures.get(i) ?? "";
    if (!includesStar(s.mag, figure, p)) return;
    const { alt, az } = starAltAz(s, frame);
    if (highEnough(alt, p)) candidates.push({ type: "star", name: s.name, figure, mag: s.mag, alt, az });
  });
  const planetsComputed = planetPositions(data.ephemeris, frame);
  if (input.planets) {
    for (const pl of planetsComputed) {
      if (highEnough(pl.alt, p) && includesPlanet(pl.mag, p)) {
        candidates.push({ type: "planet", name: pl.name, figure: "", mag: pl.mag, alt: pl.alt, az: pl.az });
      }
    }
  }
  let moon: MoonState | null = null;
  if (input.moon) {
    const m = moonPosition(time, observer);
    moon = moonState(m, p.minElevation);
    if (highEnough(m.alt, p))
      candidates.push({ type: "moon", name: "Moon", figure: "", mag: -12, alt: m.alt, az: m.az });
  }
  return { ...placeHoles(candidates, p), planetsComputed, moon };
}

export function presetSky(hemisphere: Hemisphere, parameters: PresetParameters, data: SkyData): PresetResult {
  const preset = PRESETS[hemisphere];
  const names = new Set(data.figures.presets[hemisphere]);
  const [figures] = figureStars(
    data.stars,
    data.figures.figures.filter((f) => names.has(f.name)),
  );
  const frame = starFrame(skyTime(PRESET_INSTANT), new Observer(preset.latitude, 0, 0));
  const limit = Math.min(parameters.magBackground, parameters.magScale);
  const stars = [];
  for (const [i, s] of data.stars.entries()) {
    const figure = figures.get(i) ?? "";
    if (!(s.mag <= limit || figure !== "")) continue;
    const { alt, az } = starAltAz(s, frame, false);
    stars.push({ name: s.name, figure, mag: s.mag, alt, az });
  }
  return presetHoles(stars, preset.projection, parameters);
}
