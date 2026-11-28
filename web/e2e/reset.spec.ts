// SPDX-License-Identifier: GPL-3.0-or-later

// Reset to defaults: over WiFi against the simulator, where the reset that keeps the WiFi network is real (its network,
// token and login are set by control lines), and over USB against a scripted board behind the fake serial port, since
// the simulator has no serial port the browser can open.

import type { Locator, Page } from "@playwright/test";
import { FakeBoard } from "../test/helpers.ts";
import { installFakeSerial } from "./fake-serial.ts";
import { connectByAddress, expect, test } from "./fixtures.ts";
import { MOCK_URL, MOCK_USB_URL, mockBoard } from "./mock-board.ts";

const SIM_TOKEN = "abcdefghij012345";
const loginSwitch = (page: Page): Locator => page.getByRole("switch", { name: /Ask for a token to log in/ });
const favorite = (page: Page, name: string): Locator =>
  page
    .getByRole("region", { name: "Favorites", exact: true })
    .getByRole("button", { name: new RegExp(`^${name}(,|$)`) });
const forgetBox = (page: Page): Locator =>
  page.getByRole("alertdialog").getByRole("checkbox", { name: "Also forget the WiFi network" });

async function logIn(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { name: "Log in to your Zenit" })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Token").fill(SIM_TOKEN);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Connection: WiFi/ })).toBeVisible();
}

async function turnLoginOn(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Device" }).click();
  await loginSwitch(page).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Turn on" }).click();
  await logIn(page);
}

/** A scripted board on WiFi, with favorites, whose reset can keep the WiFi network when `keeps` is set. */
function scriptedBoard(keeps: boolean): FakeBoard {
  const board = new FakeBoard().withNetwork().withFavorites();
  if (keeps) board.info["features"] = ["reset_keep_wifi"];
  return board;
}

async function connectUsb(page: Page, board: FakeBoard) {
  const mock = await mockBoard(page, board);
  await installFakeSerial(page, MOCK_USB_URL);
  await page.goto("/");
  await page.getByRole("button", { name: "Connect with USB" }).click();
  await expect(page.getByTestId("connection")).toContainText("USB");
  await page.getByRole("link", { name: "Device" }).click();
  return mock;
}

const resetRequests = (board: FakeBoard) => board.requests.filter((request) => request["cmd"] === "settings_reset");

test("resets over WiFi keeping the network and the token, and the connection stays", async ({
  page,
  controlledSimulator,
}) => {
  await controlledSimulator.control(`!token ${SIM_TOKEN}`);
  await controlledSimulator.control("!store-wifi ssid=HomeNet password=correct-horse");
  await connectByAddress(page, controlledSimulator.url);
  // Changes to undo: a favorite to turn on with, an effect, and the login
  await favorite(page, "Christmas").waitFor();
  await page.getByRole("radio", { name: "Twinkle", exact: true }).check({ force: true });
  await expect(page.getByTestId("live-effect")).toHaveText("Twinkle");
  await turnLoginOn(page);
  await page.getByRole("link", { name: "Device" }).click();
  await expect(loginSwitch(page)).toBeChecked();

  await page.getByRole("button", { name: "Reset to defaults" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("your favorites are replaced by the two ready-made ones");
  await expect(dialog).toContainText("Zenit stays on your WiFi network and keeps its token.");
  await expect(dialog).toContainText("The token login turns off too");
  await expect(dialog).toContainText("To also make Zenit forget its WiFi network, connect with the USB cable.");
  await expect(forgetBox(page)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Reset", exact: true }).click();

  // The page keeps its connection and shows the board as it is now
  await expect(loginSwitch(page)).not.toBeChecked();
  await expect(page.getByRole("button", { name: /^Connection: WiFi/ })).toBeVisible();
  await expect(page.getByText(/HomeNet/).first()).toBeVisible();
  await page.getByRole("link", { name: "Light" }).click();
  await expect(page.getByRole("radio", { name: "Steady" })).toBeChecked();
  await expect(favorite(page, "Christmas")).not.toHaveAccessibleName(/turns on with this/);
  await expect(favorite(page, "Starry night")).toBeVisible();

  // The token is the same: turning the login on again, the page logs in by itself with the token it kept, so the
  // login screen never shows (with a new token it would)
  await page.getByRole("link", { name: "Device" }).click();
  await loginSwitch(page).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Turn on" }).click();
  await expect(loginSwitch(page)).toBeChecked({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: /^Connection: WiFi/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Log in to your Zenit" })).toHaveCount(0);
});

test("over USB the reset keeps the WiFi network unless the box is ticked, and warns when it is", async ({ page }) => {
  const board = scriptedBoard(true);
  const mock = await connectUsb(page, board);
  const dialog = page.getByRole("alertdialog");

  await page.getByRole("button", { name: "Reset to defaults" }).click();
  await expect(forgetBox(page)).not.toBeChecked();
  await expect(dialog).toContainText("Zenit stays on your WiFi network and keeps its token.");
  await expect(dialog).not.toContainText("Zenit leaves your WiFi network");
  await dialog.getByRole("button", { name: "Reset", exact: true }).click();
  await expect.poll(() => resetRequests(board).length).toBe(1);
  expect(resetRequests(board)[0]).toMatchObject({ keep_wifi: true });
  expect(board.wifi?.["ssid"]).not.toBeNull();

  await page.getByRole("button", { name: "Reset to defaults" }).click();
  await forgetBox(page).check();
  await expect(dialog).toContainText("Zenit leaves your WiFi network: set it up again with the USB cable.");
  await expect(dialog).toContainText("The token changes too");
  await expect(dialog).not.toContainText("Zenit stays on your WiFi network");
  await dialog.getByRole("button", { name: "Reset", exact: true }).click();
  await expect.poll(() => resetRequests(board).length).toBe(2);
  expect(Object.keys(resetRequests(board)[1]!).sort()).toEqual(["cmd", "seq"]);
  expect(board.wifi?.["ssid"]).toBeNull();
  expect(mock.commands()).toContain("favorites");

  // The box starts unticked each time the dialog opens
  await page.getByRole("button", { name: "Reset to defaults" }).click();
  await expect(forgetBox(page)).not.toBeChecked();
});

test("a board from before the reset that keeps the WiFi gets today's reset", async ({ page }) => {
  const board = scriptedBoard(false);
  await connectUsb(page, board);
  await page.getByRole("button", { name: "Reset to defaults" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Zenit also forgets its WiFi network and makes a new token.");
  await expect(forgetBox(page)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Reset", exact: true }).click();
  await expect.poll(() => resetRequests(board).length).toBe(1);
  expect(Object.keys(resetRequests(board)[0]!).sort()).toEqual(["cmd", "seq"]);
});

test("over WiFi a board from before it says the reset needs the USB cable", async ({ page }) => {
  await mockBoard(page, scriptedBoard(false));
  await connectByAddress(page, MOCK_URL);
  await page.getByRole("link", { name: "Device" }).click();
  await expect(page.getByText("Resetting needs a USB cable. Connect with USB to do it.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset to defaults" })).toHaveCount(0);
});
