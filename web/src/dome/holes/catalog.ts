// SPDX-License-Identifier: GPL-3.0-or-later

// The star file and the figure table (docs/web/dome-generator-v1.md#star-file, #constellation-figures).

import type { CatalogStar } from "../sky/stars";

export interface Star extends CatalogStar {
  id: number;
  hip: number | null;
  proper: string | null;
  bayer: string | null;
  con: string | null;
  mag: number;
  /** The name used in the hole list: proper, else "bayer con", else "HIP n", else "HYG id". */
  name: string;
}

export interface Figure {
  name: string;
  con: string;
  stars: string[];
  set: "original" | "added";
}

export interface FigureData {
  figures: Figure[];
  presets: { north: string[]; south: string[] };
}

type Row = [
  number,
  number | null,
  string | null,
  string | null,
  string | null,
  number,
  number,
  number | null,
  number | null,
  number,
];

export function starName(s: Pick<Star, "id" | "hip" | "proper" | "bayer" | "con">): string {
  if (s.proper !== null) return s.proper;
  if (s.bayer !== null) return `${s.bayer} ${s.con ?? ""}`;
  if (s.hip !== null) return `HIP ${s.hip}`;
  return `HYG ${s.id}`;
}

/** The stars of stars.json, in catalog order. */
export function readStars(data: { columns: string[]; rows: unknown[] }): Star[] {
  const expected = ["id", "hip", "proper", "bayer", "con", "ra", "dec", "pmra", "pmdec", "mag"];
  if (data.columns.join() !== expected.join()) throw new Error("stars.json has other columns");
  return (data.rows as Row[]).map(([id, hip, proper, bayer, con, ra, dec, pmra, pmdec, mag]) => {
    const star = { id, hip, proper, bayer, con, ra, dec, pmra, pmdec, mag, name: "" };
    star.name = starName(star);
    return star;
  });
}

/** Which stars draw the figures: per entry, the brightest star of that constellation whose `bayer` or `proper` is the
 * entry, the first in catalog order on a tie. Returns the figure name by star index, and the entries not found. */
export function figureStars(stars: readonly Star[], figures: readonly Figure[]): [Map<number, string>, string[]] {
  const byCon = new Map<string, number[]>();
  stars.forEach((s, i) => {
    if (s.con === null) return;
    const list = byCon.get(s.con);
    if (list) list.push(i);
    else byCon.set(s.con, [i]);
  });
  const found = new Map<number, string>();
  const missing: string[] = [];
  for (const figure of figures) {
    for (const entry of figure.stars) {
      let best = -1;
      for (const i of byCon.get(figure.con) ?? []) {
        const s = stars[i] as Star;
        if (s.bayer !== entry && s.proper !== entry) continue;
        if (best < 0 || s.mag < (stars[best] as Star).mag) best = i;
      }
      if (best < 0) missing.push(`${figure.con} ${entry}`);
      else found.set(best, figure.name);
    }
  }
  return [found, missing];
}
