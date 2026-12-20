"""Python reader tests against Tests/vectors (stdlib unittest).

Checks that the committed vectors still match the reference writer, so a
format change without regenerated vectors fails here."""

import argparse
import contextlib
import io
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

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

    def test_scan_test_restores_settings(self):
        """scan-test against a fake payload: pooled rows, config put back."""
        class FakeLink:
            def __init__(self, fail_after=None):
                self.cfg = {"dwell_ms": 120, "adaptive": False}
                self.sweeps = self.n = self.posts = 0
                self.fail_after = fail_after

            def frames(self, deadline):
                return iter(())

            def json(self, method, path, body=None):
                if path == "/api/config":
                    if method == "POST":
                        self.posts += 1
                        self.cfg.update(body)
                    return dict(self.cfg)
                if path == "/api/status":
                    self.sweeps += 1
                    if self.posts == self.fail_after:
                        raise svy.LinkError("cable out")
                    return {"scan": {"run": True, "sweeps": self.sweeps, "errors": 0}, "ble": {"on": False}}
                if path == "/api/survey/clear":
                    self.n = 0
                    return {}
                self.n += 1
                aps = [{"bssid": "a", "n": self.n}]
                if self.cfg["dwell_ms"] == 240:       # only the long dwell hears b
                    aps.append({"bssid": "b", "n": self.n})
                return {"aps": aps, "next": self.n, "more": False}

        args = argparse.Namespace(dwell="120,240", adaptive=False, seconds=0.02, slice=0.01, rounds=2)
        link, out = FakeLink(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            svy.scan_test(link, args)
        self.assertEqual(link.cfg, {"dwell_ms": 120, "adaptive": False})
        self.assertIn("reference: 2 APs", out.getvalue())

        w = svy.scan_test_window(FakeLink(), {"dwell_ms": 120}, 2, 0.0)
        v = svy.scan_test_window(FakeLink(), {"dwell_ms": 240}, 2, 0.0)
        self.assertEqual(w["slices"], [{"a": 1}, {"a": 1}])     # new sightings, not the running total
        short, long = svy.scan_test_rows([w, v])
        self.assertEqual((short["aps"], short["heard_per_slice"]), (1, 0.5))
        self.assertEqual((long["aps"], long["heard_per_slice"]), (2, 1.0))

        link = FakeLink(fail_after=2)                          # breaks in the second window
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(svy.LinkError):
                svy.scan_test(link, args)
        self.assertEqual(link.cfg["dwell_ms"], 120)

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


class LinkTimeoutTests(unittest.TestCase):
    """The timeout counts from the last data, not from the request."""

    def call(self, gaps):
        """One response frame per entry, each arriving `gap` seconds later."""
        clock = [0.0]
        due = [0.0]                    # when the previous frame arrived
        frames = [svy.frame_encode(svy.FRAME_RESP_HEAD, 1, bytes([200, 0, 1]) + b"\xff" * 4)]
        frames += [svy.frame_encode(svy.FRAME_RESP_DATA, 1, b"abc")] * (len(gaps) - 2)
        frames.append(svy.frame_encode(svy.FRAME_RESP_END, 1, b""))
        pending = list(zip(gaps, frames))

        class FakeSerial:
            def write(self, _data):
                pass

            def read(self, _n):
                clock[0] += 0.5        # a read waits briefly, then returns
                if not pending or clock[0] < due[0] + pending[0][0]:
                    return b""
                due[0] = clock[0]
                return pending.pop(0)[1]

        link = svy.Link.__new__(svy.Link)
        link.ser, link.buf, link.next_id, link.on_event, link.errors = FakeSerial(), bytearray(), 1, None, 0
        with mock.patch("time.monotonic", lambda: clock[0]):
            return link.call("GET", "/api/sessions/1", timeout=10.0)

    def test_long_download_completes(self):
        self.assertEqual(self.call([1.0] + [4.0] * 20 + [1.0]), (200, 1, b"abc" * 20))

    def test_stall_times_out(self):
        with self.assertRaises(svy.LinkError):
            self.call([1.0, 4.0, 11.0, 4.0, 1.0])


if __name__ == "__main__":
    unittest.main(verbosity=1)
