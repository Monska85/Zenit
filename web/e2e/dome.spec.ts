// SPDX-License-Identifier: GPL-3.0-or-later

// The star dome generator's page (docs/web/dome-generator-v1.md#end-to-end-playwright-chromium), against the built
// site. The city file is a synthetic fixture and the map's tile server is answered by the test: no test ever reaches
// OpenStreetMap.

import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dateSky, presetSky } from "../src/dome/compute";
import { DATE_DEFAULTS, type Hole } from "../src/dome/holes/date";
import { PRESET_DEFAULTS } from "../src/dome/holes/preset";
import { skyData } from "../test/dome/sky-data";

const FIXTURES = join(import.meta.dirname, "site", "dome");
const CASES = join(import.meta.dirname, "..", "test", "fixtures", "dome");

/** Answers the city file with the fixture and the tile server with a plain tile; records every outside request. */
async function open(page: Page, path = "/dome/"): Promise<{ outside: string[]; tiles: string[] }> {
  const outside: string[] = [];
  const tiles: string[] = [];
  const site = new URL(test.info().project.use.baseURL!);
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== site.origin && url.protocol !== "data:" && url.protocol !== "blob:") outside.push(request.url());
  });
  await page.route("**/dome/assets/cities-*.json", (route) =>
    route.fulfill({ path: join(FIXTURES, "cities.json"), contentType: "application/json" }),
  );
  await page.route("https://tile.openstreetmap.org/**", (route) => {
    tiles.push(route.request().url());
    return route.fulfill({ path: join(FIXTURES, "tile.png"), contentType: "image/png" });
  });
  await page.goto(path);
  return { outside, tiles };
}

const holeList = (holes: readonly Hole[]): string =>
  holes
    .map((h) => [h.type, h.name, h.x.toFixed(4), h.y.toFixed(4), h.z.toFixed(4), h.diam.toFixed(4)].join(","))
    .join("\n");

const suggestions = (page: Page) => page.getByRole("listbox", { name: "Suggestions" }).getByRole("option");

async function setPoint(page: Page, latitude: string, longitude: string): Promise<void> {
  await page.getByTestId("latitude").fill(latitude);
  await page.getByTestId("longitude").fill(longitude);
  await page.getByTestId("longitude").press("Enter");
}

test("the page loads with no outside request and asks for a place", async ({ page }) => {
  const { outside } = await open(page);
  await expect(page.getByRole("heading", { name: "Make your star dome" })).toBeVisible();
  await expect(page.getByText("Choose a place to see its sky.")).toBeVisible();
  await expect(page.getByTestId("download")).toBeDisabled();
  await page.getByTestId("city-search").fill("test");
  await expect(suggestions(page).first()).toBeVisible();
  expect(outside).toEqual([]);
});

test("the search suggests cities of the list, with the keyboard", async ({ page }) => {
  await open(page);
  const search = page.getByTestId("city-search");
  await search.click();
  await search.fill("sao");
  await expect(suggestions(page)).toHaveText(["São Exemplo, Sample State, Brazil"]);
  await search.fill("t");
  await expect(suggestions(page)).toHaveText(["Testburg, Sample Land, Germany", "Testville, Lazio, Italy"]);
  await search.press("ArrowDown");
  await search.press("ArrowDown");
  await expect(search).toHaveAttribute("aria-activedescendant", /.+/);
  await search.press("Enter");
  await expect(search).toHaveValue("Testville, Lazio, Italy");
  await expect(page.getByTestId("latitude")).toHaveValue("41.9000");
  await expect(page.getByTestId("longitude")).toHaveValue("12.5000");
  await expect(page.getByTestId("zone")).toContainText(/Europe\/Rome, UTC\+0[12]:00/);
  await expect(page.getByTestId("counts")).toContainText("stars");
});

test("typed coordinates set the time zone from the lookup, which can be changed", async ({ page }) => {
  await open(page);
  await setPoint(page, "35.6895", "139.6917");
  await expect(page.getByTestId("zone")).toContainText("Asia/Tokyo, UTC+09:00");
  await page.getByRole("button", { name: "Change" }).click();
  await page.getByLabel("Time zone", { exact: true }).selectOption("Europe/Paris");
  await expect(page.getByTestId("zone")).toContainText(/Europe\/Paris, UTC\+0[12]:00/);
  await setPoint(page, "95", "0");
  await expect(page.getByText("Latitude goes from -90 to 90")).toBeVisible();
});

