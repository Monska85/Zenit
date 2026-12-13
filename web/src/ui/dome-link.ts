// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * The star dome generator on the project's site (docs/web/web-app-v1.md#star-dome-link): an absolute address, so the
 * app a board serves, which has no generator, opens the site's page. Opened in a new tab, so the board connection stays.
 */
export const DOME_LINK = {
  href: `${__SITE_URL__}dome/`,
  target: "_blank",
  rel: "noopener noreferrer",
} as const;
