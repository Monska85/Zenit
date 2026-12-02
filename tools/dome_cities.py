#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The city file of the star dome generator (docs/web/dome-generator-v1.md#city-file).

    tools/dome_cities.py write [--source FOLDER] [--date YYYY-MM-DD]
        Make web/src/dome/data/cities.json from GeoNames: cities15000.zip, admin1CodesASCII.txt and
        alternateNamesV2.zip. Without --source the three files are downloaded into a temporary folder and removed
        afterwards. The header records the download date (with --source, --date or the day cities15000.zip was last
        changed, UTC) and the SHA-256 of each file. Prints what changed against the committed file, by GeoNames id.

    tools/dome_cities.py check --source FOLDER --date YYYY-MM-DD
        Fail unless the committed cities.json is what `write` makes from that folder and date.

GeoNames publishes no versions and changes these files often, so there is no pinned checksum: the committed file is
what is reviewed, with the summary `write` prints. Columns in a fixed order and number formatting, so the same source
gives the same bytes. GeoNames is licensed CC BY 4.0. Standard library only; CI never downloads anything.
"""

import argparse
import datetime
import hashlib
import io
import json
import math
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "src" / "dome" / "data" / "cities.json"

BASE = "https://download.geonames.org/export/dump/"
CITIES = "cities15000.zip"
REGIONS = "admin1CodesASCII.txt"
NAMES = "alternateNamesV2.zip"
FILES = [CITIES, REGIONS, NAMES]
LANGUAGES = ("en", "it")


class CityError(Exception):
    pass


def member(data, name):
    """The text file `name` inside the zip archive `data`, as a stream of lines."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
        return io.TextIOWrapper(archive.open(name), encoding="utf-8", newline="")
    except (zipfile.BadZipFile, KeyError) as error:
        raise CityError(f"no {name} in its archive") from error


def coordinate(text, field, place):
    try:
        value = float(text)
    except ValueError as error:
        raise CityError(f"place {place}: {field} is not a number") from error
    limit = 90 if field == "latitude" else 180
    if not -limit <= value <= limit:
        raise CityError(f"place {place}: {field} {value} is out of range")
    return value


def read_cities(data):
    """The places of cities15000.txt by GeoNames id."""
    places = {}
    for number, line in enumerate(member(data, "cities15000.txt"), 1):
        line = line.rstrip("\r\n")
        if not line:
            continue
        f = line.split("\t")
        if len(f) < 19:
            raise CityError(f"cities15000.txt line {number} has {len(f)} fields, not 19")
        try:
            place = int(f[0])
            population = int(f[14] or 0)
        except ValueError as error:
            raise CityError(f"cities15000.txt line {number}: the id or the population is not a number") from error
        if not f[1] or not f[8] or not f[17]:
            raise CityError(f"place {place}: no name, country or time zone")
        places[place] = {
            "id": place,
            "name": f[1],
            "admin1": f"{f[8]}.{f[10]}",
            "country": f[8],
            "lat": coordinate(f[4], "latitude", place),
            "lon": coordinate(f[5], "longitude", place),
            "zone": f[17],
            "population": population,
        }
    if not places:
        raise CityError("cities15000.txt has no place")
    return places


def read_regions(data):
    """First-level division names by "country.code"."""
    regions = {}
    for line in data.decode("utf-8").splitlines():
        f = line.split("\t")
        if len(f) >= 2 and f[0]:
            regions[f[0]] = f[1]
    return regions


def read_names(data, places):
    """The English and Italian names of the places, not colloquial and not historic, by GeoNames id."""
    names = {}
    for line in member(data, "alternateNamesV2.txt"):
        f = line.rstrip("\r\n").split("\t")
        if len(f) < 8 or f[2] not in LANGUAGES or f[6] == "1" or f[7] == "1" or (len(f) > 9 and f[9]):
            continue
        try:
            place = int(f[1])
        except ValueError:
            continue
        if place in places and f[3] and f[3] != places[place]["name"]:
            names.setdefault(place, set()).add(f[3])
    return names