test("the map loads only after its button, and its tiles never reach OpenStreetMap", async ({ page }) => {
  const { tiles } = await open(page);
  await setPoint(page, "41.9000", "12.5000");
  await expect(
    page.getByText("The map comes from OpenStreetMap's servers, which see the area you look at."),
  ).toBeVisible();
  await page.waitForTimeout(300);
  expect(tiles).toEqual([]);
  await page.getByTestId("show-map").click();
  await expect(page.getByTestId("map")).toBeVisible();
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  await expect(page.getByTestId("map").getByRole("link", { name: "OpenStreetMap" })).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  // The marker moves with the arrow keys, and the point follows it
  await page.getByRole("button", { name: /The chosen place/ }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("latitude")).not.toHaveValue("41.9000");
});

test("the Moon warning, and its dialog before the download", async ({ page }) => {
  await open(page);
  // The tokyo case: on 1969-07-17 at 21:00 the Moon is below the horizon there
  await setPoint(page, "35.6895", "139.6917");
  await page.getByTestId("date").fill("1969-07-17");
  await page.getByRole("switch", { name: "Moon" }).check();
  await expect(page.getByTestId("moon-warning")).toHaveText("At that time the Moon is below the horizon.");
  await expect(page.getByTestId("counts")).toContainText("At that time the Moon is below the horizon.");
  await page.getByTestId("download").click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText("Make the dome without the Moon?")).toBeVisible();
  await dialog.getByRole("button", { name: "Change the time" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("time")).toBeFocused();
});

test("the presets hide the place and engrave their name", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Northern sky" }).check({ force: true });
  await expect(page.getByTestId("city-search")).toBeHidden();
  await expect(page.getByTestId("text")).toHaveValue("NORTHERN SKY");
  await expect(page.getByTestId("counts")).toContainText("Constellations: Orion, Ursa Major");
  await page.getByRole("radio", { name: "Southern sky" }).check({ force: true });
  await expect(page.getByTestId("text")).toHaveValue("SOUTHERN SKY");
  await expect(page.getByTestId("counts")).toContainText("Crux");
});

test("the text rules: the width used, a missing character, a text too long, the date back", async ({ page }) => {
  await open(page);
  const text = page.getByTestId("text");
  await expect(page.getByTestId("text-usage")).toHaveText(/^\d+ of 52 mm$/);
  await text.fill("★");
  await expect(page.getByTestId("text-problem")).toHaveText("The font has no ★.");
  await text.fill("A very long text that does not fit");
  await expect(page.getByTestId("text-problem")).toHaveText("The text is too long: shorten it to fit 52 mm.");
  await page.getByRole("button", { name: "Use the date" }).click();
  await expect(page.getByTestId("text-problem")).toBeHidden();
  await page.getByTestId("date").fill("2026-07-04");
  await page.getByLabel("Date format").selectOption("ymd");
  await expect(text).toHaveValue("2026-07-04");
  await page.getByLabel("Date format").selectOption("words");
  await expect(text).toHaveValue("4 July 2026");
});

test("the Advanced fold holds the faintest stars and the constellations switch", async ({ page }) => {
  await open(page);
  await setPoint(page, "41.9000", "12.5000");
  await expect(page.getByRole("slider", { name: "Faintest stars" })).toBeHidden();
  await page.getByText("Advanced").click();
  const slider = page.getByRole("slider", { name: "Faintest stars" });
  await expect(slider).toHaveAttribute("aria-valuetext", "5.0");
  await page.getByRole("switch", { name: "Highlight the constellations" }).uncheck();
  // The default follows the switch until the slider is moved
  await expect(slider).toHaveAttribute("aria-valuetext", "5.5");
  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", "5.4");
  await page.getByRole("switch", { name: "Highlight the constellations" }).check();
  await expect(slider).toHaveAttribute("aria-valuetext", "5.4");
});

test("downloads a small dome with its file name", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await setPoint(page, "41.9000", "12.5000");
  await page.getByTestId("date").fill("2026-07-04");
  await page.getByText("Advanced").click();
  const slider = page.getByRole("slider", { name: "Faintest stars" });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "3.0");
  await expect(page.getByTestId("download")).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download").click()]);
  expect(download.suggestedFilename()).toBe("zenit-dome-2026-07-04.stl");
  const bytes = readFileSync((await download.path())!);
  expect(bytes.subarray(0, 15).toString("ascii")).toBe("Zenit star dome");
  expect(bytes.length).toBe(84 + 50 * bytes.readUInt32LE(80));
  await expect(page.getByTestId("build-status")).toHaveText(/^Done in [\d.]+ s\. The file is [\d.]+ MB\.$/);
});

