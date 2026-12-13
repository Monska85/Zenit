# 8. Star dome generator

Date: 2026-12-01

Status: accepted; amends the outside-request rule of [ADR 0003](0003-web-app.md) decision 9 for the generator page only; decision 1 amended 2026-12-13 (the web app links to the page)

## Context

The domes of Zenit have been made so far with Python scripts (the holes of a sky) and Fusion 360 (the solid and its STL), on the owner's computer. Nine domes exist: seven private domes of dates and places and the two constellation domes, Northern sky and Southern sky, published with the project. Anyone who prints a Zenit should be able to make the dome of their own date and place, with no CAD program, no account and no cost to anyone.

The constraints that shape this decision:

- No server, no paid service, no API key: the project's site is static, on GitHub Pages ([ADR 0003](0003-web-app.md)).
- The web app sends nothing outside its site and the board, enforced by a content security policy and a test. The board serves the same app from its 512 KB `www` partition ([ADR 0005](0005-web-app-partition.md)).
- The generator must reproduce the nine existing domes: holes within 0.01 mm, the same text, the shape within 0.03 mm.
- The reference holes come from skyfield 1.55 with the JPL DE421 ephemeris and the HYG 4.0 catalog (proper motion, apparent positions, no refraction).
- Everything the generator and its tests need must live in this repository, in English, and the source folder of the work will be deleted. Seven of the reference domes are private.
- The project's text is GPL-3.0-or-later; data and fonts must allow being shipped with it.

## Decision

