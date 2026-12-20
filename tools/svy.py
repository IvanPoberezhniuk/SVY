#!/usr/bin/env python3
"""SVY session tool: owner keys, decrypt, export, and test vectors.

Implements docs/session-format.md and docs/crypto.md. Requires `cryptography`.

    python tools/svy.py keygen --out owner.svykey
    python tools/svy.py pub owner.svykey
    python tools/svy.py info session.svy
    python tools/svy.py decrypt session.svy --key owner.svykey [--out records.json]
    python tools/svy.py export session.svy --key owner.svykey --format csv|geojson|kml|wigle --out FILE
    python tools/svy.py make-vectors --out Tests/vectors

Talking to the payload over USB (docs/link-protocol.md; needs `pyserial`):

    python tools/svy.py device --port COM3 status
    python tools/svy.py device --port COM3 sessions
    python tools/svy.py device --port COM3 pull 7 [--out DIR]     # or: pull all
    python tools/svy.py device --port COM3 set-key owner.svykey
    python tools/svy.py device --port COM3 logs                   # follow log lines
    python tools/svy.py device --port COM3 call POST /api/scan '{"run":false}'

The passphrase comes from --passphrase-env VAR or an interactive prompt.
"""

from __future__ import annotations

import argparse
import base64
import csv
import datetime as dt
import getpass
import hashlib
import io
import json
import math
import os
import struct
import sys
from dataclasses import dataclass, field
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

# --- format constants (docs/session-format.md) -------------------------------

MAGIC = b"SVY1"
VERSION = 1
HEADER_LEN = 112
RECORD_SIZE = 80
PUB_LEN = 65
SALT_LEN = 16
KID_LEN = 8
TAG_LEN = 16
CHUNK_RECORDS = 51
CHUNK_MAX = CHUNK_RECORDS * RECORD_SIZE
FLAG_FINAL = 0x01
INFO_PREFIX = b"SVY1 session"
KEYFILE_AAD = b"SVY1 key"
SCRYPT_N, SCRYPT_R, SCRYPT_P = 1 << 15, 8, 1

HEADER_FMT = "<4sHHII65s16s8sB6s"
RECORD_FMT = "<BBBbIHBBBBBBiiiHH6sH32sII"
assert struct.calcsize(HEADER_FMT) == HEADER_LEN
assert struct.calcsize(RECORD_FMT) == RECORD_SIZE

REC_OBS, REC_TRACK, REC_MARK = 1, 2, 3
F_POS_VALID, F_POS_INTERP, F_HIDDEN, F_TIME_VALID, F_ACTIVE = 0x01, 0x02, 0x04, 0x08, 0x10

AUTH_NAMES = {
    0: "OPEN", 1: "WEP", 2: "WPA-PSK", 3: "WPA2-PSK", 4: "WPA/WPA2-PSK", 5: "WPA2-EAP",
    6: "WPA3-SAE", 7: "WPA2-PSK/WPA3-SAE", 8: "WAPI-PSK", 9: "OWE", 10: "WPA3-EAP",
    11: "WPA2/WPA3-EAP", 12: "WPA-EAP", 13: "DPP", 255: "UNKNOWN",
}
CIPHER_NAMES = {
    0: "NONE", 1: "WEP40", 2: "WEP104", 3: "TKIP", 4: "CCMP", 5: "TKIP+CCMP", 6: "CMAC128",
    7: "SMS4", 8: "GCMP", 9: "GCMP256", 10: "GMAC128", 11: "GMAC256", 15: "UNKNOWN",
}
PHY_BITS = [(0x01, "b"), (0x02, "g"), (0x04, "n"), (0x08, "LR"), (0x10, "ax"),
            (0x20, "WPS"), (0x40, "a"), (0x80, "ac")]


@dataclass
class Record:
    type: int
    flags: int = 0
    channel: int = 0
    rssi: int = 0
    unix_s: int = 0
    ms: int = 0
    auth: int = 0
    cipher: int = 0
    phy: int = 0
    sats: int = 0
    second: int = 0
    lat_e7: int = 0
    lon_e7: int = 0
    alt_dm: int = 0
    hdop_centi: int = 0xFFFF
    speed_dkmh: int = 0
    bssid: bytes = b"\0" * 6
    course_cdeg: int = 0
    ssid: bytes = b""
    uptime_ms: int = 0
    seq: int = 0

    def encode(self) -> bytes:
        ssid = self.ssid[:32]
        return struct.pack(
            RECORD_FMT, self.type, self.flags, self.channel, self.rssi, self.unix_s, self.ms,
            self.auth, self.cipher, self.phy, self.sats, len(ssid), self.second,
            self.lat_e7, self.lon_e7, self.alt_dm, self.hdop_centi, self.speed_dkmh,
            self.bssid, self.course_cdeg, ssid.ljust(32, b"\0"), self.uptime_ms, self.seq)

    @staticmethod
    def decode(raw: bytes) -> "Record":
        (rtype, flags, channel, rssi, unix_s, ms, auth, cipher, phy, sats, ssid_len, second,
         lat, lon, alt, hdop, speed, bssid, course, ssid, uptime, seq) = struct.unpack(RECORD_FMT, raw)
        if rtype not in (REC_OBS, REC_TRACK, REC_MARK) or ssid_len > 32:
            raise ValueError(f"malformed record type={rtype} ssid_len={ssid_len}")
        return Record(rtype, flags, channel, rssi, unix_s, ms, auth, cipher, phy, sats, second,
                      lat, lon, alt, hdop, speed, bssid, course, ssid[:ssid_len], uptime, seq)

    # convenience views -------------------------------------------------------
    @property
    def pos_valid(self) -> bool:
        return bool(self.flags & F_POS_VALID)

    @property
    def time_valid(self) -> bool:
        return bool(self.flags & F_TIME_VALID)

    @property
    def lat(self) -> float:
        return self.lat_e7 / 1e7

    @property
    def lon(self) -> float:
        return self.lon_e7 / 1e7

    @property
    def bssid_str(self) -> str:
        return ":".join(f"{b:02x}" for b in self.bssid)

    @property
    def ssid_str(self) -> str:
        return self.ssid.decode("utf-8", errors="backslashreplace")

    @property
    def iso_time(self) -> str:
        if not self.time_valid:
            return ""
        t = dt.datetime.fromtimestamp(self.unix_s, dt.timezone.utc) + dt.timedelta(milliseconds=self.ms)
        return t.strftime("%Y-%m-%dT%H:%M:%S.") + f"{self.ms:03d}Z"

    def to_json(self) -> dict:
        d = {k: getattr(self, k) for k in ("type", "flags", "channel", "rssi", "unix_s", "ms", "auth",
                                           "cipher", "phy", "sats", "second", "lat_e7", "lon_e7",
                                           "alt_dm", "hdop_centi", "speed_dkmh", "course_cdeg",
                                           "uptime_ms", "seq")}
        d["bssid"] = self.bssid_str
        d["ssid_hex"] = self.ssid.hex()
        d["ssid"] = self.ssid_str
        return d


