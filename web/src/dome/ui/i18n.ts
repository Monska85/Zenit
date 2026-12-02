// SPDX-License-Identifier: GPL-3.0-or-later

// The generator's text: English bundled with its page; another language's `common.json` and `dome.json` loaded when
// it is chosen, `dome.json` as a chunk of its own (`dome-locale-<language>`, web/vite.config.ts) that only this page
// reaches.

import { startI18n } from "../../i18n/core";
import { domeEnglish } from "./catalog";

startI18n(
  domeEnglish,
  import.meta.glob<{ default: Record<string, unknown> }>([
    "../../locales/*/common.json",
    "../../locales/*/dome.json",
    "!../../locales/en/*.json",
  ]),
);

export * from "../../i18n/core";
