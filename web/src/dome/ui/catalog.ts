// SPDX-License-Identifier: GPL-3.0-or-later

// The star dome generator's English catalogs: the app's `common` namespace, which its header uses, and its own `dome`
// namespace (docs/web/dome-generator-v1.md#languages-and-wording). `dome` never reaches the web app.

import common from "../../locales/en/common.json";
import dome from "../../locales/en/dome.json";

export const domeEnglish = { common, dome };

/** The generator's own namespace, for the typed keys of ../../i18n/i18next.d.ts. */
export interface DomeCatalogs {
  dome: typeof dome;
}
