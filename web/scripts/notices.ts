// SPDX-License-Identifier: GPL-3.0-or-later

// The third-party notices, one file per page (docs/web/web-app-v1.md#publishing,
// docs/web/dome-generator-v1.md#licenses), each page built on its own. rollup-plugin-license checks every package the
// build bundles; the packages of a page are those of the chunks its entry reaches (the generator's build worker
// included), read from each chunk's module ids. The web app's THIRD_PARTY_NOTICES.txt at the root lists its packages, the fixed
// entries below and the prebundled installer; the generator's dome/THIRD_PARTY_NOTICES.txt lists its packages and its
// data. The build fails on a bundled package whose license GPL-3.0-or-later cannot include or that ships no license
// text.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import license from "rollup-plugin-license";
import type { Plugin } from "vite";
import { DEFAULT_REPOSITORY_URL } from "./repository.ts";

/** The licenses a bundled package may have: permissive ones, and those compatible with GPL-3.0-or-later. */
export const ALLOWED_LICENSES = [
  "MIT",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "Apache-2.0",
  "Zlib",
  "GPL-2.0-or-later",
  "GPL-3.0-or-later",
  "MPL-2.0",
  "CC0-1.0",
];
const LGPL = /^LGPL-(2\.0|2\.1|3\.0)(-only|-or-later|\+)?$/;

/** Whether an SPDX expression is allowed: one alternative of an OR, and every part of an AND. WITH is not. */
export function licenseAllowed(expression: string | null | undefined): boolean {
  if (!expression) return false;
  const text = expression.trim().replace(/^\((.*)\)$/, "$1");
  if (/\(|\)|\sWITH\s/.test(text)) return false;
  return text
    .split(/\s+OR\s+/)
    .some((alternative) =>
      alternative.split(/\s+AND\s+/).every((id) => ALLOWED_LICENSES.includes(id.trim()) || LGPL.test(id.trim())),
    );
}

/** What the notices need of a bundled package, as rollup-plugin-license describes it. */
export interface BundledPackage {
  name: string | null;
  version: string | null;
  license: string | null;
  licenseText: string | null;
  noticeText: string | null;
  repository: string | { url: string } | null;
  homepage: string | null;
}

/** Software in the bundle that is not an npm package of its own, with its license files in LICENSES/web/. */
export interface FixedEntry {
  name: string;
  version: string;
  license: string;
  source: string;
  note: string;
  files: string[];
}

export const FIXED_ENTRIES: FixedEntry[] = [
  {
    name: "shadcn/ui",
    version: "the component pattern, followed by the files of web/src/ui/components",
    license: "MIT",
    source: "https://github.com/shadcn-ui/ui",
    note: "The components of web/src/ui/components follow the shadcn/ui pattern on Radix primitives.",
    files: ["shadcn-ui.LICENSE.md"],
  },
  {
    name: "esptool flasher stubs",
    version: "as bundled by esptool-js, from esptool-legacy-flasher-stub",
    license: "GPL-2.0-or-later",
    source: "https://github.com/espressif/esptool-legacy-flasher-stub (the releases hold the source code)",
    note: "Small programs that ESP Web Tools loads into the RAM of a board to write its flash. They run on the board, not in the browser.",
    files: ["esptool-legacy-flasher-stub.LICENSE"],
  },
];

/** The license text of a bundled package that ships none, taken from its repository for that version only: another
 * version without a text fails the build until it is checked again. */
export const MISSING_TEXTS: Record<string, string> = {
  // https://github.com/theKashey/react-remove-scroll-bar/blob/7301c160fda44cb8cf2b9fdfde61efad35736196/LICENSE
  "react-remove-scroll-bar@2.3.8": "react-remove-scroll-bar.LICENSE",
  // https://github.com/lit/lit/blob/%40lit-labs/ssr-dom-shim%401.6.0/LICENSE
  "@lit-labs/ssr-dom-shim@1.6.0": "lit.LICENSE",
  // https://github.com/cosinekitty/astronomy/blob/v2.1.19/LICENSE
  "astronomy-engine@2.1.19": "astronomy-engine.LICENSE",
};

