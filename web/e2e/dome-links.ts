// SPDX-License-Identifier: GPL-3.0-or-later

import type { Page } from "@playwright/test";
import { siteUrl } from "../scripts/site.ts";
import { expect } from "./fixtures.ts";

// The address the build put in the app: the same environment gives the same site
export const DOME = `${siteUrl(process.env)}dome/`;

/** Checks the footer's star dome link and the one in the Privacy sentence, without following them. */
export async function expectDomeLinks(page: Page) {
  const footer = page.getByRole("contentinfo").getByRole("link", { name: "Make your star dome" });
  await expect(footer).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  const sentence = page.getByRole("link", { name: "star dome generator", exact: true });
  await expect(sentence).toBeVisible();
  for (const link of [footer, sentence]) {
    await expect(link).toHaveAttribute("href", DOME);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
}
