"""Independent, synthetic Wrath fixtures. No extracted client bytes."""
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import adt2obj
import fetch_map
import mpq_chain


def chunk(tag, data):
    return tag[::-1].encode() + struct.pack("<I", len(data)) + data


def wrath_tile(alpha, compressed=False, alpha_size_delta=0):
    header = bytearray(128)
    heights = chunk("MCVT", struct.pack("<145f", *range(145)))
    layers = chunk("MCLY", struct.pack("<8I", 0, 0, 0, 0, 1, 0x300 if compressed else 0x100, 0, 0))
    alpha_chunk = chunk("MCAL", alpha)
    # MCNK offsets are measured from its chunk header, targeting nested headers.
    # Equivalently, from MCNK payload they target nested payloads.
    struct.pack_into("<4I", header, 0, 0, 0, 0, 2)
    struct.pack_into("<I", header, 0x14, 136)
    struct.pack_into("<I", header, 0x1C, 136 + len(heights))
    struct.pack_into("<I", header, 0x24, 136 + len(heights) + len(layers))
    struct.pack_into("<I", header, 0x28, len(alpha_chunk) + alpha_size_delta)
    struct.pack_into("<H", header, 0x3C, 1)
    struct.pack_into("<I", header, 0x58, 136 + len(heights) + len(layers) + len(alpha_chunk))
    struct.pack_into("<3f", header, 0x68, 2400, 100, 400)
    return chunk("MCNK", header + heights + layers + alpha_chunk + chunk("MCSE", b""))


def water_payload(fmt=0, invalid=False):
    header = bytearray(3072)
    struct.pack_into("<3I", header, 0, 3072, 1, 0)
    # Two adjacent cells, only first active. Last column's zero heights are unused.
    instance = struct.pack("<HHffBBBBII", 1, fmt, 420, 420, 0, 0, 2, 1, 3096, 3097)
    heights = struct.pack("<6f", 420, 0 if invalid else 420, 0, 420, 420, 0)
    return bytes(header) + instance + b"\x01" + heights + bytes(6)


