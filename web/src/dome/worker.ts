// SPDX-License-Identifier: GPL-3.0-or-later

// The build worker (docs/web/dome-generator-v1.md#the-stl): the solid with manifold-3d, then the STL, off the page's
// thread. Any failure is reported as one error; the page then ends this worker.

import Module, { type ManifoldToplevel } from "manifold-3d";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import * as opentype from "opentype.js";
import { buildDome } from "./geometry/build";
import { writeStl } from "./geometry/stl";
import type { OutlineFont } from "./geometry/text";
import type { BuildRequest, WorkerReply } from "./page/builder";

let manifold: Promise<ManifoldToplevel> | null = null;

function load(): Promise<ManifoldToplevel> {
  manifold ??= Module({ locateFile: () => wasmUrl }).then((m) => {
    m.setup();
    return m;
  });
  return manifold;
}

const reply = (message: WorkerReply, transfer: Transferable[] = []): void => self.postMessage(message, { transfer });

self.onmessage = async ({ data }: MessageEvent<BuildRequest>) => {
  const begun = performance.now();
  try {
    reply({ type: "progress", step: "building" });
    const m = await load();
    const font = opentype.parse(data.font) as OutlineFont;
    const mesh = buildDome(m, { holes: data.holes, text: data.text, font });
    reply({ type: "progress", step: "writing" });
    const stl = writeStl(mesh);
    const buffer = stl.buffer.slice(stl.byteOffset, stl.byteOffset + stl.byteLength) as ArrayBuffer;
    reply({ type: "done", stl: buffer, ms: performance.now() - begun }, [buffer]);
  } catch {
    reply({ type: "error" });
  }
};
