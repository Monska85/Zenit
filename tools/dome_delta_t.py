#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The Delta T table of the star dome generator (docs/web/dome-generator-v1.md#time).

    tools/dome_delta_t.py write
        Make web/src/dome/data/delta-t.json: Delta T (TT - UT1, seconds) on the first day of every month from
        1899-12 to 2051-02, sampled from skyfield 1.55's built-in time scale (its IERS values and its long-term model),
        the time scale of the reference domes. Needs skyfield 1.55 installed; CI never runs it.

    tools/dome_delta_t.py check
        Also needs skyfield: fail unless the committed table is what `write` makes, and unless linear interpolation
        of the table is within 0.05 s of skyfield's Delta T on every day of the range.

The page interpolates the table linearly in Terrestrial Time.
"""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "src" / "dome" / "data" / "delta-t.json"
SKYFIELD = "1.55"
FIRST = (1899, 12)
LAST = (2051, 2)
TOLERANCE_S = 0.05


def months():
    year, month = FIRST
    while (year, month) <= LAST:
        yield year, month
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)


def timescale():
    try:
        import skyfield
        from skyfield.api import load
    except ImportError as error:
        raise SystemExit("dome_delta_t: needs skyfield " + SKYFIELD) from error
    if skyfield.__version__ != SKYFIELD:
        raise SystemExit(f"dome_delta_t: needs skyfield {SKYFIELD}, found {skyfield.__version__}")
    return load.timescale(builtin=True)


def table(ts):
    """[[TT days from J2000.0, Delta T seconds], ...] at 00:00 TT of every first of the month."""
    rows = []
    for year, month in months():
        t = ts.tt(year, month, 1)
        rows.append([round(float(t.tt) - 2451545.0, 1), round(float(t.delta_t), 4)])
    return rows


def render(rows):
    header = {
        "source": f"skyfield {SKYFIELD} built-in Delta T (load.timescale(builtin=True))",
        "comment": "Made by tools/dome_delta_t.py; do not edit. [TT days from J2000.0, Delta T in seconds], monthly.",
    }
    head = json.dumps(header, separators=(",", ":"))[:-1]
    return head + ',"rows":[\n' + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]}\n"


def interpolate(rows, day):
    """Delta T at `day` (TT days from J2000.0), linear between the table's rows."""
    lo, hi = 0, len(rows) - 1
    if not rows[lo][0] <= day <= rows[hi][0]:
        raise ValueError(f"day {day} is outside the table")
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if rows[mid][0] <= day:
            lo = mid
        else:
            hi = mid
    (d0, v0), (d1, v1) = rows[lo], rows[hi]
    return v0 + (v1 - v0) * (day - d0) / (d1 - d0)


def worst_error(rows, delta_t, days):
    """The largest difference between the interpolated table and `delta_t(day)` over `days`."""
    return max(abs(interpolate(rows, d) - delta_t(d)) for d in days)


def main(argv=None):
    parser = argparse.ArgumentParser(description="The Delta T table of the star dome generator")
    parser.add_argument("command", choices=["write", "check"])
    args = parser.parse_args(argv)
    ts = timescale()
    rows = table(ts)
    text = render(rows)
    if args.command == "write":
        OUT.write_text(text, encoding="utf-8")
        print(f"wrote {OUT.relative_to(ROOT)}: {len(rows)} months")
        return 0
    if OUT.read_text(encoding="utf-8") != text:
        print(f"dome_delta_t: {OUT.relative_to(ROOT)} is not what `write` makes", file=sys.stderr)
        return 1
    import numpy

    days = numpy.arange(rows[0][0], rows[-1][0], 1.0)
    exact = ts.tt_jd(days + 2451545.0).delta_t
    worst = max(abs(interpolate(rows, float(d)) - float(e)) for d, e in zip(days, exact))
    print(f"largest difference from skyfield: {worst:.4f} s")
    if worst > TOLERANCE_S:
        print(f"dome_delta_t: interpolation misses skyfield by {worst:.4f} s", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
