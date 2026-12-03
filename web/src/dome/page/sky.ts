// SPDX-License-Identifier: GPL-3.0-or-later

// The sky of the page: the data files, loaded on demand, and the hole list of the chosen inputs
// (docs/web/dome-generator-v1.md#the-sky). Loaded as a chunk of its own when the page first needs a sky.

import { dateSky, presetSky, type SkyData } from "../compute";
import figureData from "../data/figures.json";
import starsUrl from "../data/stars.json?url";
import ephemerisUrl from "../data/ephemeris.bin?url";
import { readStars, type FigureData, type Star } from "../holes/catalog";
import { DATE_DEFAULTS, type Hole, type MoonState } from "../holes/date";
import { PRESET_DEFAULTS, type Hemisphere } from "../holes/preset";
import { Ephemeris } from "../sky/ephemeris";

export type SkyInput =
  | { kind: "preset"; hemisphere: Hemisphere }
  | {
      kind: "date";
      utcMs: number;
      latitude: number;
      longitude: number;
      planets: boolean;
      moon: boolean;
      highlight: boolean;
      magLimit: number;
    };

/** What the preview, the counts line and the build need. */
export interface SkyResult {
  holes: Hole[];
  /** Stars left out because they were too close to a kept hole. */
  dropped: number;
  /** Rows above the 82-degree limit. */
  aboveMax: number;
  /** The figures that have at least one hole, in the table's order. */
  figures: string[];
  /** The Moon's place when the Moon was asked for, or null. */
  moon: MoonState | null;
}

let stars: Promise<readonly Star[]> | null = null;
let ephemeris: Promise<Ephemeris> | null = null;

const fetchOk = async (url: string): Promise<Response> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
};

function loadStars(): Promise<readonly Star[]> {
  stars ??= fetchOk(starsUrl)
    .then((r) => r.json() as Promise<{ columns: string[]; rows: unknown[] }>)
    .then(readStars);
  stars.catch(() => (stars = null));
  return stars;
}

function loadEphemeris(): Promise<Ephemeris> {
  ephemeris ??= fetchOk(ephemerisUrl)
    .then((r) => r.arrayBuffer())
    .then((b) => new Ephemeris(b));
  ephemeris.catch(() => (ephemeris = null));
  return ephemeris;
}

const FIGURES = figureData as FigureData;

/** The figure names in the table's order. */
export const FIGURE_NAMES: readonly string[] = FIGURES.figures.map((f) => f.name);

/** The hole list of the inputs; loads the data files the first time. */
export async function computeSky(input: SkyInput): Promise<SkyResult> {
  const data: SkyData = {
    stars: await loadStars(),
    figures: FIGURES,
    // A preset never reads the planets: no need to load the ephemeris for it
    ephemeris: input.kind === "date" ? await loadEphemeris() : (null as unknown as Ephemeris),
  };
  const used = (holes: readonly Hole[]): string[] => {
    const names = new Set(holes.map((h) => h.figure).filter((f) => f !== ""));
    return FIGURE_NAMES.filter((n) => names.has(n));
  };
  if (input.kind === "preset") {
    const r = presetSky(input.hemisphere, PRESET_DEFAULTS, data);
    return { holes: r.holes, dropped: r.dropped, aboveMax: r.aboveMax.length, figures: used(r.holes), moon: null };
  }
  const r = dateSky(
    {
      utcMs: input.utcMs,
      latitude: input.latitude,
      longitude: input.longitude,
      planets: input.planets,
      moon: input.moon,
      trueSky: !input.highlight,
      figureSet: "full",
      parameters: { ...DATE_DEFAULTS, magLimit: input.magLimit },
    },
    data,
  );
  return { holes: r.holes, dropped: r.dropped, aboveMax: r.aboveMax.length, figures: used(r.holes), moon: r.moon };
}

/** The Moon's place when it is asked for but has no hole. */
export const moonOff = (sky: SkyResult): MoonState["off"] => sky.moon?.off ?? null;
