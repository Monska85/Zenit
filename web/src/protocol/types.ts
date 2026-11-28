// SPDX-License-Identifier: GPL-3.0-or-later

// The replies of the commands as the app uses them, after the schema has accepted them.

import { JsonFloat, type JsonObject, type JsonValue } from "./strict-json";

export interface BoardInfo {
  protocol: number;
  firmware: string;
  board: string;
  boot_id: number;
  colors: string[];
  effects: string[];
  /** The settings each effect reads, in the order the app shows them; missing on a board from before it. */
  effect_settings?: Record<string, string[]>;
  color_sets: string[];
  /** The patterns of `guided_breathing`; missing on a board from before that effect. */
  breath_patterns?: string[];
  power_limit_mw: number;
  memory: { free: number; largest: number };
  nvs: { used: number; free: number };
  limits: BoardLimits;
  /** Additions to protocol 1 the board lists, open words; missing on a board from before them. */
  features?: string[];
}

/** Whether `settings_reset` takes `keep_wifi` on this board: a reset that keeps the WiFi network and the token. */
export const resetKeepsWifi = (info: BoardInfo): boolean => info.features?.includes("reset_keep_wifi") ?? false;

/** What the board accepts; `favorites` and `favorite_name` come together and are missing on a board from before them. */
export interface BoardLimits {
  line: number;
  favorites?: number;
  favorite_name?: number;
}

/** A saved look: the effect, the brightness and the settings that effect reads (the others are missing). */
export interface Favorite {
  id: number;
  name: string;
  effect: string;
  brightness: number;
  color?: string;
  colors?: string[];
  color_set?: string;
  hold_seconds?: number;
  period_seconds?: number;
  floor?: number;
  twinkle_strength?: number;
  breath_pattern?: string;
}

/** The reply of every favorites command that lists them: the favorites in the board's order, and the one Zenit turns on with. */
export interface FavoriteList {
  favorites: Favorite[];
  start: number | null;
}

/** The light settings of `settings_get`, with the names of the protocol. */
export interface Settings extends BoardSettings {
  brightness: number;
  effect: string;
  color: string;
  colors: string[];
  color_set: string;
  hold_seconds: number;
  period_seconds: number;
  /** Missing on a board from before `guided_breathing`. */
  breath_pattern?: string;
  floor: number;
  twinkle_strength: number;
  timer_minutes: number;
}

/** The board settings, from the WiFi and updates milestone: all optional, a firmware from before it has none. */
export interface BoardSettings {
  wifi_power?: string;
  update_mode?: string;
  update_firmware?: boolean;
  update_web?: boolean;
  check_hours?: number;
  install_start?: number;
  install_end?: number;
  timezone?: string;
  time_sync_hours?: number;
  ntp_server?: string;
  network_login?: boolean;
  /** Only in `settings_get` over USB. */
  token?: string;
}

export interface LightStatus {
  on: boolean;
  effect: string;
  color: string | null;
  lightness: number;
  power_scale: number;
  timer: { minutes: number; remaining: number } | null;
}

export interface WifiStatus {
  state: string;
  ssid: string | null;
  rssi: number | null;
  ip: string | null;
  hostname: string;
}

export interface TimeStatus {
  synced: boolean;
  epoch: number | null;
  local_minute: number | null;
}

export interface UpdateStatus {
  mode: string;
  state: string;
  available: string | null;
  last_check: number | null;
  last_result: string;
  progress: number | null;
  trial: boolean;
  skipped: string | null;
  rolled_back: string | null;
  /** What `state` and `progress` refer to while not idle; a firmware from before the web app partition has none. */
  target?: "firmware" | "web" | null;
  /** The web app in the board's own partition; a firmware from before it has none. */
  web?: WebAppStatus;
}

export interface WebAppStatus {
  state: string;
  version: string | null;
  available: string | null;
  last_result: string;
  retry_in: number | null;
}

/** What `status` reports: the light, and from the WiFi and updates milestone the rest (null from an older board). */
export interface BoardStatus {
  light: LightStatus;
  wifi: WifiStatus | null;
  time: TimeStatus | null;
  update: UpdateStatus | null;
}

/** A parsed value as plain JavaScript: floats are numbers. */
export const plain = (value: JsonValue): unknown => {
  if (value instanceof JsonFloat) return value.value;
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]));
  }
  return value;
};

/** The object of a reply as plain JavaScript values (floats as numbers), once the schema has checked its types. */
export const toInfo = (reply: JsonObject): BoardInfo => plain(reply) as BoardInfo;
export const toSettings = (reply: JsonObject): Settings => plain(reply["settings"] as JsonValue) as Settings;
export const toFavorites = (reply: JsonObject): FavoriteList => {
  const value = plain(reply) as FavoriteList;
  return { favorites: value.favorites, start: value.start };
};
export const toLight = (reply: JsonObject): LightStatus => plain(reply["light"] as JsonValue) as LightStatus;
export const toStatus = (reply: JsonObject): BoardStatus => {
  const value = plain(reply) as Partial<BoardStatus>;
  return {
    light: value.light as LightStatus,
    wifi: value.wifi ?? null,
    time: value.time ?? null,
    update: value.update ?? null,
  };
};
/** The `update` object of `update_check` and `update_install`. */
export const toUpdate = (reply: JsonObject): UpdateStatus => plain(reply["update"] as JsonValue) as UpdateStatus;
