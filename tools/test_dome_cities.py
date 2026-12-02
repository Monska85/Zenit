# SPDX-License-Identifier: GPL-3.0-or-later
"""Tests of the star dome generator's city tool: python3 -m unittest discover -s tools"""

import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dome_cities  # noqa: E402


def place(gid, name, lat, lon, country, admin1, population, zone):
    fields = [str(gid), name, name, "", lat, lon, "P", "PPL", country, "", admin1, "", "", "", str(population), "",
              "0", zone, "2026-01-01"]
    return "\t".join(fields) + "\n"


# Places of their own: a city with an Italian name, one whose region is unknown, one with names to leave out
CITIES = (
    place(30, "Testville", "45.12345", "-9.87654", "IT", "07", 200000, "Europe/Rome")
    + place(10, "São Teste", "-23.5", "-46.6", "BR", "27", 50000, "America/Sao_Paulo")
    + place(20, "Nowhere", "-0.00001", "0.00004", "XX", "99", 16000, "Etc/UTC")
)
REGIONS = "IT.07\tLazio\tLazio\t1\nBR.27\tSão Paulo\tSao Paulo\t2\n"
NAMES = (
    "1\t30\tit\tTestopoli\t1\t\t\t\t\t\n"
    "2\t30\ten\tTest City\t\t\t\t\t\t\n"
    "3\t30\tfr\tVille de Test\t\t\t\t\t\t\n"  # another language
    "4\t30\ten\tOld Test\t\t\t\t1\t\t\n"  # historic
    "5\t30\ten\tTesty\t\t\t1\t\t\t\n"  # colloquial
    "6\t30\tit\tTestville\t\t\t\t\t\t\n"  # the name itself
    "7\t99\ten\tElsewhere\t\t\t\t\t\t\n"  # not a place of the list
    "8\t30\ten\tTestburg\t\t\t\t\t\t1900\n"  # in use until a year
)


def zipped(name, text):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
        archive.writestr(info, text)
    return out.getvalue()


def sources(cities=CITIES, names=NAMES):
    return {
        dome_cities.CITIES: zipped("cities15000.txt", cities),
        dome_cities.REGIONS: REGIONS.encode("utf-8"),
        dome_cities.NAMES: zipped("alternateNamesV2.txt", names),
    }


