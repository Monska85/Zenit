// SPDX-License-Identifier: GPL-3.0-or-later

// The web app's text (docs/adr/0007-translations.md). English is the source language, bundled with the app; another
// language is a folder of ../locales/ with the same files, loaded as its own chunk only when it is chosen. The star
// dome generator's catalog (dome.json) is not the app's: it is left out here and loaded by the generator's own page.
//
// One instance for the whole page. A sentence kept in state is kept as a Message, its key and values, and translated
// where it is shown, so a language change reaches it too.

import { startI18n } from "./core";
import { en } from "./resources";

startI18n(
  en,
  // The other languages' files, each loaded only when its language is chosen
  import.meta.glob<{ default: Record<string, unknown> }>([
    "../locales/*/*.json",
    "!../locales/en/*.json",
    "!../locales/*/dome.json",
  ]),
);

export * from "./core";
