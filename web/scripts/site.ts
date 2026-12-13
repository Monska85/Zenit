// SPDX-License-Identifier: GPL-3.0-or-later

// The address of the project's site the web app links to (docs/web/web-app-v1.md#star-dome-link): ZENIT_SITE_URL, the
// variable the firmware build reads (tools/site_url.py), or the project's own site, so the app a board serves links to
// the site that board updates from.

/** The project's site: the address of a build with no ZENIT_SITE_URL. */
export const DEFAULT_SITE_URL = "https://monska85.github.io/Zenit/";

/**
 * `_ADDRESS` of tools/site_url.py with the release scheme only: a test reads that file, so a value builds both the
 * firmware and the web app or neither. The board's length limit is the firmware's alone.
 */
export const ADDRESS = "(https)://([A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)(:[0-9]{1,5})?(/[A-Za-z0-9._~/-]*)?/";

const ADDRESS_RE = new RegExp(`^${ADDRESS}$`);

/** `value` when a release firmware build takes it as its site address (tools/site_url.py); else an Error. */
export function checkSiteUrl(value: string): string {
  const match = ADDRESS_RE.exec(value);
  const port = match?.[4];
  if (match === null || (port !== undefined && !(Number(port.slice(1)) > 0 && Number(port.slice(1)) < 65536))) {
    throw new Error(`ZENIT_SITE_URL ${JSON.stringify(value)} is not an address of the form https://host[:port]/path/`);
  }
  if (value.includes("..")) throw new Error(`ZENIT_SITE_URL ${JSON.stringify(value)} holds '..'`);
  return value;
}

/** The site address of a build with this environment. */
export function siteUrl(env: Record<string, string | undefined>): string {
  const value = env["ZENIT_SITE_URL"];
  return value === undefined || value === "" ? DEFAULT_SITE_URL : checkSiteUrl(value);
}
