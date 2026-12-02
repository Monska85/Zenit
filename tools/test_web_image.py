# SPDX-License-Identifier: GPL-3.0-or-later
"""Tests of the web image of the board's www partition: python3 -m unittest discover -s tools"""

import contextlib
import gzip
import io
import hashlib
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import web_image  # noqa: E402


class WebImageTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dist = Path(self.tmp.name) / "dist"
        (self.dist / "assets").mkdir(parents=True)
        (self.dist / "index.html").write_text("<html></html>", encoding="utf-8")
        (self.dist / "assets" / "app-abc.js").write_text("console.log(1)", encoding="utf-8")
        (self.dist / "assets" / "app-abc.js.map").write_text("{}", encoding="utf-8")
        (self.dist / "favicon.svg").write_text("<svg/>", encoding="utf-8")
        for name in web_image.ROOT_FILES:
            (self.dist / name).write_text("notice", encoding="utf-8")
        # The app's static files, as web/public holds them.
        self.public = Path(self.tmp.name) / "public"
        self.public.mkdir()
        (self.public / "favicon.svg").write_text("<svg/>", encoding="utf-8")
        self.write_manifest(
            {
                "index.html": {"file": "assets/app-abc.js", "isEntry": True, "dynamicImports": [web_image.INSTALLER_ENTRY]},
            }
        )

    def write_manifest(self, chunks):
        chunks.setdefault(web_image.INSTALLER_ENTRY, {"file": "assets/installer-1.js", "isDynamicEntry": True})
        chunks.setdefault(web_image.GENERATOR_ENTRY, {"file": "dome/assets/dome-1.js", "isEntry": True})
        (self.dist / "dome" / "assets").mkdir(parents=True, exist_ok=True)
        (self.dist / "dome" / "index.html").write_text("<html>generator</html>", encoding="utf-8")
        # The build's notices index (web/scripts/notices.ts)
        (self.dist / ".vite").mkdir(exist_ok=True)
        (self.dist / ".vite" / "notices.json").write_text(
            json.dumps({"app": ["react@19.0.0"], "generator": ["react@19.0.0", "leaflet@1.9.4"],
                        "generatorOnly": ["leaflet@1.9.4"]}),
            encoding="utf-8",
        )
        (self.dist / ".vite").mkdir(exist_ok=True)
        (self.dist / ".vite" / "manifest.json").write_text(json.dumps(chunks), encoding="utf-8")
        for chunk in chunks.values():
            for name in [chunk["file"], *chunk.get("css", [])]:
                if not (self.dist / name).exists():
                    (self.dist / name).write_text("x", encoding="utf-8")

    def test_every_file_is_gzipped_with_its_type_and_cache_rule(self):
        files = web_image.collect(self.dist, self.public)
        self.assertEqual([f[0] for f in files], [*web_image.ROOT_FILES[::-1], "assets/app-abc.js", "favicon.svg", "index.html"])
        by_path = {path: (media, data, immutable) for path, media, data, immutable in files}
        self.assertEqual(gzip.decompress(by_path["index.html"][1]), b"<html></html>")
        self.assertEqual(by_path["index.html"][0], "text/html; charset=utf-8")
        self.assertEqual(by_path["favicon.svg"][0], "image/svg+xml")
        self.assertTrue(by_path["assets/app-abc.js"][2])
        self.assertFalse(by_path["index.html"][2])

    def test_the_files_only_the_installer_uses_are_left_out(self):
        self.write_manifest(
            {
                "index.html": {
                    "file": "assets/app-abc.js",
                    "isEntry": True,
                    "imports": ["_shared"],
                    "dynamicImports": [web_image.INSTALLER_ENTRY, "src/lazy.tsx"],
                },
                "src/lazy.tsx": {"file": "assets/lazy-2.js", "isDynamicEntry": True},
                "_shared": {"file": "assets/shared-3.js", "css": ["assets/shared-3.css"]},
                web_image.INSTALLER_ENTRY: {
                    "file": "assets/installer-1.js",
                    "isDynamicEntry": True,
                    "imports": ["_shared"],
                    "dynamicImports": ["_stub"],
                    "css": ["assets/installer-1.css"],
                },
                "_stub": {"file": "assets/stub-4.js"},
            }
        )
        paths = [f[0] for f in web_image.collect(self.dist, self.public)]
        self.assertEqual(
            paths,
            [
                *sorted(web_image.ROOT_FILES),
                "assets/app-abc.js",
                "assets/lazy-2.js",
                "assets/shared-3.css",
                "assets/shared-3.js",
                "favicon.svg",
                "index.html",
            ],
        )

    def test_a_build_without_its_manifest_is_refused(self):
        (self.dist / ".vite" / "manifest.json").unlink()
        with self.assertRaises(web_image.AssetsError):
            web_image.collect(self.dist, self.public)

    def test_a_manifest_without_the_installer_is_refused(self):
        (self.dist / ".vite" / "manifest.json").write_text(
            json.dumps({"index.html": {"file": "assets/app-abc.js", "isEntry": True}}), encoding="utf-8"
        )
        with self.assertRaises(web_image.AssetsError):
            web_image.collect(self.dist, self.public)

    def test_the_image_of_one_page_has_the_layout_of_the_specification(self):
        page = gzip.compress(b"<html></html>", mtime=0)
        image = web_image.build_image([("index.html", "text/html; charset=utf-8", page, False)], "1.2.3", 1, 2)
        # Header: magic, format 1, protocols 1 to 2, reserved, version zero-padded to 16 bytes, one file, reserved,
        # body size, SHA-256 of the body, then zeros to 4,096 bytes.
        self.assertEqual(image[0:8], b"ZWEB\x01\x01\x02\x00")
        self.assertEqual(image[8:24], b"1.2.3" + bytes(11))
        self.assertEqual(image[24:28], b"\x01\x00\x00\x00")
        # One index entry: 1 + 10 + 1 (path) + 1 + 24 + 1 (media type) + 8 (offset, length) = 46 bytes, then the page.
        body = image[4096:]
        self.assertEqual(struct.unpack("<I", image[28:32])[0], 46 + len(page))
        self.assertEqual(image[32:64], hashlib.sha256(body).digest())
        self.assertEqual(image[64:4096], bytes(4096 - 64))
        self.assertEqual(body[0:12], b"\x0aindex.html\x00")
        self.assertEqual(body[12:38], b"\x18text/html; charset=utf-8\x00")
        self.assertEqual(struct.unpack("<II", body[38:46]), (46, len(page)))
        self.assertEqual(body[46:], page)

    def test_the_reader_applies_the_board_rules(self):
        page = [("index.html", "text/html; charset=utf-8", b"page", False)]
        good = web_image.build_image(page + [("a.js", "text/javascript", b"js", False)], "1.2.3", 1, 1)
        self.assertEqual(web_image.read_image(good), ("1.2.3", 1, 1))

        def rehashed(image):
            image = bytearray(image)
            image[32:64] = hashlib.sha256(bytes(image[4096:])).digest()
            return bytes(image)

        broken = {
            "duplicate path": web_image.build_image(page + page, "1.2.3", 1, 1),
            "no index.html": web_image.build_image([("a.html", "text/html", b"x", False)], "1.2.3", 1, 1),
            "body hash": good[:-1] + bytes([good[-1] ^ 1]),
            "version": rehashed(good[:8] + b"1..2" + bytes(12) + good[24:]),
            "reserved": good[:7] + b"\x01" + good[8:],
            # index.html's entry: 1 + 10 + 1 + 1 + 24 + 1 bytes of texts, then its offset (4 bytes) and length (4 bytes)
            "file outside": rehashed(good[: 4096 + 42] + struct.pack("<I", 9999) + good[4096 + 46 :]),
        }
        for name, image in broken.items():
            with self.subTest(name=name), self.assertRaises(web_image.AssetsError):
                web_image.read_image(image)

    def test_the_output_is_the_same_for_the_same_input(self):
        first = web_image.build_image(web_image.collect(self.dist, self.public), "1.0.0", 1, 1)
        second = web_image.build_image(web_image.collect(self.dist, self.public), "1.0.0", 1, 1)
        self.assertEqual(first, second)
        self.assertEqual(web_image.read_header(first), ("1.0.0", 1, 1))

    def test_a_version_that_is_not_a_release_is_refused(self):
        for version in ("1.2", "1.2.3-rc.1", "01.2.3", "123456.123456.1234", "1000000.0.0"):
            with self.subTest(version=version), self.assertRaises(web_image.AssetsError):
                web_image.build_image(web_image.collect(self.dist, self.public), version, 1, 1)

    def test_an_image_larger_than_the_partition_is_refused(self):
        big = [("index.html", "text/html; charset=utf-8", bytes(web_image.PARTITION_SIZE), False)]
        with self.assertRaises(web_image.AssetsError):
            web_image.build_image(big, "1.0.0", 1, 1)

    def test_the_range_file_is_checked(self):
        path = Path(self.tmp.name) / "speaks.json"
        for text in ('{"protocol_min":2,"protocol_max":1}', '{"protocol_min":0,"protocol_max":1}', '{"protocol_min":1}',
                     '{"protocol_min":true,"protocol_max":1}'):
            path.write_text(text, encoding="utf-8")
            with self.subTest(text=text), self.assertRaises(web_image.AssetsError):
                web_image.read_range(path)
        path.write_text('{"protocol_min":1,"protocol_max":3}', encoding="utf-8")
        self.assertEqual(web_image.read_range(path), (1, 3))

    def test_the_repository_range_holds_the_firmware_protocol(self):
        low, high = web_image.read_range()
        self.assertTrue(low <= web_image.firmware_protocol() <= high)

    def test_an_unbuilt_web_app_is_refused(self):
        (self.dist / "index.html").unlink()
        with self.assertRaises(web_image.AssetsError):
            web_image.collect(self.dist, self.public)

    def test_a_file_with_no_known_type_is_refused(self):
        (self.dist / "data.bin").write_bytes(b"x")
        (self.dist / "index.html").write_text('<html><link href="./data.bin"></html>', encoding="utf-8")
        with self.assertRaises(web_image.AssetsError):
            web_image.collect(self.dist, self.public)

    def test_a_path_the_board_cannot_serve_is_refused(self):
        for name in ("a b.js", "a..b.js"):
            path = self.dist / name
            path.write_text("x", encoding="utf-8")
            (self.dist / "index.html").write_text(f'<html><script src="./{name}"></script></html>', encoding="utf-8")
            with self.subTest(name=name), self.assertRaises(web_image.AssetsError):
                web_image.collect(self.dist, self.public)
            path.unlink()

    def write_two_pages(self):
        """A build of the app and the star dome generator, with a stylesheet naming a font and a stray file."""
        (self.dist / "dome").mkdir(exist_ok=True)
        (self.dist / "dome" / "index.html").write_text('<script src="../assets/dome-9.js"></script>', encoding="utf-8")
        (self.dist / "dome" / "THIRD_PARTY_NOTICES.txt").write_text("notice", encoding="utf-8")
        (self.dist / "assets" / "font-5.woff2").write_bytes(b"font")
        (self.dist / "assets" / "dome-locale-it-8.js").write_text("x", encoding="utf-8")
        (self.dist / "stray.txt").write_text("x", encoding="utf-8")
        self.write_manifest(
            {
                "index.html": {
                    "file": "assets/app-abc.js",
                    "isEntry": True,
                    "imports": ["_shared"],
                    "css": ["assets/app-6.css"],
                    "dynamicImports": [web_image.INSTALLER_ENTRY],
                },
                "_shared": {"file": "assets/shared-3.js"},
                "dome/index.html": {
                    "file": "assets/dome-9.js",
                    "isEntry": True,
                    "imports": ["_shared"],
                    "dynamicImports": ["_dome-locale-it"],
                    "assets": ["assets/stars-7.json"],
                },
                "_dome-locale-it": {"file": "assets/dome-locale-it-8.js"},
            }
        )
        (self.dist / "assets" / "app-6.css").write_text(
            'a{background:url("data:image/png;base64,AA==")}@font-face{src:url(./font-5.woff2) format("woff2")}',
            encoding="utf-8",
        )

    def test_only_the_allow_list_is_packed(self):
        self.write_two_pages()
        self.assertEqual(
            [f[0] for f in web_image.collect(self.dist, self.public)],
            [
                *sorted(web_image.ROOT_FILES),
                "assets/app-6.css",
                "assets/app-abc.js",
                "assets/font-5.woff2",
                "assets/shared-3.js",
                "favicon.svg",
                "index.html",
            ],
        )

    def test_a_file_of_the_allow_list_that_is_missing_is_refused(self):
        self.write_two_pages()
        for name in ("assets/font-5.woff2", "assets/shared-3.js", web_image.ROOT_FILES[0]):
            path = self.dist / name
            data = path.read_bytes()
            path.unlink()
            with self.subTest(name=name), self.assertRaises(web_image.AssetsError):
                web_image.collect(self.dist, self.public)
            path.write_bytes(data)

    def test_a_file_of_the_generator_is_refused_even_when_the_app_names_it(self):
        self.write_two_pages()
        for ref in ("./dome/index.html", "./assets/dome-locale-it-8.js"):
            (self.dist / "index.html").write_text(f'<html><link href="{ref}"></html>', encoding="utf-8")
            with self.subTest(ref=ref), self.assertRaises(web_image.AssetsError):
                web_image.collect(self.dist, self.public)

    def test_references_inside_comments_are_not_followed(self):
        (self.dist / "index.html").write_text('<html><!-- <script src="./gone.js"></script> --></html>', encoding="utf-8")
        (self.dist / "assets" / "app-6.css").write_text("/* url(./gone.woff2) */ a{}", encoding="utf-8")
        self.write_manifest({"index.html": {"file": "assets/app-abc.js", "isEntry": True, "css": ["assets/app-6.css"],
                                            "dynamicImports": [web_image.INSTALLER_ENTRY]}})
        paths = [f[0] for f in web_image.collect(self.dist, self.public)]
        self.assertIn("assets/app-6.css", paths)
        self.assertNotIn("gone.js", paths)

    def test_a_manifest_without_the_generator_entry_is_refused(self):
        (self.dist / ".vite" / "manifest.json").write_text(
            json.dumps({"index.html": {"file": "assets/app-abc.js", "isEntry": True},
                        web_image.INSTALLER_ENTRY: {"file": "assets/installer-1.js"}}),
            encoding="utf-8",
        )
        with self.assertRaisesRegex(web_image.AssetsError, "dome/index.html"):
            web_image.collect(self.dist, self.public)

    def locales(self):
        """Catalogs of their own: the generator's text, one the app shares, and a short one."""
        root = Path(self.tmp.name) / "locales"
        (root / "en").mkdir(parents=True)
        (root / "en" / "dome.json").write_text(json.dumps({"a": {"b": "The Moon is below the horizon {{x}} now."},
                                                          "shared": "Choose your language here", "short": "Moon"}),
                                               encoding="utf-8")
        (root / "en" / "common.json").write_text(json.dumps({"lang": "Choose your language here"}), encoding="utf-8")
        return root

    def test_the_catalog_texts_checked_are_the_generator_s_own_long_pieces(self):
        self.assertEqual(web_image.catalog_texts(self.locales()), ["The Moon is below the horizon"])

    def test_a_packed_file_with_a_generator_text_is_refused(self):
        locales = self.locales()
        files = web_image.collect(self.dist, self.public)
        web_image.check_generator_free(self.dist, files, locales)
        (self.dist / "assets" / "app-abc.js").write_text('t("The Moon is below the horizon ")', encoding="utf-8")
        with self.assertRaisesRegex(web_image.AssetsError, "generator's text"):
            web_image.check_generator_free(self.dist, web_image.collect(self.dist, self.public), locales)

    def test_root_notices_naming_a_generator_only_package_are_refused(self):
        locales = self.locales()
        (self.dist / "THIRD_PARTY_NOTICES.txt").write_text("1. react\n   Version: 19.0.0\n2. leaflet\n", encoding="utf-8")
        with self.assertRaisesRegex(web_image.AssetsError, "leaflet@1.9.4"):
            web_image.check_generator_free(self.dist, web_image.collect(self.dist, self.public), locales)
        (self.dist / ".vite" / "notices.json").unlink()
        with self.assertRaisesRegex(web_image.AssetsError, "notices.json"):
            web_image.check_generator_free(self.dist, web_image.collect(self.dist, self.public), locales)

    def test_a_manifest_without_the_app_entry_is_refused(self):
        self.write_manifest({"src/main.tsx": {"file": "assets/app-abc.js", "isEntry": True}})
        with self.assertRaises(web_image.AssetsError):
            web_image.collect(self.dist, self.public)

    def test_references_resolve_inside_the_build(self):
        self.assertEqual(web_image.local("../font.woff2", "assets/css"), "assets/font.woff2")
        self.assertEqual(web_image.local("/favicon.svg", "assets"), "favicon.svg")
        self.assertEqual(web_image.local("./a.js?v=1#x", ""), "a.js")
        for ref in ("https://example.com/a.js", "//example.com/a.js", "data:image/png;base64,AA==", "#top", ""):
            self.assertIsNone(web_image.local(ref, "assets"))
        with self.assertRaises(web_image.AssetsError):
            web_image.local("../../a.js", "assets")

    def test_the_command_line_writes_the_image(self):
        out = Path(self.tmp.name) / "out" / "zenit-web-1.0.0.bin"
        printed = io.StringIO()
        with contextlib.redirect_stdout(printed):
            code = web_image.main(["--dist", str(self.dist), "--public", str(self.public), "--version", "1.0.0", "--out", str(out)])
        self.assertEqual(code, 0)
        self.assertEqual(web_image.read_header(out.read_bytes())[0], "1.0.0")
        size = out.stat().st_size
        self.assertIn(f": {size} bytes, {100 * size / web_image.PARTITION_SIZE:.1f}% of the www partition", printed.getvalue())

    def test_the_command_line_refuses_an_app_that_does_not_speak_the_firmware_protocol(self):
        path = Path(self.tmp.name) / "speaks.json"
        path.write_text('{"protocol_min":2,"protocol_max":3}', encoding="utf-8")
        header = Path(self.tmp.name) / "proto_limits.h"
        header.write_text("constexpr uint8_t PROTOCOL_VERSION = 1;\n", encoding="utf-8")
        out = Path(self.tmp.name) / "image.bin"
        args = ["--dist", str(self.dist), "--public", str(self.public), "--version", "1.0.0", "--out", str(out)]
        args += ["--range", str(path)]
        self.assertEqual(web_image.main(args + ["--protocol-header", str(header)]), 1)
        self.assertFalse(out.exists())

    def test_the_command_line_reports_an_unbuilt_app(self):
        (self.dist / "index.html").unlink()
        out = Path(self.tmp.name) / "image.bin"
        self.assertEqual(web_image.main(["--dist", str(self.dist), "--public", str(self.public), "--version", "1.0.0", "--out", str(out)]), 1)
        self.assertFalse(out.exists())


