// SPDX-License-Identifier: GPL-3.0-or-later

// The generator's performance on a phone (docs/web/dome-generator-v1.md#performance): Chromium with the CPU slowed 4
// times and a phone viewport. Chromium cannot slow a worker (the DevTools protocol has no CPU throttling for worker
// targets), so the build's time is the measured time plus three more times the worker's own time, as if the worker
// ran 4 times slower too. Prints every number; fails only beyond twice the
// targets, so a slow shared CI machine does not fail it by chance. The full city file is used, not the fixture.

import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SLOWDOWN = 4;
const SEARCH_TARGET_MS = 50;
const BUILD_TARGET_S = 10;
const MARGIN = 2;
// GitHub's runner is several times slower than a computer, and the end-to-end suite runs beside this test: there the
// build fails only beyond the time measured on it (41.8 s on 2026-12-03), with room for its variance. Pending the
// owner's decision (docs/web/dome-generator-v1.md#performance).
const CI_BUILD_LIMIT_S = 60;
const HEAVIEST = join(import.meta.dirname, "..", "test", "fixtures", "dome", "reykjavik", "case.json");

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

/** Slows the CPU of the page, and samples the JavaScript heap of every worker it starts. */
async function slowDown(page: Page): Promise<{ client: CDPSession; workerHeap: () => Promise<number> }> {
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setCPUThrottlingRate", { rate: SLOWDOWN });
  const workers: string[] = [];
  const pending = new Map<number, (result: unknown) => void>();
  let id = 1000;
  const toWorker = (sessionId: string, method: string, params: object = {}): Promise<unknown> =>
    new Promise((resolve) => {
      const n = ++id;
      pending.set(n, resolve);
      void client.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id: n, method, params }) });
    });
  client.on("Target.receivedMessageFromTarget", (event) => {
    const message = JSON.parse(event.message) as { id?: number; result?: unknown; error?: unknown };
    if (message.id !== undefined) pending.get(message.id)?.(message.error === undefined ? message.result : null);
  });
  client.on("Target.attachedToTarget", (event) => {
    if (event.targetInfo.type !== "worker") return;
    workers.push(event.sessionId);
    void toWorker(event.sessionId, "Runtime.runIfWaitingForDebugger");
  });
  await client.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: false });
  const workerHeap = async (): Promise<number> => {
    let used = 0;
    for (const sessionId of workers) {
      const r = (await toWorker(sessionId, "Runtime.getHeapUsage")) as { usedSize?: number } | undefined;
      used = Math.max(used, r?.usedSize ?? 0);
    }
    return used;
  };
  return { client, workerHeap };
}

const pageHeap = (page: Page): Promise<number> =>
  page.evaluate(() => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0);

const median = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
};

test("a search keystroke and the heaviest dome on a phone", async ({ page }) => {
  test.setTimeout(300_000);
  const { workerHeap } = await slowDown(page);
  await page.goto("/dome/");

  // The search: the full city file, loaded and indexed on the first focus
  const search = page.getByTestId("city-search");
  await search.click();
  await search.fill("r");
  await expect(page.getByRole("listbox", { name: "Suggestions" }).getByRole("option").first()).toBeVisible({
    timeout: 60_000,
  });
  const queries = [
    "s",
    "sa",
    "san",
    "sant",
    "santa",
    "b",
    "be",
    "ber",
    "berl",
    "berli",
    "m",
    "mi",
    "mil",
    "mila",
    "milan",
    "o",
    "os",
    "osl",
    "oslo",
    "z",
  ];
  const times = await page.evaluate(async (list) => {
    const input = document.querySelector<HTMLInputElement>('[data-testid="city-search"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const out: number[] = [];
    for (const q of list) {
      const listbox = document.getElementById(input.getAttribute("aria-controls")!)!;
      const before = listbox.textContent;
      const t0 = performance.now();
      setter.call(input, q);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      // React renders a typed character at once, inside the event; the next task comes after that render
      await new Promise<void>((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve();
        channel.port2.postMessage(null);
      });
      if (listbox.textContent === before && q.length === 1) throw new Error(`the list did not change for ${q}`);
      out.push(performance.now() - t0);
      await new Promise((r) => setTimeout(r, 50));
    }
    return out;
  }, queries);
  const searchMedian = median(times);
  const searchMax = Math.max(...times);

  // The heaviest CI case: reykjavik, the true sky at magnitude 5.5
  const c = JSON.parse(readFileSync(HEAVIEST, "utf8")) as { latitude: number; longitude: number; local_time: string };
  await page.getByTestId("latitude").fill(c.latitude.toFixed(4));
  await page.getByTestId("longitude").fill(c.longitude.toFixed(4));
  await page.getByTestId("longitude").press("Enter");
  await page.getByTestId("date").fill(c.local_time.slice(0, 10));
  await page.getByText("Advanced").click();
  await page.getByRole("switch", { name: "Highlight the constellations" }).uncheck();
  await expect(page.getByTestId("counts")).toContainText("690 holes", { timeout: 60_000 });
  let peakPage = await pageHeap(page);
  let peakWorker = 0;
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      peakPage = Math.max(peakPage, await pageHeap(page).catch(() => 0));
      peakWorker = Math.max(peakWorker, await workerHeap().catch(() => 0));
      await new Promise((r) => setTimeout(r, 100));
    }
  })();
  const started = Date.now();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: BUILD_TARGET_S * MARGIN * 3 * 1000 }),
    page.getByTestId("download").click(),
  ]);
  const measured = (Date.now() - started) / 1000;
  const status = page.getByTestId("build-status");
  await expect(status).toHaveAttribute("data-worker-ms", /^\d+$/);
  const workerSeconds = Number(await status.getAttribute("data-worker-ms")) / 1000;
  const buildSeconds = measured + (SLOWDOWN - 1) * workerSeconds;
  sampling = false;
  await sampler;
  expect(download.suggestedFilename()).toBe(`zenit-dome-${c.local_time.slice(0, 10)}.stl`);

  const report = [
    `CPU slowed ${SLOWDOWN} times, viewport 390 x 844`,
    `search keystroke: median ${searchMedian.toFixed(1)} ms, largest ${searchMax.toFixed(1)} ms (target ${SEARCH_TARGET_MS} ms)`,
    `one dome (reykjavik, 690 holes): ${buildSeconds.toFixed(1)} s (target ${BUILD_TARGET_S} s): ${measured.toFixed(1)} s measured, of which the worker's own ${workerSeconds.toFixed(1)} s counted ${SLOWDOWN} times`,
    `peak JavaScript heap: page ${(peakPage / 1e6).toFixed(1)} MB, worker ${(peakWorker / 1e6).toFixed(1)} MB`,
  ];
  console.log(report.join("\n"));
  for (const line of report) test.info().annotations.push({ type: "performance", description: line });
  expect(searchMedian, "search keystroke median, ms").toBeLessThan(SEARCH_TARGET_MS * MARGIN);
  expect(buildSeconds, "one dome, s").toBeLessThan(process.env["CI"] ? CI_BUILD_LIMIT_S : BUILD_TARGET_S * MARGIN);
});