test("the Italian page", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("zenit.language", "it"));
  await open(page);
  await expect(page.getByRole("heading", { name: "Crea la tua cupola stellata" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  await page.getByRole("radio", { name: "Cielo boreale" }).check({ force: true });
  await expect(page.getByTestId("counts")).toContainText("Costellazioni: Orione, Orsa Maggiore");
  // The coordinates use the language's decimal separator
  await page.getByRole("radio", { name: "Il cielo di una data e di un luogo" }).check({ force: true });
  await setPoint(page, "41,9", "12.5");
  await expect(page.getByTestId("latitude")).toHaveValue("41,9000");
});

test("the keyboard reaches every control, and the menu changes the theme", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Theme and language" }).click();
  await page.getByRole("radio", { name: "Dark" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.keyboard.press("Escape");
  await setPoint(page, "41.9000", "12.5000");
  await expect(page.getByTestId("zone")).toContainText("Europe/Rome");
  await expect(page.getByTestId("download")).toBeEnabled();
  await page.getByRole("radio", { name: "The sky of a date and a place" }).focus();
  // Each Tab stop, named as assistive technology names it
  const stops: string[] = [];
  // The date and time fields have a stop for each of their parts, counted once below
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    stops.push(
      await page.evaluate(() => {
        const e = document.activeElement as HTMLElement | null;
        if (!e) return "";
        const label = e.id ? document.querySelector(`label[for="${e.id}"]`)?.textContent : null;
        return (e.getAttribute("aria-label") ?? label ?? e.closest("label")?.textContent ?? e.textContent ?? "").trim();
      }),
    );
  }
  const expected = [
    "Search for a town or city",
    "Show on a map",
    "Latitude",
    "Longitude",
    "Change",
    "Date",
    "Time (local time of the place)",
    "Text on the dome",
    "Date format",
    "Planets",
    "Moon",
    "Advanced",
    "Download the STL",
  ];
  // In this order, with nothing unreachable in between
  const named = stops.filter((name, i) => expected.includes(name) && name !== stops[i - 1]);
  expect(named.slice(0, expected.length)).toEqual(expected);
});

test("changing the date format keeps a text the person wrote", async ({ page }) => {
  await open(page);
  await page.getByTestId("date").fill("2026-07-04");
  await page.getByTestId("text").fill("Our night");
  await page.getByLabel("Date format").selectOption("ymd");
  await expect(page.getByTestId("text")).toHaveValue("Our night");
  await page.getByRole("button", { name: "Use the date" }).click();
  await expect(page.getByTestId("text")).toHaveValue("2026-07-04");
});

test("the Moon too low and too high, and a dome made without it", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  // The quito cases: the Moon between 0 and 20 degrees, then above 82 degrees
  await setPoint(page, "-0.2299", "-78.5250");
  await page.getByTestId("date").fill("1999-12-24");
  await page.getByRole("switch", { name: "Moon" }).check();
  await expect(page.getByTestId("moon-warning")).toHaveText(
    "At that time the Moon is too low: there are no holes below 20 degrees.",
  );
  await page.getByTestId("date").fill("2000-05-13");
  await expect(page.getByTestId("moon-warning")).toHaveText(
    "At that time the Moon is at the top of the dome, where there are no holes.",
  );
  await expect(page.getByTestId("preview")).not.toHaveAttribute("data-holes", /^moon,/m);
  await page.getByTestId("download").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("alertdialog").getByRole("button", { name: "Make it without the Moon" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("zenit-dome-2000-05-13.stl");
  await expect(page.getByTestId("build-status")).toHaveText(/^Done in /);
});

test("a city picked while a point's time zone is still looked up stays the place", async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/dome/assets/tz-*.js", async (route) => {
    await held;
    await route.continue();
  });
  await open(page);
  await setPoint(page, "35.6895", "139.6917");
  const search = page.getByTestId("city-search");
  await search.click();
  await search.fill("testville");
  await suggestions(page).first().click();
  await expect(page.getByTestId("latitude")).toHaveValue("41.9000");
  release();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("latitude")).toHaveValue("41.9000");
  await expect(page.getByTestId("zone")).toContainText("Europe/Rome");
});

