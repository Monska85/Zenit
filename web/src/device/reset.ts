// SPDX-License-Identifier: GPL-3.0-or-later

// Reset to defaults (docs/web/web-app-v1.md#device): what the Maintenance card offers, by board and connection.

import type { Kind } from "../board/session";
import { resetKeepsWifi, type BoardInfo } from "../protocol/types";

/**
 * - `choose`: a board whose reset can keep the WiFi network, over USB: it keeps it unless the box asks to forget it.
 * - `keep`: the same board over WiFi: the reset keeps the network, and forgetting it needs the cable.
 * - `forget`: a board from before `keep_wifi`, over USB: the reset forgets the network and makes a new token.
 * - `needs-usb`: that board over WiFi: no reset, a sentence says it needs the cable.
 */
export type ResetMode = "choose" | "keep" | "forget" | "needs-usb";

export function resetMode(info: BoardInfo, kind: Kind): ResetMode {
  if (resetKeepsWifi(info)) return kind === "usb" ? "choose" : "keep";
  return kind === "usb" ? "forget" : "needs-usb";
}

/** Whether the reset asks the board to keep the WiFi network, given the box "Also forget the WiFi network". */
export const keepsWifi = (mode: ResetMode, forgetTicked: boolean): boolean =>
  mode === "keep" || (mode === "choose" && !forgetTicked);
