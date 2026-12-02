# SPDX-License-Identifier: GPL-3.0-or-later
"""Tests of the star dome generator's Delta T tool, without skyfield: python3 -m unittest discover -s tools"""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dome_delta_t  # noqa: E402

ROWS = [[0.0, 60.0], [31.0, 62.0], [59.0, 61.0]]


class DeltaTToolTest(unittest.TestCase):
    def test_the_months_run_from_the_first_to_the_last(self):
        months = list(dome_delta_t.months())
        self.assertEqual(months[0], dome_delta_t.FIRST)
        self.assertEqual(months[-1], dome_delta_t.LAST)
        self.assertIn((1900, 1), months)
        self.assertEqual(len(months), (2051 - 1899) * 12 - 11 + 2)

    def test_the_table_is_interpolated_linearly(self):
        self.assertEqual(dome_delta_t.interpolate(ROWS, 0.0), 60.0)
        self.assertEqual(dome_delta_t.interpolate(ROWS, 15.5), 61.0)
        self.assertEqual(dome_delta_t.interpolate(ROWS, 45.0), 61.5)
        self.assertEqual(dome_delta_t.interpolate(ROWS, 59.0), 61.0)
        for day in (-0.1, 59.1):
            with self.subTest(day=day), self.assertRaises(ValueError):
                dome_delta_t.interpolate(ROWS, day)

    def test_the_worst_error_is_the_largest_difference(self):
        self.assertAlmostEqual(dome_delta_t.worst_error(ROWS, lambda d: 61.0, [0.0, 15.5, 45.0]), 1.0)

    def test_the_file_is_a_header_and_one_month_per_line(self):
        text = dome_delta_t.render(ROWS)
        self.assertEqual(text.split("\n")[1:], ["[0.0,60.0],", "[31.0,62.0],", "[59.0,61.0]", "]}", ""])
        self.assertEqual(json.loads(text)["rows"], ROWS)


class CommittedDeltaTTest(unittest.TestCase):
    """The committed web/src/dome/data/delta-t.json, checked against skyfield by `dome_delta_t.py check`."""

    def test_the_committed_table_covers_the_dates_monthly_in_the_tool_layout(self):
        text = dome_delta_t.OUT.read_text(encoding="utf-8")
        rows = json.loads(text)["rows"]
        self.assertEqual(dome_delta_t.render(rows), text)
        self.assertEqual(len(rows), len(list(dome_delta_t.months())))
        # 1899-12-01 and 2051-02-01, 00:00 TT, in days from J2000.0
        self.assertEqual((rows[0][0], rows[-1][0]), (-36555.5, 18658.5))
        steps = [b[0] - a[0] for a, b in zip(rows, rows[1:])]
        self.assertTrue(all(28 <= s <= 31 for s in steps))
        # Delta T was about 63.8 s at J2000.0 and 69.2 s in 2020
        self.assertAlmostEqual(dome_delta_t.interpolate(rows, 0.0), 63.8, delta=0.2)
        self.assertAlmostEqual(dome_delta_t.interpolate(rows, 7305.0), 69.4, delta=0.3)


if __name__ == "__main__":
    unittest.main()
