// SPDX-License-Identifier: GPL-3.0-or-later

// Typed keys: a key or a namespace the English catalogs do not have is a TypeScript error. The web app's catalogs and
// the star dome generator's (typed by the generator, ../dome/ui/catalog.ts) share one instance type; at run time each
// page loads only its own.

import "i18next";
import type { DomeCatalogs } from "../dome/ui/catalog";
import type { en } from "./resources";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: typeof en & DomeCatalogs;
  }
}