/** Packages published already bundled: their files hold their own dependencies, which the bundler cannot see. Their
 * dependency tree, as installed, is listed with them; type packages hold no code and are left out. */
export const PREBUNDLED = ["esp-web-tools"];

const LICENSES_DIR = fileURLToPath(new URL("../../LICENSES/web/", import.meta.url));
const NODE_MODULES = fileURLToPath(new URL("../node_modules/", import.meta.url));

/** The installed dependency tree of a package, itself excluded, read from node_modules as npm resolves it. */
export function dependencyTree(name: string, nodeModules: string = NODE_MODULES): BundledPackage[] {
  const found = new Map<string, BundledPackage>();
  const visit = (dir: string, isRoot: boolean): void => {
    const meta = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
      name: string;
      version: string;
      license?: string;
      repository?: string | { url: string };
      homepage?: string;
      dependencies?: Record<string, string>;
    };
    const key = `${meta.name}@${meta.version}`;
    if (found.has(key)) return;
    if (!isRoot) {
      const files = readdirSync(dir);
      const text = (pattern: RegExp): string | null => {
        const file = files.find((f) => pattern.test(f));
        return file ? readFileSync(join(dir, file), "utf8") : null;
      };
      found.set(key, {
        name: meta.name,
        version: meta.version,
        license: meta.license ?? null,
        licenseText: text(/^(licen[cs]e|copying)/i),
        noticeText: text(/^notice/i),
        repository: meta.repository ?? null,
        homepage: meta.homepage ?? null,
      });
    }
    for (const dependency of Object.keys(meta.dependencies ?? {})) {
      if (dependency.startsWith("@types/")) continue;
      const nested = join(dir, "node_modules", dependency);
      visit(existsSync(nested) ? nested : join(nodeModules, dependency), false);
    }
  };
  visit(join(nodeModules, name), true);
  return [...found.values()];
}

function sourceOf(pkg: BundledPackage): string {
  const repository = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  return (repository ?? pkg.homepage ?? "").replace(/^git\+/, "").replace(/\.git$/, "") || "not given by the package";
}

/** Data a page ships that is not software: its license text in LICENSES/web/, or the address of its license. */
export interface DataEntry {
  name: string;
  license: string;
  source: string;
  note: string;
  files: string[];
  url?: string;
}

/** What one page's notices hold besides its packages. */
export interface NoticePage {
  title: string;
  intro: string;
  fixed: FixedEntry[];
  data: DataEntry[];
}

export const APP_PAGE: NoticePage = {
  title: "Zenit web app: third-party notices",
  intro: "The Zenit web app is free software",
  fixed: FIXED_ENTRIES,
  data: [],
};

export const DOME_DATA: DataEntry[] = [
  {
    name: "HYG star database 4.0",
    license: "CC BY-SA 4.0",
    source: "https://github.com/astronexus/HYG-Database",
    note: "The star file stars.json is a derived database under the same license, made by tools/dome_stars.py.",
    files: [],
    url: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    name: "GeoNames",
    license: "CC BY 4.0",
    source: "https://www.geonames.org/",
    note: "The city file cities.json is made from GeoNames by tools/dome_cities.py.",
    files: [],
    url: "https://creativecommons.org/licenses/by/4.0/",
  },
  {
    name: "OpenStreetMap",
    license: "ODbL 1.0 (data), tiles under the OpenStreetMap Foundation's tile usage policy",
    source: "https://www.openstreetmap.org/copyright",
    note: "Map tiles, loaded only when the map is shown. Map data (c) OpenStreetMap contributors.",
    files: [],
    url: "https://opendatacommons.org/licenses/odbl/1-0/",
  },
  {
    name: "Liberation Sans 2.1.5",
    license: "OFL-1.1",
    source: "https://github.com/liberationfonts/liberation-fonts",
    note: "The font of the engraved text.",
    files: ["LiberationSans.LICENSE"],
  },
  {
    name: "JPL DE421 planetary ephemeris",
    license: "distributed freely by NASA's Jet Propulsion Laboratory",
    source: "https://ssd.jpl.nasa.gov/planets/eph_export.html",
    note: "The planet file ephemeris.bin is refitted from DE421 by tools/dome_ephemeris.py.",
    files: [],
  },
  {
    name: "skyfield 1.55",
    license: "MIT",
    source: "https://rhodesmill.org/skyfield/",
    note: "The planet magnitude formulas are ported from skyfield, and delta-t.json is sampled from its Delta T.",
    files: ["skyfield.LICENSE"],
  },
];

