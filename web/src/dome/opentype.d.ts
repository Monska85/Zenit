// SPDX-License-Identifier: GPL-3.0-or-later

// opentype.js ships no types: the one call the dome generator makes. The font it returns is used through OutlineFont
// (geometry/text.ts), which names only the members the generator reads.
declare module "opentype.js" {
  export function parse(buffer: ArrayBuffer): unknown;
}