# --- keys ---------------------------------------------------------------------

def pub_bytes(priv: ec.EllipticCurvePrivateKey) -> bytes:
    return priv.public_key().public_bytes(serialization.Encoding.X962,
                                          serialization.PublicFormat.UncompressedPoint)


def key_id(pub: bytes) -> bytes:
    return hashlib.sha256(pub).digest()[:KID_LEN]


def priv_from_scalar(scalar: bytes) -> ec.EllipticCurvePrivateKey:
    return ec.derive_private_key(int.from_bytes(scalar, "big"), ec.SECP256R1())


def scalar_of(priv: ec.EllipticCurvePrivateKey) -> bytes:
    return priv.private_numbers().private_value.to_bytes(32, "big")


def b64(b: bytes) -> str:
    return base64.b64encode(b).decode()


def unb64(s: str) -> bytes:
    return base64.b64decode(s)


def scrypt_key(passphrase: str, salt: bytes) -> bytes:
    return hashlib.scrypt(passphrase.encode("utf-8"), salt=salt, n=SCRYPT_N, r=SCRYPT_R,
                          p=SCRYPT_P, maxmem=64 * 1024 * 1024, dklen=32)


def keyfile_create(priv: ec.EllipticCurvePrivateKey, passphrase: str,
                   salt: bytes | None = None, nonce: bytes | None = None) -> dict:
    salt = salt or os.urandom(16)
    nonce = nonce or os.urandom(12)
    pub = pub_bytes(priv)
    ct = AESGCM(scrypt_key(passphrase, salt)).encrypt(nonce, scalar_of(priv), KEYFILE_AAD)
    return {"svy": "key", "v": 1, "kid": key_id(pub).hex(), "pub": b64(pub),
            "kdf": {"name": "scrypt", "N": SCRYPT_N, "r": SCRYPT_R, "p": SCRYPT_P, "salt": b64(salt)},
            "nonce": b64(nonce), "ct": b64(ct)}


def keyfile_unlock(doc: dict, passphrase: str) -> ec.EllipticCurvePrivateKey:
    if doc.get("svy") != "key" or doc.get("v") != 1:
        raise ValueError("not an SVY key file")
    kdf = doc["kdf"]
    if kdf["name"] != "scrypt":
        raise ValueError("unsupported KDF")
    k = hashlib.scrypt(passphrase.encode("utf-8"), salt=unb64(kdf["salt"]), n=kdf["N"], r=kdf["r"],
                       p=kdf["p"], maxmem=256 * 1024 * 1024, dklen=32)
    try:
        scalar = AESGCM(k).decrypt(unb64(doc["nonce"]), unb64(doc["ct"]), KEYFILE_AAD)
    except Exception as exc:  # InvalidTag
        raise ValueError("wrong passphrase or damaged key file") from exc
    priv = priv_from_scalar(scalar)
    if pub_bytes(priv) != unb64(doc["pub"]):
        raise ValueError("key file public key does not match its private key")
    return priv


# --- session crypto -------------------------------------------------------------

def session_key(own_priv: ec.EllipticCurvePrivateKey, eph_pub: bytes, owner_pub: bytes,
                salt: bytes) -> bytes:
    peer = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), eph_pub)
    z = own_priv.exchange(ec.ECDH(), peer)
    info = INFO_PREFIX + eph_pub + owner_pub
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=info).derive(z)


def nonce_for(index: int) -> bytes:
    return b"\0\0\0\0" + struct.pack("<Q", index)


def aad_for(header: bytes, index: int, frame: int) -> bytes:
    return header + struct.pack("<II", index, frame)


@dataclass
class Header:
    session_id: int
    created_unix: int
    eph_pub: bytes
    salt: bytes
    key_id: bytes
    raw: bytes = b""

    def encode(self) -> bytes:
        return struct.pack(HEADER_FMT, MAGIC, VERSION, HEADER_LEN, self.session_id, self.created_unix,
                           self.eph_pub, self.salt, self.key_id, RECORD_SIZE, b"\0" * 6)

    @staticmethod
    def decode(raw: bytes) -> "Header":
        if len(raw) < HEADER_LEN:
            raise ValueError("file shorter than the header")
        magic, ver, hlen, sid, created, eph, salt, kid, rsize, _ = struct.unpack(HEADER_FMT, raw[:HEADER_LEN])
        if magic != MAGIC or ver != VERSION or hlen != HEADER_LEN or rsize != RECORD_SIZE:
            raise ValueError("not an SVY v1 session file")
        return Header(sid, created, eph, salt, kid, raw[:HEADER_LEN])


@dataclass
class Session:
    header: Header
    records: list[Record] = field(default_factory=list)
    chunks: int = 0
    state: str = "open"          # closed | open | truncated | auth_failed | malformed
    detail: str = ""