CASES = Path(__file__).resolve().parent.parent / "conformance" / "update" / "web_image.json"


def image_of(case):
    """The bytes of a conformance case: the header from its fields, then the body and any tail."""
    h = case["header"]
    body = bytes.fromhex(case["body_hex"])
    header = bytearray(web_image.HEADER_SIZE)
    header[0:4] = h["magic"].encode()
    header[4], header[5], header[6], header[7] = h["format"], h["protocol_min"], h["protocol_max"], h.get("reserved7", 0)
    header[8 : 8 + len(h["version"])] = h["version"].encode()
    struct.pack_into("<H", header, 24, h["count"])
    header[26] = header[27] = h.get("reserved26", 0)
    struct.pack_into("<I", header, 28, h["body_size"])
    header[32:64] = hashlib.sha256(body).digest() if h["sha256"] == "of_body" else bytes.fromhex(h["sha256"])
    return bytes(header) + body + bytes.fromhex(case.get("tail_hex", ""))


class ConformanceTest(unittest.TestCase):
    def test_the_tools_read_images_as_the_cases_say(self):
        for case in json.loads(CASES.read_text(encoding="utf-8"))["cases"]:
            with self.subTest(case=case["note"]):
                image = image_of(case)
                if case.get("valid_as_file", case["valid"]):
                    self.assertEqual(web_image.read_image(image)[0], case["header"]["version"])
                else:
                    with self.assertRaises(web_image.AssetsError):
                        web_image.read_image(image)


if __name__ == "__main__":
    unittest.main()
