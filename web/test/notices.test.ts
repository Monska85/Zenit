// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import {
  DOME_PAGE,
  licenseAllowed,
  packageFolder,
  packagesOf,
  pageModules,
  renderNotices,
  type BundledPackage,
  type ChunkInfo,
} from "../scripts/notices.ts";
import { repositoryFromSlug, repositoryUrl } from "../scripts/repository.ts";

const pkg = (overrides: Partial<BundledPackage>): BundledPackage => ({
  name: "left-pad",
  version: "1.0.0",
  license: "MIT",
  licenseText: "MIT text",
  noticeText: null,
  repository: "git+https://example.org/left-pad.git",
  homepage: null,
  ...overrides,
});

describe("licenseAllowed", () => {
  it.each([
    "MIT",
    "ISC",
    "Apache-2.0",
    "BSD-3-Clause",
    "(MIT OR GPL-3.0-only)",
    "MIT AND Zlib",
    "LGPL-2.1-or-later",
    "GPL-3.0-or-later",
  ])("allows %s", (license) => expect(licenseAllowed(license)).toBe(true));

  it.each([
    null,
    undefined,
    "",
    "UNLICENSED",
    "GPL-2.0-only",
    "AGPL-3.0-only",
    "SSPL-1.0",
    "MIT AND CC-BY-NC-4.0",
    "MIT WITH Exception",
    "Proprietary",
  ])("refuses %s", (license) => expect(licenseAllowed(license)).toBe(false));
});

describe("renderNotices", () => {
  const read = (file: string): string => `text of ${file}`;

  it("lists the fixed entries and each package once, with its license text", () => {
    const text = renderNotices(
      [pkg({}), pkg({ name: "a-lib", licenseText: "MIT text" })],
      "https://github.com/o/r",
      read,
    );
    expect(text).toContain("Zenit web app: third-party notices");
    expect(text).toContain("https://github.com/o/r.");
    expect(text).toContain("shadcn/ui");
    expect(text).toContain("esptool flasher stubs");
    expect(text).toContain("a-lib");
    expect(text).toContain("left-pad");
    expect(text).toContain("Source: https://example.org/left-pad");
    expect(text.match(/MIT text/g)).toHaveLength(1);
  });

  it("fails on a package with no license text", () => {
    expect(() => renderNotices([pkg({ licenseText: null })], undefined, read)).toThrow("no license text");
    expect(() => renderNotices([pkg({ licenseText: "  " })], undefined, read)).toThrow("left-pad@1.0.0");
  });

  it("prints a notice file next to the license", () => {
    expect(renderNotices([pkg({ noticeText: "NOTICE body" })], undefined, read)).toContain("NOTICE body");
  });
});

describe("notices by page", () => {
  const root = "/w";
  const nm = (name: string): string => `/w/node_modules/${name}/index.js`;
  // The app reaches a shared chunk and a lazy chunk; the generator reaches the shared chunk and its own lazy chunk
  const bundle: Record<string, ChunkInfo> = {
    "assets/main.js": {
      type: "chunk",
      fileName: "assets/main.js",
      facadeModuleId: "/w/index.html",
      imports: ["assets/shared.js"],
      dynamicImports: ["assets/lazy.js"],
      moduleIds: ["/w/src/main.tsx", nm("app-only")],
    },
    "assets/shared.js": {
      type: "chunk",
      fileName: "assets/shared.js",
      moduleIds: [nm("react"), "\0" + nm("@scope/both") + "?commonjs-es-import"],
    },
    "assets/lazy.js": { type: "chunk", fileName: "assets/lazy.js", moduleIds: [nm("lazy-lib")] },
    "dome/assets/dome.js": {
      type: "chunk",
      fileName: "dome/assets/dome.js",
      facadeModuleId: "/w/dome/index.html",
      imports: ["assets/shared.js"],
      dynamicImports: ["dome/assets/sky.js"],
      moduleIds: ["/w/src/dome/ui/main.tsx"],
    },
    "dome/assets/sky.js": { type: "chunk", fileName: "dome/assets/sky.js", moduleIds: [nm("dome-only")] },
    "assets/style.css": { type: "asset", fileName: "assets/style.css" },
  };
  const read = (dir: string): BundledPackage => pkg({ name: dir.replace("/w/node_modules/", ""), version: "1.0.0" });
  const names = (entry: string): (string | null)[] =>
    packagesOf(pageModules(bundle, entry, root), read).map((p) => p.name);

  it("gives each page the packages of the chunks its entry reaches, a shared chunk to both", () => {
    expect(names("/index.html")).toEqual(["@scope/both", "app-only", "lazy-lib", "react"]);
    expect(names("/dome/index.html")).toEqual(["@scope/both", "dome-only", "react"]);
  });

  it("finds a module's package folder, scoped or not, and none for the project's own code", () => {
    expect(packageFolder("/w/node_modules/a/node_modules/b/x.js")).toBe("/w/node_modules/a/node_modules/b");
    expect(packageFolder("/w/node_modules/@s/p/dist/x.js?query")).toBe("/w/node_modules/@s/p");
    expect(packageFolder("/w/src/main.tsx")).toBeNull();
  });

  it("fails on an entry the bundle does not have", () => {
    expect(() => pageModules(bundle, "/other.html", root)).toThrow("no chunk");
  });

  it("writes the generator's file with its data and no fixed entries of the app", () => {
    const text = renderNotices([pkg({})], "https://github.com/o/r", (f) => `text of ${f}`, DOME_PAGE);
    expect(text).toContain("Zenit star dome generator: third-party notices");
    expect(text).not.toContain("shadcn/ui");
    for (const data of [
      "HYG star database 4.0",
      "GeoNames",
      "OpenStreetMap",
      "Liberation Sans 2.1.5",
      "JPL DE421",
      "skyfield 1.55",
    ]) {
      expect(text).toContain(data);
    }
    expect(text).toContain("text of LiberationSans.LICENSE");
    expect(text).toContain("https://creativecommons.org/licenses/by-sa/4.0/");
  });
});

describe("repositoryUrl", () => {
  it("is the project's repository for a local build", () => {
    expect(repositoryUrl({})).toBe("https://github.com/Monska85/Zenit");
    expect(repositoryUrl({ GITHUB_REPOSITORY: "a/b" })).toBe("https://github.com/Monska85/Zenit");
  });

  it("is the repository of the workflow in GitHub Actions", () => {
    expect(repositoryUrl({ GITHUB_ACTIONS: "true", GITHUB_REPOSITORY: "someone/zenit-fork" })).toBe(
      "https://github.com/someone/zenit-fork",
    );
    expect(repositoryUrl({ GITHUB_ACTIONS: "true", GITHUB_REPOSITORY: "" })).toBe("https://github.com/Monska85/Zenit");
  });

  it.each(["", "a", "a/b/c", "a/..", "-a/b", "a/b c", "a/b?x=1"])("refuses %j", (slug) => {
    expect(() => repositoryFromSlug(slug)).toThrow();
  });
});