export const DOME_PAGE: NoticePage = {
  title: "Zenit star dome generator: third-party notices",
  intro: "The Zenit star dome generator is free software",
  fixed: [],
  data: DOME_DATA,
};

/** The notices: the fixed entries, then every bundled package by name, then the data, then the license texts, each
 * once. */
export function renderNotices(
  packages: BundledPackage[],
  repository: string = DEFAULT_REPOSITORY_URL,
  read: (file: string) => string = (file) => readFileSync(LICENSES_DIR + file, "utf8"),
  page: NoticePage = APP_PAGE,
): string {
  const texts: Array<{ label: string; text: string }> = [];
  const refer = (label: string, text: string): string => {
    const found = texts.findIndex((t) => t.text === text);
    if (found >= 0) return `[${found + 1}]`;
    texts.push({ label, text });
    return `[${texts.length}]`;
  };
  const entries: string[][] = [];
  for (const entry of page.fixed) {
    const refs = entry.files.map((file) => refer(`${entry.name}: ${file}`, read(file).trimEnd()));
    entries.push([entry.name, entry.version, entry.license, entry.source, refs.join(", "), entry.note]);
  }
  const sorted = [...packages].sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`, "en"));
  const textOf = (pkg: BundledPackage): string | null => {
    if (pkg.licenseText?.trim()) return pkg.licenseText.trimEnd();
    const file = MISSING_TEXTS[`${pkg.name}@${pkg.version}`];
    return file ? read(file).trimEnd() : null;
  };
  const unlicensed = sorted.filter((pkg) => !textOf(pkg)).map((pkg) => `${pkg.name}@${pkg.version} (${pkg.license})`);
  if (unlicensed.length) {
    throw new Error(`no license text in: ${unlicensed.join(", ")} (scripts/notices.ts, MISSING_TEXTS)`);
  }
  for (const pkg of sorted) {
    const refs = [refer(`${pkg.name}: license`, textOf(pkg) as string)];
    if (pkg.noticeText?.trim()) refs.push(refer(`${pkg.name}: notice`, pkg.noticeText.trimEnd()));
    entries.push([pkg.name ?? "", pkg.version ?? "", pkg.license ?? "", sourceOf(pkg), refs.join(", "), ""]);
  }
  const data: string[][] = page.data.map((entry) => {
    const refs = entry.files.map((file) => refer(`${entry.name}: ${file}`, read(file).trimEnd()));
    if (entry.url) refs.push(entry.url);
    return [entry.name, entry.license, entry.source, refs.join(", "), entry.note];
  });
  const lines = [
    page.title,
    "",
    `${page.intro}: you can redistribute it and/or modify it under the terms of the GNU`,
    "General Public License, version 3 or (at your option) any later version. The source code and LICENSE are at",
    `${repository}.`,
    "",
    "It contains the third-party software below. Each entry names its license; the full texts follow the list,",
    "numbered.",
    "",
  ];
  entries.forEach(([name, version, spdx, source, refs, note], i) => {
    lines.push(`${i + 1}. ${name}`, `   Version: ${version}`, `   License: ${spdx}`, `   Source: ${source}`);
    if (note) lines.push(`   ${note}`);
    lines.push(`   License text: ${refs}`, "");
  });
  if (data.length) {
    lines.push("", "Data", "====", "");
    data.forEach(([name, spdx, source, refs, note], i) => {
      lines.push(`${i + 1}. ${name}`, `   License: ${spdx}`, `   Source: ${source}`, `   ${note}`);
      if (refs) lines.push(`   License text: ${refs}`);
      lines.push("");
    });
  }
  lines.push("", "License texts", "=============");
  texts.forEach(({ label, text }, i) => lines.push("", `[${i + 1}] ${label}`, "-".repeat(78), text, ""));
  return lines.join("\n") + "\n";
}

/** The few parts of an output chunk the page closure reads. */
export interface ChunkInfo {
  type: "chunk" | "asset";
  fileName: string;
  facadeModuleId?: string | null;
  imports?: readonly string[];
  dynamicImports?: readonly string[];
  moduleIds?: readonly string[];
}

/** The module ids of every chunk a page's entry reaches, through static and dynamic imports. `entry` is the end of
 * the entry's HTML path ("/index.html"). */
export function pageModules(bundle: Record<string, ChunkInfo>, entry: string, root: string): string[] {
  const start = Object.values(bundle).find(
    (c) => c.type === "chunk" && c.facadeModuleId?.replaceAll("\\", "/") === `${root}${entry}`,
  );
  if (!start) throw new Error(`no chunk for the entry ${entry}`);
  const seen = new Set<string>();
  const modules: string[] = [];
  const visit = (fileName: string): void => {
    if (seen.has(fileName)) return;
    seen.add(fileName);
    const chunk = bundle[fileName];
    if (!chunk || chunk.type !== "chunk") return;
    modules.push(...(chunk.moduleIds ?? []));
    for (const next of [...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])]) visit(next);
  };
  visit(start.fileName);
  return modules;
}

/** The folder of the npm package a module comes from, or null for the project's own code. */
export function packageFolder(moduleId: string): string | null {
  const path = moduleId.replace(/^\0/, "").split("?")[0]?.replaceAll("\\", "/") ?? "";
  const match = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(path);
  return match?.[1] ?? null;
}

/** A package's notice data, read from its folder. */
export function readPackage(dir: string): BundledPackage {
  const meta = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
    name: string;
    version: string;
    license?: string;
    repository?: string | { url: string };
    homepage?: string;
  };
  const files = readdirSync(dir);
  const text = (pattern: RegExp): string | null => {
    const file = files.find((f) => pattern.test(f));
    return file ? readFileSync(join(dir, file), "utf8") : null;
  };
  return {
    name: meta.name,
    version: meta.version,
    license: meta.license ?? null,
    licenseText: text(/^(licen[cs]e|copying)/i),
    noticeText: text(/^notice/i),
    repository: meta.repository ?? null,
    homepage: meta.homepage ?? null,
  };
}

const key = (pkg: BundledPackage): string => `${pkg.name}@${pkg.version}`;

/** The packages of a set of modules, each once. */
export function packagesOf(
  modules: Iterable<string>,
  read: (dir: string) => BundledPackage = readPackage,
): BundledPackage[] {
  const found = new Map<string, BundledPackage>();
  const dirs = new Set<string>();
  for (const id of modules) {
    const dir = packageFolder(id);
    if (dir !== null) dirs.add(dir);
  }
  for (const dir of [...dirs].sort()) {
    const pkg = read(dir);
    if (!found.has(key(pkg))) found.set(key(pkg), pkg);
  }
  return [...found.values()];
}

/** The module ids of the generator's build worker, which Vite bundles on its own before the page. */
const workerModuleIds = new Set<string>();

/** The worker build's plugin that keeps its module ids for the generator's notices. */
export function workerNotices(): Plugin {
  return {
    name: "worker-notices",
    apply: "build",
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle))
        if (chunk.type === "chunk") chunk.moduleIds.forEach((id) => workerModuleIds.add(id));
    },
  };
}

/** The build plugins of one page: the license check of every bundled package, then the page's
 * THIRD_PARTY_NOTICES.txt and the list of its packages in .vite/ for the web image's check (tools/web_image.py). The
 * web app's build writes the root notices; the generator's build writes dome/THIRD_PARTY_NOTICES.txt with its build
 * worker's packages and its data. */
export function thirdPartyNotices(repository: string, root: string, page: "app" | "dome" = "app"): Plugin[] {
  let bundled: BundledPackage[] = [];
  const check = license({
    thirdParty: {
      includePrivate: false,
      multipleVersions: true,
      allow: {
        test: (dependency) => licenseAllowed(dependency.license),
        failOnUnlicensed: true,
        failOnViolation: true,
      },
      output: (dependencies) => {
        bundled = dependencies;
      },
    },
  }) as Plugin;
  return [
    { ...check, apply: "build" },
    {
      name: "third-party-notices",
      apply: "build",
      generateBundle(_options, bundle) {
        const chunks = bundle as unknown as Record<string, ChunkInfo>;
        const top = root.replaceAll("\\", "/");
        // The license plugin's description of a package, where it has one
        const described = new Map(bundled.map((pkg) => [key(pkg), pkg]));
        const asDescribed = (pkg: BundledPackage): BundledPackage => described.get(key(pkg)) ?? pkg;
        if (page === "app") {
          const app = packagesOf(pageModules(chunks, "/index.html", top)).map(asDescribed);
          const listed = new Set(app.map(key));
          const inside = PREBUNDLED.flatMap((name) => dependencyTree(name)).filter((pkg) => {
            if (listed.has(key(pkg))) return false;
            listed.add(key(pkg));
            return true;
          });
          const refused = inside.filter((pkg) => !licenseAllowed(pkg.license));
          if (refused.length) {
            this.error(`license not allowed: ${refused.map((pkg) => `${key(pkg)} (${pkg.license})`).join(", ")}`);
          }
          this.emitFile({
            type: "asset",
            fileName: "THIRD_PARTY_NOTICES.txt",
            source: renderNotices([...app, ...inside], repository),
          });
          this.emitFile({ type: "asset", fileName: ".vite/notices.json", source: packageList(app) });
          return;
        }
        const dome = packagesOf([...pageModules(chunks, "/dome/index.html", top), ...workerModuleIds]).map(asDescribed);
        const refused = dome.filter((pkg) => !licenseAllowed(pkg.license));
        if (refused.length) {
          this.error(`license not allowed: ${refused.map((pkg) => `${key(pkg)} (${pkg.license})`).join(", ")}`);
        }
        this.emitFile({
          type: "asset",
          fileName: "dome/THIRD_PARTY_NOTICES.txt",
          source: renderNotices(dome, repository, undefined, DOME_PAGE),
        });
        this.emitFile({ type: "asset", fileName: ".vite/dome-notices.json", source: packageList(dome) });
      },
    },
  ];
}

/** A page's packages as `name@version`, sorted, for the web image's check. */
function packageList(packages: BundledPackage[]): string {
  return JSON.stringify({ packages: packages.map(key).sort() }, null, 2) + "\n";
}

const REPOSITORY_ROOT = fileURLToPath(new URL("../../", import.meta.url));
/** The license files of the repository the app publishes, and their names in the output: `.txt`, so a static host
 * serves them as text the browser shows. */
export const LICENSE_FILES: Record<string, string> = {
  LICENSE: "LICENSE.txt",
  "LICENSE-EXCEPTION": "LICENSE-EXCEPTION.txt",
};

/** The plugin that writes LICENSE.txt and LICENSE-EXCEPTION.txt at the root of the app. A missing file fails the
 * build. The dev server serves the same paths, so the links of the Privacy view work there too. */
export function licenseFiles(root: string = REPOSITORY_ROOT): Plugin {
  const served = new Map(Object.entries(LICENSE_FILES).map(([source, fileName]) => [`/${fileName}`, source]));
  return {
    name: "license-files",
    generateBundle() {
      for (const [source, fileName] of Object.entries(LICENSE_FILES)) {
        if (!existsSync(join(root, source))) this.error(`${source} is missing at the root of the repository`);
        this.emitFile({ type: "asset", fileName, source: readFileSync(join(root, source), "utf8") });
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const source = served.get((req.url ?? "").split(/[?#]/)[0] ?? "");
        if (!source || !existsSync(join(root, source))) return next();
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end(readFileSync(join(root, source), "utf8"));
      });
    },
  };
}
