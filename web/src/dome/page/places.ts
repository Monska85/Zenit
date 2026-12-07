// SPDX-License-Identifier: GPL-3.0-or-later

// The place's data, loaded on demand: the city file when the search is first focused, the time zone lookup of a point
// when a point is first chosen by its coordinates (docs/web/dome-generator-v1.md#city-file).

import citiesUrl from "../data/cities.json?url";
import { indexCities, readCities, type CityFile, type CityIndex } from "./cities";

let cities: Promise<CityIndex> | null = null;

export function loadCities(): Promise<CityIndex> {
  cities ??= fetch(citiesUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`cities: ${r.status}`);
      return r.json() as Promise<CityFile>;
    })
    .then((data) => indexCities(readCities(data)));
  cities.catch(() => (cities = null));
  return cities;
}

/** The IANA zone of a point, offline. */
export async function zoneAt(latitude: number, longitude: number): Promise<string> {
  const { default: lookup } = await import("@photostructure/tz-lookup");
  return lookup(latitude, longitude);
}