class CityToolTest(unittest.TestCase):
    def test_columns_sorted_by_country_region_and_id_with_differences(self):
        data = json.loads(dome_cities.render(sources(), "2026-12-02"))
        self.assertEqual(data["regions"], [["BR", "São Paulo"], ["IT", "Lazio"], ["XX", ""]])
        self.assertEqual(data["runs"], [1, 1, 1])
        self.assertEqual(data["zones"], ["America/Sao_Paulo", "Etc/UTC", "Europe/Rome"])
        self.assertEqual(data["id"], [10, 20, -10])
        self.assertEqual(data["name"], ["São Teste", "Testville", "Nowhere"])
        self.assertEqual(data["names"], [[], ["Test City", "Testopoli"], []])
        self.assertEqual(data["lat"], [-235000, 686234, -451234])
        self.assertEqual(data["lon"], [-466000, 367235, 98765])
        self.assertEqual(data["zone"], [0, 2, 1])
        self.assertEqual(data["population"], [50000, 200000, 16000])
        self.assertEqual(data["downloaded"], "2026-12-02")
        self.assertEqual(data["license"], "CC BY 4.0")
        self.assertEqual(sorted(data["sha256"]), sorted(dome_cities.FILES))

    def test_decoding_gives_back_each_place(self):
        places = dome_cities.decode(dome_cities.render(sources(), "2026-12-02"))
        self.assertEqual(places[30], {"id": 30, "name": "Testville", "region": "Lazio", "country": "IT", "lat": 45.1234,
                                      "lon": -9.8765, "zone": "Europe/Rome", "population": 200000,
                                      "names": ["Test City", "Testopoli"]})
        self.assertEqual((places[20]["region"], places[20]["lat"], places[20]["lon"]), (None, 0.0, 0.0))

    def test_population_keeps_2_significant_figures(self):
        self.assertEqual([dome_cities.significant(n) for n in (0, 7, 15049, 15500, 99500, 2318895)],
                         [0, 7, 15000, 16000, 100000, 2300000])

    def test_the_header_comes_first_in_a_fixed_order(self):
        data = json.loads(dome_cities.render(sources(), "2026-12-02"))
        self.assertEqual(list(data), ["source", "url", "downloaded", "sha256", "license", "comment", "format", "regions",
                                      "runs", "zones", "id", "name", "names", "lat", "lon", "zone", "population"])

    def test_the_same_source_gives_the_same_bytes(self):
        self.assertEqual(dome_cities.render(sources(), "2026-12-02"), dome_cities.render(sources(), "2026-12-02"))

    def test_only_english_and_italian_names_in_use_are_kept(self):
        names = dome_cities.read_names(sources()[dome_cities.NAMES], dome_cities.read_cities(sources()[dome_cities.CITIES]))
        self.assertEqual(names, {30: {"Testopoli", "Test City"}})

    def test_a_bad_place_fails(self):
        for cities, message in (
            ("1\tShort\n", "fields"),
            (place(1, "A", "95", "0", "IT", "07", 1, "Europe/Rome"), "latitude"),
            (place(1, "A", "0", "x", "IT", "07", 1, "Europe/Rome"), "longitude"),
            (place(1, "A", "0", "0", "IT", "07", 1, ""), "time zone"),
            ("", "no place"),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(dome_cities.CityError, message):
                dome_cities.render(sources(cities=cities), "2026-12-02")

    def test_an_archive_without_its_file_fails(self):
        bad = sources()
        bad[dome_cities.CITIES] = zipped("other.txt", CITIES)
        with self.assertRaisesRegex(dome_cities.CityError, "cities15000.txt"):
            dome_cities.render(bad, "2026-12-02")

    def test_the_summary_names_each_change_by_id(self):
        old = dome_cities.render(sources(), "2026-12-01")
        cities = (place(30, "Testville", "45.2", "-9.87654", "IT", "07", 200000, "Europe/Rome")
                  + place(10, "São Teste", "-23.5", "-46.6", "BR", "27", 50000, "America/Bahia")
                  + place(40, "Newtown", "1", "1", "IT", "07", 20000, "Europe/Rome"))
        new = dome_cities.render(sources(cities=cities), "2026-12-02")
        self.assertEqual(dome_cities.summary(old, new).splitlines(), [
            "3 places: 1 added, 1 removed, 1 moved more than 1 km, 1 with another time zone",
            "  added: 40 Newtown (IT)",
            "  removed: 20 Nowhere (XX)",
            "  moved: 30 Testville (IT)",
            "  zone changed: 10 São Teste (BR)",
        ])

    def test_write_and_check_from_a_folder(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for name, data in sources().items():
                (folder / name).write_bytes(data)
            os.utime(folder / dome_cities.CITIES, (1764633600, 1764633600))  # 2025-12-02 00:00 UTC
            out = folder / "cities.json"
            with mock.patch.object(dome_cities, "OUT", out), mock.patch.object(dome_cities, "ROOT", folder):
                with contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(dome_cities.main(["write", "--source", str(folder)]), 0)
                self.assertEqual(json.loads(out.read_text(encoding="utf-8"))["downloaded"], "2025-12-02")
                self.assertEqual(dome_cities.main(["check", "--source", str(folder), "--date", "2025-12-02"]), 0)
                with contextlib.redirect_stderr(io.StringIO()):
                    self.assertEqual(dome_cities.main(["check", "--source", str(folder), "--date", "2025-12-03"]), 1)
                    self.assertEqual(dome_cities.main(["check", "--source", str(folder), "--date", "soon"]), 1)

    def test_the_committed_file_has_the_layout(self):
        text = dome_cities.OUT.read_text(encoding="utf-8")
        data = json.loads(text)
        self.assertEqual(data["format"], 1)
        self.assertEqual(data["license"], "CC BY 4.0")
        places = dome_cities.decode(text)
        self.assertEqual(len(places), len(data["name"]))
        for column in ("id", "names", "lat", "lon", "zone", "population"):
            self.assertEqual(len(data[column]), len(places), column)
        for p in places.values():
            self.assertTrue(-90 <= p["lat"] <= 90 and -180 <= p["lon"] <= 180)
            self.assertEqual(dome_cities.significant(p["population"]), p["population"])

if __name__ == "__main__":
    unittest.main()
