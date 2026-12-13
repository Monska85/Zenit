// SPDX-License-Identifier: GPL-3.0-or-later

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADDRESS, checkSiteUrl, siteUrl } from "../scripts/site.ts";

describe("siteUrl", () => {
  it("is the project's site when ZENIT_SITE_URL is not set or empty", () => {
    expect(siteUrl({})).toBe("https://monska85.github.io/Zenit/");
    expect(siteUrl({ ZENIT_SITE_URL: "" })).toBe("https://monska85.github.io/Zenit/");
  });

  it("checks the address with the firmware build's own pattern, release scheme only", () => {
    const python = readFileSync(new URL("../../tools/site_url.py", import.meta.url), "utf8");
    const pattern = /_ADDRESS = re\.compile\(r"([^"]+)"\)/.exec(python)?.[1];
    expect(pattern).toBeDefined();
    expect(pattern!.replace("(https?)", "(https)")).toBe(ADDRESS);
    // The default is the firmware's too
    expect(python).toContain('DEFAULT = "https://monska85.github.io/Zenit/"');
  });

  it("takes an address longer than the firmware's limit, which only the board's buffers need", () => {
    // MAX_SITE_URL of tools/site_url.py, worked out from the board's buffers the same way
    const header = readFileSync(new URL("../../lib/ZenitUpdate/src/manifest.h", import.meta.url), "utf8");
    const maxUrl = Number(/MAX_URL = (\d+);/.exec(header)?.[1]);
    const maxFileName = Number(/MAX_FILE_NAME = (\d+);/.exec(header)?.[1]);
    const firmwareLimit = maxUrl - "firmware/".length - maxFileName;
    expect(firmwareLimit).toBeGreaterThan(0);
    const base = "https://example.org/";
    const long = `${base}${"a".repeat(firmwareLimit - base.length)}/`;
    expect(long.length).toBe(firmwareLimit + 1);
    expect(siteUrl({ ZENIT_SITE_URL: long })).toBe(long);
  });

  // The firmware build's cases (tools/test_site_url.py) and the ones a link adds
  it.each([
    "https://someone.github.io/zenit-fork/",
    "https://example.org/zenit/",
    "https://example.org:8443/",
    "https://example.org:443/",
    "https://Example.ORG/",
    "https://zenit.example/",
  ])("takes %j as it is", (value) => {
    expect(siteUrl({ ZENIT_SITE_URL: value })).toBe(value);
  });

  it.each([
    "http://example.org/",
    "http://192.168.1.5:8000/",
    "example.org/",
    "https://example.org",
    "https:///",
    "https://exa mple.org/",
    "https://example.org/a b/",
    "https://example.org/../",
    "https://example.org:0/",
    "https://example.org:99999/",
    "ftp://example.org/",
    'https://example.org/"x/',
    "https://example.org/\\x/",
    "https://example.org/?x=1/",
    "https://example.org/#top/",
    "https://user@example.org/",
    "https://user:secret@example.org/",
    " https://example.org/",
    "javascript:alert(1)//",
  ])("refuses %j", (value) => {
    expect(() => checkSiteUrl(value)).toThrow(/ZENIT_SITE_URL/);
    expect(() => siteUrl({ ZENIT_SITE_URL: value })).toThrow(/ZENIT_SITE_URL/);
  });
});