def seal_session(owner_pub: bytes, chunks: list[list[Record]], *, session_id: int, created_unix: int,
                 eph_priv: ec.EllipticCurvePrivateKey | None = None, salt: bytes | None = None,
                 final: bool = True) -> bytes:
    """Reference writer (mirrors firmware svy_seal_psa.c). Used for vectors."""
    eph_priv = eph_priv or ec.generate_private_key(ec.SECP256R1())
    salt = salt or os.urandom(SALT_LEN)
    eph_pub = pub_bytes(eph_priv)
    header = Header(session_id, created_unix, eph_pub, salt, key_id(owner_pub)).encode()
    peer = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), owner_pub)
    z = eph_priv.exchange(ec.ECDH(), peer)
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=salt,
               info=INFO_PREFIX + eph_pub + owner_pub).derive(z)
    gcm = AESGCM(key)
    out = bytearray(header)
    all_chunks = list(chunks) + ([[]] if final else [])
    for i, recs in enumerate(all_chunks):
        pt = b"".join(r.encode() for r in recs)
        assert len(pt) <= CHUNK_MAX
        is_final = final and i == len(all_chunks) - 1
        frame = len(pt) | ((FLAG_FINAL << 24) if is_final else 0)
        out += struct.pack("<I", frame)
        out += gcm.encrypt(nonce_for(i), pt, aad_for(header, i, frame))
    return bytes(out)


def open_session(data: bytes, priv: ec.EllipticCurvePrivateKey) -> Session:
    header = Header.decode(data)
    owner_pub = pub_bytes(priv)
    if header.key_id != key_id(owner_pub):
        raise ValueError(f"wrong key: file is sealed to key id {header.key_id.hex()}, "
                         f"this key is {key_id(owner_pub).hex()}")
    gcm = AESGCM(session_key(priv, header.eph_pub, owner_pub, header.salt))
    s = Session(header)
    pos = HEADER_LEN
    index = 0
    while pos < len(data):
        if len(data) - pos < 4 + TAG_LEN:
            s.state, s.detail = "truncated", f"{len(data) - pos} trailing bytes"
            return s
        frame = struct.unpack_from("<I", data, pos)[0]
        length = frame & 0xFFFFFF
        if length > CHUNK_MAX or length % RECORD_SIZE:
            s.state, s.detail = "malformed", f"chunk {index} length {length}"
            return s
        end = pos + 4 + length + TAG_LEN
        if end > len(data):
            s.state, s.detail = "truncated", f"chunk {index} cut short"
            return s
        try:
            pt = gcm.decrypt(nonce_for(index), data[pos + 4:end], aad_for(header.raw, index, frame))
        except Exception:
            s.state, s.detail = "auth_failed", f"chunk {index}"
            return s
        for off in range(0, len(pt), RECORD_SIZE):
            s.records.append(Record.decode(pt[off:off + RECORD_SIZE]))
        s.chunks += 1
        index += 1
        pos = end
        if (frame >> 24) & FLAG_FINAL:
            s.state = "closed"
            if pos != len(data):
                s.detail = f"{len(data) - pos} bytes after FINAL ignored"
            return s
    s.state = "open"
    return s


# --- aggregation and export ---------------------------------------------------

def rssi_weight(rssi: int) -> float:
    return 10 ** ((min(max(rssi, -100), 0) + 100) / 20)


def aggregate(records: list[Record]) -> list[dict]:
    aps: dict[bytes, dict] = {}
    for r in records:
        if r.type != REC_OBS:
            continue
        ap = aps.get(r.bssid)
        if ap is None:
            ap = aps[r.bssid] = {"bssid": r.bssid_str, "ssid": "", "hidden": True, "channel": r.channel,
                                 "auth": r.auth, "cipher": r.cipher, "phy": r.phy, "rssi_max": r.rssi,
                                 "count": 0, "first": 0, "last": 0, "w": 0.0, "wlat": 0.0, "wlon": 0.0,
                                 "best": None, "best_rssi": -128}
        if r.ssid and not (r.flags & F_HIDDEN):
            ap["ssid"], ap["hidden"] = r.ssid_str, False
        ap.update(channel=r.channel, auth=r.auth, cipher=r.cipher, phy=r.phy)
        ap["count"] += 1
        ap["rssi_max"] = max(ap["rssi_max"], r.rssi)
        if r.time_valid:
            ap["first"] = ap["first"] or r.unix_s
            ap["last"] = r.unix_s
        if r.pos_valid:
            w = rssi_weight(r.rssi)
            ap["w"] += w
            ap["wlat"] += w * r.lat
            ap["wlon"] += w * r.lon
            if ap["best"] is None or r.rssi > ap["best_rssi"]:
                ap["best"], ap["best_rssi"] = (r.lat, r.lon), r.rssi
    out = []
    for ap in aps.values():
        ap["est"] = (ap["wlat"] / ap["w"], ap["wlon"] / ap["w"]) if ap["w"] > 0 else None
        for k in ("w", "wlat", "wlon", "best_rssi"):
            del ap[k]
        out.append(ap)
    return out


def phy_str(phy: int) -> str:
    return "".join(name for bit, name in PHY_BITS if phy & bit and name not in ("WPS",))


def cipher_str(c: int) -> str:
    return f"{CIPHER_NAMES.get(c & 0xF, '?')}/{CIPHER_NAMES.get(c >> 4, '?')}"


def export_csv(records: list[Record]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["type", "seq", "utc", "unix_s", "ms", "uptime_ms", "lat", "lon", "alt_m", "pos_valid",
                "interp", "sats", "hdop", "speed_kmh", "course_deg", "bssid", "ssid", "hidden",
                "channel", "rssi", "auth", "cipher", "phy"])
    names = {REC_OBS: "obs", REC_TRACK: "track", REC_MARK: "mark"}
    for r in records:
        w.writerow([names[r.type], r.seq, r.iso_time, r.unix_s, r.ms, r.uptime_ms,
                    f"{r.lat:.7f}", f"{r.lon:.7f}", r.alt_dm / 10, int(r.pos_valid),
                    int(bool(r.flags & F_POS_INTERP)), r.sats,
                    "" if r.hdop_centi == 0xFFFF else r.hdop_centi / 100, r.speed_dkmh / 10,
                    r.course_cdeg / 100,
                    r.bssid_str if r.type == REC_OBS else "", r.ssid_str if r.type == REC_OBS else "",
                    int(bool(r.flags & F_HIDDEN)), r.channel or "", r.rssi if r.type == REC_OBS else "",
                    AUTH_NAMES.get(r.auth, "?") if r.type == REC_OBS else "",
                    cipher_str(r.cipher) if r.type == REC_OBS else "", phy_str(r.phy)])
    return buf.getvalue()


