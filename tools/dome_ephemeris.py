#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The compact planet ephemeris of the star dome generator (docs/web/dome-generator-v1.md#planets).

    tools/dome_ephemeris.py write [--source de421.bsp]
        Make web/src/dome/data/ephemeris.bin from JPL's DE421: the barycentric positions of the Sun, Mercury, Venus,
        the Earth-Moon barycenter, Mars and the Jupiter, Saturn, Uranus and Neptune systems, and the Earth from the
        Earth-Moon barycenter, from 1899-12-01 to 2051-01-01, refitted as Chebyshev series stored as 32-bit floats.
        Without --source the file is downloaded from the pinned address into a temporary folder. Its SHA-256 must be
        the pinned one. Needs numpy and jplephem (skyfield's own reader); CI never runs it.

    tools/dome_ephemeris.py check --source de421.bsp
        Fail unless the committed file is what `write` makes, and unless every body is within its tolerance of DE421
        at 20,000 random instants.

Each body's tolerance is 0.1 arcsecond at its smallest distance from the Earth (0.4 AU for the Earth itself and the
Earth-Moon barycenter, which move every other body's direction), so the page's positions stay far inside the 0.01 mm
hole tolerance. For each body the tool picks the interval and degree that reach the tolerance with the fewest
coefficients.

The file: the 4 bytes "ZEP1", a 32-bit little-endian length, that many bytes of UTF-8 JSON (the header), padding to
a multiple of 4, then the coefficients as little-endian 32-bit floats. The header lists, per body, its NAIF center and
target, the first day (TT days from J2000.0), the interval in days, the number of intervals, the degree and the offset
of its first float; each interval holds the x coefficients, then y, then z, in AU.
"""

import argparse
import hashlib
import json
import struct
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "src" / "dome" / "data" / "ephemeris.bin"

URL = "https://ssd.jpl.nasa.gov/ftp/eph/planets/bsp/de421.bsp"
SHA256 = "a20a7139da04cbc462454634918e9a9ca69127044e2cc9d4f9c16e238d2deedc"
J2000_JD = 2451545.0
AU_KM = 149597870.700
FIRST_DAY = -36555.5  # 1899-12-01 00:00 TT
LAST_DAY = 18628.5  # 2051-01-02 00:00 TT, a day past the last date
ARCSEC = 4.84813681109536e-6

# (center, target, name, smallest distance from the Earth in AU)
BODIES = [
    (0, 10, "Sun", 0.98),
    (0, 1, "Mercury", 0.55),
    (0, 2, "Venus", 0.26),
    (0, 3, "Earth-Moon barycenter", 0.4),
    (3, 399, "Earth", 0.4),
    (0, 4, "Mars", 0.37),
    (0, 5, "Jupiter", 3.9),
    (0, 6, "Saturn", 7.9),
    (0, 7, "Uranus", 17.2),
    (0, 8, "Neptune", 28.7),
]
INTERVALS = (4, 8, 16, 32, 64, 128, 256, 512)
DEGREES = range(5, 19)


def numpy_and_spk():
    try:
        import numpy
        from jplephem.spk import SPK
    except ImportError as error:
        raise SystemExit("dome_ephemeris: needs numpy and jplephem (pip install skyfield==1.55)") from error
    return numpy, SPK


def tolerance(distance_au):
    return 0.1 * ARCSEC * distance_au


def fit(np, position, first, interval, count, degree):
    """Chebyshev coefficients (count, 3, degree + 1) of `position(days) -> (3, n) AU` on each interval, as float32."""
    k = np.arange(degree + 1)
    nodes = np.cos(np.pi * (k + 0.5) / (degree + 1))
    starts = first + interval * np.arange(count)
    days = (starts[:, None] + (nodes[None, :] + 1) * interval / 2).ravel()
    values = position(days).reshape(3, count, degree + 1).transpose(1, 0, 2)
    basis = np.cos(np.pi * np.outer(k + 0.5, k) / (degree + 1))
    coefficients = values @ basis * (2.0 / (degree + 1))
    coefficients[..., 0] /= 2
    return coefficients.astype(np.float32)


def evaluate(np, coefficients, first, interval, days):
    """Positions (3, n) from the coefficients at `days`."""
    count = coefficients.shape[0]
    index = np.clip(((days - first) // interval).astype(int), 0, count - 1)
    x = 2 * (days - (first + index * interval)) / interval - 1
    c = coefficients[index].astype(np.float64)  # (n, 3, degree + 1)
    degree = c.shape[2] - 1
    b1 = np.zeros(c.shape[:2])
    b2 = np.zeros(c.shape[:2])
    for j in range(degree, 0, -1):
        b1, b2 = 2 * x[:, None] * b1 - b2 + c[:, :, j], b1
    return (x[:, None] * b1 - b2 + c[:, :, 0]).T


def body_position(kernel, center, target):
    segment = kernel[center, target]
    return lambda days: segment.compute(days + J2000_JD) / AU_KM


def best_fit(np, position, limit):
    """The (interval, degree, coefficients) with the fewest floats whose error stays within `limit`."""
    span = LAST_DAY - FIRST_DAY
    probe = np.random.default_rng(1).uniform(FIRST_DAY, LAST_DAY, 4000)
    exact = position(probe)
    best = None
    for interval in INTERVALS:
        count = int(np.ceil(span / interval))
        for degree in DEGREES:
            size = count * 3 * (degree + 1)
            if best is not None and size >= best[0]:
                break
            c = fit(np, position, FIRST_DAY, interval, count, degree)
            error = np.max(np.linalg.norm(evaluate(np, c, FIRST_DAY, interval, probe) - exact, axis=0))
            if error <= 0.8 * limit:  # margin: the check probes 5 times more instants
                best = (size, interval, degree, c)
                break
    if best is None:
        raise SystemExit("dome_ephemeris: no interval and degree reach the tolerance")
    return best[1:]


def render(np, kernel):
    header = {
        "source": "JPL DE421",
        "url": URL,
        "sha256": SHA256,
        "comment": "Made by tools/dome_ephemeris.py; do not edit. Positions in AU, TT days from J2000.0.",
        "bodies": [],
    }
    blocks, offset = [], 0
    for center, target, name, distance in BODIES:
        interval, degree, c = best_fit(np, body_position(kernel, center, target), tolerance(distance))
        header["bodies"].append(
            {"name": name, "center": center, "target": target, "first": FIRST_DAY, "interval": interval,
             "count": c.shape[0], "degree": degree, "offset": offset}
        )
        blocks.append(c.astype("<f4").tobytes())
        offset += c.size
    text = json.dumps(header, separators=(",", ":")).encode("utf-8")
    text += b" " * (-(8 + len(text)) % 4)
    return b"ZEP1" + struct.pack("<I", len(text)) + text + b"".join(blocks)


def read(np, data):
    """The header and the coefficients of each body from a file `render` made."""
    if data[:4] != b"ZEP1":
        raise ValueError("not an ephemeris file")
    (length,) = struct.unpack("<I", data[4:8])
    header = json.loads(data[8 : 8 + length])
    floats = np.frombuffer(data[8 + length :], dtype="<f4")
    out = []
    for body in header["bodies"]:
        n = body["count"] * 3 * (body["degree"] + 1)
        out.append((body, floats[body["offset"] : body["offset"] + n].reshape(body["count"], 3, body["degree"] + 1)))
    return header, out


def source_bytes(path):
    if path:
        data = path.read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=300) as reply:
            data = reply.read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != SHA256:
        raise SystemExit(f"dome_ephemeris: the SHA-256 of DE421 is {digest}, not the pinned {SHA256}")
    return data


def main(argv=None):
    parser = argparse.ArgumentParser(description="The compact planet ephemeris of the star dome generator")
    parser.add_argument("command", choices=["write", "check"])
    parser.add_argument("--source", type=Path)
    args = parser.parse_args(argv)
    if args.command == "check" and not args.source:
        parser.error("check needs --source")
    np, SPK = numpy_and_spk()
    data = source_bytes(args.source)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "de421.bsp"
        path.write_bytes(data)
        kernel = SPK.open(str(path))
        try:
            made = render(np, kernel)
            if args.command == "write":
                OUT.write_bytes(made)
                print(f"wrote {OUT.relative_to(ROOT)}: {len(made)} bytes")
                return 0
            if OUT.read_bytes() != made:
                print(f"dome_ephemeris: {OUT.relative_to(ROOT)} is not what `write` makes", file=sys.stderr)
                return 1
            _, bodies = read(np, made)
            days = np.random.default_rng(2).uniform(FIRST_DAY, LAST_DAY, 20000)
            failed = False
            for (body, c), (center, target, name, distance) in zip(bodies, BODIES):
                exact = body_position(kernel, center, target)(days)
                error = np.max(np.linalg.norm(evaluate(np, c, body["first"], body["interval"], days) - exact, axis=0))
                ok = error <= tolerance(distance)
                failed |= not ok
                print(f"{name:22} interval {body['interval']:3} degree {body['degree']:2} "
                      f"error {error / ARCSEC / distance:.4f} arcsec at {distance} AU {'ok' if ok else 'FAIL'}")
            return 1 if failed else 0
        finally:
            kernel.close()


if __name__ == "__main__":
    sys.exit(main())
