"""Python reader tests against Tests/vectors (stdlib unittest).

Checks that the committed vectors still match the reference writer, so a
format change without regenerated vectors fails here."""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import svy  # noqa: E402

VEC = ROOT / "Tests" / "vectors"


class VectorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.vector = json.loads((VEC / "v1_vector.json").read_text())
        cls.owner = svy.priv_from_scalar(bytes.fromhex(cls.vector["owner_priv"]))

    def test_keyfile_unlocks(self):
        doc = json.loads((VEC / "v1_owner.svykey").read_text())
        priv = svy.keyfile_unlock(doc, self.vector["keyfile_passphrase"])
        self.assertEqual(svy.pub_bytes(priv).hex(), self.vector["owner_pub"])
        with self.assertRaises(ValueError):
            svy.keyfile_unlock(doc, "wrong passphrase")

    def test_file_states_and_counts(self):
        for name, state in self.vector["files"].items():
            s = svy.open_session((VEC / name).read_bytes(), self.owner)
            self.assertEqual(s.state, state, name)
            self.assertEqual(len(s.records), self.vector["record_counts"][name], name)

    def test_records_match(self):
        s = svy.open_session((VEC / "v1_session.svy").read_bytes(), self.owner)
        self.assertEqual([r.encode().hex() for r in s.records], self.vector["records_hex"])
        self.assertEqual(s.header.session_id, 7)

    def test_vectors_are_current(self):
        """Re-seal with the fixed keys: byte-identical to the committed file."""
        recs = svy.vector_records()
        data = svy.seal_session(bytes.fromhex(self.vector["owner_pub"]), [recs[:3], recs[3:]],
                                session_id=7, created_unix=1797408000,
                                eph_priv=svy.priv_from_scalar(svy.VECTOR_EPH_SCALAR),
                                salt=svy.VECTOR_SALT)
        self.assertEqual(data, (VEC / "v1_session.svy").read_bytes())

    def test_wrong_key_rejected(self):
        other = svy.priv_from_scalar(b"\x01" * 32)
        with self.assertRaisesRegex(ValueError, "wrong key"):
            svy.open_session((VEC / "v1_session.svy").read_bytes(), other)

    def test_exports_run(self):
        s = svy.open_session((VEC / "v1_session.svy").read_bytes(), self.owner)
        for fmt, fn in svy.EXPORTERS.items():
            self.assertTrue(fn(s.records), fmt)
        aps = svy.aggregate(s.records)
        self.assertEqual(len(aps), 3)


class LinkFrameTest(unittest.TestCase):
    """docs/link-protocol.md framing; same vector as Tests/esp32/test_frame.c."""

    WIRE = bytes.fromhex("03 01 01 0d 47 45 54 20 2f 70 69 6e 67 0a a5 76 00")

    def test_vector(self):
        self.assertEqual(svy.crc16_ccitt(b"123456789"), 0x29B1)
        self.assertEqual(svy.frame_encode(0x01, 1, b"GET /ping\n"), self.WIRE)
        self.assertEqual(svy.frame_decode(self.WIRE[:-1]), (0x01, 1, b"GET /ping\n"))

    def test_round_trips(self):
        for n in (0, 1, 253, 254, 255, 508, 4096):
            for payload in (bytes(n), bytes((i % 255) + 1 for i in range(n)), bytes(i * 7 % 256 for i in range(n))):
                wire = svy.frame_encode(0x03, 0xBEEF, payload)
                self.assertNotIn(0, wire[:-1])
                self.assertEqual(svy.frame_decode(wire[:-1]), (0x03, 0xBEEF, payload))

    def test_rejects(self):
        bad = bytearray(self.WIRE[:-1])
        bad[6] ^= 1
        with self.assertRaises(ValueError):
            svy.frame_decode(bytes(bad))
        with self.assertRaises(ValueError):
            svy.frame_encode(1, 1, bytes(4097))


if __name__ == "__main__":
    unittest.main(verbosity=1)
