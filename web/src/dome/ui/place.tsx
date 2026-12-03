// SPDX-License-Identifier: GPL-3.0-or-later

import { EyeOff, MapPin } from "lucide-react";
import { lazy, Suspense, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/components/button";
import { SelectField } from "../../ui/components/select";
import { cityLabel, searchCities, type City, type CityIndex } from "../page/cities";
import { offsetLabel } from "../page/local-time";
import { loadCities, zoneAt } from "../page/places";
import { formatNumber } from "./i18n";

const MapView = lazy(() => import("./map-view").then((m) => ({ default: m.MapView })));

export interface Place {
  latitude: number;
  longitude: number;
  /** The IANA zone, or null when the lookup of a point failed: the person then chooses one. */
  zone: string | null;
  /** The city's label when a city was chosen. */
  city: City | null;
  /** True while the zone of a new point is looked up: the place has no zone yet and nothing is built. */
  looking?: boolean;
}

const field = "block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base";

/** A coordinate in the page's language, 4 decimals, no grouping. */
const coordinate = (value: number): string =>
  formatNumber(value, { minimumFractionDigits: 4, maximumFractionDigits: 4, useGrouping: false });

/** A typed coordinate, with the language's decimal separator or a point. */
function parseCoordinate(text: string, limit: number): number | null {
  const t = text.trim().replace(",", ".").replace("−", "-");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const v = Number(t);
  return Math.abs(v) <= limit ? Math.round(v * 10_000) / 10_000 : null;
}

const allZones = (): string[] => {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
};

/** The search with suggestions from the city list, the map on demand, the coordinates and the time zone. */
export function PlaceField({
  place,
  offset,
  onPlace,
}: {
  place: Place | null;
  /** The zone's offset at the chosen date and time, minutes east of UTC, or null. */
  offset: number | null;
  onPlace: (place: Place) => void;
}) {
  const { t, i18n } = useTranslation("dome");
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<CityIndex | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [showMap, setShowMap] = useState(false);
  // After "Hide the map" the focus goes back to "Show on a map", which takes the hidden map's place
  const mapClosed = useRef(false);
  const [changeZone, setChangeZone] = useState(false);
  // What the person is typing in the coordinate fields, for the place it was typed over; another place shows its own
  const [draft, setDraft] = useState<{ lat: string; lon: string; error: boolean; over: Place | null } | null>(null);
  const listId = useId();
  const searchId = useId();
  const latId = useId();
  const lonId = useId();
  const zones = useMemo(() => allZones(), []);
  const lookups = useRef(0);

  const results = useMemo(() => (index ? searchCities(index, query) : []), [index, query]);

  const typed = draft !== null && draft.over === place ? draft : null;
  const lat = typed?.lat ?? (place ? coordinate(place.latitude) : "");
  const lon = typed?.lon ?? (place ? coordinate(place.longitude) : "");
  const coordError = typed?.error ?? false;
  const setLat = (value: string): void => setDraft({ lat: value, lon, error: false, over: place });
  const setLon = (value: string): void => setDraft({ lat, lon: value, error: false, over: place });

  const pickCity = (city: City): void => {
    // A lookup still running for a point chosen before must not replace the city
    lookups.current++;
    setQuery(cityLabel(city, i18n.language));
    setOpen(false);
    setActive(-1);
    onPlace({ latitude: city.lat, longitude: city.lon, zone: city.zone, city });
  };

  /** A point from the coordinates or the map: the zone comes from the lookup. */
  const pickPoint = (latitude: number, longitude: number): void => {
    const n = ++lookups.current;
    // The new point at once, with no zone yet: the sky and the file of the place before are gone
    onPlace({ latitude, longitude, zone: null, city: null, looking: true });
    void zoneAt(latitude, longitude)
      // No zone rather than a wrong one: the page then asks for it and builds nothing until it has one
      .catch(() => null)
      .then((zone) => {
        if (n === lookups.current) onPlace({ latitude, longitude, zone, city: null });
      });
  };

  const commitCoordinates = (): void => {
    const a = parseCoordinate(lat, 90);
    const b = parseCoordinate(lon, 180);
    if (a === null || b === null) {
      setDraft({ lat, lon, error: lat.trim() !== "" || lon.trim() !== "", over: place });
      return;
    }
    if (place && place.latitude === a && place.longitude === b) {
      setDraft(null);
      return;
    }
    setQuery("");
    pickPoint(a, b);
  };

  const focusSearch = (): void => {
    if (index || loadFailed) return;
    loadCities().then(setIndex, () => setLoadFailed(true));
  };

  const expanded = open && results.length > 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <label htmlFor={searchId} className="mb-1 block text-base font-medium">
          {t("place.search")}
        </label>
        <input
          id={searchId}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
          value={query}
          placeholder={t("place.placeholder")}
          onFocus={focusSearch}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && results.length > 0) {
              event.preventDefault();
              setOpen(true);
              setActive((a) => (a + 1) % results.length);
            } else if (event.key === "ArrowUp" && results.length > 0) {
              event.preventDefault();
              setActive((a) => (a <= 0 ? results.length - 1 : a - 1));
            } else if (event.key === "Enter" && expanded) {
              event.preventDefault();
              const city = results[active < 0 ? 0 : active];
              if (city) pickCity(city);
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
          // A click on a suggestion keeps the focus here (its mousedown is prevented), so a blur means the person left
          onBlur={() => setOpen(false)}
          className={field}
          data-testid="city-search"
        />
        <ul
          id={listId}
          role="listbox"
          aria-label={t("place.suggestions")}
          hidden={!expanded}
          className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border border-border bg-card shadow-xl"
        >
          {results.map((city, i) => (
            <li
              key={city.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pickCity(city)}
              className={`flex min-h-11 cursor-pointer items-center px-3 text-base ${i === active ? "bg-accent text-accent-foreground" : "hover:bg-muted"}`}
            >
              {cityLabel(city, i18n.language)}
            </li>
          ))}
        </ul>
        {loadFailed && <p className="mt-1 text-sm text-danger">{t("place.loadFailed")}</p>}
      </div>

      <div>
        {!showMap ? (
          <>
            <Button
              variant="outline"
              onClick={() => setShowMap(true)}
              data-testid="show-map"
              ref={(element) => {
                if (element && mapClosed.current) {
                  mapClosed.current = false;
                  element.focus();
                }
              }}
            >
              <MapPin aria-hidden className="size-5" />
              {t("place.showMap")}
            </Button>
            <p className="mt-1 text-sm text-muted-foreground">{t("place.mapNote")}</p>
          </>
        ) : (
          <>
            <Suspense fallback={<p className="text-sm text-muted-foreground">{t("place.mapLoading")}</p>}>
              <MapView
                point={place ? [place.latitude, place.longitude] : null}
                onPick={(a, b) => {
                  setQuery("");
                  pickPoint(Math.round(a * 10_000) / 10_000, Math.round(b * 10_000) / 10_000);
                }}
              />
            </Suspense>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
              <p className="min-w-0 flex-1 text-sm text-muted-foreground" data-testid="map-hint">
                {t(place ? "place.mapHint" : "place.mapHintEmpty")}
              </p>
              <Button
                variant="ghost"
                onClick={() => {
                  mapClosed.current = true;
                  setShowMap(false);
                }}
                data-testid="hide-map"
              >
                <EyeOff aria-hidden className="size-5" />
                {t("place.hideMap")}
              </Button>
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={latId} className="mb-1 block text-base font-medium">
            {t("place.latitude")}
          </label>
          <input
            id={latId}
            type="text"
            inputMode="decimal"
            value={lat}
            onChange={(event) => setLat(event.target.value)}
            onBlur={commitCoordinates}
            onKeyDown={(event) => event.key === "Enter" && commitCoordinates()}
            className={field}
            data-testid="latitude"
          />
        </div>
        <div>
          <label htmlFor={lonId} className="mb-1 block text-base font-medium">
            {t("place.longitude")}
          </label>
          <input
            id={lonId}
            type="text"
            inputMode="decimal"
            value={lon}
            onChange={(event) => setLon(event.target.value)}
            onBlur={commitCoordinates}
            onKeyDown={(event) => event.key === "Enter" && commitCoordinates()}
            className={field}
            data-testid="longitude"
          />
        </div>
      </div>
      {coordError && (
        <p role="alert" className="text-sm text-danger">
          {t("place.badCoordinates")}
        </p>
      )}

      {place && (
        <div className="text-base">
          {place.looking ? (
            <p role="status" className="text-muted-foreground" data-testid="zone-looking">
              {t("place.zoneLooking")}
            </p>
          ) : place.zone === null ? (
            <p role="alert" className="font-medium text-danger" data-testid="zone-failed">
              {t("place.zoneFailed")}
            </p>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 break-words" data-testid="zone">
                {t("place.zone", {
                  zone: offset === null ? place.zone : `${place.zone}, ${offsetLabel(offset)}`,
                })}
              </p>
              <Button
                variant="outline"
                className="shrink-0"
                aria-expanded={changeZone}
                onClick={() => setChangeZone((v) => !v)}
              >
                {t("place.changeZone")}
              </Button>
            </div>
          )}
          {(changeZone || (place.zone === null && !place.looking)) && (
            <SelectField
              label={t("place.zoneLabel")}
              value={place.zone ?? ""}
              options={(place.zone === null
                ? ["", ...zones]
                : zones.includes(place.zone)
                  ? zones
                  : [place.zone, ...zones]
              ).map((z) => ({
                value: z,
                label: z,
              }))}
              onChange={(zone) => {
                if (zone === "") return;
                // A zone chosen by hand wins over a lookup still running
                lookups.current++;
                onPlace({ ...place, zone, looking: false });
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