def significant(population):
    """The population rounded to 2 significant figures, so a refresh does not change the file for every census."""
    if population <= 0:
        return 0
    step = 10 ** max(0, len(str(population)) - 2)
    return (population + step // 2) // step * step


def deltas(values):
    return [values[0]] + [values[i] - values[i - 1] for i in range(1, len(values))] if values else []


def text(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def render(sources, date):
    """cities.json from the three files' bytes. The places are sorted by country, region and GeoNames id and written
    as columns, one line each, to fit the page's budget: the ids and the coordinates (integers of 1/10,000 degree) as
    differences from the place before, the regions as a table with how many places each has in a row, the zones as
    indexes of a table."""
    places = read_cities(sources[CITIES])
    region_names = read_regions(sources[REGIONS])
    names = read_names(sources[NAMES], places)
    rows = sorted(places.values(), key=lambda p: (p["country"], region_names.get(p["admin1"]) or "", p["id"]))
    regions, runs = [], []
    for p in rows:
        key = [p["country"], region_names.get(p["admin1"]) or ""]
        if regions and regions[-1] == key:
            runs[-1] += 1
        else:
            regions.append(key)
            runs.append(1)
    zones = sorted({p["zone"] for p in rows})
    index = {zone: i for i, zone in enumerate(zones)}
    header = {
        "source": "GeoNames: " + ", ".join(FILES),
        "url": BASE,
        "downloaded": date,
        "sha256": {name: hashlib.sha256(sources[name]).hexdigest() for name in FILES},
        "license": "CC BY 4.0",
        "comment": "Made by tools/dome_cities.py; do not edit. Places of more than 15,000 people, with their English "
        "and Italian names and the population to 2 significant figures.",
        "format": 1,
    }
    columns = {
        "regions": regions,
        "runs": runs,
        "zones": zones,
        "id": deltas([p["id"] for p in rows]),
        "name": [p["name"] for p in rows],
        "names": [sorted(names.get(p["id"], ())) for p in rows],
        "lat": deltas([round(p["lat"] * 10_000) for p in rows]),
        "lon": deltas([round(p["lon"] * 10_000) for p in rows]),
        "zone": [index[p["zone"]] for p in rows],
        "population": [significant(p["population"]) for p in rows],
    }
    head = json.dumps(header, ensure_ascii=False, separators=(",", ":"))[:-1]
    body = ",\n".join(f"{text(key)}:{text(value)}" for key, value in columns.items())
    return head + ",\n" + body + "\n}\n"


def decode(file_text):
    """The places of a cities.json, by GeoNames id, as the page reads them."""
    data = json.loads(file_text)
    out, place, lat, lon, row = {}, 0, 0, 0, 0
    for (country, region), run in zip(data["regions"], data["runs"]):
        for _ in range(run):
            place += data["id"][row]
            lat += data["lat"][row]
            lon += data["lon"][row]
            out[place] = {"id": place, "name": data["name"][row], "region": region or None, "country": country,
                          "lat": lat / 10_000, "lon": lon / 10_000, "zone": data["zones"][data["zone"][row]],
                          "population": data["population"][row], "names": data["names"][row]}
            row += 1
    if row != len(data["name"]):
        raise CityError("the region runs do not add up to the places")
    return out


def kilometers(a, b):
    """Great-circle distance between two (lat, lon) points on a sphere of the Earth's mean radius."""
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371.0 * math.asin(min(1.0, math.sqrt(h)))


def summary(old_text, new_text):
    """What a refresh changes, by GeoNames id: added, removed, moved more than 1 km, zone changed."""
    old, new = decode(old_text), decode(new_text)
    added = sorted(new.keys() - old.keys())
    removed = sorted(old.keys() - new.keys())
    common = sorted(old.keys() & new.keys())
    moved = [i for i in common if kilometers((old[i]["lat"], old[i]["lon"]), (new[i]["lat"], new[i]["lon"])) > 1.0]
    zone = [i for i in common if old[i]["zone"] != new[i]["zone"]]
    lines = [f"{len(new)} places: {len(added)} added, {len(removed)} removed, {len(moved)} moved more than 1 km, "
             f"{len(zone)} with another time zone"]
    for label, ids, table in (("added", added, new), ("removed", removed, old), ("moved", moved, new),
                              ("zone changed", zone, new)):
        for i in ids:
            lines.append(f"  {label}: {i} {table[i]['name']} ({table[i]['country']})")
    return "\n".join(lines)


def download(folder):
    for name in FILES:
        with urllib.request.urlopen(BASE + name, timeout=600) as reply:
            (folder / name).write_bytes(reply.read())


def read_sources(folder):
    try:
        return {name: (folder / name).read_bytes() for name in FILES}
    except OSError as error:
        raise CityError(f"cannot read {error.filename}") from error


def main(argv=None):
    parser = argparse.ArgumentParser(description="The city file of the star dome generator")
    sub = parser.add_subparsers(dest="command", required=True)
    write = sub.add_parser("write")
    write.add_argument("--source", type=Path)
    write.add_argument("--date")
    check = sub.add_parser("check")
    check.add_argument("--source", type=Path, required=True)
    check.add_argument("--date", required=True)
    args = parser.parse_args(argv)
    try:
        if args.date is not None:
            datetime.date.fromisoformat(args.date)
        if args.source is not None:
            sources = read_sources(args.source)
            mtime = (args.source / CITIES).stat().st_mtime
            date = args.date or datetime.datetime.fromtimestamp(mtime, datetime.timezone.utc).date().isoformat()
        else:
            with tempfile.TemporaryDirectory() as folder:
                download(Path(folder))
                sources = read_sources(Path(folder))
            date = args.date or datetime.datetime.now(datetime.timezone.utc).date().isoformat()
        result = render(sources, date)
    except (CityError, OSError, ValueError) as error:
        print(f"dome_cities: {error}", file=sys.stderr)
        return 1
    if args.command == "write":
        if OUT.exists():
            try:
                print(summary(OUT.read_text(encoding="utf-8"), result))
            except (CityError, KeyError, ValueError, TypeError):
                print("the committed file has another format: no summary")
        OUT.write_text(result, encoding="utf-8")
        print(f"wrote {OUT.relative_to(ROOT)}: {len(decode(result))} places")
        return 0
    if not OUT.exists() or OUT.read_text(encoding="utf-8") != result:
        print(f"dome_cities: {OUT.relative_to(ROOT)} is not what `write` makes", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
