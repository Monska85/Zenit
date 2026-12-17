# Star dome generator, version 1

Status: **accepted**. Why it works this way is recorded in [ADR 0008](../adr/0008-dome-generator.md). The web app it shares the site, the components and the catalogs with is specified in [Web app](web-app-v1.md).

This document specifies the star dome generator: a page of the project's site where anyone picks a place, a date and a time, sees the sky that the dome will project on the ceiling, and downloads the STL of the dome, ready to print. It covers the page, the inputs and their defaults, the sky computation, the hole rules with every parameter, the geometry with every dimension, the engraved text, the STL, the preview, the data files and the tools that make them, the size budget, the languages, privacy and the one outside request, and the tests that prove the generator reproduces the domes made so far.

## Contents

- [Who and where](#who-and-where)
- [The page](#the-page)
- [Inputs, defaults and limits](#inputs-defaults-and-limits)
- [The Moon warning](#the-moon-warning)
- [The sky](#the-sky)
- [Hole rules for a date and a place](#hole-rules-for-a-date-and-a-place)
- [Hole rules of the two hemisphere presets](#hole-rules-of-the-two-hemisphere-presets)
- [Constellation figures](#constellation-figures)
- [Geometry](#geometry)
- [Engraved text](#engraved-text)
- [The STL](#the-stl)
- [Preview](#preview)
- [Data files and tools](#data-files-and-tools)
- [Size budget](#size-budget)
- [Performance](#performance)
- [Languages and wording](#languages-and-wording)
- [Privacy and the one outside request](#privacy-and-the-one-outside-request)
- [Accessibility](#accessibility)
- [Tests and acceptance](#tests-and-acceptance)
- [Local acceptance of the private domes](#local-acceptance-of-the-private-domes)
- [Limits](#limits)

## Who and where

- **Who.** Anyone who has a Zenit, or prints one, and wants the sky of a birth, a wedding or any evening, or one of the two constellation domes. No technical knowledge is needed, and nothing has to be installed.
- **Where.** A second page of the project's GitHub Pages site, at `<site>/dome/` (for this repository `https://monska85.github.io/Zenit/dome/`), linked from the web app's footer and Privacy page by an absolute address, also on the copy of the app a board serves ([Star dome link](web-app-v1.md#star-dome-link)). It is a **separate Vite build** of the web app's project (`web/dome/index.html`, `vite build --mode dome` in `web/vite.config.ts`), run after the app's own build by `npm run build`, so `just web-build` and `make web-build` build both, one after the other, and `just web-dev` serves both pages. The generator's build writes only under `dome/` in `web/dist` (its page, `dome/assets/` and `dome/THIRD_PARTY_NOTICES.txt`), with its own chunks and its own copy of React, the components and the i18n setup; it copies no static file and writes no manifest. The app's build keeps its single entry and its chunks, as before the generator. Both are published together by the release workflow. The generator is **never part of the board's `www` image**: `tools/web_image.py` packs an allow list instead of every file of `web/dist`: `index.html`, the files the app's entry reaches through the build manifest (its closure, less the installer's files as today), every file `index.html` names, every file a packed stylesheet names in a `url()` (the tool reads them, and fails when one is not in `web/dist`), the files of `web/public/`, and the files the app's build writes at the root (`THIRD_PARTY_NOTICES.txt`, `LICENSE.txt`, `LICENSE-EXCEPTION.txt`). Anything else, the generator's page, scripts, worker, WebAssembly, data and Leaflet included, is left out whatever its name. The tool fails when the app's entry is missing from the manifest, when a file of the allow list is missing from `web/dist`, and when a packed path is under `dome/`. A unit case with both builds' output, a stylesheet with a `url()` and a stray file checks that exactly the allow list is packed. `just web-check` and `make web-check` build the image from the real `web/dist`, and fail when a path under `dome/` or a `dome` catalog string is in it (a piece of a `dome.json` text, split at its placeholders, at least 16 characters long and in no other catalog), and when the root notices name a package that only the generator's build bundles. The generator has a stylesheet of its own, so the app's stylesheet does not take the generator's classes.
- **Browsers.** Any current browser with WebAssembly and module workers: Chrome, Edge, Firefox and Safari, on desktop and on a phone. No Web Serial and no board are involved.
- **No server.** Everything runs in the browser: the sky, the holes, the solid and the STL. The site only serves static files. Nothing the person enters leaves the browser, with one exception the person chooses: when they open the map, OpenStreetMap's tile servers see the area shown ([Privacy](#privacy-and-the-one-outside-request)).
- **Screens.** From 360 px wide to desktop, light and dark theme, with the web app's header menu for the theme and the language.

## The page

One column on a phone, in the order below. On a wide screen, two columns: the inputs on the left (what sky, place, date and time, text, planets and Moon, Advanced), and the preview with the download on the right, which stay in sight while the left column scrolls. On a phone each card keeps its place in the page's order, so the order read by a screen reader and the keyboard is the wide screen's (the preview's counts fold comes after Advanced), while the eye sees the preview right after the time.

1. **Header.** "Zenit" and "Star dome", and the menu with the theme and the language choices of the web app ([Views](web-app-v1.md#views)). There is no status pill: the page never talks to a board. Under it, the title, an introduction that says what Zenit is and what the page makes ("Zenit is a 3D-printed lamp that projects the stars on your ceiling. Make its dome here, with the sky of the place and date you choose."), and an outlined button, "Get the other parts on Printables", that opens the [full model](#the-full-model). The button is in sight without scrolling on a phone and on a wide screen; the filled style stays with the page's main action, "Download the STL".
2. **What sky.** A choice of three: "The sky of a date and a place" (the default), "Northern sky" and "Southern sky" (the [presets](#hole-rules-of-the-two-hemisphere-presets)). A preset hides the place, the date and time, the planets, the Moon and the Advanced fold: its rules are fixed so that it stays identical to the published dome.
3. **Place.** A search field with suggestions from the [city list](#city-file) shipped with the page ("Rome, Lazio, Italy"), a button "Show on a map" that loads the map, the latitude and longitude as two number fields, and the time zone. Choosing a city sets the coordinates and the time zone of that city. A click on the map, a drag of the marker or a typed coordinate moves the point and sets the time zone from the coordinates. Under the open map, a hint says "Click the map or drag the marker to move the point." ("Click the map to choose the point." while there is no place yet) and a "Hide the map" button closes it again and gives the focus back to "Show on a map". The time zone is shown by its IANA name and its offset at the chosen date ("Europe/Rome, UTC+01:00"), with a small "Change" button on the same line that opens a list of every zone the browser knows, for the rare point where the lookup is wrong. While the zone of a new point is looked up, the page says "Finding the time zone...", the point is already the place (so no sky or file of the place before remains) and nothing is built; an answer that comes after a city or a zone chosen by hand is ignored. If the lookup fails (its module cannot load), the page says "The time zone of this point could not be found. Choose it below." (`role="alert"`), opens the list of zones, and builds nothing until one is chosen; it never falls back to UTC. If the city list cannot load, a sentence under the search says so and points to the coordinates.
4. **Date and time.** A date field and a "Local time" field side by side on a wide screen, 24-hour clock in the fields' own format, with the place's time zone under the time ("In the place's time zone, Europe/Rome."). The time defaults to 21:00.
5. **Preview.** The ceiling as the dome will light it, redrawn after every change, with a caption saying it is the sky as the ceiling shows it, seen from below looking up, so east is on the left. Under it, one short line: the holes, the number of constellations (left out when "Highlight the constellations" is off, since none is highlighted) and the planets and the Moon by name ("312 holes · 15 constellations · Venus, Mars and the Moon"), then a closed fold, "All the counts", with the stars, the stars in the constellations, the stars left out or above the top, and "Constellations: Orion, Taurus, ...". In place of a sky it says, in the middle of the empty ceiling, the first that applies: that the sky could not be drawn (reload to try again), "Choose a place to see its sky.", that the place needs its time zone, that the date or the time is missing, or "Drawing the sky..." while a sky is computed. While the same sky is computed again (a switch or the slider moved), the last one stays on screen; another place, instant or sky shows nothing of the last one until its own is ready.
6. **Text.** The text engraved on the band, with a format menu for the date. By default it is the date in the [default format](#engraved-text); while the person has not edited it, it follows the date and the format. Once edited, it stays as written, also when the date format or the sky changes, and a button brings the default back: "Use the date", or "Use the sky's name" on a preset. The field shows how much of the 52 mm the text uses and refuses a character the font does not have. If the font cannot load, the field says "The font could not be loaded, so the text cannot be checked and the dome cannot be built." (`role="alert"`) with a "Try again" button.
7. **Planets and Moon.** Two switches: "Planets" on, "Moon" off.
8. **Advanced** (a closed fold, with a chevron that turns when it opens). "Faintest stars", a magnitude slider, and "Highlight the constellations", a switch, on by default.
9. **Download.** "Download the STL" is enabled once there is a sky for the current inputs, the font is loaded and the text is valid; while it is not, a sentence under it says why, the first that applies: "Choose a place first.", that the time zone is being found or must be chosen, that the date and time are missing, that the sky is being drawn or could not be drawn, that the font is loading or could not load, or that the text must change. It builds the solid in a worker, with a progress line ("Building the dome...", "Writing the file...") and the time it took, then saves the file. A second press while it builds does nothing. If the build fails (the WebAssembly cannot load, the solid cannot be built, the file cannot be written, the worker stops), the worker is ended, its memory released, the progress line replaced by "The dome could not be built. Try again; if it fails again, reload the page." (`role="alert"`), and Download is enabled again; a new press starts a new worker. A unit test makes the worker fail (an error reply, a throw, a message it cannot read, a worker that cannot start) and checks the release and the retry; an end-to-end test makes the worker fail and checks the message, the enabled Download and the second press. The page gives the file's size and a sentence that it prints upright, rim down, as the published domes. A last sentence, always shown, says "This is only the dome: the other parts of Zenit are on Printables.", with "other parts of Zenit" as a link to the [full model](#the-full-model).
10. **Privacy and Sources.** A short [privacy note](#privacy-and-the-one-outside-request): two sentences always shown (nothing entered leaves the browser; the map is the one exception) and a fold, "More about privacy", with the rest. Then "Sources", a heading with a closed fold ("Show the sources and their licenses") holding the sources of the data (stars, cities, map, font, planets, magnitudes) and their licenses, the third-party notices and the project's source.
11. **Footer.** Links to the privacy note and the sources (each opens its fold and takes the focus), to the third-party notices and to the project's source.

### The full model

The dome is one part of the lamp. The page links the published model with the other parts, `https://www.printables.com/model/1934220-zenit-light-projector-christmas-and-constellations`, in two places: the button under the introduction and the last sentence of the Download card. Both open it in a new tab (`target="_blank"`, `rel="noopener noreferrer"`), so what the person entered stays. The page loads nothing from Printables and puts nothing in the address: opening the link is a navigation the person chooses, and the content security policy does not change.

### The Printables app tag

The page is published as an app on Printables, which checks every day that the page belongs to the app's owner. The proof is one tag in the `<head>` of `web/dome/index.html`, `<meta name="printables:app" content="https://www.printables.com/app/0739aZ1">`. It must stay in the HTML the site returns, never added by a script, for as long as the app is listed. The tag makes no request and sends nothing to Printables. An end-to-end test reads the HTML as the server returns it and checks the tag.

### Address and storage

There are no URL parameters: the address is always `<site>/dome/`, nothing the person enters goes into the address, and a link cannot carry a configuration. Nothing the person enters is stored: a reload starts again from the defaults. The theme and the language choices are the web app's own, stored under the same keys (`zenit.theme`, `zenit.language`), since both pages share one origin; the page never reads or writes the web app's last board address.

## Inputs, defaults and limits

| Input | Default | Allowed |
| --- | --- | --- |
| What sky | A date and a place | date and place, Northern sky, Southern sky |
| Place | none: the page asks for one before it draws a sky | a city of the list, a point on the map, or coordinates |
| Latitude, longitude | from the place | -90 to 90, -180 to 180, decimal degrees, shown with 4 decimals |
| Time zone | the city's, or the lookup of the coordinates (if the lookup fails, the person chooses it) | any IANA zone the browser knows |
| Date | today in the browser | 1900-01-01 to 2050-12-31 |
| Time | 21:00 local | 00:00 to 23:59, minutes |
| Text | the date in the default format | see [Engraved text](#engraved-text) |
| Planets | on | on, off |
| Moon | off | on, off |
| Highlight the constellations | on | on, off |
| Faintest stars | 5.0 with highlighted constellations, 5.5 without | 3.0 to 6.0 in steps of 0.1 |

- The faintest-stars default follows the highlight switch until the person moves the slider; after that the slider keeps its value.
- **Local time to UTC.** The local date and time and the zone give the instant through the browser's `Intl` time zone data, with the zone's historical offsets and daylight saving time. A local time that does not exist (a spring-forward gap) or exists twice (an autumn fold) is read with the offset in force **before** the transition, as Python's `zoneinfo` does with `fold=0`; the page says which offset it used in that case.
- **Dates.** The range is the range of the JPL DE421 ephemeris, which the reference used, and is enough for any birth or anniversary the page is meant for.

## The Moon warning

When the Moon switch is on and, at the chosen instant, the Moon is not on the dome, the page says so next to the switch and in the preview's counts line, with one of three sentences:

- the Moon is below the horizon (elevation below 0 degrees): "At that time the Moon is below the horizon.";
- the Moon is up but too low (0 to 20 degrees): "At that time the Moon is too low: there are no holes below 20 degrees.";
- the Moon is too high (above 82 degrees): "At that time the Moon is at the top of the dome, where there are no holes."

Pressing "Download the STL" in this state opens a dialog that repeats the sentence and asks "Make the dome without the Moon?", with "Make it without the Moon" and "Change the time". The first builds and downloads the dome with no Moon hole; the second closes the dialog and moves the focus to the time field. The Moon is never moved onto the dome.

## The sky

The reference for every position is the computation that made the existing domes: skyfield 1.55, the JPL DE421 ephemeris, the HYG 4.0 star catalog, proper motion applied, apparent positions (light time, aberration, gravitational deflection, precession and nutation of the date), **no atmospheric refraction**, and the observer on the WGS84 ellipsoid at the place's latitude and longitude and 0 m elevation. The generator computes the same quantities with astronomy-engine and its own code, and must agree with that reference within the [tolerances](#tests-and-acceptance).

### Time

The instant is UTC from the local time ([Inputs](#inputs-defaults-and-limits)), then read on skyfield 1.55's built-in time scale, the scale of the reference domes:

- **TT from UTC.** TT = UTC + 32.184 s + (TAI - UTC), with TAI - UTC from skyfield's leap-second table: 10 s for every instant before 1972-01-01 (skyfield extends the first value backwards; it does not model the UTC of the 1960s or the UT of earlier years), then each leap second up to 37 s from 2017-01-01.
- **UT1 from TT.** UT1 = TT - Delta T, with Delta T interpolated linearly from `web/src/dome/data/delta-t.json`: one value on the first day of every month from 1899-12 to 2051-02 (1,815 values, so that every local time of 2050-12-31 in every zone, up to 2051-01-01 12:00 UTC, is inside it; 35 KB), sampled from skyfield 1.55's complete built-in Delta T (its IERS values and its long-term model before and after them) by `tools/dome_delta_t.py`. The tool checks the table against that function on every day of the range: the largest difference is 0.007 s. astronomy-engine is given this Delta T in place of its own.
- **Why it matters.** Before 1972 skyfield's UT1 and real UT differ by up to 44 s in 1900, because of the first rule. Using the real time scale instead would move a hole by up to 0.37 mm on a dome of 1900. The page reproduces skyfield, so a dome of any date matches what the scripts would have made.
- **Measured** against skyfield 1.55 at 300 random instants and places from 1900 to 2050: stars within 0.1 arcsecond.

### Stars

- **Catalog.** HYG 4.0, every row except the Sun (`id` 0), as written by the [star data tool](#star-file).
- **Position at the date.** As skyfield's `Star(ra_hours, dec_degrees, ra_mas_per_year, dec_mas_per_year)` with the catalog's `ra` (hours), `dec` (degrees), `pmra` and `pmdec` (milliarcseconds per year, a missing value read as 0), parallax 0, radial velocity 0 and the epoch J2000.0: the catalog position moved linearly by the proper motion (`pmra` is the motion along the parallel, already multiplied by the cosine of the declination) for the time since J2000.0.
- **Apparent place.** Annual and diurnal aberration from the observer's barycentric velocity, gravitational deflection by the Sun, then precession and nutation to the true equator of the date and the Earth's rotation to the observer's horizon, as astronomy-engine's rotation from the J2000 equator to the horizon does. Elevation (`alt`) and azimuth (`az`, from north through east, 0 to 360 degrees) without refraction.
- **Name** of a star, used in the hole list and the tests: the catalog's `proper` name when it has one; else `bayer` and `con` joined by a space ("Alp-1 Her"); else "HIP " and the Hipparcos number; else "HYG " and the catalog id.

### Planets

- **Bodies.** Mercury, Venus, Mars, Jupiter, Saturn, Uranus and Neptune (the system barycenters for Jupiter to Neptune in the reference; the difference from the planet's center is far below the tolerance).
- **Position.** Topocentric apparent position (light time, aberration, deflection, precession and nutation), elevation and azimuth without refraction, from astronomy-engine.
- **Magnitude.** The formulas of Mallama and Hilton (2018) as skyfield 1.55's `planetary_magnitude` implements them, from the geocentric astrometric position: the Sun distance `r`, the Earth distance `delta` and the phase angle; Saturn with its rings (sub-Earth and sub-Sun latitudes on the ring plane); the phase-angle limits of each formula and the result "unknown" (`NaN`) where skyfield returns it (Saturn beyond 6.5 degrees of phase angle, Neptune beyond 1.9 degrees before the year 2000). The port carries skyfield's MIT notice.
- **The compact DE421 ephemeris.** astronomy-engine's own planets were measured up to 22 arcseconds from skyfield (Saturn, Venus, Uranus and Neptune), 0.013 mm on the cone, above the tolerance. So the page computes the planets from `web/src/dome/data/ephemeris.bin`, made by `tools/dome_ephemeris.py` from JPL's DE421 (downloaded from `https://ssd.jpl.nasa.gov/ftp/eph/planets/bsp/de421.bsp`, SHA-256 `a20a7139da04cbc462454634918e9a9ca69127044e2cc9d4f9c16e238d2deedc`): the barycentric positions of the Sun, Mercury, Venus, the Earth-Moon barycenter, Mars and the Jupiter, Saturn, Uranus and Neptune systems, and the Earth from the Earth-Moon barycenter, from 1899-12-01 to 2051-01-01, refitted as Chebyshev series in 32-bit floats. Each body is within 0.1 arcsecond, at its smallest distance from the Earth, of DE421 (the tool's check, at 20,000 random instants). The file is 681 KB and does not compress; it is loaded only for a dome of a date. The page observes the planets from it as skyfield does: light time, deflection by the Sun, aberration from the observer's barycentric velocity, no refraction.
- **Measured** against skyfield 1.55 at 300 random instants and places from 1900 to 2050: the planets within 0.6 arcsecond, the Moon (astronomy-engine) within 4.5 arcseconds, 0.003 mm.

### Moon

Topocentric apparent position of the Moon, without refraction, as for the planets. Its hole is the Moon's, whatever its phase.

### Hole position on the dome

A body at elevation `alt` and azimuth `az` gets a hole on the ray from the LED in that direction. With `d = surface_distance(alt)` ([Geometry](#outer-surface-and-the-surface-distance)), `e = alt` and `t = az` in radians, the hole center on the outer surface is, in millimeters with the origin at the LED, `x` east, `y` north and `z` up:

```text
x = d * cos(e) * sin(t)
y = d * cos(e) * cos(t)
z = d * sin(e)
```

The zone of a hole is `sphere` when `alt <= 45` and `cone` otherwise.

## Hole rules for a date and a place

These are the rules of the dated domes. Every parameter is listed with the value the page uses; the [test cases](#test-cases) carry their own values, and the generator reproduces a case with the values of that case, never with the page's defaults.

| Parameter | Value | Meaning |
| --- | --- | --- |
| `mag_limit` | 5.0 with highlighted constellations, 5.5 without; the slider | faintest background star |
| `bright_mag` | 0.0 | magnitude that gets the largest hole |
| `gamma` | 1.0 | curve from brightness to diameter |
| `figure_factor` | 1.25 | enlargement of a figure star's hole |
| `min_elevation` | 20 degrees | no hole below |
| `max_elevation` | 82 degrees | no hole above (the solid ceiling of the tip) |
| `d_min_sphere`, `d_max_sphere` | 1.0 mm, 3.0 mm | hole diameters on the sphere |
| `d_min_cone`, `d_max_cone` | 1.8 mm, 3.0 mm | hole diameters on the cone |
| `d_planet` | 3.2 mm | a planet of magnitude 0 or brighter |
| `d_moon` | 3.0 mm | the Moon |
| `min_wall` | 1.0 mm | plastic left between two holes |

1. **Figure stars.** With highlighted constellations, the stars of the [figures](#constellation-figures) are marked with their figure's name (the full list for a new dome). Without, no star is marked.
2. **Stars.** Every catalog star with `mag <= mag_limit`, and every marked star whatever its magnitude, whose elevation is at least `min_elevation`.
3. **Planets** (when the switch is on). Each planet whose elevation is at least `min_elevation` and whose magnitude is `<= mag_limit` or unknown.
4. **Moon** (when the switch is on). The Moon when its elevation is at least `min_elevation`.
5. **Top.** Every row with an elevation **above** `max_elevation` is removed (82.0 exactly stays). The removed names are listed in the counts.
6. **Diameter.** With `s = surface_distance(alt) / 90`, the zone's range is `lo = d_min_sphere, hi = d_max_sphere * s` on the sphere and `lo = d_min_cone, hi = d_max_cone` on the cone. With `f = clamp((mag_limit - mag) / (mag_limit - bright_mag), 0, 1) ^ gamma`:
   - a star: `d = max(lo + (hi - lo) * f, lo)`; a marked star then `d = min(d * figure_factor, hi)`;
   - a planet: `d_planet` when its magnitude is `<= 0` or unknown, else `hi`;
   - the Moon: `d_moon`.
7. **Priority.** Each row gets `priority = base + figure + m`, with `base` -100 for the Moon, -50 for a planet and 0 for a star, `figure` -20 for a marked star and 0 otherwise, and `m` the magnitude (0 when unknown; the Moon's is -12). Rows are sorted by increasing priority. Equal priorities keep the catalog order (stars in catalog order, then the planets in the order above, then the Moon); see [ties](#ties-in-the-priority-order).
8. **Spacing.** In that order, a row is kept when, for every row already kept, `|c_i - c_k| - d_i / 2 - d_k / 2 >= min_wall`, with `c` the hole centers. Otherwise it is dropped. The number dropped is part of the counts.

The hole list is the kept rows in that order: type (`star`, `planet`, `moon`), name, figure, magnitude, elevation, azimuth, zone, surface distance, diameter and center.

### Ties in the priority order

The reference sorted with pandas' default sort, whose order for equal priorities depends on the machine (numpy's quicksort uses the processor's vector instructions when it can); the numpy of another machine does not give the reference's order either. The generator breaks ties by the order in rule 7, so it gives the same holes on every machine (decided with the owner, 2026-12-01).

When two stars of equal priority are too close for both holes, the generator may keep the other one of the two. The acceptance test accepts exactly that difference: an extra generated hole and a missing reference hole that are two stars of equal priority closer than `min_wall` to each other count as one tie swap, and each case reports its number of swaps. Any other difference fails. On the CI cases and the private domes, 4 swaps in about 3,200 holes, all of the kind described.

## Hole rules of the two hemisphere presets

The Northern sky and Southern sky domes are not the sky of a date: each is a planisphere of one celestial hemisphere, its pole moved off the top so that the solid ceiling falls where there is no figure, compressed into the band between 20 and about 81.4 degrees, Orion whole on both. They read as the real sky seen from below, never mirrored.

| Parameter | Northern sky | Southern sky |
| --- | --- | --- |
| Text | NORTHERN SKY | SOUTHERN SKY |
| Observer latitude | +89.9999 degrees | -89.9999 degrees |
| Pole shift `shift` | 9.0 degrees | 14.5 degrees |
| Shift direction `direction` | 150.0 degrees | 55.0 degrees |
| Scale `k` | 0.65 | 0.83 |
| Figures | the northern list | the southern list |

Both share: `mag_scale` 4.0 (the magnitude of the smallest hole), `mag_background` 3.75 (faintest background star), `bright_mag` 0.0, `gamma` 1.0, `figure_factor` 1.25, `d_min_sphere` 1.0, `d_max_sphere` 3.0, `d_min_cone` 1.8, `d_max_cone` 3.0, `min_wall` 1.0, `figure_wall` 1.0, `rotation` 0.0 and `belt` 2.2 mm.

1. **Stars.** Every catalog star with `mag <= min(mag_background, mag_scale)`, and every star of the preset's figures.
2. **Pole view.** Elevation and azimuth of each star for an observer at the preset's latitude, longitude 0 and 0 m elevation, at **2026-12-25 21:00 UTC**, with **no proper motion** (the catalog position), apparent place and no refraction, as in [Stars](#stars). Then `p = 90 - alt` is the distance from the celestial pole.
3. **Planisphere.** With `a = az + rotation` and `b = direction + rotation` in radians:

   ```text
   fx = k * p * sin(a) - shift * sin(b)
   fy = k * p * cos(a) - shift * cos(b)
   alt' = 90 - hypot(fx, fy)
   az'  = atan2(fx, fy) in degrees, modulo 360
   ```

   Stars with `alt' < 20` are dropped, then those with `alt' > 82` are removed and listed.
4. **Orion's belt.** When Alnilam, Alnitak and Mintaka are all still there, Alnitak and Mintaka move away from Alnilam along their own direction until their centers are `belt` millimeters from Alnilam's on the dome. For each of the two, with `(alt0, az0)` Alnilam's position, `dalt = alt - alt0`, `daz = ((az - az0 + 180) mod 360) - 180` and `f = 1`, six times: `f = f * belt / |P(alt0 + f * dalt, az0 + f * daz) - P(alt0, az0)|`, where `P` is the hole center of [Hole position](#hole-position-on-the-dome). The star then sits at `alt0 + f * dalt`, `(az0 + f * daz) mod 360`.
5. **Diameter.** As rule 6 of the dated domes with `mag_scale` in place of `mag_limit`, and for a figure star `d = min(max(d * figure_factor, lo), hi)`. The three belt stars then all get `belt - figure_wall - 0.01` = 1.19 mm.
6. **Priority.** `priority = (-20 for a figure star, else 0) + mag`, sorted increasing, ties in catalog order.
7. **Spacing with shrinking.** In that order, candidate `i` with center `c_i` and radius `r_i`:
   - With `dist_k = |c_k - c_i|` and `gap_k = dist_k - r_k - r_i` for every kept `k`: if no `gap_k < min_wall`, keep `i`.
   - Else, only a figure star may shrink its way in; a background candidate is dropped. For a figure candidate, `lo_i` is half the minimum diameter of its zone, `r = r_i`, and for each kept `k` with `gap_k < min_wall`, in kept order:
     - `wall = figure_wall` if `k` is a figure star, else `min_wall`; `room = dist_k - wall`;
     - if `r + r_k <= room`, go to the next `k`;
     - `lo_k` is half the minimum diameter of `k`'s zone if `k` is a figure star, else `r_k` (a background hole never shrinks);
     - `r = max(lo_i, min(r, r * room / (r + r_k)))` and `r_k' = room - r`;
     - if `r_k' < lo_k - 1e-9`: `r_k' = lo_k` and `r = min(r, room - lo_k)`; if then `r < lo_i - 1e-9`, the candidate is dropped;
     - `k`'s new radius is `min(r_k, r_k')`.
   - If the candidate is not dropped, it is checked again with the new radii against every kept `k`: `dist_k - r_k - r >= wall_k - 1e-9`, with `wall_k` as above. If that holds, the new radii are applied (the shrunk kept holes keep their smaller size from then on) and `i` is kept with radius `r`; else `i` is dropped.
8. The hole list is the kept rows in that order, as for a dated dome. The counts list the dropped figure stars with the kept star each was too close to, and the shrunk holes.

## Constellation figures

A figure is a constellation's name and the stars that draw it, each given by its catalog designation (`bayer`, such as `Alp` or `Pi-3`) inside the constellation (`con`), or by its `proper` name for a star with no designation (the Pleiades). Only the stars count: no line is drawn or printed. A star is found as the brightest catalog row (the lowest `mag`, the first on a tie) of that constellation whose `bayer` or `proper` equals the entry; an entry that finds no row is reported by the tools' test and by the counts.

The list lives in `web/src/dome/data/figures.json`, read by the page and by the [star data tool](#star-file). Each figure has a `set`: `original` for the first 21, used by the domes made before 2026-11-29, and `added` for the 15 added for the hemisphere domes. New domes from the page use the **full list**; the private acceptance of the old domes uses `original` only.

| Figure | `con` | Stars | Set |
| --- | --- | --- | --- |
| Orion | Ori | Alp, Bet, Gam, Del, Eps, Zet, Kap, Lam, Iot, Pi-3, Pi-4, Pi-5 | original |
| Ursa Major | UMa | Alp, Bet, Gam, Del, Eps, Zet, Eta | original |
| Ursa Minor | UMi | Alp, Bet, Gam, Del, Eps, Zet, Eta | original |
| Cassiopeia | Cas | Alp, Bet, Gam, Del, Eps | original |
| Cepheus | Cep | Alp, Bet, Gam, Iot, Zet | original |
| Cygnus | Cyg | Alp, Bet-1, Gam, Del, Eps, Zet | original |
| Lyra | Lyr | Alp, Bet, Gam, Del-2, Zet-1 | original |
| Aquila | Aql | Alp, Bet, Gam, Del, Zet, The, Lam | original |
| Leo | Leo | Alp, Bet, Gam-1, Del, Eps, Zet, Mu, The, Eta | original |
| Gemini | Gem | Alp, Bet, Gam, Del, Eps, Zet, Eta, Mu, Xi, Lam | original |
| Taurus | Tau | Alp, Bet, Gam, Del-1, Eps, Zet, The-2, Lam, Alcyone, Atlas, Electra, Maia, Merope, Taygeta | original |
| Auriga | Aur | Alp, Bet, The, Iot, Eps, Eta, Zet | original |
| Perseus | Per | Alp, Bet, Gam, Del, Eps, Zet, Eta | original |
| Pegasus | Peg | Alp, Bet, Gam, Eps, Zet | original |
| Andromeda | And | Alp, Del, Bet, Gam-1 | original |
| Boötes | Boo | Alp, Eps, Del, Bet, Gam, Rho, Eta | original |
| Corona Borealis | CrB | The, Bet, Alp, Gam, Del, Eps, Iot | original |
| Canis Major | CMa | Alp, Bet, Del, Eps, Eta | original |
| Canis Minor | CMi | Alp, Bet | original |
| Scorpius | Sco | Alp, Bet-1, Del, Pi, Sig, Tau, Eps, Mu-1, Zet-2, Eta, The, Iot-1, Kap, Lam, Ups | original |
| Sagittarius | Sgr | Gam-2, Del, Eps, Lam, Phi, Sig, Tau, Zet | original |
| Draco | Dra | Lam, Kap, Alp, Iot, The, Eta, Zet, Chi, Del, Eps, Xi, Nu-1, Bet, Gam | added |
| Hercules | Her | Alp-1, Bet, Gam, Del, Eps, Zet, Eta, Pi, Lam, Mu, Iot, The, Tau, Sig, Phi | added |
| Crux | Cru | Alp-1, Bet, Gam, Del, Eps | added |
| Centaurus | Cen | Alp-1, Bet, Gam, Del, Eps, Zet, Eta, The, Iot, Kap, Lam, Mu, Nu | added |
| Carina | Car | Alp, Bet, Eps, Iot, The, Ups, Ome, Chi | added |
| Vela | Vel | Gam-2, Del, Kap, Lam, Mu, Psi, Phi, Omi | added |
| Triangulum Australe | TrA | Alp, Bet, Gam, Del, Eps | added |
| Lupus | Lup | Alp, Bet, Gam, Del, Eps, Zet, Eta, Phi-1 | added |
| Ara | Ara | Alp, Bet, Gam, Del, Eps-1, Zet, Eta, The | added |
| Pavo | Pav | Alp, Bet, Gam, Del, Eps, Zet, Eta, Pi, Lam, Kap, Xi | added |
| Grus | Gru | Alp, Bet, Gam, Del-1, Eps, Zet, Eta, Iot, The, Mu-1, Lam | added |
| Tucana | Tuc | Alp, Bet-1, Gam, Del, Eps, Zet | added |
| Phoenix | Phe | Alp, Bet, Gam, Del, Eps, Zet, Kap | added |
| Eridanus | Eri | Alp, Chi, Phi, Kap, Iot, The-1, Ups-2, Ups-4 (the southern part only) | added |
| Musca | Mus | Alp, Bet, Gam, Del, Eps, Lam, Mu | added |

- **Northern sky figures:** Ursa Major, Ursa Minor, Cassiopeia, Cepheus, Draco, Cygnus, Lyra, Aquila, Perseus, Andromeda, Pegasus, Auriga, Gemini, Taurus, Leo, Boötes, Corona Borealis, Hercules, Orion.
- **Southern sky figures:** Crux, Centaurus, Carina, Vela, Scorpius, Sagittarius, Triangulum Australe, Lupus, Ara, Pavo, Grus, Tucana, Phoenix, Eridanus, Musca, Orion.
- The figure names are shown in the page's language ([Languages](#languages-and-wording)); the data file holds the English names above, which are also the names in the test cases.

## Geometry

All dimensions are in millimeters. The model's origin is the LED, `x` east, `y` north, `z` up, as in the hole list; the [STL](#the-stl) moves it to the print position. These are the shapes the reference domes were built from in Fusion 360.

| Name | Value | Meaning |
| --- | --- | --- |
| `R` | 90.0 | outer sphere radius |
| `E_CONE` | 45 degrees | elevation where the sphere turns into the cone |
| `R_TIP` | 20.0 | rounding of the tip (outer) |
| `WALL` | 1.5 | wall above the band |
| `WALL_BAND` | 2.0 | wall of the band, 0 to 20 degrees, where there are no holes |
| `E_BAND` | 20 degrees | top of the band |
| `RIM` | 4.0 | the rim goes down 4.0 below the LED plane, into the base's groove |
| `Z_CEILING` | 114.0 | flat inner ceiling inside the tip |
| `HOLE_IN`, `HOLE_OUT` | 4.0, 2.0 | a hole's cylinder starts 4.0 inside and ends 2.0 outside the outer surface |
| `CHAMFER` | 0.5 | 45-degree chamfer of the rim's two bottom edges |

### Profile

The dome is the revolution about `z` of one closed profile in the `(r, z)` half plane, with `r` the distance from the axis. Derived values:

```text
r_in      = R - WALL                       = 88.5     inner sphere above the band
r_band    = R - WALL_BAND                  = 88.0     inner sphere of the band
z_band    = r_band * sin(E_BAND)           = 30.0978
k         = r_in * sqrt(2)                 = 125.1579 inner cone: r + z = k
z_tip_c   = R * sqrt(2) - R_TIP / cos(45)  = 98.9949  center of the tip rounding
z_top     = z_tip_c + R_TIP                = 118.9949 the real top
```

The theoretical apex of the outer cone, `R * sqrt(2)` = 127.2792, is never built: the rounding of radius 20 tangent to the cone ends at `z_top` = 118.9949 on the axis.

The profile, point by point, counterclockwise from the inner bottom corner of the rim:

1. `(88.0, -4.0)` to `(90.0, -4.0)`: the rim's bottom face (before the chamfers).
2. Up to `(90.0, 0.0)`: the rim's outer face.
3. Outer sphere: arc of radius `R` about the origin, from 0 to 45 degrees, to `(63.6396, 63.6396)`.
4. Outer cone: the line at 45 degrees (`r + z = R * sqrt(2)`) to `(R_TIP * cos(45), z_tip_c + R_TIP * sin(45))` = `(14.1421, 113.1371)`.
5. Tip: arc of radius `R_TIP` about `(0, z_tip_c)`, tangent to the cone, to `(0, z_top)`.
6. Down the axis to `(0, Z_CEILING)`.
7. The flat ceiling, out to `(k - Z_CEILING, Z_CEILING)` = `(11.1579, 114.0)`.
8. Inner cone: the line `r + z = k` down to `(k / 2, k / 2)` = `(62.5789, 62.5789)`, where it is tangent to the inner sphere.
9. Inner sphere: arc of radius `r_in` about the origin, from 45 degrees down to the height `z_band`, that is down to `(sqrt(r_in^2 - z_band^2), z_band)` = `(83.2248, 30.0978)` (at 19.8822 degrees on that sphere).
10. A horizontal step inward to `(r_band * cos(E_BAND), z_band)` = `(82.6930, 30.0978)`: the thin wall stands on the thicker band.
11. Band: arc of radius `r_band` about the origin from 20 degrees down to `(88.0, 0.0)`.
12. Down to the start, `(88.0, -4.0)`: the rim's inner face.

### Outer surface and the surface distance

`surface_distance(alt)` is the distance from the LED to the outer surface along the ray at elevation `alt`, and fixes the hole positions:

```text
r0 = R * cos(45), z0 = R * sin(45)
z_apex   = z0 + r0 * tan(45)                                   (127.2792)
z_c      = z_apex - R_TIP / sin(45)                            (98.9949)
e_fillet = atan2(z_c + R_TIP * cos(45), R_TIP * sin(45))       (82.8750 degrees)

alt <= 45:        d = R
45 < alt < e_fillet:  d = r0 * z_apex / (cos(alt) * (z_apex - z0) + r0 * sin(alt))
alt >= e_fillet:  d = z_c * sin(alt) + sqrt(R_TIP^2 - (z_c * cos(alt))^2)
```

`e_fillet` is above the 82-degree limit, so every hole is on the sphere or the cone.

### Holes

Each hole of the list is a cylinder of the hole's diameter on the axis through the LED and the hole center: with `u` the unit vector toward the center and `d` its surface distance, the cylinder goes from `(d - HOLE_IN) * u` to `(d + HOLE_OUT) * u`, and is subtracted from the dome. On the cone the cylinder crosses the wall at an angle, as on the printed domes.

### Notches

Three notches cut through the rim, at 60, 180 and 300 degrees measured from `+x` toward `+y` (that is 30, 270 and 150 degrees of compass azimuth), away from the text at `+x`. In the frame of a notch, `u` radial outward, `t` tangent (counterclockwise), and the notch centered at radius 89.0:

- a box 8.0 long along `u`, 4.0 wide along `t`, from `z = -5.0` to `z = -2.5`: the straight flanks are planes parallel to `u`, 2.0 each side of the notch's center line;
- a square of side `2 * sqrt(2)` = 2.8284, 8.0 long along `u`, centered at `z = -2.5` and turned 45 degrees about `u`: its top corner is at `z = -0.5` and its upper sides rise at 45 degrees from the flanks to the point.

So a notch is 4.0 wide, straight up to `z = -2.5` and pointed at `z = -0.5`, under the base's lid.

### Chamfers

The rim's two bottom edges, the outer one at `(90.0, -4.0)` and the inner one at `(88.0, -4.0)`, get a 45-degree chamfer of 0.5 (the bottom face runs from radius 88.5 to 89.5), everywhere except inside the notches, which keep their sharp edges. The holes and the text keep sharp edges too. Building the chamfers into the profile before the notches are cut gives this shape.

### The order

Revolve the profile, subtract the holes, engrave the text, cut the notches. The shape does not depend on the order, but the tests describe it in this order.

## Engraved text

- **Placement.** The text lies on the plane `x = R + 5` = 95.0, centered on `y = 0`, along a line from `y = -26` to `y = +26` at the baseline `z = 9.0`, and reads from left to right seen from outside (`+x`), that is toward `+y`. It is projected along `-x` onto the outer surface and engraved 0.5 deep **along `x`**: the floor of each letter is the outer sphere moved by -0.5 along `x` (center `(-0.5, 0, 0)`, radius 90.0), and the letter's walls are parallel to `x`. The reference STLs show exactly that floor.
- **Font.** Liberation Sans Regular 2.1.5 (SIL Open Font License 1.1), which has the metrics of Arial, the font of the domes made in Fusion. Glyph outlines are flattened to a chord error of at most 0.01 mm and filled with the non-zero rule, as TrueType outlines are.
- **Size and spacing** (measured on the Liberation Sans references `sydney`, `border` and a third synthetic dome, 2026-12-01). The 4.5 mm is the font's capital height: Liberation Sans's capital height is 1409 of its 2048 units, so the em is 4.5 * 2048 / 1409 = 6.5408 mm, and the letters span from 0.0639 mm below the baseline to 4.7395 mm above it, as the references' letter floors do (8.9361 to 13.7395 in z). The line is centered on the text's advance width (the sum of the glyphs' advances), not on the drawn letters: the references' letters are off center by exactly the difference (-0.003 mm for "30/12/2030", +0.030 mm for "Sweet dreams"). Kerning is not applied; no reference text has a kerned pair, so this is the one choice the references cannot confirm. If no choice brings the letters within 0.03 mm, the gap is reported to the owner, who decides; the tolerance is never relaxed silently.
- **Default text.** The date in the browser's numeric date format for its first language (`Intl.DateTimeFormat` with day, month and year as numbers, in that language's order and separators, with the full year, and the day and month padded to two digits when the language's short date style pads them: `04/07/2026` in Italian, `7/4/2026` in American English, for 4 July 2026). The format menu offers that one first and then: day/month/year (`04/07/2026`), month/day/year (`07/04/2026`), year-month-day (`2026-07-04`), day.month.year (`04.07.2026`), and the date in words in the page's language (`4 July 2026` in English: day, month name, year). The example dates are always the chosen date. A format whose example is the same text as an earlier one is left out of the menu, so the browser's format stays when it equals a fixed one (`03/12/2026` in Italian and British English for 3 December 2026). A preset's default text is its name, NORTHERN SKY or SOUTHERN SKY.
- **What is allowed.** One line, 0 to 40 characters (an empty text engraves nothing), only characters the font has a glyph for, other than control characters; a refused character is named in the message ("The font has no ★."). Spaces at the start and end are removed. The text must fit the 52 mm of the line: its width at 4.5 mm is computed with the font and the field shows "36 of 52 mm"; a longer text is refused with "The text is too long: shorten it to fit 52 mm.". The width is the text's advance width (the sum of the glyphs' advances, as the line is centered). The line is 52 mm and not 50 so that the presets' own names fit: NORTHERN SKY is 51.97 mm and SOUTHERN SKY 51.61 mm wide in Liberation Sans (51.3 and 51.2 mm of drawn letters). At 52 mm the line spans about 34 degrees of azimuth around `+x`, below the holes (which start at 20 degrees of elevation) and 60 degrees from the nearest notch.

## The STL

- **Format.** Binary STL, little-endian, millimeters, one solid, each facet's normal computed from its vertices (counterclockwise seen from outside), attribute 0, the 80-byte header `Zenit star dome` followed by spaces. A closed, manifold mesh with no degenerate triangle.
- **Position.** As the published domes: printed upright, rim down. The model is moved by `+4.0` along `z`, so the rim's bottom is at `z = 0` and the LED at `z = 4.0`; `x` east and `y` north, centered on the axis (the bounding box is -90 to +90 in `x` and `y`, 0 to 122.9949 in `z`).
- **Accuracy.** Every curved surface (the spheres, the cones, the tip, the hole walls, the letters, the letters' floor) is tessellated with a chord error of at most 0.01 mm. Measured 2026-12-02: about 100,000 triangles and 5 MB per dome at 0.01 mm, built in about 1 s in Node, so 0.01 mm is the value used (the 0.02 mm fallback for files over 20 MB is not needed). The profile's arcs are cut into chords of at most `sqrt(4 * r * 0.01)` and the revolution into `ceil(2 * pi * 90 / sqrt(4 * 90 * 0.01))` = 299 segments; each hole's circle has a multiple of 4 segments, with one vertex at its top and one at its bottom, since a flat top edge would count as an island.
- **Same input, same file.** The same inputs give the same bytes in the same JavaScript engine, so the tests in Node can compare files. JavaScript does not fix the last bit of `Math.sin` and its kind, so another browser may differ in the last bits of a vertex; its hole list stays within the 0.01 mm hole tolerance, except for a value that falls within a last-bit difference of a decision limit (the 20, 45 and 82 degree elevations, a magnitude limit, the spacing limit), where another browser may decide the other way. Such a case is accepted as it is; the acceptance tests run in Node, and the end-to-end tests check in Chromium that the page's hole list equals Node's for the CI cases.
- **File name.** `zenit-dome-<YYYY-MM-DD>.stl` for a date (the date chosen, not the engraved text), `zenit-dome-northern-sky.stl` and `zenit-dome-southern-sky.stl` for the presets.
- **Building** runs in a module worker so the page stays responsive, with manifold-3d: the revolved profile, the union of the hole cylinders and the text solid subtracted, the notch solids subtracted. The text solid is the extrusion of the letters along `x` from `x = 80` to `x = 100`, minus the ball of radius 90.0 centered at `(-0.5, 0, 0)`. Last, vertices closer than 0.002 mm are merged and the triangles that collapse are dropped: the booleans leave such pairs where a hole's edge meets a meridian of the revolution, and a pair kept apart leaves a vertex with no lower neighbor, which the island check counts.

## Preview

- **The ceiling.** The sky as the dome lights a ceiling 2 m above the LED, seen from below with north up and east on the left, a square of 4 by 4 m (5 by 5 m for the presets). A hole at elevation `alt` and azimuth `az` lights the ceiling at `rho = 2 * tan(90 - alt)` from the center, at `x = -rho * sin(az)`, `y = rho * cos(az)` (meters), as a spot of diameter `diam * (2000 / cos(90 - alt)) / surface_distance(alt)` millimeters, drawn to scale.
- **Colors** on a night-blue ground, the same in both themes: stars warm white, figure stars light blue, planets orange, the Moon pale blue. The presets color each figure on its own and write the figures' names, as the published previews do. The solid ceiling of the tip, the circle above 82 degrees, is drawn as a faint ring so the dark center is explained.
- **Labels.** The four directions, in the page's language. The planets and the Moon by name; no star names.
- **Counts** under it: a short line with the holes, the number of highlighted constellations (none, so left out, when the switch is off) and the planets and the Moon by name, and a fold with the stars, the figure stars, the stars left out because they were too close, the stars above 82 degrees and the constellations by name.
- The preview is drawn on a `canvas` from the hole list alone, with no solid, so it follows every change at once. It has a text alternative ([Accessibility](#accessibility)).

## Data files and tools

The data the page needs are files of this repository, under `web/src/dome/data/`, made by tools under `tools/`. The star and city tools use the standard library only; the ephemeris and Delta T tools need numpy, jplephem and skyfield 1.55 (`pip install skyfield==1.55`), which only whoever remakes those files installs. A tool downloads its source from a pinned address and checks its SHA-256 before using it (GeoNames, which has no versions, is the exception below), keeps nothing it downloads in the repository, and writes a header in its output with the source, its date or version and its checksum. Each tool has tests with small fixture files of its own. The tools are run by hand when the source changes; CI does not download anything.

### Commands

Each tool has a recipe of the same name in the `justfile` and in the `Makefile`; arguments go after the recipe for `just` and in `ARGS` for `make`:

| Recipe | What it makes |
| --- | --- |
| `dome-stars` | `stars.json` from HYG 4.0 (`--source` a local copy) |
| `dome-cities` | `cities.json` from GeoNames (`--source` a folder with the three files) |
| `dome-ephemeris` | `ephemeris.bin` from DE421 (`--source` a local copy) |
| `dome-delta-t` | `delta-t.json` from skyfield 1.55 |
| `dome-acceptance` | the [local acceptance](#local-acceptance-of-the-private-domes): `just dome-acceptance <folder>`, `make dome-acceptance FOLDER=<folder>` |

The tools' tests run in `tools-test`, part of `just check` and `make check`; the generator's tests run in the web gate (`web-test`, `web-size`, `web-e2e`, `web-screenshots`, together `web-check`). CI runs `make check` and `make web-check`, the same recipes, and nothing else for the generator.

### Star file

`tools/dome_stars.py` writes `web/src/dome/data/stars.json`.

- **Source.** HYG 4.0, `hygdata_v40.csv.gz` from the HYG-Database repository at commit `e4fd9c95381c6b5f34e465259cb4d2e1a7ff2e09` (`https://raw.githubusercontent.com/astronexus/HYG-Database/e4fd9c95381c6b5f34e465259cb4d2e1a7ff2e09/hyg/CURRENT/hygdata_v40.csv.gz`), SHA-256 `8e3ff9e67445e558a759b117910850cff1b1d4d492f45f715c2ee2db3d869bac`. License CC BY-SA 4.0; the written file is a derived database under the same license.
- **Content.** Every row except the Sun with `mag <= 6.0` (the slider's end), plus every star any figure of `figures.json` names, in catalog order, with `id`, `hip`, `proper`, `bayer`, `con`, `ra`, `dec`, `pmra`, `pmdec` and `mag`, values as written in the catalog (no rounding). The tool fails when a figure entry finds no star.
- **Preset view.** The presets need only the stars with `mag <= 3.75` and the figure stars, which the file holds.

### City file

`tools/dome_cities.py` writes `web/src/dome/data/cities.json`.

- **Source.** GeoNames `cities5000.zip` (places of more than 5,000 people), `admin1CodesASCII.txt` (region names) and `alternateNamesV2.zip` (names in other languages), from `https://download.geonames.org/export/dump/`. License CC BY 4.0. GeoNames publishes no versions and changes these files often, so a pinned checksum could not be checked again later. The tool records the download date and the SHA-256 of each file in `cities.json`'s header as provenance, and the committed `cities.json` is what is reviewed. The same source and date give the same bytes, so a refresh that changes nothing changes no byte. The tool prints a summary by GeoNames id (added, removed, moved more than 1 km, zone changed), and a refresh's pull request carries that summary in place of a readable diff.
- **Layout.** To fit the [budget](#size-budget), the file is written as columns, one line each, after the header: the places sorted by country, region and GeoNames id; `regions`, the table of (country, region) pairs in that order, with `runs`, how many places in a row each has; `zones`, the table of time zones, and `zone`, an index into it per place; `id`, `lat` and `lon` (integers of 1/10,000 degree) as the difference from the place before; `name`, `names` and `population`. A one-place-per-line layout was measured at 740 KB gzip at best (2026-12-02) and does not fit.
- **Content.** For each place: its name, the region (first-level division) name, the ISO country code, latitude and longitude rounded to 4 decimals, the IANA time zone, the population rounded to 2 significant figures (so a new census figure does not change the file at every refresh), and its alternate names in English and Italian (not historic, not colloquial). Country names are not stored: the page names countries with `Intl.DisplayNames` in its language.
- **Search.** Loaded when the search field is first focused; the page then builds its index once, every name and alternate name with case and accents folded and the start of each word marked, sorted by population. A query matches the start of any word of a name or alternate name, with case and accents ignored ("sao" finds São Paulo); results are ranked by the rounded population, then by GeoNames id, and the first 8 are offered, each with its region and country. Arrow keys move through them, Enter picks one.

### Time zone of a point

`@photostructure/tz-lookup` (CC0-1.0) gives the IANA zone of a coordinate offline. A chosen city uses the zone GeoNames gives it.

### Font

`web/src/dome/data/LiberationSans-Regular.ttf`, from the `liberation-fonts-ttf-2.1.5` release of the Liberation fonts, with its SHA-256 and the OFL text in `LICENSES/web/`.

### Figures

`web/src/dome/data/figures.json`, the [figure table](#constellation-figures), written by hand.

### Licenses

The notices are split by page. The app keeps its root `THIRD_PARTY_NOTICES.txt`, which lists only the packages its own entry bundles, so the board's image does not grow. The generator has its own `dome/THIRD_PARTY_NOTICES.txt`, linked from its footer, with the packages its entry and worker bundle and a section for data (HYG, GeoNames, OpenStreetMap, Liberation Sans, JPL's DE421 for the planet ephemeris, and skyfield for the magnitude formulas and the Delta T table); the texts are kept in `LICENSES/web/`; for the Creative Commons and Open Data Commons licenses, which allow it, the file gives the license's address instead of its text. Each build writes its own page's file: the packages of the chunks its entry reaches (the worker included for the generator), mapping each chunk's module ids to packages in the build's `generateBundle` step. A package both pages bundle is listed in both files; the prebundled installer tree and the fixed entries of today's notices stay in the root file only. Each build also lists its packages in `web/dist/.vite/` (`notices.json` for the app, `dome-notices.json` for the generator; not packed), and the image step fails when the root notices name a package the generator bundles and the app does not. Every new npm package of the page has its license notice through the build's existing notices step, which fails on a package with no license text or a license GPL-3.0-or-later cannot include.

## Size budget

- **The planet ephemeris** (681 KB, loaded for a dome of a date) counts in the on-demand budget below.
- **Initial JavaScript** of the generator page, the entry and what it preloads, gzip: at most 150 KB, as the web app ([Tests](web-app-v1.md#tests)). The sky, the solid, the font, the data files and the map are loaded on demand.
- **The city file** `cities.json`, gzip: at most 1,000 KB (measured 989 KB on 2026-12-03, 70,153 places).
- **Everything loaded on demand** to draw a sky and build one dome (the astronomy, the star file, the city file, the font, manifold-3d's JavaScript and WebAssembly, the worker), gzip: at most 3,000 KB. The map (Leaflet and its tiles) does not count.
- `web/scripts/check-bundle-size.mjs` checks these budgets for the generator page, as it checks the app's. The measured sizes are recorded in the pull request.
- The board's `www` image takes no generator file, and its notices list only the app's packages. The app's build is the one it was before the generator, so the image grows only by the Privacy page's new sentence and by the few bytes the shared source moved for the generator costs (measured 2026-12-03: 220,883 bytes against `main`'s 220,689, 42.1% of the partition; `main` with the Privacy sentence alone measures 220,829, so 54 bytes come from the shared i18n start and the error page's text, pending the owner's decision). The real-build image step prints the image's size, which the pull request records against `main`'s.

## Performance

Measured in Playwright Chromium with the CPU slowed 4 times (the DevTools protocol's `Emulation.setCPUThrottlingRate` at 4) and a phone viewport of 390 by 844 px:

- **The city file** is at most 1,000 KB gzip ([Size budget](#size-budget)), checked by the size step.
- **The search** shows its suggestions within 50 ms of each keystroke, on the full city file, once it is loaded and indexed.
- **One dome** is built within 10 s, from the press of "Download the STL" to the file ready, for the heaviest CI case (the one with the most holes).
- **Peak memory.** The largest JavaScript heap of the page and of the worker during that build are recorded in the pull request.

Chromium cannot slow a worker: the DevTools protocol has no CPU throttling for worker targets. So the build's time is the time measured from the press to the file, plus three more times the worker's own time for the build (which the worker reports with the file), as if the worker ran 4 times slower too. The worker's heap is read through the DevTools protocol (`Runtime.getHeapUsage`), the page's from `performance.memory`. The search time runs from the typed character to its rendered suggestions, before the next task.

Measured 2026-12-02 (local machine, the test alone, three runs): a search keystroke 8.5 ms (median of 20, the largest 16 ms); the heaviest dome, `reykjavik` with 690 holes, 8.8 s (2.3 s measured, of which the worker's own 2.2 s counted 4 times; 10.0 s while the rest of the end-to-end suite ran in parallel); peak JavaScript heap 35 MB in the page and 38 to 43 MB in the worker.

A dedicated end-to-end test, `e2e/dome-performance.spec.ts`, measures them and prints every number. A shared CI machine can be slower than a phone, so the test fails only beyond a clear margin: when the median of 20 keystrokes passes 100 ms or the build passes 20 s, twice the targets. On GitHub's runner, several times slower than a computer, the build measured 41.8 s on 2026-12-03 (10.8 s measured, of which the worker's own 10.3 s counted 4 times), so there the build fails only beyond 60 s; that limit is pending the owner's decision. The targets themselves are checked by the numbers recorded in the pull request, measured locally with the same test; a missed target is reported to the owner, never relaxed.

## Languages and wording

- English and Italian, through the web app's catalogs ([ADR 0007](../adr/0007-translations.md)): the generator's text is a namespace of its own, `dome`, in `web/src/locales/<language>/dome.json`, and the catalog test checks it with the others. The Italian follows the conventions of the existing Italian catalogs.
- **The `dome` namespace never reaches the app.** The app's resources module and its lazy language loader leave `dome.json` out (their file patterns exclude it), so it is in neither the app's initial JavaScript nor its `locale-<language>` chunks. The generator's page has its own i18n setup: the app's namespaces it uses (`common`) plus `dome`, English bundled into the generator's entry and each other language's files in one chunk of the generator's own build, `dome/assets/locale-<language>`. Its keys are typed from the English `dome.json` in the generator's own type declaration. The web image test checks that no file of the image holds a `dome` catalog string.
- The figure names, the planets, the Moon and the four directions are catalog keys. Country names come from `Intl.DisplayNames`; city and region names are the data's own and are not translated.
- Dates and numbers through `Intl` in the page's language; the coordinates with the language's decimal separator.
- Wording as the web app's ([Wording](web-app-v1.md#wording)): plain, short and warm, "dome", "holes", "stars", no CAD or astronomy jargon outside the Advanced fold.

## Privacy and the one outside request

The web app's rule is that it sends nothing outside its own site and the board. The generator keeps that rule with one exception, scoped to this page only ([ADR 0008](../adr/0008-dome-generator.md)):

- **The map.** When, and only when, the person presses "Show on a map", the page loads map tiles from OpenStreetMap's tile servers (`https://tile.openstreetmap.org/`). Those servers then see the person's IP address, the browser's usual headers (with the page's origin as referrer, which their usage policy asks for) and which part of the map is shown, which can reveal the place being looked at. The button says so in one sentence before it is pressed: "The map comes from OpenStreetMap's servers, which see the area you look at." Without the map, the search, the coordinates and the rest of the page send nothing anywhere. The map shows OpenStreetMap's attribution with a link to its copyright page.
- **Nothing else.** No analytics, no fonts, no scripts or styles from other sites; the city search, the time zone lookup, the sky, the solid and the file are made in the page. Leaflet's styles and marker images are part of the site.
- **Nothing stored and nothing in the address.** The place, the date, the text and the other inputs stay in the page's memory and are gone on reload. The browser's local storage holds only the web app's theme and language choices.
- **Content security policy** of the generator page, in its own `index.html`:

  ```text
  default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'
  ```

  `'wasm-unsafe-eval'` lets manifold-3d compile its WebAssembly; it allows no other evaluation. The web app's own policy and its end-to-end check of no outside request do not change.
- **Frames.** Inside another page's frame the generator shows only the web app's sentence and a link that opens it in its own tab.
- **The privacy note** of the generator, a short section reached from its footer, says all of the above in plain sentences (the map sentence always in sight, the rest in a fold), with a link to OpenStreetMap's privacy policy. The web app's Privacy page has a sentence about the generator and links it ([Star dome link](web-app-v1.md#star-dome-link)), also in the app a board serves.

## Accessibility

As the web app ([Accessibility](web-app-v1.md#accessibility)): every control has a name and works with the keyboard, the focus is visible, touch targets are at least 44 px, text meets WCAG AA in both themes, `prefers-reduced-motion` stops every animation.

- The search field is a combobox with a list box of suggestions (`aria-expanded`, `aria-activedescendant`).
- The map is optional: the search and the coordinate fields do everything it does. The map's own controls are Leaflet's, with keyboard support; the marker can be moved with the arrow keys.
- The preview `canvas` has a text alternative that says what it shows: the counts and the names of the figures, planets and Moon, or the sentence shown in place of a sky.
- The folds (Advanced, the counts, More about privacy, Sources) are `details` and `summary`, so the keyboard and screen readers keep their own behavior; the chevron is drawn and hidden from screen readers.
- The build's progress is a `role="status"` line; an error and the Moon warning are `role="alert"`; the Moon dialog is the web app's alert dialog.

## Tests and acceptance

### Unit (Vitest, Node)

- The surface distance, the zones and the hole centers against hand-worked values; the profile's points against the table above.
- The hole rules on small synthetic star lists with hand-worked results: every rule and its edge (the 20 and 82 degree limits, `mag_limit` exactly, unknown planet magnitudes, the Moon, ties in priority, a figure star that shrinks a neighbor, one that cannot, a background star that never shrinks, the belt).
- The planisphere and the belt widening against hand-worked values.
- Local time to UTC: gaps, folds, historical offsets, the date limits.
- The text rules: the allowed characters, the 40 characters, the 52 mm, the trimming, the date formats in English and Italian.
- The city search ranking and matching on a fixture city file; the time zone of a few fixed points.
- The STL writer: header, normals, little-endian layout, a closed manifold mesh, the same bytes twice.
- The size and order of the data files' headers; every figure entry found in `stars.json`.

### Test cases

Committed under `web/test/fixtures/dome/<case>/`: `case.json` (the inputs and every parameter, the instant, the time zone, the computed planets and Moon, the counts), `holes.csv` (the reference hole list) and, for some, `dome.stl.br` (the reference STL, Brotli-compressed; Node reads it with no extra package). The cases:

| Case | Sky | What it covers | STL |
| --- | --- | --- | --- |
| `northern-sky` | preset | the northern planisphere, the belt, shrinking | yes |
| `southern-sky` | preset | the southern planisphere | yes |
| `sydney` | 2030-12-30, Australia/Sydney | the Moon on the dome (32 degrees), southern summer time | yes |
| `tokyo` | 1969-07-17, Asia/Tokyo | the Moon below the horizon, a date before 1972 | no |
| `quito-low-moon` | 1999-12-24, America/Guayaquil, `mag_limit` 4.5 | the Moon between 0 and 20 degrees | no |
| `quito-high-moon` | 2000-05-13, America/Guayaquil | the Moon above 82 degrees | no |
| `reykjavik` | 2010-03-20, Atlantic/Reykjavik | the true sky (no highlighted constellations, `mag_limit` 5.5), a high latitude | no |
| `new-york` | 2026-07-04, America/New_York | a western longitude, summer time | no |
| `border` | 2025-06-21 at 45.99, 8.97, Europe/Zurich | a point near a time zone border, the text "Sweet dreams" | yes |

- **How they are made.** The two presets are the published domes. The seven others are being made by the owner for this purpose, and are delivered before the implementation needs them, with the same Python scripts and Fusion 360 template as the published domes, with Liberation Sans for the text, the full figure list, 21:00 local and Fusion's "High" mesh refinement. The original files use other field names and other names for figures, planets and zones; they are converted to the English format of `case.json` and `holes.csv` once, outside the repository, and the conversion is checked by comparing every value. The scripts themselves are not part of this repository.
- These are reference results of an independent implementation (the Python scripts and Fusion), never the output of the generator itself.
- Four STLs are committed (the two presets, `sydney` for the Moon's hole and `border` for lowercase text), 0.9 to 1.5 MB each compressed, 4.9 MB of fixtures in all; the others are compared by their hole lists and text only. All seven dated cases are at 21:00 local time with the full figure list.

### Acceptance

For every case:

- **Holes.** The generator's hole list and the reference have the same set of holes, matched by type and name (a few catalog names repeat: holes of the same type and name are paired by the smallest distance between centers, and a unit case has two such holes); each center within 0.01 mm (distance in 3D between the generator's center and the reference's, which is rounded to 0.001 mm), and each diameter, rounded to 0.01 mm as the reference is, within 0.01 mm. The counts (dropped, removed above 82 degrees, figures, planets, Moon) are equal.
- **Text.** The same string. For a case with an STL engraved in Liberation Sans, the letters are compared with the shape check below.
- **Arial text.** The published presets (and the private domes of the [local acceptance](#local-acceptance-of-the-private-domes)) were engraved in Arial. Arial has the advance widths of Liberation Sans but taller capitals (1467 against 1409 units), so at the same 4.5 mm capital height the Liberation Sans line is wider by the ratio 1467/1409 = 1.041 (NORTHERN SKY: 49.4 mm in the reference, 51.3 mm generated). Their text area (the band at `x > 80` with `|y| <= 27` and `7 <= z <= 16`, in the model's coordinates) is left out of the shape check. Instead the floor of the letters (vertices on the sphere moved by -0.5 along `x`) is compared end by end: each end of its extent along `y` in the generated STL, multiplied by 1409/1467, must be within 0.2 mm of the same end in the reference, and its lowest and highest `z` (the baseline and the top) within 0.2 mm. An end drawn by the digit 1 is not compared: Liberation Sans's "1" has a foot (156 to 1039 of its 2048 units wide) that Arial's has none of, so a line ending in "1" ends 0.85 mm earlier in Arial.
- **Ties.** A swap between two equal-priority stars in conflict is accepted and reported ([Ties](#ties-in-the-priority-order)).
- **Shape** (cases with an STL), tolerance **0.03 mm**:
  - every vertex of the reference STL is within 0.03 mm of the generated STL (distance from the point to the nearest triangle);
  - every vertex of the generated STL is within 0.03 mm of the exact surface of the solid as this specification defines it (the spheres, cones, tip, ceiling, band, rim, chamfers, notches, hole cylinders, letter walls and floor), never of the reference's triangles. The reference's own triangles sag by up to 0.08 mm, so they are not a measure of the true shape; their vertices lie exactly on it.
  - The reference STLs were exported with Fusion's "High" refinement: vertices on the true surfaces, triangle sag about 0.02 mm on average and 0.08 mm at most, edges of 2.3 to 2.8 mm (median) and 7.6 mm at most.
  - Around an accepted [tie swap](#ties-in-the-priority-order) the two domes have a different hole on purpose: reference vertices within the hole's radius plus 4.5 mm of either swapped hole's center are left out of the first check.
  - The tolerance changes only with the owner's agreement.
- **Islands.** No generated STL of any case has an island: the check run on the published domes, ported into the tests. An island is plastic the printer would lay down with nothing under it.
  1. Vertices closer than 0.001 mm are welded (coordinates rounded to the micrometer).
  2. A **candidate** is a vertex with no neighbor (a vertex sharing an edge) more than 0.0001 mm lower, so flat bottoms count too (a horizontal edge that starts in mid-air); with `z > 1.0` (above the bed's 1 mm); and with the part above it: the `z` components of the non-normalized normals of its faces, summed, are negative.
  3. For each candidate, the triangles whose centroid is within 4.0 mm of it are cut by the planes 0.2 mm and 0.4 mm above it. The segments are joined into chains (ends within 0.0001 mm), and the chain passing nearest to the candidate in `x, y` is taken; none within 1.0 mm means width 0. A chain is closed when its two ends are within 0.001 mm; its width is the largest distance between two of its points. An open chain leaves the 4 mm circle, so it is attached to the rest.
  4. An **island** is a candidate whose chain at 0.2 mm is closed and wider than 0.12 mm (narrower is too thin for the slicer to print and is noise of the sampling).
  5. The test's own fixtures include a small floating block with a flat bottom and a pointed one, both reported, and a dome with none.

### End to end (Playwright, Chromium)

Against the built site: the page loads with no outside request; the [Printables app tag](#the-printables-app-tag) is in the `<head>` the server returns; the two links to the full model (address, new tab, `rel`, never followed), the button in sight without scrolling at both widths; the search (a fixture city file), the coordinates and the time zone, a zone lookup that is slow, overtaken by a city or fails; a font that fails to load; a worker that fails, then a second press that builds; a new sky that shows nothing of the last one while it is computed; a sky that cannot be drawn; the map shown only after the button, with the tile server answered by the test with a fixture image, so no test ever reaches OpenStreetMap; the Moon warning in its three cases and its dialog, both answers; the presets; the text rules; the Advanced fold and its chevron; the map's hint, its tiles drawn inside its box and "Hide the map"; the short time label with the zone under it, level with the date; the reason under a disabled Download; the card order on a phone and the two columns on a wide screen; the empty preview's sentence in its middle, the short counts line and its fold; the privacy note and the folded sources opened from the footer; a download of a small dome and its file name; the Italian page; the keyboard; layout checks at 360 px and desktop in both themes. The web app's test of no outside request stays as it is and keeps covering the app's page.

### Reference screenshots

The page empty, with a sky, with the Moon warning, with each preset, in light and dark at both widths, and the Italian page, drawn inside the Playwright container with the fixture city file and no map tiles. Only synthetic places and dates appear in them.

## Local acceptance of the private domes

Seven older private domes made in Fusion are also references. Their dates and places are private: they never enter the repository, a commit, a pull request or a screenshot, and only pass or fail and numbers are reported.

1. The owner keeps their files (hole list, info file, STL) outside the repository. A one-off script, also outside the repository, converts them into the English case format in a temporary folder outside the repository, with the **original** figure set and each dome's own parameters.
2. `just dome-acceptance <folder>` (or `make dome-acceptance FOLDER=<folder>`) runs the same comparison as the CI cases on every case of that folder and prints, per case, only an index, pass or fail, the hole counts and the largest center, diameter and shape differences.
3. These seven were engraved in Arial, not Liberation Sans, and their text is compared as the [Arial text](#acceptance) of the presets is.
4. The result is run before the pull request is opened and its numbers are reported to the owner.

## Limits

| Limit | Value |
| --- | --- |
| Dates | 1900-01-01 to 2050-12-31 |
| Faintest stars | 3.0 to 6.0, steps of 0.1 |
| Text | 1 line, 0 to 40 characters, at most 52 mm at 4.5 mm high |
| City suggestions | 8 |
| City file | 1,000 KB gzip |
| Search keystroke | 50 ms (CPU slowed 4 times) |
| One dome built | 10 s (CPU slowed 4 times) |
| Hole tolerance | 0.01 mm (center and diameter) |
| Shape tolerance | 0.03 mm |
| STL chord error | 0.01 mm (0.02 if the file passes 20 MB) |
| Island width | 0.12 mm, layers of 0.2 mm |
| Initial JavaScript | 150 KB gzip |
| On demand for one dome | 3,000 KB gzip |
