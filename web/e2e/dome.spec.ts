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

test("the HTML the server returns carries the Printables app tag in its head", async ({ request }) => {
  // Printables reads the page without running its scripts
  const response = await request.get("/dome/");
  expect(response.status()).toBe(200);
  const head = (await response.text()).split("</head>")[0];
  expect(head).toMatch(/<meta\s+name="printables:app"\s+content="https:\/\/www\.printables\.com\/app\/0739aZ1"\s*\/?>/);
});

test("links the full model under the introduction, in sight at once, and in the Download card", async ({ page }) => {
  const { outside } = await open(page);
  const button = page.getByRole("link", { name: "Get the other parts on Printables" });
  const sentence = page.getByRole("link", { name: "other parts of Zenit", exact: true });
  for (const link of [button, sentence]) {
    await expect(link).toHaveAttribute(
      "href",
      "https://www.printables.com/model/1934220-zenit-light-projector-christmas-and-constellations",
    );
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
  await expect(page.getByText("This is only the dome: the other parts of Zenit are on Printables.")).toBeVisible();
  for (const size of [
    { width: 360, height: 640 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(size);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  // The links are not followed: nothing is asked of Printables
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
  await expect(page.getByTestId("map-hint")).toHaveText("Click the map or drag the marker to move the point.");
  // The tiles are drawn: loaded, full size, not transparent, and inside the map's box
  await expect
    .poll(() =>
      page.getByTestId("map").evaluate((box) => {
        const b = box.getBoundingClientRect();
        return [...box.querySelectorAll<HTMLImageElement>("img.leaflet-tile")].filter((tile) => {
          const r = tile.getBoundingClientRect();
          return (
            tile.complete &&
            tile.naturalWidth > 0 &&
            r.width === 256 &&
            r.height === 256 &&
            getComputedStyle(tile).opacity === "1" &&
            getComputedStyle(tile).visibility === "visible" &&
            r.right > b.left &&
            r.left < b.right &&
            r.bottom > b.top &&
            r.top < b.bottom
          );
        }).length;
      }),
    )
    .toBeGreaterThan(0);
  expect(await page.getByTestId("map").evaluate((box) => box.getBoundingClientRect().height)).toBeGreaterThan(200);
  await expect(page.getByTestId("map").getByRole("link", { name: "OpenStreetMap" })).toHaveAttribute(
    "href",
    "https://www.openstreetmap.org/copyright",
  );
  // The marker moves with the arrow keys, and the point follows it
  await page.getByRole("button", { name: /The chosen place/ }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("latitude")).not.toHaveValue("41.9000");
  // "Hide the map" closes it and gives the focus back to the button that opens it
  await page.getByRole("button", { name: "Hide the map" }).click();
  await expect(page.getByTestId("map")).toBeHidden();
  await expect(page.getByTestId("show-map")).toBeFocused();
});

test("the map opened with no place asks for a click to choose the point", async ({ page }) => {
  const { tiles } = await open(page);
  await page.getByTestId("show-map").click();
  await expect(page.getByTestId("map-hint")).toHaveText("Click the map to choose the point.");
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  // The middle of the map, scrolled into view first
  await page.getByTestId("map").click();
  await expect(page.getByTestId("latitude")).not.toHaveValue("");
  await expect(page.getByTestId("map-hint")).toHaveText("Click the map or drag the marker to move the point.");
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
  await page.getByRole("radio", { name: "Cielo per luogo e data" }).check({ force: true });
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
    "Local time",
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

test("the Advanced fold has a chevron that turns, and opens with the keyboard", async ({ page }) => {
  await open(page);
  const fold = page.getByTestId("advanced");
  const chevron = fold.locator("summary svg");
  await expect(chevron).toBeVisible();
  const turn = () => chevron.evaluate((icon) => getComputedStyle(icon).rotate + " " + getComputedStyle(icon).transform);
  const closed = await turn();
  await fold.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(fold).toHaveAttribute("open", "");
  await expect(page.getByRole("switch", { name: "Highlight the constellations" })).toBeVisible();
  await expect.poll(turn).not.toBe(closed);
  await page.keyboard.press("Enter");
  await expect(fold).not.toHaveAttribute("open", "");
});

test("the time has a short label and the place's zone under it, level with the date", async ({ page }) => {
  await open(page);
  await expect(page.getByLabel("Local time")).toBeVisible();
  await expect(page.getByTestId("time-zone")).toHaveText("In the time zone of the place.");
  await setPoint(page, "41.9000", "12.5000");
  await expect(page.getByTestId("time-zone")).toHaveText("In the place's time zone, Europe/Rome.");
  await expect(page.getByLabel("Local time")).toHaveAccessibleDescription("In the place's time zone, Europe/Rome.");
  const date = (await page.getByTestId("date").boundingBox())!;
  const time = (await page.getByTestId("time").boundingBox())!;
  expect(time.y).toBe(date.y);
  expect(time.x).toBeGreaterThan(date.x + date.width);
});

test("a download that cannot start says why under its button", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("download")).toBeDisabled();
  await expect(page.getByTestId("download-reason")).toHaveText("Choose a place first.");
  await expect(page.getByTestId("download")).toHaveAccessibleDescription("Choose a place first.");
  await setPoint(page, "41.9000", "12.5000");
  await expect(page.getByTestId("download")).toBeEnabled();
  await expect(page.getByTestId("download-reason")).toBeHidden();
  await page.getByTestId("text").fill("★");
  await expect(page.getByTestId("download-reason")).toHaveText("Change the text first: the note under it says why.");
});

const CARDS = [
  ["What sky", (page: Page) => page.getByText("What sky", { exact: true })],
  ["Place", (page: Page) => page.getByRole("heading", { name: "Place" })],
  ["Date and time", (page: Page) => page.getByRole("heading", { name: "Date and time" })],
  ["Preview", (page: Page) => page.getByRole("heading", { name: "Preview" })],
  ["Text", (page: Page) => page.getByRole("heading", { name: "Text", exact: true })],
  ["Planets and Moon", (page: Page) => page.getByRole("heading", { name: "Planets and Moon" })],
  ["Advanced", (page: Page) => page.getByTestId("advanced")],
  ["Download", (page: Page) => page.getByRole("heading", { name: "Download", exact: true })],
] as const;

test("on a phone the cards follow the work: sky, place, time, preview, text, planets, advanced, download", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const tops: number[] = [];
  for (const [, find] of CARDS) tops.push((await find(page).boundingBox())!.y);
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  // The zone and its "Change" button share a line
  await setPoint(page, "-34.6037", "-58.3816");
  await expect(page.getByTestId("zone")).toContainText("America/Argentina/Buenos_Aires");
  const zone = (await page.getByTestId("zone").boundingBox())!;
  const change = (await page.getByRole("button", { name: "Change" }).boundingBox())!;
  expect(change.x).toBeGreaterThan(zone.x + zone.width - 1);
  expect(change.y).toBeLessThan(zone.y + zone.height);
  expect(change.y + change.height).toBeGreaterThan(zone.y);
});

test("on a wide screen the preview and the download sit right of the inputs", async ({ page }) => {
  await open(page);
  const place = (await page.getByRole("heading", { name: "Place" }).boundingBox())!;
  const preview = (await page.getByRole("heading", { name: "Preview" }).boundingBox())!;
  const download = (await page.getByRole("heading", { name: "Download", exact: true }).boundingBox())!;
  expect(preview.x).toBeGreaterThan(place.x + place.width);
  expect(download.x).toBe(preview.x);
  expect(download.y).toBeGreaterThan(preview.y);
});

test("the empty preview says why in its middle, and a sky has a short summary and its counts in a fold", async ({
  page,
}) => {
  await open(page);
  const square = (await page.getByTestId("preview").boundingBox())!;
  const words = (await page
    .getByTestId("preview-placeholder")
    .getByText("Choose a place to see its sky.")
    .boundingBox())!;
  expect(Math.abs(words.y + words.height / 2 - (square.y + square.height / 2))).toBeLessThan(2);
  expect(Math.abs(words.x + words.width / 2 - (square.x + square.width / 2))).toBeLessThan(2);
  await expect(
    page.getByText("The sky as the ceiling shows it, seen from below looking up: so east is on the left."),
  ).toBeVisible();
  await page.getByRole("radio", { name: "Northern sky" }).check({ force: true });
  await expect(page.getByTestId("preview-placeholder")).toBeHidden();
  const counts = page.getByTestId("counts");
  await expect(counts.locator("p").first()).toHaveText(/^\d+ holes · \d+ constellations$/);
  const details = page.getByTestId("counts-details");
  await expect(details.getByText(/stars, \d+ in the constellations/)).toBeHidden();
  await details.locator("summary").click();
  await expect(details.getByText(/stars, \d+ in the constellations/)).toBeVisible();
  await expect(details.getByText(/^Constellations: Orion/)).toBeVisible();
});

test("the summary line names the planets and the Moon, and leaves them out when they are off", async ({ page }) => {
  await open(page);
  // The sydney case: its reference dome has Saturn and the Moon
  await setPoint(page, "-33.8679", "151.2073");
  await page.getByTestId("date").fill("2030-12-30");
  await page.getByRole("switch", { name: "Moon" }).check();
  const line = page.getByTestId("counts").locator("p").first();
  await expect(line).toHaveText(/^\d+ holes · \d+ constellations · Saturn and the Moon$/, { timeout: 20_000 });
  await page.getByRole("switch", { name: "Planets" }).uncheck();
  await expect(line).toHaveText(/^\d+ holes · \d+ constellations · the Moon$/, { timeout: 20_000 });
  await page.getByRole("switch", { name: "Moon" }).uncheck();
  await expect(line).toHaveText(/^\d+ holes · \d+ constellations$/, { timeout: 20_000 });
  // With no constellation highlighted, the line does not count them
  await page.getByText("Advanced").click();
  await page.getByRole("switch", { name: "Highlight the constellations" }).uncheck();
  await expect(line).toHaveText(/^\d+ holes$/, { timeout: 20_000 });
});

test("the privacy note keeps the map sentence in sight, and the footer opens the folded sources", async ({ page }) => {
  await open(page);
  await expect(page.getByText(/^The map is the one exception/)).toBeVisible();
  await expect(page.getByText("No analytics, no fonts and no scripts from other sites.")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Sources", level: 2 })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Stars: HYG database/ })).toBeHidden();
  await page.getByRole("contentinfo").getByRole("button", { name: "Sources" }).click();
  await expect(page.getByRole("link", { name: /^Stars: HYG database/ })).toBeVisible();
  await expect(page.locator("#sources")).toBeFocused();
  await page.getByRole("contentinfo").getByRole("button", { name: "Privacy" }).click();
  await expect(page.getByText("No analytics, no fonts and no scripts from other sites.")).toBeVisible();
});
