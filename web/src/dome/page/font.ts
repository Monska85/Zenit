// SPDX-License-Identifier: GPL-3.0-or-later

// The engraving font, loaded on demand: the page checks the text with it and gives the file to the build worker.

import * as opentype from "opentype.js";
import fontUrl from "../data/LiberationSans-Regular.ttf?url";
import type { OutlineFont } from "../geometry/text";

export interface LoadedFont {
  font: OutlineFont;
  file: ArrayBuffer;
}

let loading: Promise<LoadedFont> | null = null;

export function loadFont(): Promise<LoadedFont> {
  loading ??= fetch(fontUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`font: ${r.status}`);
      return r.arrayBuffer();
    })
    .then((file) => ({ font: opentype.parse(file) as OutlineFont, file }));
  loading.catch(() => (loading = null));
  return loading;
}