1. **A second page of the web app's site,** (this decision also adds a namespace `dome` to [ADR 0007](0007-translations.md) decision 2, loaded only by the generator's entry) `web/dome/index.html`, a separate Vite build of the same project (`vite build --mode dome`, run after the app's build), published on GitHub Pages at `<site>/dome/` and reached by a direct link (amended 2026-12-13: and by two links of the web app, its footer and its Privacy page, which use the site's absolute address so that the app a board serves sends the user to the site; [Star dome link](../web/web-app-v1.md#star-dome-link)). It reuses the web app's React components, theme, language choice and catalogs in its source, and carries its own copy of them in its own chunks under `dome/`, so the web app's build stays as it was: one entry, the same chunks. A second entry of the app's build was the first design; it split the code both pages share into chunks of their own and grew the board's image (decided by the owner on 2026-12-03). **It is never in the board's `www` image:** `tools/web_image.py` packs only the app's own files, never a path under `dome/`, and its test checks it.
2. **Everything in the browser.** The sky, the holes, the solid and the STL are computed in the page (the solid in a module worker) and the file is saved from memory. No server.
3. **Astronomy with astronomy-engine** (MIT), plus our own code for the star positions at the date (proper motion, aberration, the rotation to the horizon, after skyfield's definitions) and the planet magnitudes (Mallama and Hilton 2018, as skyfield 1.55 computes them). astronomy-engine is small, has no dependencies, and gives precession, nutation, aberration and Earth rotation well inside the tolerance for stars. Its planets and Moon are about one arcminute accurate, which is 0.026 mm on the dome: the first implementation task measures them against the references, and if they miss the 0.01 mm tolerance the page carries a slice of DE421 for those bodies over 1900 to 2050 and evaluates it itself.
4. **The solid with manifold-3d** (Apache-2.0, WebAssembly): revolve the profile with the rim's chamfers in it, subtract the hole cylinders, the engraved text and the notches. Its booleans are robust on hundreds of small cylinders and its output is a closed manifold mesh, so every STL it writes can be printed.
5. **The text with opentype.js** (MIT) and **Liberation Sans** (SIL OFL 1.1), which has Arial's metrics, so a date or a name takes the same room as on the domes made in Fusion with Arial. Glyph outlines are extruded along `x` and engraved 0.5 mm as Fusion did.
6. **Place without a server:** a city list from GeoNames (CC BY 4.0, places above 5,000 people, with their time zone and their English and Italian names) shipped as a static file and searched in the page; a Leaflet map with OpenStreetMap tiles to see and move the point, loaded only when the person asks for it; coordinates shown and editable; the time zone of a point from `@photostructure/tz-lookup` (CC0-1.0), offline; local time to UTC through the browser's `Intl`.
7. **The one outside request, scoped to this page:** OpenStreetMap's tiles, after the "Show on a map" button that says the tile servers see the area looked at. The generator page has its own content security policy (tiles from `https://tile.openstreetmap.org` only, and `'wasm-unsafe-eval'` for manifold-3d). The web app's policy, its test of no outside request and the board's page do not change. The tests never reach OpenStreetMap: they answer the tile requests themselves.
8. **Nothing in the address and nothing stored:** no URL parameters and no saved configuration; a reload starts from the defaults.
9. **Data made by tools, not by hand:** the star file from HYG 4.0 (downloaded from a pinned commit and checked by SHA-256, CC BY-SA 4.0, and the written file stays CC BY-SA 4.0) and the city file from GeoNames (no versions are published, so the tool records the date and the checksums). Tools use the standard library, keep no download in the repository, and are run by hand; CI downloads nothing. DE421 is downloaded the same way only if decision 3 needs it.
10. **The hole rules and the geometry are written out in the specification,** every parameter and dimension, in English, so the generator can be maintained with no other source. The Python scripts are not copied into the repository.
11. **Acceptance against the existing domes.** Nine committed test cases (the two presets and seven domes the owner is making for the purpose, with Liberation Sans) are compared in CI: holes within 0.01 mm, the same text, every reference STL vertex within 0.03 mm of the generated STL and every generated vertex within 0.03 mm of the exact surface, and no island. The seven private domes are compared only on the owner's computer, from files kept outside the repository, and only numbers are reported.
12. **Defaults decided with the owner:** 21:00 local time; the date as the engraved text in the browser's format, freely editable; planets on and the Moon off; a Moon that is not on the dome at that time is reported and the dome is made without it only after the person confirms; the Advanced fold has the faintest stars and the highlighted constellations; new domes use the full figure list; English and Italian.

## Rejected options

- **Google Maps** for the place: a visible API key, a billing account, cookies and the consent they need.
- **Nominatim** for the city search: its usage policy forbids autocomplete.
- **Arial** for the text: it cannot be shipped with a web page. Precomputed Arial outlines: no free text, and a doubtful license.
- **Generating on a server** (a function or a container that runs the Python scripts and Fusion or a CAD kernel): it costs money, needs an account and sends the person's date and place to a server.
- **The Python scripts in the repository,** translated or not, or run in the browser with Pyodide: a second implementation to maintain, megabytes of Python packages for the page, and Fusion would still be needed for the solid.
- **URL parameters** for a shareable configuration: the owner chose no links with the date and place in them.
- **skyfield's full model in JavaScript** (the IAU 2000A nutation and the whole DE421): more code and data than the tolerance needs for stars; it stays the fallback for the planets and the Moon only, if the measurement asks for it.
- **OpenSCAD or JSCAD** for the solid: JSCAD's booleans on hundreds of cylinders are slow and do not guarantee a manifold result; OpenSCAD compiled to WebAssembly is far larger than manifold-3d, which it uses inside anyway.
- **Embedding the generator in the web app's page:** its data, the solid's WebAssembly and the map exception would reach the board's image and the board's privacy rule.

## Consequences

- Anyone can make a dome for any place and date from 1900 to 2050 with a browser, and the result matches what the scripts and Fusion made.
- The site has a second page with a different privacy rule: the map can tell OpenStreetMap the area someone looks at, and only after a button that says so. The web app's privacy page gets one sentence about it, which also reaches the board's page with the next web release.
- The repository grows by the data files (stars, cities, the font), the test cases and a few compressed STLs.
- New dependencies of the web app: astronomy-engine, manifold-3d, opentype.js, Leaflet and `@photostructure/tz-lookup`, with their notices. manifold-3d's npm package pulls packages for its command line tools that the page does not bundle; they are installed but never shipped.
- A change to the hole rules or the geometry is a change to the specification first, and the reference cases tell whether it still reproduces the published domes.
