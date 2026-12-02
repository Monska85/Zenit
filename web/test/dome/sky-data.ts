// SPDX-License-Identifier: GPL-3.0-or-later

// The page's data files, read from disk for the tests.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SkyData } from "../../src/dome/compute";
import { readStars, type FigureData } from "../../src/dome/holes/catalog";
import { Ephemeris } from "../../src/dome/sky/ephemeris";
import type { OutlineFont } from "../../src/dome/geometry/text";
import * as opentype from "opentype.js";

const DATA = join(import.meta.dirname, "..", "..", "src", "dome", "data");

let cached: SkyData | null = null;

export function skyData(): SkyData {
  if (cached === null) {
    const bin = readFileSync(join(DATA, "ephemeris.bin"));
    cached = {
      stars: readStars(JSON.parse(readFileSync(join(DATA, "stars.json"), "utf8"))),
      figures: JSON.parse(readFileSync(join(DATA, "figures.json"), "utf8")) as FigureData,
      ephemeris: new Ephemeris(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer),
    };
  }
  return cached;
}

let cachedFont: OutlineFont | null = null;

/** The page's font, parsed by opentype.js. */
export function textFont(): OutlineFont {
  if (cachedFont === null) {
    const b = readFileSync(join(DATA, "LiberationSans-Regular.ttf"));
    cachedFont = opentype.parse(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer,
    ) as OutlineFont;
  }
  return cachedFont;
}