def track_coords(records: list[Record]) -> list[tuple[float, float]]:
    return [(r.lon, r.lat) for r in records if r.type == REC_TRACK and r.pos_valid]


def export_geojson(records: list[Record]) -> str:
    feats = []
    for ap in aggregate(records):
        pos = ap["est"] or ap["best"]
        if pos is None:
            continue
        props = {k: v for k, v in ap.items() if k not in ("est", "best")}
        props["auth"] = AUTH_NAMES.get(ap["auth"], "?")
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [pos[1], pos[0]]},
                      "properties": props})
    track = track_coords(records)
    if len(track) >= 2:
        feats.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": track},
                      "properties": {"name": "track"}})
    for r in records:
        if r.type == REC_MARK and r.pos_valid:
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [r.lon, r.lat]},
                          "properties": {"name": f"mark {r.seq}", "utc": r.iso_time}})
    return json.dumps({"type": "FeatureCollection", "features": feats}, indent=1)


def export_kml(records: list[Record]) -> str:
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>SVY session</name>']
    for ap in aggregate(records):
        pos = ap["est"] or ap["best"]
        if pos is None:
            continue
        name = ap["ssid"] or f"<hidden {ap['bssid']}>"
        desc = (f"{ap['bssid']} ch{ap['channel']} {AUTH_NAMES.get(ap['auth'], '?')} "
                f"max {ap['rssi_max']} dBm, {ap['count']} sightings")
        out.append(f"<Placemark><name>{xml_escape(name)}</name><description>{xml_escape(desc)}"
                   f"</description><Point><coordinates>{pos[1]:.7f},{pos[0]:.7f},0</coordinates>"
                   f"</Point></Placemark>")
    track = track_coords(records)
    if len(track) >= 2:
        coords = " ".join(f"{lon:.7f},{lat:.7f},0" for lon, lat in track)
        out.append(f"<Placemark><name>track</name><LineString><coordinates>{coords}"
                   f"</coordinates></LineString></Placemark>")
    out.append("</Document></kml>")
    return "\n".join(out)


def wigle_auth(r: Record) -> str:
    a = r.auth
    pair = CIPHER_NAMES.get(r.cipher & 0xF, "")
    if a == 0:
        base = ""
    elif a == 1:
        base = "[WEP]"
    else:
        base = f"[{AUTH_NAMES.get(a, 'UNKNOWN')}-{pair}]"
    return base + ("[WPS]" if r.phy & 0x20 else "") + "[ESS]"