test("a time zone lookup that fails asks for the zone and builds nothing until then", async ({ page }) => {
  await page.route("**/dome/assets/tz-*.js", (route) => route.abort());
  await open(page);
  await setPoint(page, "35.6895", "139.6917");
  await expect(page.getByTestId("zone-failed")).toHaveText(
    "The time zone of this point could not be found. Choose it below.",
  );
  await expect(page.getByText("Choose the time zone of the place to see its sky.")).toBeVisible();
  await expect(page.getByTestId("download")).toBeDisabled();
  await page.getByLabel("Time zone", { exact: true }).selectOption("Asia/Tokyo");
  await expect(page.getByTestId("zone")).toContainText("Asia/Tokyo, UTC+09:00");
  await expect(page.getByTestId("download")).toBeEnabled();
});

test("the notices of the page list its packages and its data, and the app's do not", async ({ page }) => {
  const dome = await (await page.request.get("/dome/THIRD_PARTY_NOTICES.txt")).text();
  expect(dome).toContain("Zenit star dome generator: third-party notices");
  for (const name of [
    "manifold-3d",
    "astronomy-engine",
    "opentype.js",
    "leaflet",
    "@photostructure/tz-lookup",
    "react",
  ]) {
    expect(dome, name).toContain(`. ${name}\n`);
  }
  for (const data of ["HYG star database 4.0", "GeoNames", "OpenStreetMap", "Liberation Sans 2.1.5", "skyfield 1.55"]) {
    expect(dome, data).toContain(data);
  }
  const app = await (await page.request.get("/THIRD_PARTY_NOTICES.txt")).text();
  for (const name of ["manifold-3d", "astronomy-engine", "opentype.js", "leaflet", "@photostructure/tz-lookup"]) {
    expect(app, name).not.toContain(`. ${name}\n`);
  }
});

test.describe("the browser computes the holes Node computes", () => {
  test("for the two presets", async ({ page }) => {
    await open(page);
    for (const [label, hemisphere] of [
      ["Northern sky", "north"],
      ["Southern sky", "south"],
    ] as const) {
      await page.getByRole("radio", { name: label }).check({ force: true });
      const expected = holeList(presetSky(hemisphere, PRESET_DEFAULTS, skyData()).holes);
      await expect(page.getByTestId("preview")).toHaveAttribute("data-holes", expected);
    }
  });

  for (const name of ["sydney", "tokyo", "quito-low-moon", "reykjavik", "new-york", "border"]) {
    test(`for the case ${name}`, async ({ page }) => {
      const c = JSON.parse(readFileSync(join(CASES, name, "case.json"), "utf8")) as {
        latitude: number;
        longitude: number;
        utc: string;
        local_time: string;
        parameters: { moon: boolean; true_sky: boolean; mag_limit: number; planets: boolean };
      };
      const latitude = Math.round(c.latitude * 10_000) / 10_000;
      const longitude = Math.round(c.longitude * 10_000) / 10_000;
      const p = c.parameters;
      const expected = holeList(
        dateSky(
          {
            utcMs: Date.parse(c.utc),
            latitude,
            longitude,
            planets: p.planets,
            moon: p.moon,
            trueSky: p.true_sky,
            figureSet: "full",
            parameters: { ...DATE_DEFAULTS, magLimit: p.mag_limit },
          },
          skyData(),
        ).holes,
      );
      await open(page);
      await setPoint(page, latitude.toFixed(4), longitude.toFixed(4));
      await page.getByTestId("date").fill(c.local_time.slice(0, 10));
      await page.getByTestId("time").fill("21:00");
      if (p.moon) await page.getByRole("switch", { name: "Moon" }).check();
      await page.getByText("Advanced").click();
      if (p.true_sky) await page.getByRole("switch", { name: "Highlight the constellations" }).uncheck();
      const slider = page.getByRole("slider", { name: "Faintest stars" });
      const steps = Math.round(((p.true_sky ? 5.5 : 5.0) - p.mag_limit) * 10);
      if (steps > 0) {
        await slider.focus();
        for (let i = 0; i < steps; i++) await page.keyboard.press("ArrowLeft");
      }
      await expect(page.getByTestId("preview")).toHaveAttribute("data-holes", expected, { timeout: 20_000 });
    });
  }
});

test("inside another page's frame the page shows only a way out", async ({ page }) => {
  await page.route("**/framing-page.html", (route) =>
    route.fulfill({ contentType: "text/html", body: '<iframe src="/dome/" width="600" height="400"></iframe>' }),
  );
  await page.goto("/framing-page.html");
  const frame = page.frameLocator("iframe");
  await expect(frame.getByTestId("framed-notice")).toBeVisible();
  await expect(frame.getByTestId("city-search")).toHaveCount(0);
});

