#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The star file of the star dome generator (docs/web/dome-generator-v1.md#star-file).

    tools/dome_stars.py write [--source hygdata_v40.csv.gz]
        Make web/src/dome/data/stars.json from HYG 4.0. Without --source the catalog is downloaded from the pinned
        address into a temporary folder and removed afterwards. Either way its SHA-256 must be the pinned one.

    tools/dome_stars.py check --source hygdata_v40.csv.gz
        Fail unless the committed stars.json is what `write` makes from that file.

The file holds every catalog row but the Sun with a magnitude of at most 6.0, plus every star a figure of
web/src/dome/data/figures.json names, in catalog order, with the catalog's own values (no rounding). HYG is licensed
CC BY-SA 4.0, and so is the written file. Standard library only; CI never downloads anything.
"""

import argparse
import csv
import gzip
import hashlib
import io
import json
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "src" / "dome" / "data" / "stars.json"
FIGURES = ROOT / "web" / "src" / "dome" / "data" / "figures.json"

COMMIT = "e4fd9c95381c6b5f34e465259cb4d2e1a7ff2e09"
URL = f"https://raw.githubusercontent.com/astronexus/HYG-Database/{COMMIT}/hyg/CURRENT/hygdata_v40.csv.gz"
SHA256 = "8e3ff9e67445e558a759b117910850cff1b1d4d492f45f715c2ee2db3d869bac"
# The faintest magnitude the page's slider reaches
MAG_MAX = 6.0
COLUMNS = ["id", "hip", "proper", "bayer", "con", "ra", "dec", "pmra", "pmdec", "mag"]


class StarError(Exception):
    pass


def number(text, field, row_id, optional=False):
    if text == "":
        if optional:
            return None
        raise StarError(f"row {row_id}: {field} is empty")
    try:
        value = float(text)
    except ValueError as error:
        raise StarError(f"row {row_id}: {field} is not a number") from error
    return int(value) if field in ("id", "hip") else value


def read_catalog(data):
    """The catalog's rows as dictionaries of the columns kept, the Sun (id 0) left out."""
    try:
        text = gzip.decompress(data).decode("utf-8")
    except (OSError, UnicodeDecodeError) as error:
        raise StarError("the catalog is not a gzip file of UTF-8 text") from error
    reader = csv.DictReader(io.StringIO(text))
    missing = [c for c in COLUMNS if c not in (reader.fieldnames or [])]
    if missing:
        raise StarError(f"the catalog has no column {', '.join(missing)}")
    rows = []
    for raw in reader:
        row_id = raw["id"]
        row = {
            "id": number(raw["id"], "id", row_id),
            "hip": number(raw["hip"], "hip", row_id, optional=True),
            "proper": raw["proper"] or None,
            "bayer": raw["bayer"] or None,
            "con": raw["con"] or None,
            "ra": number(raw["ra"], "ra", row_id),
            "dec": number(raw["dec"], "dec", row_id),
            "pmra": number(raw["pmra"], "pmra", row_id, optional=True),
            "pmdec": number(raw["pmdec"], "pmdec", row_id, optional=True),
            "mag": number(raw["mag"], "mag", row_id),
        }
        if row["id"] != 0:
            rows.append(row)
    return rows


def figure_stars(rows, figures):
    """The ids of the stars the figures name: per entry, the brightest row of that constellation whose `bayer` or
    `proper` is the entry, the first on a tie. Fails when an entry finds no row."""
    by_con = {}
    for row in rows:
        by_con.setdefault(row["con"], []).append(row)
    ids, missing = set(), []
    for figure in figures:
        for entry in figure["stars"]:
            found = [r for r in by_con.get(figure["con"], []) if entry in (r["bayer"], r["proper"])]
            if not found:
                missing.append(f"{figure['con']} {entry}")
                continue
            ids.add(min(found, key=lambda r: r["mag"])["id"])
    if missing:
        raise StarError(f"no star for {', '.join(missing)}")
    return ids


def render(data):
    """stars.json from the catalog's bytes: a header, then one star per line."""
    digest = hashlib.sha256(data).hexdigest()
    if digest != SHA256:
        raise StarError(f"the catalog's SHA-256 is {digest}, not the pinned {SHA256}")
    rows = read_catalog(data)
    figures = json.loads(FIGURES.read_text(encoding="utf-8"))["figures"]
    keep = figure_stars(rows, figures)
    stars = [r for r in rows if r["mag"] <= MAG_MAX or r["id"] in keep]
    header = {
        "source": "HYG 4.0, hygdata_v40.csv.gz",
        "url": URL,
        "sha256": SHA256,
        "license": "CC BY-SA 4.0",
        "comment": "Made by tools/dome_stars.py; do not edit. Every star but the Sun with mag <= 6.0, and every figure star.",
        "columns": COLUMNS,
    }
    lines = [json.dumps([r[c] for c in COLUMNS], ensure_ascii=False, separators=(",", ":")) for r in stars]
    head = json.dumps(header, ensure_ascii=False, separators=(",", ":"))[:-1]
    return head + ',"rows":[\n' + ",\n".join(lines) + "\n]}\n"


def download():
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "hygdata_v40.csv.gz"
        with urllib.request.urlopen(URL, timeout=120) as reply:
            path.write_bytes(reply.read())
        return path.read_bytes()


def main(argv=None):
    parser = argparse.ArgumentParser(description="The star file of the star dome generator")
    sub = parser.add_subparsers(dest="command", required=True)
    write = sub.add_parser("write")
    write.add_argument("--source", type=Path)
    check = sub.add_parser("check")
    check.add_argument("--source", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        data = args.source.read_bytes() if args.source else download()
        text = render(data)
    except (StarError, OSError) as error:
        print(f"dome_stars: {error}", file=sys.stderr)
        return 1
    if args.command == "write":
        OUT.write_text(text, encoding="utf-8")
        print(f"wrote {OUT.relative_to(ROOT)}: {text.count(chr(10)) - 2} stars")
        return 0
    if OUT.read_text(encoding="utf-8") != text:
        print(f"dome_stars: {OUT.relative_to(ROOT)} is not what `write` makes", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
