# SPDX-License-Identifier: GPL-3.0-or-later
"""Tests of the star dome generator's ephemeris tool: python3 -m unittest discover -s tools

The fitting tests need numpy, which only whoever remakes the file installs; the layout of the committed file is checked
with the standard library."""

import json
import math
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dome_ephemeris  # noqa: E402

try:
    import numpy
except ImportError:
    numpy = None


def header_of(data):
    (length,) = struct.unpack("<I", data[4:8])
    return length, json.loads(data[8 : 8 + length])


class CommittedEphemerisTest(unittest.TestCase):
    def test_the_committed_file_has_the_tool_layout(self):
        data = dome_ephemeris.OUT.read_bytes()
        self.assertEqual(data[:4], b"ZEP1")
        length, header = header_of(data)
        self.assertEqual((8 + length) % 4, 0)
        self.assertEqual((header["url"], header["sha256"]), (dome_ephemeris.URL, dome_ephemeris.SHA256))
        bodies = header["bodies"]
        self.assertEqual([(b["center"], b["target"], b["name"]) for b in bodies],
                         [(c, t, n) for c, t, n, _ in dome_ephemeris.BODIES])
        offset = 0
        for body in bodies:
            with self.subTest(body=body["name"]):
                self.assertEqual(body["offset"], offset)
                self.assertEqual(body["first"], dome_ephemeris.FIRST_DAY)
                self.assertIn(body["interval"], dome_ephemeris.INTERVALS)
                self.assertGreaterEqual(body["first"] + body["count"] * body["interval"], dome_ephemeris.LAST_DAY)
                offset += body["count"] * 3 * (body["degree"] + 1)
        self.assertEqual(len(data), 8 + length + 4 * offset)
        floats = struct.unpack(f"<{offset}f", data[8 + length :])
        self.assertTrue(all(math.isfinite(f) for f in floats))


@unittest.skipIf(numpy is None, "needs numpy")
class FitTest(unittest.TestCase):
    def test_a_fit_reproduces_a_smooth_orbit(self):
        def circle(days):
            a = 2 * numpy.pi * days / 365.25
            return numpy.array([numpy.cos(a), numpy.sin(a), 0.4 * numpy.sin(a)])

        c = dome_ephemeris.fit(numpy, circle, 0.0, 32, 10, 10)
        self.assertEqual((c.shape, c.dtype), ((10, 3, 11), numpy.float32))
        days = numpy.linspace(0.0, 320.0, 1001)
        error = numpy.max(numpy.abs(dome_ephemeris.evaluate(numpy, c, 0.0, 32, days) - circle(days)))
        self.assertLess(error, 1e-6)

    def test_the_best_fit_meets_its_limit_with_the_fewest_floats(self):
        def slow(days):
            a = 2 * numpy.pi * days / 60000.0
            return numpy.array([numpy.cos(a), numpy.sin(a), numpy.zeros_like(a)])

        interval, degree, c = dome_ephemeris.best_fit(numpy, slow, 1e-6)
        days = numpy.random.default_rng(3).uniform(dome_ephemeris.FIRST_DAY, dome_ephemeris.LAST_DAY, 5000)
        error = numpy.max(numpy.linalg.norm(
            dome_ephemeris.evaluate(numpy, c, dome_ephemeris.FIRST_DAY, interval, days) - slow(days), axis=0))
        self.assertLessEqual(error, 1e-6)
        self.assertEqual(interval, max(dome_ephemeris.INTERVALS))

    def test_the_file_reads_back(self):
        data = dome_ephemeris.OUT.read_bytes()
        header, bodies = dome_ephemeris.read(numpy, data)
        self.assertEqual(len(bodies), len(dome_ephemeris.BODIES))
        with self.assertRaises(ValueError):
            dome_ephemeris.read(numpy, b"XXXX" + data[4:])

    def test_the_earth_is_about_one_au_from_the_sun(self):
        _, bodies = dome_ephemeris.read(numpy, dome_ephemeris.OUT.read_bytes())
        by_name = {b["name"]: (b, c) for b, c in bodies}

        def at(name, day):
            b, c = by_name[name]
            return dome_ephemeris.evaluate(numpy, c, b["first"], b["interval"], numpy.array([day]))[:, 0]

        for day in (-36000.0, 0.0, 18000.0):
            earth = at("Earth-Moon barycenter", day) + at("Earth", day)
            self.assertAlmostEqual(float(numpy.linalg.norm(earth - at("Sun", day))), 1.0, delta=0.02)


if __name__ == "__main__":
    unittest.main()