test("a build whose worker fails says so, ends it, and the next press starts a new one", async ({ page }) => {
  test.setTimeout(120_000);
  // The first worker cannot load its script; the second can
  let failures = 0;
  await page.route("**/dome/assets/worker-*.js", (route) => {
    if (failures === 0) {
      failures++;
      return route.abort();
    }
    return route.continue();
  });
  await open(page);
  await setPoint(page, "41.9000", "12.5000");
  await page.getByTestId("date").fill("2026-07-04");
  await page.getByText("Advanced").click();
  const slider = page.getByRole("slider", { name: "Faintest stars" });
  await slider.focus();
  await page.keyboard.press("Home");
  const download = page.getByTestId("download");
  await expect(download).toBeEnabled();
  await download.click();
  const alert = page.getByRole("alert").filter({ hasText: "could not be built" });
  await expect(alert).toHaveText("The dome could not be built. Try again; if it fails again, reload the page.");
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
  expect(file.suggestedFilename()).toBe("zenit-dome-2026-07-04.stl");
  await expect(alert).toBeHidden();
  expect(failures).toBe(1);
});

test("a font that cannot load says so and can be tried again", async ({ page }) => {
  let failures = 0;
  await page.route("**/dome/assets/LiberationSans-Regular-*.ttf", (route) => {
    if (failures === 0) {
      failures++;
      return route.abort();
    }
    return route.continue();
  });
  await open(page);
  await expect(page.getByTestId("font-failed")).toHaveText(
    "The font could not be loaded, so the text cannot be checked and the dome cannot be built.",
  );
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("font-failed")).toBeHidden();
  await expect(page.getByTestId("text-usage")).toHaveText(/^\d+ of 52 mm$/);
});

test("an edited text stays when the sky changes, and a preset's name comes back with a button", async ({ page }) => {
  await open(page);
  await page.getByTestId("text").fill("Our night");
  await page.getByRole("radio", { name: "Northern sky" }).check({ force: true });
  await expect(page.getByTestId("text")).toHaveValue("Our night");
  await page.getByRole("button", { name: "Use the sky's name" }).click();
  await expect(page.getByTestId("text")).toHaveValue("NORTHERN SKY");
});

test("another sky shows nothing of the last one until its own is drawn", async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  // A date's sky needs the planet file, which the preset did not: holding it holds the new sky
  await page.route("**/dome/assets/ephemeris-*.bin", async (route) => {
    await held;
    await route.continue();
  });
  await open(page);
  await page.getByRole("radio", { name: "Northern sky" }).check({ force: true });
  const preview = page.getByTestId("preview");
  await expect(preview).not.toHaveAttribute("data-holes", "");
  await page.getByRole("radio", { name: "The sky of a date and a place" }).check({ force: true });
  await setPoint(page, "41.9000", "12.5000");
  await expect(page.getByTestId("zone")).toContainText("Europe/Rome");
  await expect(page.getByText("Drawing the sky...")).toBeVisible();
  await expect(preview).toHaveAttribute("data-holes", "");
  await expect(page.getByTestId("download")).toBeDisabled();
  release();
  await expect(preview).not.toHaveAttribute("data-holes", "");
  await expect(page.getByTestId("download")).toBeEnabled();
});

test("a new point builds nothing until its time zone is found", async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  // The time zone lookup is held until the test releases it
  await page.route("**/dome/assets/tz-*.js", async (route) => {
    await held;
    await route.continue();
  });
  await open(page);
  await setPoint(page, "41.9000", "12.5000");
  await expect(page.getByTestId("zone-looking")).toHaveText("Finding the time zone...");
  await expect(page.getByTestId("download")).toBeDisabled();
  release();
  await expect(page.getByTestId("zone")).toContainText("Europe/Rome");
  await expect(page.getByTestId("download")).toBeEnabled();
});

test("a sky that cannot be drawn says so and builds nothing", async ({ page }) => {
  await page.route("**/dome/assets/stars-*.json", (route) => route.abort());
  await open(page);
  await setPoint(page, "41.9000", "12.5000");
  await expect(page.getByText("The sky could not be drawn. Reload the page to try again.")).toBeVisible();
  await expect(page.getByTestId("preview")).toHaveAttribute("data-holes", "");
  await expect(page.getByTestId("download")).toBeDisabled();
});