def export_wigle(records: list[Record]) -> str:
    buf = io.StringIO()
    buf.write("WigleWifi-1.4,appRelease=svy-0.1,model=ESP32-S3,release=1,device=svy,"
              "display=,board=,brand=svy\n")
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["MAC", "SSID", "AuthMode", "FirstSeen", "Channel", "RSSI", "CurrentLatitude",
                "CurrentLongitude", "AltitudeMeters", "AccuracyMeters", "Type"])
    for r in records:
        if r.type != REC_OBS or not r.pos_valid or not r.time_valid:
            continue
        seen = dt.datetime.fromtimestamp(r.unix_s, dt.timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        acc = 2.5 * (r.hdop_centi / 100) if r.hdop_centi != 0xFFFF else 10
        w.writerow([r.bssid_str, r.ssid_str, wigle_auth(r), seen, r.channel, r.rssi,
                    f"{r.lat:.7f}", f"{r.lon:.7f}", r.alt_dm / 10, f"{acc:.1f}", "WIFI"])
    return buf.getvalue()


EXPORTERS = {"csv": export_csv, "geojson": export_geojson, "kml": export_kml, "wigle": export_wigle}


# --- vectors ------------------------------------------------------------------

VECTOR_OWNER_SCALAR = bytes.fromhex("6a1c2f3e4d5b69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0")
VECTOR_EPH_SCALAR = bytes.fromhex("1f2e3d4c5b6a79880011223344556677889900aabbccddeeff0123456789abcd")
VECTOR_SALT = bytes(range(0x10, 0x20))
VECTOR_PASSPHRASE = "svy-test-passphrase"


def vector_records() -> list[Record]:
    base = dict(flags=F_POS_VALID | F_POS_INTERP | F_TIME_VALID, sats=11, hdop_centi=80,
                alt_dm=1790, speed_dkmh=415, course_cdeg=8440)
    return [
        Record(REC_TRACK, flags=F_POS_VALID | F_TIME_VALID, unix_s=1797408000, ms=0, sats=11,
               lat_e7=504501233, lon_e7=305234567, alt_dm=1790, hdop_centi=80, speed_dkmh=415,
               course_cdeg=8440, uptime_ms=60000, seq=0),
        Record(REC_OBS, channel=6, rssi=-58, unix_s=1797408000, ms=560, auth=3, cipher=0x44, phy=0x07,
               second=1, lat_e7=504501300, lon_e7=305234700, bssid=bytes.fromhex("a0b1c2d3e4f5"),
               ssid=b"Cafe Wi-Fi", uptime_ms=60560, seq=1, **base),
        Record(REC_OBS, channel=11, rssi=-87, unix_s=1797408000, ms=700, auth=0, cipher=0x00, phy=0x03,
               lat_e7=504501320, lon_e7=305234731, bssid=bytes.fromhex("02aabbccddee"),
               ssid=b"", uptime_ms=60700, seq=2,
               **{**base, "flags": base["flags"] | F_HIDDEN}),
        Record(REC_OBS, channel=1, rssi=-71, unix_s=1797408001, ms=40, auth=7, cipher=0x44, phy=0x37,
               lat_e7=504501400, lon_e7=305234900, bssid=bytes.fromhex("f8d1110a0b0c"),
               ssid=bytes([0xD0, 0x9A, 0xD0, 0xB8, 0x2D, 0x00, 0xFF, 0x7A]) + b"x" * 24,
               uptime_ms=61040, seq=3, **base),
        Record(REC_MARK, flags=F_POS_VALID | F_TIME_VALID, unix_s=1797408001, ms=500, sats=11,
               lat_e7=504501450, lon_e7=305235000, alt_dm=1791, hdop_centi=80, uptime_ms=61500, seq=4),
    ]


def c_bytes(name: str, data: bytes) -> str:
    rows = [", ".join(f"0x{b:02x}" for b in data[i:i + 16]) for i in range(0, len(data), 16)]
    return f"static const uint8_t {name}[{len(data)}] = {{\n    " + ",\n    ".join(rows) + "\n};\n"


def make_vectors(out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    owner = priv_from_scalar(VECTOR_OWNER_SCALAR)
    owner_pub = pub_bytes(owner)
    eph = priv_from_scalar(VECTOR_EPH_SCALAR)
    recs = vector_records()
    chunks = [recs[:3], recs[3:]]
    session = seal_session(owner_pub, chunks, session_id=7, created_unix=1797408000,
                           eph_priv=eph, salt=VECTOR_SALT, final=True)
    (out_dir / "v1_session.svy").write_bytes(session)
    open_only = seal_session(owner_pub, chunks, session_id=8, created_unix=0,
                             eph_priv=eph, salt=VECTOR_SALT, final=False)
    (out_dir / "v1_open.svy").write_bytes(open_only)
    (out_dir / "v1_truncated.svy").write_bytes(open_only[:-7])
    tampered = bytearray(session)
    tampered[HEADER_LEN + (4 + 3 * RECORD_SIZE + TAG_LEN) + 4 + 10] ^= 0x01   # chunk 1 ciphertext
    (out_dir / "v1_tampered.svy").write_bytes(bytes(tampered))

    header = session[:HEADER_LEN]
    key = session_key(owner, pub_bytes(eph), owner_pub, VECTOR_SALT)
    frame0 = 3 * RECORD_SIZE
    chunk0_len = 4 + frame0 + TAG_LEN
    keyfile = keyfile_create(owner, VECTOR_PASSPHRASE, salt=bytes(range(16)), nonce=bytes(range(12)))
    (out_dir / "v1_owner.svykey").write_text(json.dumps(keyfile, indent=1) + "\n")

    vector = {
        "description": "SVY1 session vectors, generated by tools/svy.py make-vectors",
        "owner_priv": VECTOR_OWNER_SCALAR.hex(), "owner_pub": owner_pub.hex(),
        "key_id": key_id(owner_pub).hex(), "eph_priv": VECTOR_EPH_SCALAR.hex(),
        "eph_pub": pub_bytes(eph).hex(), "salt": VECTOR_SALT.hex(), "session_key": key.hex(),
        "header": header.hex(), "aad0": aad_for(header, 0, frame0).hex(),
        "nonce1": nonce_for(1).hex(), "chunk0": session[HEADER_LEN:HEADER_LEN + chunk0_len].hex(),
        "keyfile_passphrase": VECTOR_PASSPHRASE,
        "files": {"v1_session.svy": "closed", "v1_open.svy": "open",
                  "v1_truncated.svy": "truncated", "v1_tampered.svy": "auth_failed"},
        "record_counts": {"v1_session.svy": 5, "v1_open.svy": 5, "v1_truncated.svy": 3,
                          "v1_tampered.svy": 3},
        "records": [r.to_json() for r in recs],
        "records_hex": [r.encode().hex() for r in recs],
    }
    (out_dir / "v1_vector.json").write_text(json.dumps(vector, indent=1) + "\n")

    h = ["/* Generated by tools/svy.py make-vectors. Do not edit. */",
         "#ifndef SVY_V1_VECTOR_H", "#define SVY_V1_VECTOR_H", "#include <stdint.h>", ""]
    h.append(c_bytes("v1_owner_pub", owner_pub))
    h.append(c_bytes("v1_eph_priv", VECTOR_EPH_SCALAR))
    h.append(c_bytes("v1_eph_pub", pub_bytes(eph)))
    h.append(c_bytes("v1_salt", VECTOR_SALT))
    h.append(c_bytes("v1_key_id", key_id(owner_pub)))
    h.append(c_bytes("v1_owner_pub_sha256", hashlib.sha256(owner_pub).digest()))
    h.append(c_bytes("v1_session_key", key))
    h.append(c_bytes("v1_header", header))
    h.append(c_bytes("v1_aad0", aad_for(header, 0, frame0)))
    h.append(c_bytes("v1_nonce1", nonce_for(1)))
    h.append(c_bytes("v1_chunk0_plain", b"".join(r.encode() for r in recs[:3])))
    h.append(c_bytes("v1_chunk0_sealed", session[HEADER_LEN:HEADER_LEN + chunk0_len]))
    for i, r in enumerate(recs):
        h.append(c_bytes(f"v1_record{i}", r.encode()))
    h.append(f"#define V1_SESSION_ID 7u\n#define V1_CREATED_UNIX {1797408000}u\n#define V1_FRAME0 {frame0}u\n")
    h.append("#endif\n")
    (out_dir / "v1_vector.h").write_text("\n".join(h))
    print(f"vectors written to {out_dir}")


# --- USB link (docs/link-protocol.md) ----------------------------------------

FRAME_REQ, FRAME_RESP_HEAD, FRAME_RESP_DATA, FRAME_RESP_END = 0x01, 0x02, 0x03, 0x04
FRAME_EVT_STATUS, FRAME_EVT_LOG = 0x10, 0x11
FRAME_PAYLOAD_MAX = 4096
LINK_BAUD = 921600


def crc16_ccitt(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if crc & 0x8000 else (crc << 1) & 0xFFFF
    return crc


def cobs_encode(data: bytes) -> bytes:
    out = bytearray()
    block = bytearray()
    for b in data:
        if b == 0:
            out.append(len(block) + 1)
            out += block
            block = bytearray()
        else:
            block.append(b)
            if len(block) == 254:
                out.append(255)
                out += block
                block = bytearray()
    out.append(len(block) + 1)
    out += block
    return bytes(out)


def cobs_decode(data: bytes) -> bytes:
    out = bytearray()
    i = 0
    while i < len(data):
        code = data[i]
        i += 1
        if code == 0 or i + code - 1 > len(data):
            raise ValueError("COBS error")
        out += data[i:i + code - 1]
        i += code - 1
        if code != 0xFF and i < len(data):
            out.append(0)
    return bytes(out)


def frame_encode(ftype: int, fid: int, payload: bytes = b"") -> bytes:
    if len(payload) > FRAME_PAYLOAD_MAX:
        raise ValueError("payload too long")
    body = struct.pack("<BH", ftype, fid) + payload
    return cobs_encode(body + struct.pack("<H", crc16_ccitt(body))) + b"\0"


def frame_decode(wire: bytes) -> tuple[int, int, bytes]:
    """One frame without its 0x00 delimiter -> (type, id, payload)."""
    d = cobs_decode(wire)
    if len(d) < 5 or len(d) - 5 > FRAME_PAYLOAD_MAX:
        raise ValueError("bad frame length")
    if crc16_ccitt(d[:-2]) != struct.unpack_from("<H", d, len(d) - 2)[0]:
        raise ValueError("bad CRC")
    ftype, fid = struct.unpack_from("<BH", d)
    return ftype, fid, d[3:-2]


class LinkError(Exception):
    pass


class Link:
    """Request/response client over the CH343 port (one request at a time)."""

    def __init__(self, port: str, baud: int = LINK_BAUD, on_event=None):
        try:
            import serial  # pyserial
        except ImportError:
            sys.exit("the device commands need pyserial: pip install pyserial")
        # DTR/RTS deasserted so the CH343 auto-reset circuit leaves EN and IO0 alone.
        self.ser = serial.Serial()
        self.ser.port = port
        self.ser.baudrate = baud
        self.ser.timeout = 0.05
        self.ser.dtr = False
        self.ser.rts = False
        self.ser.open()
        self.buf = bytearray()
        self.next_id = 1
        self.on_event = on_event
        self.errors = 0

    def close(self) -> None:
        self.ser.close()

    def frames(self, deadline):
        """Yields frames until `deadline` (monotonic seconds, or a function
        returning it, so the caller can extend it while data flows)."""
        import time
        limit = deadline if callable(deadline) else lambda: deadline
        while time.monotonic() < limit():
            chunk = self.ser.read(4096)
            if chunk:
                self.buf += chunk
            while True:
                end = self.buf.find(0)
                if end < 0:
                    break
                wire = bytes(self.buf[:end])
                del self.buf[:end + 1]
                if not wire:
                    continue
                try:
                    yield frame_decode(wire)
                except ValueError:
                    self.errors += 1

    def call(self, method: str, path: str, body=None, timeout: float = 5.0, progress=None):
        """Returns (status, kind, bytes). kind 0 = JSON, 1 = binary."""
        import time
        fid = self.next_id
        self.next_id = self.next_id % 0xFFFF + 1
        payload = f"{method} {path}\n".encode()
        if body is not None:
            payload += body if isinstance(body, bytes) else json.dumps(body).encode()
        self.ser.write(frame_encode(FRAME_REQ, fid, payload))
        status = kind = None
        data = bytearray()
        deadline = time.monotonic() + timeout
        for ftype, rid, p in self.frames(lambda: deadline):
            if ftype in (FRAME_EVT_STATUS, FRAME_EVT_LOG):
                if self.on_event:
                    self.on_event(ftype, p)
                continue
            if rid != fid:
                continue
            if ftype == FRAME_RESP_HEAD:
                status, kind, _total = struct.unpack_from("<HBI", p)
            elif ftype == FRAME_RESP_DATA:
                data += p
                deadline = time.monotonic() + timeout     # data flowing: extend
                if progress:
                    progress(len(data))
            elif ftype == FRAME_RESP_END:
                if status is None:
                    raise LinkError("response without head")
                return status, kind, bytes(data)
        raise LinkError(f"{method} {path}: no answer (is the port right, and the payload powered?)")

    def json(self, method: str, path: str, body=None):
        status, _kind, data = self.call(method, path, body)
        doc = json.loads(data) if data else {}
        if status >= 400:
            raise LinkError(f"{status} {doc.get('error')}: {doc.get('detail')}")
        return doc


def scan_test_settings(dwells: str, with_adaptive: bool) -> list[dict]:
    out = [{"dwell_ms": int(d)} for d in dwells.split(",")]
    if any(not 50 <= s["dwell_ms"] <= 1500 for s in out):
        raise ValueError("--dwell: 50..1500 ms, comma separated")
    if with_adaptive:
        out = [{**s, "adaptive": a} for s in out for a in (False, True)]
    return out


def scan_test_window(link, setting: dict, slices: int, slice_s: float) -> dict:
    """Runs one setting. Returns its sweep count and time, and for each slice
    the BSSIDs heard in it ({bssid: sightings})."""
    import time

    def drain(seconds: float) -> None:     # wait, but keep reading the port
        for _frame in link.frames(time.monotonic() + seconds):
            pass

    def scan() -> dict:
        st = link.json("GET", "/api/status")["scan"]
        if not st["run"]:
            raise LinkError("the scanner was stopped during the test")
        return st

    link.json("POST", "/api/config", setting)
    # The sweep in progress still mixes both settings: let it end, and one more.
    start = scan()["sweeps"]
    deadline = time.monotonic() + 60.0
    while scan()["sweeps"] < start + 2:
        if time.monotonic() > deadline:
            raise LinkError("no sweep finished in 60 s")
        drain(0.2)
    link.json("POST", "/api/survey/clear", {})
    first, t0 = scan(), time.monotonic()
    since, seen, totals = 0, [], {}
    for _ in range(slices):
        drain(slice_s)
        heard = {}
        while True:
            page = link.json("GET", f"/api/live/aps?since={since}&limit=200")
            for ap in page["aps"]:
                n = ap["n"] - totals.get(ap["bssid"], 0)
                totals[ap["bssid"]] = ap["n"]
                heard[ap["bssid"]] = heard.get(ap["bssid"], 0) + n
            since = page["next"]
            if not page["more"]:
                break
        seen.append(heard)
    last, seconds = scan(), time.monotonic() - t0
    return {"setting": setting, "sweeps": last["sweeps"] - first["sweeps"], "seconds": seconds,
            "errors": last["errors"] - first["errors"], "slices": seen}


def scan_test_rows(windows: list[dict]) -> list[dict]:
    """One row per setting, its windows pooled. All rows are measured against
    the same reference: every AP heard by any setting."""
    every = {b for w in windows for s in w["slices"] for b in s}
    rows = []
    settings = []
    for w in windows:
        if w["setting"] not in settings:
            settings.append(w["setting"])
    for setting in settings:
        ws = [w for w in windows if w["setting"] == setting]
        slices = [s for w in ws for s in w["slices"]]
        sweeps, seconds = sum(w["sweeps"] for w in ws), sum(w["seconds"] for w in ws)
        sightings = sum(sum(s.values()) for s in slices)
        ref = len(every)
        rows.append({
            **setting, "sweeps": sweeps, "sweep_s": seconds / sweeps if sweeps else None,
            "aps": len({b for s in slices for b in s}), "reference": ref,
            # Even order visits a channel once per sweep, so this is the hit rate per visit.
            "hit_per_sweep": sightings / sweeps / ref if sweeps and ref and not setting.get("adaptive") else None,
            "heard_per_slice": sum(len(s) for s in slices) / len(slices) / ref if slices and ref else None,
            "per_ap_min": sightings / ref / (seconds / 60.0) if ref and seconds else None,
            "errors": sum(w["errors"] for w in ws),
        })
    return rows


def scan_test(link, args) -> None:
    settings = scan_test_settings(args.dwell, args.adaptive)
    slices = max(1, round(args.seconds / args.slice))
    before = link.json("GET", "/api/config")
    if args.adaptive and "adaptive" not in before:
        raise LinkError("this firmware has no adaptive channel order: flash the current one or drop --adaptive")
    status = link.json("GET", "/api/status")
    if not status["scan"]["run"]:
        raise LinkError("the scanner is stopped: start it first")
    if status["ble"]["on"]:
        print("warning: Bluetooth is on and takes part of the radio; press BOOT to turn it off", file=sys.stderr)
    total_s = args.rounds * len(settings) * args.seconds
    print(f"{len(settings)} settings x {args.rounds} rounds, at least {total_s / 60:.0f} min. Keep the payload still. "
          "The live table is cleared; recording goes on; your settings are restored at the end.", file=sys.stderr)
    restore = {k: before[k] for k in ("dwell_ms", "adaptive") if k in before}
    windows = []
    try:
        # Rounds: the radio scene drifts, so each setting is tried early and late.
        for r in range(args.rounds):
            for setting in settings:
                print(f"round {r + 1}: {setting}", file=sys.stderr)
                windows.append(scan_test_window(link, setting, slices, args.slice))
    finally:
        try:
            link.json("POST", "/api/config", restore)
        except (LinkError, OSError) as exc:
            print(f"error: settings NOT restored ({exc}); set them back to {restore}", file=sys.stderr)
        if windows:
            print_scan_test(scan_test_rows(windows), args.slice)


def print_scan_test(rows: list[dict], slice_s: float) -> None:
    def num(v, fmt: str) -> str:
        return "-" if v is None else format(v, fmt)

    print(f"reference: {rows[0]['reference']} APs heard by any setting")
    print(f"{'dwell':>6} {'order':>9} {'sweep s':>8} {'APs':>5} {'hit/sweep':>10} "
          f"{f'in {slice_s:g} s':>9} {'per AP/min':>11} {'errors':>7}")
    for r in rows:
        print(f"{r['dwell_ms']:>6} {'adaptive' if r.get('adaptive') else 'even' if 'adaptive' in r else 'as set':>9} "
              f"{num(r['sweep_s'], '.2f'):>8} {r['aps']:>5} {num(r['hit_per_sweep'], '.0%'):>10} "
              f"{num(r['heard_per_slice'], '.0%'):>9} {num(r['per_ap_min'], '.1f'):>11} {r['errors']:>7}")
    print(f"'in {slice_s:g} s' decides: the share of those APs heard at least once while passing for {slice_s:g} s.")


def cmd_device(args) -> None:
    import time

    def show_event(ftype, payload):
        if ftype == FRAME_EVT_LOG and args.action == "logs":
            print(payload.decode("utf-8", "replace"), flush=True)

    link = Link(args.port, args.baud, on_event=show_event)
    try:
        if args.action == "status":
            print(json.dumps(link.json("GET", "/api/status"), indent=1))
        elif args.action == "sessions":
            for s in link.json("GET", "/api/sessions")["sessions"]:
                # created/kid: newer firmware only.
                created = s.get("created") or 0
                when = (dt.datetime.fromtimestamp(created, dt.timezone.utc).strftime("%Y-%m-%d %H:%M:%SZ")
                        if created else "-")
                print(f"{s['id']:6d}  {s['bytes']:9d} B  {when:20s}  {s.get('kid') or '-':16s}  "
                      f"{'open' if s['open'] else ''}".rstrip())
        elif args.action == "pull":
            out = Path(args.out or ".")
            out.mkdir(parents=True, exist_ok=True)
            if args.target == "all":
                ids = [s["id"] for s in link.json("GET", "/api/sessions")["sessions"]]
            else:
                ids = [int(args.target)]
            for sid in ids:
                t0 = time.monotonic()
                status, _kind, data = link.call("GET", f"/api/sessions/{sid}", timeout=10.0)
                if status != 200:
                    sys.exit(f"session {sid}: {data.decode(errors='replace')}")
                dt_s = time.monotonic() - t0
                path = out / f"{sid:06d}.svy"
                path.write_bytes(data)
                print(f"{path}: {len(data)} B in {dt_s:.2f} s ({len(data) / 1024 / max(dt_s, 1e-6):.1f} KB/s)")
        elif args.action == "set-key":
            doc = json.loads(Path(args.keyfile).read_text())
            print(json.dumps(link.json("POST", "/api/key", {"pub": doc["pub"]})))
        elif args.action == "scan-test":
            scan_test(link, args)
        elif args.action == "logs":
            print("following logs, Ctrl+C to stop", file=sys.stderr)
            while True:
                link.json("GET", "/ping")
                deadline = time.monotonic() + 2.0
                for ftype, _rid, p in link.frames(deadline):
                    show_event(ftype, p)
        elif args.action == "call":
            body = args.body.encode() if args.body else None
            status, kind, data = link.call(args.method.upper(), args.path, body)
            print(status, file=sys.stderr)
            if kind == 1:
                sys.stdout.buffer.write(data)
            else:
                print(data.decode("utf-8", "replace"))
    except KeyboardInterrupt:
        pass
    except LinkError as exc:
        sys.exit(f"error: {exc}")
    finally:
        link.close()



# --- CLI ----------------------------------------------------------------------

def read_passphrase(args, confirm: bool = False) -> str:
    if getattr(args, "passphrase_env", None):
        value = os.environ.get(args.passphrase_env)
        if value is None:
            sys.exit(f"environment variable {args.passphrase_env} is not set")
        return value
    p = getpass.getpass("Passphrase: ")
    if confirm and p != getpass.getpass("Repeat passphrase: "):
        sys.exit("passphrases differ")
    if confirm and len(p) < 8:
        sys.exit("use at least 8 characters")
    return p


def load_key(args) -> ec.EllipticCurvePrivateKey:
    doc = json.loads(Path(args.key).read_text())
    return keyfile_unlock(doc, read_passphrase(args))


def cmd_keygen(args) -> None:
    out = Path(args.out)
    if out.exists() and not args.force:
        sys.exit(f"{out} exists; use --force to overwrite")
    priv = ec.generate_private_key(ec.SECP256R1())
    doc = keyfile_create(priv, read_passphrase(args, confirm=True))
    out.write_text(json.dumps(doc, indent=1) + "\n")
    print(f"key id   {doc['kid']}\npublic   {doc['pub']}\nwritten  {out}  (back it up; without it "
          f"sessions cannot be decrypted)")


def cmd_pub(args) -> None:
    doc = json.loads(Path(args.keyfile).read_text())
    print(doc["pub"])


def cmd_info(args) -> None:
    data = Path(args.session).read_bytes()
    h = Header.decode(data)
    created = (dt.datetime.fromtimestamp(h.created_unix, dt.timezone.utc).isoformat()
               if h.created_unix else "unknown")
    print(f"session {h.session_id}, created {created}, key id {h.key_id.hex()}, {len(data)} bytes")


def cmd_decrypt(args) -> None:
    s = open_session(Path(args.session).read_bytes(), load_key(args))
    report(s)
    doc = {"session_id": s.header.session_id, "state": s.state, "detail": s.detail,
           "records": [r.to_json() for r in s.records]}
    text = json.dumps(doc, indent=1, ensure_ascii=False)
    if args.out:
        Path(args.out).write_text(text + "\n", encoding="utf-8")
    else:
        print(text)


def cmd_export(args) -> None:
    s = open_session(Path(args.session).read_bytes(), load_key(args))
    report(s)
    Path(args.out).write_text(EXPORTERS[args.format](s.records), encoding="utf-8")
    print(f"wrote {args.out}")


def report(s: Session) -> None:
    n_obs = sum(1 for r in s.records if r.type == REC_OBS)
    print(f"session {s.header.session_id}: {s.state}{' (' + s.detail + ')' if s.detail else ''}, "
          f"{s.chunks} chunks, {len(s.records)} records, {n_obs} sightings", file=sys.stderr)


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    k = sub.add_parser("keygen", help="create a passphrase-protected owner key")
    k.add_argument("--out", required=True)
    k.add_argument("--force", action="store_true")
    k.add_argument("--passphrase-env")
    k.set_defaults(fn=cmd_keygen)
    pb = sub.add_parser("pub", help="print the base64 public key to provision")
    pb.add_argument("keyfile")
    pb.set_defaults(fn=cmd_pub)
    i = sub.add_parser("info", help="show the plaintext header")
    i.add_argument("session")
    i.set_defaults(fn=cmd_info)
    for name, fn in (("decrypt", cmd_decrypt), ("export", cmd_export)):
        c = sub.add_parser(name)
        c.add_argument("session")
        c.add_argument("--key", required=True)
        c.add_argument("--passphrase-env")
        c.add_argument("--out", required=(name == "export"))
        if name == "export":
            c.add_argument("--format", choices=sorted(EXPORTERS), required=True)
        c.set_defaults(fn=fn)
    dv = sub.add_parser("device", help="talk to the payload over USB (pyserial)")
    dv.add_argument("--port", required=True, help="CH343 port, e.g. COM3 or /dev/ttyACM0")
    dv.add_argument("--baud", type=int, default=LINK_BAUD)
    dsub = dv.add_subparsers(dest="action", required=True)
    dsub.add_parser("status")
    dsub.add_parser("sessions")
    pl = dsub.add_parser("pull", help="download sealed session files")
    pl.add_argument("target", help="session id or 'all'")
    pl.add_argument("--out")
    sk = dsub.add_parser("set-key", help="provision the public key of an owner key file")
    sk.add_argument("keyfile")
    dsub.add_parser("logs")
    st = dsub.add_parser("scan-test", help="measure how many APs are heard at each dwell time")
    st.add_argument("--dwell", default="120,240,360", help="ms, comma separated")
    st.add_argument("--adaptive", action="store_true", help="also try each dwell with the adaptive channel order")
    st.add_argument("--seconds", type=float, default=60.0, help="per setting and round")
    st.add_argument("--slice", type=float, default=10.0, help="seconds an AP is in range in flight")
    st.add_argument("--rounds", type=int, default=3)
    cl = dsub.add_parser("call", help="raw request")
    cl.add_argument("method")
    cl.add_argument("path")
    cl.add_argument("body", nargs="?")
    dv.set_defaults(fn=cmd_device)
    v = sub.add_parser("make-vectors", help="regenerate Tests/vectors")
    v.add_argument("--out", default="Tests/vectors")
    v.set_defaults(fn=lambda a: make_vectors(Path(a.out)))
    args = p.parse_args(argv)
    try:
        args.fn(args)
    except ValueError as exc:
        sys.exit(f"error: {exc}")


if __name__ == "__main__":
    main()
