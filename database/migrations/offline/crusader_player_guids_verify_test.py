"""Run: python3 -m unittest discover -s database/migrations/offline -p '*_test.py'."""

import base64
import gzip
import unittest

from crusader_player_guids_verify import SQL, verify_rows, verify_stream


def encoded(data):
    return base64.b64encode(gzip.compress(data)).decode()


class VerifyCrusaderEvents(unittest.TestCase):
    def test_query_covers_both_formats_in_exact_server_and_realm(self):
        self.assertIn("g.format IN ('crusader_2_5_3_cc', '2.4.3-cc-addon')", SQL)
        self.assertIn("r.id = '679d5523-5a22-40e2-b827-61e21ed68e79'", SQL)
        self.assertIn("r.server_id = 'f95650f7-d6cf-442c-a920-272f1d74ab6f'", SQL)

    def test_canonical_player_and_creature_are_unchanged(self):
        result = verify_stream(encoded(b'\x12\x120x00000000000007F5\x120xF130000001000001'))
        self.assertGreater(result['decompressed_bytes'], 0)
        self.assertEqual(len(result['sha256']), 64)

    def test_obsolete_player_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'obsolete player GUID'):
            verify_stream(encoded(b'\x12\x120x00000001000007F5'))

    def test_guid_crossing_chunk_boundary_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'obsolete player GUID'):
            verify_stream(encoded(b'X' * (1024 * 1024 - 7) + b'0x00000001000007f5'))

    def test_corrupt_or_empty_stream_is_rejected(self):
        for data in (b'not gzip', gzip.compress(b'data')[:-4], gzip.compress(b'')):
            with self.subTest(data=data), self.assertRaises((ValueError, OSError, EOFError)):
                verify_stream(base64.b64encode(data))

    def test_missing_stream_or_instances_is_rejected(self):
        for rows in ([], [['instance', '', '']]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                verify_rows(rows)

    def test_report_retains_identity_and_all_streams(self):
        report = verify_rows([
            ['instance', 'damage', encoded(b'0x00000000000007F5')],
            ['instance', 'heal', encoded(b'0x00000000000007F5')],
        ])
        self.assertEqual([r['type'] for r in report], ['damage', 'heal'])
        self.assertTrue(all(r['instance_id'] == 'instance' for r in report))


if __name__ == '__main__':
    unittest.main()
