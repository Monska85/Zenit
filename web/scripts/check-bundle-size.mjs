// SPDX-License-Identifier: GPL-3.0-or-later

// Fails when the JavaScript a page loads at start goes over the budget, for the web app and for the star dome generator,
// and when the generator's files loaded on demand or its city file go over theirs.
//
// The initial JavaScript is the entry chunk a page's HTML names and every chunk it preloads, each gzipped on its own,
// as a browser receives them. Chunks loaded on demand (ESP Web Tools) do not count there. KB is 1,000 bytes, as Vite
// reports it.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const BUDGET_KB = 150;
// The star dome generator's budgets (docs/web/dome-generator-v1.md#size-budget)
const DOME_ON_DEMAND_KB = 3000;
const CITIES_KB = 1000;
const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const gz = (file) => gzipSync(readFileSync(join(dist, file)), { level: 9 }).length;

/** The entry script a page's HTML names and every chunk it preloads, relative to dist. */
function initialFiles(page) {
  let html;
  try {
    html = readFileSync(join(dist, page), "utf8");
  } catch {
    console.error(`dist/${page} is missing: run \`npm run build\` first.`);
    process.exit(2);
  }
  const base = dirname(page);
  const files = [
    ...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g),
    ...html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g),
  ].map((match) => join(base, match[1]).replace(/^\.\//, ""));
  if (files.length === 0) {
    console.error(`dist/${page} names no entry script: the build output changed shape.`);
    process.exit(2);
  }
  return files;
}

let failed = false;
function budget(label, files, limitKb) {
  let total = 0;
  for (const file of files) {
    const size = gz(file);
    total += size;
    console.log(`${(size / 1000).toFixed(1).padStart(7)} KB  ${file}`);
  }
  const kb = total / 1000;
  console.log(`${kb.toFixed(1).padStart(7)} KB  ${label}, gzip (budget ${limitKb} KB)`);
  if (kb > limitKb) {
    console.error(`${label}: over the budget by ${(kb - limitKb).toFixed(1)} KB.`);
    failed = true;
  }
  console.log("");
}

budget("initial JavaScript of the web app", initialFiles("index.html"), BUDGET_KB);
const domeInitial = initialFiles("dome/index.html");
budget("initial JavaScript of the star dome generator", domeInitial, BUDGET_KB);

// Loaded on demand to draw a sky and build one dome: every file of the generator's own build but the entry's, the map
// and other languages' catalogs
const domeFiles = readdirSync(join(dist, "dome", "assets")).map((name) => `dome/assets/${name}`);
const onDemand = domeFiles.filter(
  (file) => !domeInitial.includes(file) && !/\/(map-view|locale-)[^/]*$/.test(file) && !file.endsWith(".css"),
);
budget("the star dome generator on demand for one dome", onDemand, DOME_ON_DEMAND_KB);
const cities = domeFiles.filter((file) => /\/cities-[^/]*\.json$/.test(file));
if (cities.length !== 1) {
  console.error("dist/dome/assets has no single cities-*.json: the build output changed shape.");
  process.exit(2);
}
budget("the city file", cities, CITIES_KB);

if (failed) process.exit(1);
