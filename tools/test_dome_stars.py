# SPDX-License-Identifier: GPL-3.0-or-later
"""Tests of the star dome generator's star tool: python3 -m unittest discover -s tools"""

import contextlib
import gzip
import io
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dome_stars  # noqa: E402

HEAD = "id,hip,proper,bayer,con,ra,dec,pmra,pmdec,mag,dist\n"
# A catalog of its own: the Sun, a bright named star, a faint star a figure names, a faint star none names, and two rows
# a figure entry matches, of which the brightest must be taken.
ROWS = (
    "0,,Sol,,,0,0,0,0,-26.7,0\n"
    "1,100,Brightstar,Alp,Ori,5.5,7.4,1.5,-2.5,0.5,10\n"
    "2,,,Zet,Ori,5.6,-1.9,,,6.8,20\n"
    "3,,,,Ori,5.7,-2.0,0,0,7.5,30\n"
    "4,,,Eta,Ori,5.4,-2.4,0,0,3.4,40\n"
    "5,,,Eta,Ori,5.4,-2.5,0,0,5.0,50\n"
)
FIGURES = {"figures": [{"name": "Test", "con": "Ori", "stars": ["Brightstar", "Zet", "Eta"], "set": "original"}]}


def catalog(text=HEAD + ROWS):
    return gzip.compress(text.encode("utf-8"), mtime=0)


class StarToolTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.figures = Path(self.tmp.name) / "figures.json"
        self.figures.write_text(json.dumps(FIGURES), encoding="utf-8")

    def render(self, data):
        with mock.patch.object(dome_stars, "SHA256", hashlib.sha256(data).hexdigest()), mock.patch.object(
            dome_stars, "FIGURES", self.figures
        ):
            return dome_stars.render(data)

    def test_the_catalog_keeps_its_columns_and_leaves_out_the_sun(self):
        rows = dome_stars.read_catalog(catalog())
        self.assertEqual([r["id"] for r in rows], [1, 2, 3, 4, 5])
        self.assertEqual(rows[0], {"id": 1, "hip": 100, "proper": "Brightstar", "bayer": "Alp", "con": "Ori", "ra": 5.5,
                                   "dec": 7.4, "pmra": 1.5, "pmdec": -2.5, "mag": 0.5})
        self.assertEqual((rows[1]["hip"], rows[1]["proper"], rows[1]["pmra"]), (None, None, None))

    def test_a_figure_entry_takes_the_brightest_matching_star(self):
        rows = dome_stars.read_catalog(catalog())
        self.assertEqual(dome_stars.figure_stars(rows, FIGURES["figures"]), {1, 2, 4})

    def test_a_figure_entry_with_no_star_fails(self):
        rows = dome_stars.read_catalog(catalog())
        with self.assertRaises(dome_stars.StarError):
            dome_stars.figure_stars(rows, [{"name": "X", "con": "Ori", "stars": ["Omi"]}])

    def test_the_file_has_every_star_to_mag_6_and_every_figure_star_one_per_line(self):
        text = self.render(catalog())
        lines = text.split("\n")
        self.assertTrue(lines[0].endswith(',"rows":['))
        self.assertEqual(lines[1:-2], [
            '[1,100,"Brightstar","Alp","Ori",5.5,7.4,1.5,-2.5,0.5],',
            '[2,null,null,"Zet","Ori",5.6,-1.9,null,null,6.8],',
            '[4,null,null,"Eta","Ori",5.4,-2.4,0.0,0.0,3.4],',
            '[5,null,null,"Eta","Ori",5.4,-2.5,0.0,0.0,5.0]',
        ])
        data = json.loads(text)
        self.assertEqual(data["columns"], dome_stars.COLUMNS)
        self.assertEqual(data["sha256"], hashlib.sha256(catalog()).hexdigest())

    def test_a_catalog_that_is_not_the_pinned_one_is_refused(self):
        with self.assertRaises(dome_stars.StarError):
            dome_stars.render(catalog())

    def test_bad_catalogs_are_refused(self):
        for name, data in {
            "not gzip": b"id,hip\n",
            "a missing column": catalog("id,hip,proper\n1,2,x\n"),
            "an empty magnitude": catalog(HEAD + "1,,,,Ori,1,1,0,0,,1\n"),
            "a word for a number": catalog(HEAD + "1,,,,Ori,one,1,0,0,1,1\n"),
        }.items():
            with self.subTest(name=name), self.assertRaises(dome_stars.StarError):
                dome_stars.read_catalog(data)

    def test_the_command_line_checks_the_committed_file(self):
        out = Path(self.tmp.name) / "stars.json"
        source = Path(self.tmp.name) / "hyg.csv.gz"
        source.write_bytes(catalog())
        with mock.patch.object(dome_stars, "SHA256", hashlib.sha256(catalog()).hexdigest()), mock.patch.object(
            dome_stars, "FIGURES", self.figures
        ), mock.patch.object(dome_stars, "OUT", out), mock.patch.object(dome_stars, "ROOT", Path(self.tmp.name)), \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(dome_stars.main(["write", "--source", str(source)]), 0)
            self.assertEqual(dome_stars.main(["check", "--source", str(source)]), 0)
            out.write_text(out.read_text(encoding="utf-8").replace("Brightstar", "Other"), encoding="utf-8")
            self.assertEqual(dome_stars.main(["check", "--source", str(source)]), 1)


class CommittedStarsTest(unittest.TestCase):
    """The committed web/src/dome/data/stars.json, without its source."""

    def test_the_committed_file_has_the_tool_layout(self):
        text = dome_stars.OUT.read_text(encoding="utf-8")
        data = json.loads(text)
        self.assertEqual(data["sha256"], dome_stars.SHA256)
        self.assertEqual(data["url"], dome_stars.URL)
        self.assertEqual(data["columns"], dome_stars.COLUMNS)
        self.assertEqual(text.count("\n"), len(data["rows"]) + 2)
        ids = [r[0] for r in data["rows"]]
        self.assertNotIn(0, ids)
        self.assertEqual(ids, sorted(ids))
        self.assertGreater(len(ids), 5000)

    def test_every_figure_entry_has_a_star_in_the_committed_file(self):
        data = json.loads(dome_stars.OUT.read_text(encoding="utf-8"))
        rows = [dict(zip(dome_stars.COLUMNS, r)) for r in data["rows"]]
        figures = json.loads(dome_stars.FIGURES.read_text(encoding="utf-8"))["figures"]
        dome_stars.figure_stars(rows, figures)


if __name__ == "__main__":
    unittest.main()