class WrathAdtTest(unittest.TestCase):
    def read(self, payload):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "tile.adt"
            p.write_bytes(payload)
            return adt2obj.read_monolithic_adt(p, big_alpha=True, layout="monolithic-3.3.5")

    def test_big_alpha_and_header_inclusive_framing(self):
        c = self.read(wrath_tile(bytes(range(256)) * 16))["chunks"][0]
        np.testing.assert_allclose(c["heights"], np.arange(145) + 400)
        np.testing.assert_allclose(c["alphas"][1].ravel(), np.tile(np.arange(256), 16) / 255, atol=1e-7)
        self.assertTrue(adt2obj.quad_is_hole(c, 0, 0))
        self.assertFalse(adt2obj.quad_is_hole(c, 2, 2))

    def test_strict_rle_mixed_runs(self):
        # Literal first 32 bytes, then 32 repeats of 127 zeroes = 4096 samples.
        alpha = bytes([32]) + bytes(range(32)) + bytes([255, 0]) * 32
        c = self.read(wrath_tile(alpha, compressed=True))["chunks"][0]
        np.testing.assert_allclose(c["alphas"][1].ravel()[:32], np.arange(32) / 255, atol=1e-7)
        self.assertEqual(float(c["alphas"][1].ravel()[32:].sum()), 0)

    def test_rejects_short_overrun_and_zero_run_alpha(self):
        for alpha, compressed in [(bytes(4095), False), (bytes(4097), False),
                                  (bytes([255, 0]) * 33, True), (bytes([0]), True), (bytes([255]), True)]:
            with self.subTest(size=len(alpha), compressed=compressed), self.assertRaisesRegex(ValueError, "MCAL"):
                self.read(wrath_tile(alpha, compressed))

    def test_rejects_alpha_size_crossing_mcnk_boundary(self):
        with self.assertRaisesRegex(ValueError, "MCAL"):
            self.read(wrath_tile(bytes(4096), alpha_size_delta=100))

    def test_water_masks_allow_only_unused_zero_vertices(self):
        b = water_payload()
        qs = adt2obj.read_mh2o(b, 0, len(b), [{"x0": 2400, "y0": 100}] * 256)
        self.assertEqual(len(qs[0][1]), 1)
        self.assertEqual({p[2] for p in qs[0][1][0]}, {420})

    def test_water_rejects_unknown_format_active_bad_height_and_truncation(self):
        for b in [water_payload(fmt=99), water_payload(invalid=True), water_payload()[:3100]]:
            with self.subTest(bytes=len(b)), self.assertRaisesRegex(ValueError, "MH2O"):
                adt2obj.read_mh2o(b, 0, len(b), [{"x0": 2400, "y0": 100}] * 256)

    def test_split_water_allows_liquid_object_with_validated_heights(self):
        b = water_payload(fmt=42)
        qs = adt2obj.read_mh2o(b, 0, len(b), [{"x0": 2400, "y0": 100}] * 256, allow_liquid_object=True)
        self.assertEqual(len(qs[0][1]), 1)
        self.assertEqual({p[2] for p in qs[0][1][0]}, {420})
        # Varying-height LiquidObject reads leading float32 heights when active vertices match [minh, maxh]
        buf = bytearray(water_payload(fmt=20341))
        struct.pack_into("<ff", buf, 256 * 12 + 4, 419.5, 420.5)
        qs2 = adt2obj.read_mh2o(bytes(buf), 0, len(buf), [{"x0": 2400, "y0": 100}] * 256, allow_liquid_object=True)
        self.assertEqual(len(qs2[0][1]), 1)
        self.assertEqual({p[2] for p in qs2[0][1][0]}, {420})
        # Varying-height LiquidObject still fails closed if active vertex heights fall outside [minh, maxh]
        bad = bytearray(water_payload(fmt=20341, invalid=True))
        struct.pack_into("<ff", bad, 256 * 12 + 4, 419.5, 420.5)
        with self.assertRaisesRegex(ValueError, "MH2O"):
            adt2obj.read_mh2o(bytes(bad), 0, len(bad), [{"x0": 2400, "y0": 100}] * 256, allow_liquid_object=True)

    def test_archive_profiles_preserve_legacy_and_patch_precedence(self):
        paths = ["/client/patch-2.MPQ", "/client/lichking.MPQ", "/client/terrain.MPQ",
                 "/client/common.MPQ", "/client/patch.MPQ", "/client/common-2.MPQ"]
        legacy, _ = mpq_chain.archive_order(paths)
        self.assertEqual([Path(p).name for p in legacy], ["terrain.MPQ", "patch.MPQ", "patch-2.MPQ"])
        wrath, unloaded = mpq_chain.archive_order(paths, "wrath-3.3.5")
        self.assertEqual([Path(p).name for p in wrath], ["common.MPQ", "common-2.MPQ", "lichking.MPQ", "patch.MPQ", "patch-2.MPQ"])
        self.assertEqual(unloaded, ["/client/terrain.MPQ"])
        with self.assertRaises(ValueError):
            mpq_chain.archive_order(paths, "typo")

    def test_explicit_layout_build_and_big_alpha(self):
        self.assertEqual(fetch_map.mpq_terrain_options({}, 6),
                         {"layout": "monolithic-1.12", "big_alpha": False})
        self.assertEqual(fetch_map.mpq_terrain_options({"mpq_profile": "wrath-3.3.5", "build": "3.3.5.12340"}, 6),
                         {"layout": "monolithic-3.3.5", "big_alpha": True})
        with self.assertRaisesRegex(ValueError, "build"):
            fetch_map.mpq_terrain_options({"mpq_profile": "wrath-3.3.5"}, 6)
        selected = [t for t in [{"x": x, "y": y} for x in [30, 31, 32, 33] for y in [26, 27, 28]]
                    if fetch_map.tile_in_crop(t, {"x": [2220, 2460], "y": [-100, 100]})]
        self.assertEqual(selected, [{"x": 31, "y": 27}, {"x": 32, "y": 27}])

    def test_converter_uses_wrath_layout_without_split_object_file(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            raw = root / "raw"
            (raw / "adt").mkdir(parents=True)
            (raw / "terrain-textures").mkdir()
            (root / "map.yaml").write_text("crop: {x: [2360, 2400], y: [60, 100]}\n")
            (root / "fetch.json").write_text(json.dumps({"layout": "monolithic-3.3.5", "mphd_flags": 6}))
            (raw / "tiles.json").write_text('[{"x": 31, "y": 27}]')
            (raw / "adt" / "31_27.adt").write_bytes(
                chunk("MTEX", b"Tileset\\A.blp\0Tileset\\B.blp\0") + wrath_tile(bytes(range(256)) * 16))
            for name in ["Tileset\\A.blp", "Tileset\\B.blp"]:
                Image.new("RGB", (8, 8), "green").save(raw / "terrain-textures" / (adt2obj.legacy_texture_key(name) + ".png"))
            out = root / "out" / "terrain.obj"
            with patch.object(sys, "argv", ["adt2obj", str(root), "--out", str(out), "--chunk-px", "8"]):
                adt2obj.main()
            stats = json.loads(out.with_suffix(".stats.json").read_text())
            self.assertEqual(stats["chunks"], 1)
            self.assertEqual(stats["triangles"], 240)  # 4 hole cells, each with 4 triangles.
            self.assertEqual(stats["wmo_instances"], 0)
            self.assertTrue(out.exists())

    def test_stale_nested_alpha_length_does_not_override_mcnk_span(self):
        payload = bytearray(wrath_tile(bytes(range(256)) * 16))
        alpha = payload.index(b"LACM")
        struct.pack_into("<I", payload, alpha + 4, 512)
        c = self.read(payload)["chunks"][0]
        np.testing.assert_allclose(c["alphas"][1].ravel(), np.tile(np.arange(256), 16) / 255, atol=1e-7)
        # The authoritative MCNK span cannot include the following MCSE header.
        size = struct.unpack_from("<I", payload, 8 + 0x28)[0]
        struct.pack_into("<I", payload, 8 + 0x28, size + 8)
        with self.assertRaisesRegex(ValueError, "MCAL"):
            self.read(payload)

    def test_bad_profile_rejected_before_tool_build(self):
        with patch.object(mpq_chain, "ensure_mpqget") as build:
            with self.assertRaisesRegex(ValueError, "profile"):
                mpq_chain.Chain("unused-client", "typo")
            build.assert_not_called()

    def test_short_raw_alpha_cannot_consume_following_mcse_header(self):
        with self.assertRaisesRegex(ValueError, "MCAL.*overlaps"):
            self.read(wrath_tile(bytes(4088), alpha_size_delta=8))

    def test_overlay_requires_use_alpha_flag(self):
        for flags in (0, 0x200):
            payload = bytearray(wrath_tile(bytes(4096)))
            layer_start = payload.index(b"YLCM") + 8
            struct.pack_into("<I", payload, layer_start + 16 + 4, flags)
            with self.subTest(flags=flags), self.assertRaisesRegex(ValueError, "use-alpha"):
                self.read(payload)

    def test_empty_shadow_offset_can_share_alpha_but_nonempty_cannot(self):
        payload = bytearray(wrath_tile(bytes(4096)))
        alpha_offset = struct.unpack_from("<I", payload, 8 + 0x24)[0]
        struct.pack_into("<I", payload, 8 + 0x2C, alpha_offset)
        self.read(payload)
        struct.pack_into("<I", payload, 8 + 0x30, 512)
        with self.assertRaisesRegex(ValueError, "MCAL"):
            self.read(payload)
