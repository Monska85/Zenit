// SPDX-License-Identifier: GPL-3.0-or-later

// The city search (docs/web/dome-generator-v1.md#city-file): a query matches the start of any word of a name or an
// alternate name, with case and accents ignored; results are ranked by population, the first 8 offered.

export interface City {
  id: number;
  name: string;
  region: string | null;
  country: string;
  lat: number;
  lon: number;
  zone: string;
  population: number;
  names: string[];
}

export const SUGGESTIONS = 8;

/** cities.json as the tool writes it (tools/dome_cities.py): columns, the places sorted by country, region and id, the
 * ids and coordinates (1/10,000 degree) as differences from the place before. */
export interface CityFile {
  format: number;
  regions: [string, string][];
  runs: number[];
  zones: string[];
  id: number[];
  name: string[];
  names: string[][];
  lat: number[];
  lon: number[];
  zone: number[];
  population: number[];
}

/** The places of cities.json. */
export function readCities(data: CityFile): City[] {
  if (data.format !== 1) throw new Error("cities.json has another format");
  const cities: City[] = [];
  let id = 0;
  let lat = 0;
  let lon = 0;
  data.regions.forEach(([country, region], r) => {
    for (let k = 0; k < (data.runs[r] ?? 0); k++) {
      const i = cities.length;
      id += data.id[i] as number;
      lat += data.lat[i] as number;
      lon += data.lon[i] as number;
      cities.push({
        id,
        name: data.name[i] as string,
        region: region === "" ? null : region,
        country,
        lat: lat / 10_000,
        lon: lon / 10_000,
        zone: data.zones[data.zone[i] as number] as string,
        population: data.population[i] as number,
        names: data.names[i] as string[],
      });
    }
  });
  if (cities.length !== data.name.length) throw new Error("cities.json: the region runs do not add up");
  return cities;
}

/** Lower case without accents: "São" gives "sao". */
export const fold = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** The searchable form of each name: the folded name, and where each of its words starts. */
interface Entry {
  city: City;
  names: { text: string; starts: number[] }[];
}

export interface CityIndex {
  entries: Entry[];
}

const wordStarts = (text: string): number[] => {
  const starts: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const letter = /[\p{L}\p{N}]/u.test(text[i] as string);
    if (letter && (i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1] as string))) starts.push(i);
  }
  return starts;
};

/** The index of the cities, the most populous first. */
export function indexCities(cities: readonly City[]): CityIndex {
  const sorted = [...cities].sort((a, b) => b.population - a.population || a.id - b.id);
  return {
    entries: sorted.map((city) => ({
      city,
      names: [city.name, ...city.names].map((name) => {
        const text = fold(name);
        return { text, starts: wordStarts(text) };
      }),
    })),
  };
}

/** The most populous cities whose name or alternate name has a word that starts with the query. */
export function searchCities(index: CityIndex, query: string, limit = SUGGESTIONS): City[] {
  const q = fold(query);
  if (q === "") return [];
  const found: City[] = [];
  for (const entry of index.entries) {
    if (entry.names.some((n) => n.starts.some((s) => n.text.startsWith(q, s)))) {
      found.push(entry.city);
      if (found.length === limit) break;
    }
  }
  return found;
}

/** The country's name in the page's language ("Italy", "Italia"), or its code when the browser has no name. */
export function countryName(code: string, language: string): string {
  try {
    return new Intl.DisplayNames([language], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** "Rome, Lazio, Italy". */
export function cityLabel(city: City, language: string): string {
  return [city.name, city.region, countryName(city.country, language)].filter((p) => p).join(", ");
}
