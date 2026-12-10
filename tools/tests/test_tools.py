"""
PC araçlarının testleri (Python standart kütüphanesi unittest; ek paket gerekmez)

Çalıştırma (depo kökünden):
    python -m unittest discover tools/tests -v

C tarafıyla ortak dosyalar build_host/ içinden okunur (önce `ctest` çalışmış olmalı):
    build_host/frames_test.bin          (test_frame_codec üretir)
    build_host/gen_signals(.exe), build_host/replay(.exe)
Bulunamazsa ilgili testler "skipped" olarak geçilir. Farklı bir klasör için:
    $env:PD_BUILD_HOST = "C:\\baska\\build_host"
"""

from __future__ import annotations

import io
import os
import random
import re
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

TOOLS = Path(__file__).resolve().parents[1]
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))

import decode  # noqa: E402
import event_check  # noqa: E402
import pdproto  # noqa: E402
from pdproto import Frame  # noqa: E402

BUILD = Path(os.environ.get("PD_BUILD_HOST", ROOT / "build_host"))


def exe(name: str) -> Path | None:
    for cand in (BUILD / f"{name}.exe", BUILD / name):
        if cand.is_file():
            return cand
    return None


def frames(n: int, start_seq: int = 0, flags_every: int = 0) -> list[Frame]:
    out = []
    for i in range(n):
        fl = pdproto.FLAG_BUTTON if flags_every and i % flags_every == 0 else 0
        out.append(Frame((start_seq + i) & 0xFF, fl, i, -i, 4096, i * 10, -i * 10, 0))
    return out


def stream(fs: list[Frame]) -> bytes:
    return b"".join(pdproto.pack(f) for f in fs)


# ===========================================================================
# Çerçeve: C (frame_codec) ile birebir aynı byte'lar
# ===========================================================================


class TestFrame(unittest.TestCase):
    def test_exact_bytes_match_c_test(self):
        # test_frame_codec.c / test_exact_byte_layout ile aynı vaka
        f = Frame(seq=7, flags=0x01, ax=0x1234, ay=-1, az=-32768, gx=1, gy=256, gz=0)
        expected = bytes([0xA5, 0x07, 0x01, 0x34, 0x12, 0xFF, 0xFF, 0x00, 0x80,
                          0x01, 0x00, 0x00, 0x01, 0x00, 0x00])
        b = pdproto.pack(f)
        self.assertEqual(b[:15], expected)
        chk = 0
        for x in expected[1:]:
            chk ^= x
        self.assertEqual(b[15], chk)

    def test_roundtrip(self):
        f = Frame(255, 0x1F, 32767, -32768, 0, -1, 1, 4096)
        self.assertEqual(pdproto.unpack(pdproto.pack(f)), f)

    def test_any_single_bit_flip_rejected(self):
        b = bytearray(pdproto.pack(Frame(42, 3, 4096, -4096, 0, 32767, -32768, -1)))
        for i in range(16):
            for bit in range(8):
                b[i] ^= 1 << bit
                self.assertIsNone(pdproto.unpack(bytes(b)), f"byte {i} bit {bit}")
                b[i] ^= 1 << bit
        self.assertIsNotNone(pdproto.unpack(bytes(b)))

    def test_flag_properties(self):
        f = Frame(0, 3 | pdproto.FLAG_BUTTON | pdproto.FLAG_FROZEN, 0, 0, 0, 0, 0, 0)
        self.assertEqual(f.decision, "FIRE")
        self.assertTrue(f.button)
        self.assertTrue(f.frozen)
        self.assertFalse(f.saturated)
        self.assertFalse(f.sensor_err)

    # --- Protokol Sürüm 3: flags bit 5 = sensör okuma hatası ---------------

    def test_sensor_err_constants_match_c(self):
        # frame_codec.h: PD_FLAG_SENSOR_ERR 0x20u, PD_FLAG_RESERVED_MASK 0xC0u
        h = (ROOT / "firmware/components/core/include/frame_codec.h").read_text(encoding="utf-8")
        consts = {m.group(1): int(m.group(2), 16)
                  for m in re.finditer(r"#define\s+PD_FLAG_(\w+)\s+0x([0-9A-Fa-f]+)u", h)}
        self.assertEqual(consts["SENSOR_ERR"], pdproto.FLAG_SENSOR_ERR)
        self.assertEqual(consts["RESERVED_MASK"], pdproto.FLAG_RESERVED_MASK)
        self.assertEqual(consts["FROZEN"], pdproto.FLAG_FROZEN)
        self.assertEqual(pdproto.FLAG_SENSOR_ERR, 0x20)
        self.assertEqual(pdproto.FLAG_RESERVED_MASK, 0xC0)

    def test_sensor_err_property(self):
        self.assertTrue(Frame(0, pdproto.FLAG_SENSOR_ERR, 0, 0, 0, 0, 0, 0).sensor_err)
        f = Frame(0, 0x1F, 0, 0, 0, 0, 0, 0)  # bit 5 dışındaki bütün tanımlı bitler
        self.assertFalse(f.sensor_err)

    def test_pack_keeps_bit5_clears_7_6(self):
        # test_frame_codec.c / test_reserved_flag_bits_cleared ile aynı: 0xFF -> 0x3F
        self.assertEqual(pdproto.pack(Frame(0, 0xFF, 0, 0, 0, 0, 0, 0))[2], 0x3F)
        self.assertEqual(pdproto.pack(Frame(0, 0x20, 0, 0, 0, 0, 0, 0))[2], 0x20)
        self.assertEqual(pdproto.pack(Frame(0, 0x60, 0, 0, 0, 0, 0, 0))[2], 0x20)  # bit 6
        self.assertEqual(pdproto.pack(Frame(0, 0xA0, 0, 0, 0, 0, 0, 0))[2], 0x20)  # bit 7
        self.assertEqual(pdproto.pack(Frame(0, 0xC0, 0, 0, 0, 0, 0, 0))[2], 0x00)
        # test_sensor_err_with_other_flags_and_reserved: ICE | SATURATED | SENSOR_ERR = 0x2A
        b = pdproto.pack(Frame(0, 2 | pdproto.FLAG_SATURATED | pdproto.FLAG_SENSOR_ERR,
                               0, 0, 0, 0, 0, 0))
        self.assertEqual(b[2], 0x2A)
        self.assertIsNotNone(pdproto.unpack(b))

    def test_sensor_err_roundtrip(self):
        f = Frame(255, 0x3F, 1, -2, 4096, 3, -4, 5)
        g = pdproto.unpack(pdproto.pack(f))
        self.assertEqual(g, f)
        self.assertTrue(g.sensor_err)
        self.assertEqual(g.decision, "FIRE")


# ===========================================================================
# Akış ayrıştırıcı
# ===========================================================================


class TestParser(unittest.TestCase):
    def parse(self, data: bytes, chunk: int | None = None):
        p = pdproto.FrameParser()
        out = []
        if chunk is None:
            out = p.feed(data)
        else:
            for i in range(0, len(data), chunk):
                out += p.feed(data[i:i + chunk])
        p.finish()
        return p, out

    @unittest.skipUnless((BUILD / "frames_test.bin").is_file(), "once ctest calistirin")
    def test_c_generated_file(self):
        """Yol haritası 4.1: C testinin yazdığı .bin doğru çözülmeli."""
        p, out = self.parse((BUILD / "frames_test.bin").read_bytes())
        s = p.stats
        self.assertEqual((s.frames, s.lost, s.checksum_errors, s.skipped_bytes), (300, 0, 0, 0))
        self.assertEqual(s.buttons, 6)  # 0, 50, ..., 250
        for i, (gap, f) in enumerate(out):
            self.assertEqual(gap, 0)
            self.assertEqual(f, Frame(i & 0xFF, pdproto.FLAG_BUTTON if i % 50 == 0 else 0,
                                      i, -i, 4096, i * 10, -i * 10, 0))

    def test_byte_by_byte_same_as_whole(self):
        data = stream(frames(600, flags_every=37))
        _, whole = self.parse(data)
        _, bytewise = self.parse(data, chunk=1)
        _, odd = self.parse(data, chunk=7)
        self.assertEqual(whole, bytewise)
        self.assertEqual(whole, odd)

    def test_seq_wraps_without_loss(self):
        p, _ = self.parse(stream(frames(1000, start_seq=200)))
        self.assertEqual((p.stats.frames, p.stats.lost), (1000, 0))

    def test_deleted_frames_counted_as_lost(self):
        """Yol haritası 4.2: ortadan çerçeve silinince kayıp sayısı doğru çıkmalı."""
        fs = frames(300)
        data = stream(fs[:100] + fs[103:200] + fs[201:])
        p, out = self.parse(data)
        self.assertEqual((p.stats.frames, p.stats.lost), (296, 4))
        gaps = [(g, f.seq) for g, f in out if g]
        self.assertEqual(gaps, [(3, 103), (1, 201)])

    def test_corrupted_byte_is_checksum_error(self):
        """Yol haritası 4.1: bilerek bozulan byte checksum hatası vermeli."""
        data = bytearray(stream(frames(50)))
        data[10 * 16 + 5] ^= 0x40
        p, _ = self.parse(bytes(data))
        self.assertEqual(p.stats.checksum_errors, 1)
        self.assertEqual(p.stats.frames, 49)
        self.assertEqual(p.stats.lost, 1)

    def test_boot_line_before_frames(self):
        data = b"BOOT,0.1.0,POWERON,0x70\n" + stream(frames(10))
        p, _ = self.parse(data)
        self.assertEqual(p.text_lines, ["BOOT,0.1.0,POWERON,0x70"])
        self.assertEqual(p.stats.frames, 10)
        self.assertEqual(p.stats.skipped_bytes, 24)

    def test_sync_byte_inside_data(self):
        # Değerlerin içinde bol 0xA5: ax = 0xA5A5 (-23131), seq = 0xA5
        fs = [Frame(0xA5 + i & 0xFF, 0, -23131, 0xA5, -23131, 0xA5, 0, 0) for i in range(20)]
        p, out = self.parse(stream(fs))
        self.assertEqual(p.stats.frames, 20)
        self.assertEqual([f for _, f in out], fs)

    def test_resync_after_garbage(self):
        rnd = random.Random(5)
        junk = bytes(rnd.randrange(256) for _ in range(37))
        data = stream(frames(20)) + junk + stream(frames(20, start_seq=20))
        p, _ = self.parse(data)
        self.assertEqual(p.stats.frames, 40)
        self.assertEqual(p.stats.lost, 0)

    def test_truncated_last_frame(self):
        data = stream(frames(10))[:-5]
        p, _ = self.parse(data)
        self.assertEqual(p.stats.frames, 9)
        self.assertEqual(p.stats.skipped_bytes, 11)


# ===========================================================================
# Metin satırları (frame_codec.c'deki örneklerle aynı)
# ===========================================================================


class TestLines(unittest.TestCase):
    VALID = [
        ("BOOT,0.1.0,POWERON,0x70\n", "BOOT", {"imu_id": 0x70}),
        ("BOOT,0.1.0,TASK_WDT,NONE", "BOOT", {"imu_id": "NONE"}),
        ("EVT,FIRE,2310,48215,54\n", "EVT", {"gesture": "FIRE", "peak_mg": 2310, "t_ms": 48215}),
        ("EVT,WEB,620,51340,12\r\n", "EVT", {"margin_pct": 12}),
        ("EVT,ICE,1,4294967295,0", "EVT", {"t_ms": 4294967295}),
        ("CFG,MED", "CFG", {"level": "MED"}),
        ("CAL,OK,-34,12,7", "CAL", {"bx": -34}),
        ("CAL,FAIL,-32768,32767,0", "CAL", {"by": 32767}),
        ("ERR,WHOAMI", "ERR", {"fault": "WHOAMI"}),
        ("STAT,612,0,0", "STAT", {"loop_max_us": 612}),
        # AIM: test_frame_codec.c / test_line_aim_* ile aynı satırlar
        ("AIM,0,0\n", "AIM", {"yaw": 0, "pitch": 0}),
        ("AIM,-125,40\n", "AIM", {"yaw": -125, "pitch": 40}),
        ("AIM,300,-50\n", "AIM", {"yaw": 300, "pitch": -50}),
        ("AIM,-1800,-900\n", "AIM", {"yaw": -1800, "pitch": -900}),
        ("AIM,1799,900\n", "AIM", {"yaw": 1799, "pitch": 900}),
        ("AIM,-1800,900\n", "AIM", {"yaw": -1800, "pitch": 900}),
        ("AIM,-0,0", "AIM", {"yaw": 0}),  # -0, var olan _INT ile tutarlı olarak kabul
        # AIMMODE (Sürüm 4: PC -> kart komut ve kart -> PC onay)
        ("AIMMODE,FREE\n", "AIMMODE", {"mode": "FREE"}),
        ("AIMMODE,HOLD\n", "AIMMODE", {"mode": "HOLD"}),
        ("AIMMODE,FREE\r\n", "AIMMODE", {"mode": "FREE"}),
        ("AIMMODE,HOLD", "AIMMODE", {"mode": "HOLD"}),
    ]
    INVALID = [
        "EVT,FIRE,2310,48215",          # alan eksik
        "EVT,NONE,1,2,3",               # geçersiz hareket
        "EVT,FIRE,2310,-5,54",          # negatif zaman
        "evt,FIRE,1,2,3",               # küçük harf
        "CFG,MEDIUM",
        "CFG, MED",                     # boşluk
        "BOOT,0.1.0,POWERON,0x7",       # tek hane
        "ERR,TIMEOUT",
        "STAT,1,2",
        "XYZ,1",
        "",
        "EVT,ICE,1,4294967296,0",       # 32 bit sınırı
        "BOOT," + "9" * 60 + ",SW,NONE",  # 64 byte'tan uzun
        # AIM
        "AIM,0",                        # alan eksik
        "AIM,0,0,0",                    # fazla alan
        "AIM,,0",                       # boş alan
        "AIM,1.5,0",                    # ondalık
        "AIM,0,-2.0",                   # ondalık
        "AIM, 0,0",                     # boşluk
        "AIM,0,0 ",                     # sonda boşluk
        "AIM,+5,0",                     # + işareti
        "aim,0,0",                      # küçük harf
        "AIM,1800,0",                   # yaw üst sınırın bir üstü
        "AIM,-1801,0",                  # yaw alt sınırın bir altı
        "AIM,0,901",                    # pitch üst sınırın bir üstü
        "AIM,0,-901",                   # pitch alt sınırın bir altı
        "AIM,32767,0",                  # int16 ucu, aralık dışı
        # AIMMODE (Sürüm 4)
        "AIMMODE",
        "AIMMODE,",
        "AIMMODE,free",                 # küçük harf
        "aimmode,FREE",                 # küçük harf
        "AIMMODE,AUTO",                 # bilinmeyen mod
        "AIMMODE,FREE,1",               # fazla alan
        "AIMMODE, FREE",                # boşluk
        "AIMMODE,HOLD ",                # sonda boşluk
    ]

    def test_valid_lines(self):
        for text, kind, sub in self.VALID:
            with self.subTest(text=text):
                ln = pdproto.parse_line(text)
                self.assertEqual(ln.type, kind)
                for k, v in sub.items():
                    self.assertEqual(ln.fields[k], v)

    def test_invalid_lines(self):
        for text in self.INVALID:
            with self.subTest(text=text):
                with self.assertRaises(ValueError):
                    pdproto.parse_line(text)

    def test_aim_fields_are_int(self):
        ln = pdproto.parse_line("AIM,-125,40\n")
        self.assertIs(type(ln.fields["yaw"]), int)
        self.assertIs(type(ln.fields["pitch"]), int)
        self.assertEqual(ln.raw, "AIM,-125,40")

    def test_line_type_knows_aim(self):
        self.assertTrue(pdproto._LINE_TYPE.match("AIM,0,0"))
        # LOG modunda AIM gönderilmez ama akışta görülürse metin satırı olarak toplanır
        p = pdproto.FrameParser()
        p.feed(b"AIM,-125,40\n" + stream(frames(3)))
        p.finish()
        self.assertEqual(p.text_lines, ["AIM,-125,40"])
        self.assertEqual(p.stats.frames, 3)

    def test_aim_limits_match_app_config(self):
        """pdproto'daki AIM aralıkları app_config.h'teki PD_AIM_* sabitleriyle aynı."""
        cfg = (ROOT / "firmware/components/core/include/app_config.h").read_text(encoding="utf-8")

        def define(name: str) -> int:
            m = re.search(rf"^#define {name} \(?(-?\d+)\)?", cfg, re.MULTILINE)
            self.assertIsNotNone(m, name)
            return int(m.group(1))

        self.assertEqual(define("PD_AIM_YAW_MIN_DDEG"), pdproto.AIM_YAW_MIN)
        self.assertEqual(define("PD_AIM_YAW_MAX_DDEG"), pdproto.AIM_YAW_MAX)
        self.assertEqual(define("PD_AIM_PITCH_MIN_DDEG"), pdproto.AIM_PITCH_MIN)
        self.assertEqual(define("PD_AIM_PITCH_MAX_DDEG"), pdproto.AIM_PITCH_MAX)


# ===========================================================================
# decode.py
# ===========================================================================


class TestDecode(unittest.TestCase):
    def run_decode(self, data: bytes, fill: bool = True):
        out = io.StringIO()
        r = decode.decode(data, out, fill_gaps=fill)
        rows = out.getvalue().splitlines()
        return r, rows

    def test_header_and_rows(self):
        r, rows = self.run_decode(stream(frames(5)))
        self.assertEqual(rows[0], "seq,flags,ax,ay,az,gx,gy,gz")
        self.assertEqual(rows[1], "0,0,0,0,4096,0,0,0")
        self.assertEqual(rows[5], "4,0,4,-4,4096,40,-40,0")
        self.assertEqual(r.rows, 5)
        self.assertTrue(r.ok)

    def test_gaps_filled_so_row_equals_time(self):
        fs = frames(20)
        r, rows = self.run_decode(stream(fs[:5] + fs[8:]))
        self.assertEqual(r.rows, 20)  # 17 çerçeve + 3 boş satır
        self.assertEqual(rows[6:9], ["5,,,,,,,", "6,,,,,,,", "7,,,,,,,"])
        self.assertEqual(rows[9].split(",")[0], "8")
        self.assertFalse(r.ok)  # 3/20 = %15 kayıp > %0.1

    def test_no_fill(self):
        fs = frames(20)
        r, _ = self.run_decode(stream(fs[:5] + fs[8:]), fill=False)
        self.assertEqual(r.rows, 17)

    def test_lost_pct_limit(self):
        fs = frames(2000)
        r, _ = self.run_decode(stream(fs[:1000] + fs[1001:]))  # 1/2000 = %0.05
        self.assertTrue(r.ok)
        r, _ = self.run_decode(stream(fs[:1000] + fs[1003:]))  # 3/2000 = %0.15
        self.assertFalse(r.ok)

    def test_report_mentions_numbers(self):
        r, _ = self.run_decode(b"BOOT,0.1.0,SW,0x70\n" + stream(frames(10)))
        text = decode.report("x.bin", r)
        self.assertIn("cerceve          : 10", text)
        self.assertIn("sensor hatasi    : 0", text)
        self.assertIn("BOOT,0.1.0,SW,0x70", text)
        self.assertIn("TAMAM", text)


    def test_sensor_errors_counted_not_lost(self):
        # Sürüm 3: bit 5'li çerçeve atlanmaz; sayılır, kayıp ve checksum hatası sayılmaz
        fs = frames(10)
        for i in (2, 3, 7):
            f = fs[i]
            fs[i] = Frame(f.seq, f.flags | pdproto.FLAG_SENSOR_ERR,
                          f.ax, f.ay, f.az, f.gx, f.gy, f.gz)
        r, rows = self.run_decode(stream(fs))
        self.assertEqual(r.stats.sensor_errors, 3)
        self.assertEqual(r.stats.frames, 10)
        self.assertEqual(r.stats.lost, 0)
        self.assertEqual(r.stats.checksum_errors, 0)
        self.assertEqual(r.rows, 10)
        self.assertEqual(rows[3].split(",")[1], str(pdproto.FLAG_SENSOR_ERR))
        text = decode.report("x.bin", r)
        self.assertIn("sensor hatasi    : 3", text)
        self.assertIn("TAMAM", text)  # bilgi amaçlı; sonucu etkilemez

    def test_sensor_errors_byte_by_byte(self):
        fs = [Frame(i, pdproto.FLAG_SENSOR_ERR if i % 2 else 0, 0, 0, 0, 0, 0, 0)
              for i in range(6)]
        p = pdproto.FrameParser()
        for byte in stream(fs):
            p.feed(bytes([byte]))
        p.finish()
        self.assertEqual(p.stats.sensor_errors, 3)
        self.assertEqual(p.stats.frames, 6)


# ===========================================================================
# event_check.py
# ===========================================================================


class TestEventCheck(unittest.TestCase):
    def test_counts_and_bad_lines(self):
        lines = [
            "BOOT,0.1.0,POWERON,0x70\n",
            "CFG,MED\n",
            "EVT,FIRE,2310,1000,54\n",
            "EVT,FIRE,2400,2000,60\n",
            "EVT,WEB,600,3000,10\n",
            "EVT,ICE,BOZUK\n",
            "\n",
        ]
        r = event_check.check_lines(lines)
        self.assertEqual(r.by_type["EVT"], 3)
        self.assertEqual(r.by_gesture["FIRE"], 2)
        self.assertEqual(len(r.bad), 1)
        self.assertEqual(r.bad[0][0], 6)  # satır numarası
        _, ok = event_check.report(r, {})
        self.assertFalse(ok)

    def test_expectations(self):
        lines = ["EVT,FIRE,2310,1000,54", "EVT,FIRE,2310,2000,54", "CFG,LOW"]
        r = event_check.check_lines(lines)
        self.assertTrue(event_check.report(r, {"FIRE": 2, "CFG": 1})[1])
        self.assertFalse(event_check.report(r, {"FIRE": 3})[1])

    def test_time_backwards_detected_but_reset_allowed(self):
        r = event_check.check_lines(["EVT,WEB,1,5000,0", "EVT,WEB,1,4000,0"])
        self.assertEqual(r.time_backwards, 1)
        r = event_check.check_lines(["EVT,WEB,1,5000,0", "BOOT,0.1.0,TASK_WDT,0x70",
                                     "EVT,WEB,1,100,0"])
        self.assertEqual(r.time_backwards, 0)

    # ---------------- AIM ----------------

    def test_aim_counted_and_min_max(self):
        lines = [
            "BOOT,0.1.0,POWERON,0x70\n",
            "AIM,0,0\n",
            "AIM,-125,40\n",
            "AIM,300,-50\n",
            "EVT,FIRE,2310,1000,54\n",
            "AIM,-1800,900\n",
        ]
        r = event_check.check_lines(lines)
        self.assertEqual(r.by_type["AIM"], 4)
        self.assertEqual((r.yaw_min, r.yaw_max), (-1800, 300))
        self.assertEqual((r.pitch_min, r.pitch_max), (-50, 900))
        self.assertEqual(r.evt_without_aim, 0)
        text, ok = event_check.report(r, {})
        self.assertTrue(ok)
        self.assertIn("aim yaw       : min=-1800, max=300", text)
        self.assertIn("aim pitch     : min=-50, max=900", text)
        self.assertNotIn("UYARI", text)
        self.assertNotIn("aim hizi", text)  # dosya modunda hız yok
        self.assertTrue(text.isascii())

    def test_no_aim_no_min_max_line(self):
        r = event_check.check_lines(["CFG,MED"])
        self.assertIsNone(r.yaw_min)
        text, ok = event_check.report(r, {})
        self.assertTrue(ok)
        self.assertNotIn("aim yaw", text)

    def test_bad_aim_line_is_bad_and_not_counted(self):
        r = event_check.check_lines(["AIM,0,0", "AIM,1800,0", "AIM,1.5,0"])
        self.assertEqual(r.by_type["AIM"], 1)
        self.assertEqual([b[0] for b in r.bad], [2, 3])
        self.assertEqual((r.yaw_min, r.yaw_max), (0, 0))
        self.assertFalse(event_check.report(r, {})[1])

    def test_evt_without_aim_warns_but_exit_code_unchanged(self):
        r = event_check.check_lines(["EVT,WEB,620,1000,12", "AIM,0,0", "EVT,ICE,1400,2000,0"])
        self.assertEqual(r.evt_without_aim, 1)  # yalnızca ilk EVT
        text, ok = event_check.report(r, {})
        self.assertIn("UYARI: 1 EVT satirindan once AIM yok", text)
        self.assertTrue(ok)
        self.assertTrue(text.isascii())

    def test_boot_resets_aim(self):
        r = event_check.check_lines([
            "AIM,0,0",
            "EVT,FIRE,2310,1000,54",            # önünde AIM var
            "BOOT,0.1.0,TASK_WDT,0x70",
            "EVT,FIRE,2310,100,54",             # BOOT'tan sonra AIM yok -> uyarı
            "AIM,10,10",
            "EVT,WEB,620,200,12",               # önünde AIM var
        ])
        self.assertEqual(r.evt_without_aim, 1)

    def test_cal_resets_aim(self):
        """CAL,OK ve CAL,FAIL ikisi de RUN'a dönüş: önceki AIM geçersiz (protocol.md, D5)."""
        r = event_check.check_lines([
            "AIM,0,0",
            "EVT,FIRE,2310,1000,54",            # önünde AIM var
            "CAL,OK,-34,12,7",
            "EVT,FIRE,2310,2000,54",            # CAL'dan sonra AIM yok -> uyarı
            "AIM,10,10",
            "EVT,WEB,620,3000,12",              # önünde AIM var
            "CAL,FAIL,-32768,32767,0",
            "EVT,ICE,1400,4000,0",              # CAL,FAIL'den sonra AIM yok -> uyarı
        ])
        self.assertEqual(r.evt_without_aim, 2)
        text, ok = event_check.report(r, {})
        self.assertIn("UYARI: 2 EVT satirindan once AIM yok (BOOT/CAL'dan beri)", text)
        self.assertTrue(ok)  # yalnızca uyarı, çıkış kodu değişmez

    def test_expect_aim(self):
        r = event_check.check_lines(["AIM,0,0", "AIM,1799,900", "AIM,-1800,-900"])
        self.assertTrue(event_check.report(r, {"AIM": 3})[1])
        self.assertFalse(event_check.report(r, {"AIM": 2})[1])
        self.assertEqual(event_check.parse_expect(["aim=3"]), {"AIM": 3})

    # ----- AIM hızı: (n - 1) / (son AIM anı - ilk AIM anı) -----

    @staticmethod
    def timed(lines_and_times):
        r = event_check.CheckResult(live=True)
        for i, (text, now) in enumerate(lines_and_times, 1):
            r.add(i, text, now)
        return r

    def test_aim_rate_first_to_last(self):
        # Port 0. s'de açıldı, kart 10. s'de RUN'a girdi: bekleme hızı düşürmemeli
        items = [("BOOT,0.1.0,POWERON,0x70", 0.0)]
        items += [("AIM,0,0", 10.0 + k * 0.02) for k in range(101)]  # 101 AIM, 2.0 s
        items += [("CFG,MED", 30.0)]
        r = self.timed(items)
        self.assertEqual(r.aim_timed, 101)
        self.assertAlmostEqual(r.aim_span_s(), 2.0)
        self.assertAlmostEqual(r.aim_rate_hz(), 50.0)
        text, ok = event_check.report(r, {})
        self.assertIn("aim hizi      : 50.0 Hz (101 satir, ilk-son AIM arasi 2.00 s)", text)
        self.assertTrue(ok)
        self.assertTrue(text.isascii())

    def test_aim_rate_edge_cases_print_dash(self):
        cases = {
            "AIM yok": [("CFG,MED", 1.0), ("CFG,LOW", 5.0)],
            "tek AIM": [("AIM,0,0", 1.0), ("CFG,LOW", 5.0)],
            "sure 0": [("AIM,0,0", 3.0), ("AIM,1,1", 3.0)],
        }
        for name, items in cases.items():
            with self.subTest(name):
                r = self.timed(items)
                self.assertIsNone(r.aim_rate_hz())
                text, ok = event_check.report(r, {})
                self.assertIn("aim hizi      : -", text)
                self.assertNotIn(" Hz", text)
                self.assertTrue(ok)

    def test_aim_rate_needs_time(self):
        # Dosya modu: alınma anı yok -> hız yok, rapor satırı yok
        r = event_check.check_lines(["AIM,0,0"] * 100)
        self.assertEqual(r.aim_timed, 0)
        self.assertIsNone(r.aim_rate_hz())
        self.assertNotIn("aim hizi", event_check.report(r, {})[0])

    # ----- canlı mod: main(["--port", ...]), read_serial ve saat taklit edilir -----

    def run_live(self, items, argv_extra=()):
        """items: [(satır, alınma anı s), ...]. Dönüş: (çıkış kodu, rapor, read_serial çağrısı)"""
        times = iter([t for _, t in items])
        fake_time = SimpleNamespace(monotonic=lambda: next(times))
        calls = []

        def fake_read_serial(port, baud, seconds, echo):
            calls.append((port, baud, seconds, echo))
            for text, _ in items:
                yield text + "\n"

        out = io.StringIO()
        with mock.patch.object(event_check, "read_serial", fake_read_serial), \
                mock.patch.object(event_check, "time", fake_time), redirect_stdout(out):
            rc = event_check.main(["--port", "COM5", "--quiet", *argv_extra])
        return rc, out.getvalue(), calls

    def test_live_main_reports_rate(self):
        items = [("BOOT,0.1.0,POWERON,0x70", 0.0)]
        items += [("AIM,-125,40", 4.0 + k * 0.02) for k in range(51)]  # 51 AIM, 1.0 s
        items += [("EVT,FIRE,2310,48215,54", 5.5)]
        rc, text, calls = self.run_live(items, ["--seconds", "10", "--expect", "AIM=51"])
        self.assertEqual(calls, [("COM5", 115200, 10.0, False)])
        self.assertEqual(rc, 0)
        self.assertIn("aim hizi      : 50.0 Hz (51 satir, ilk-son AIM arasi 1.00 s)", text)
        self.assertIn("beklenen AIM: 51, gelen: 51  [tamam]", text)
        self.assertNotIn("UYARI", text)

    def test_live_main_without_aim_prints_dash(self):
        rc, text, _ = self.run_live([("BOOT,0.1.0,POWERON,0x70", 0.0),
                                     ("EVT,WEB,620,1000,12", 1.0)])
        self.assertEqual(rc, 0)  # uyarılar çıkış kodunu değiştirmez
        self.assertIn("aim hizi      : -", text)
        self.assertIn("UYARI: 1 EVT satirindan once AIM yok", text)

    def test_live_main_single_aim_and_bad_line(self):
        rc, text, _ = self.run_live([("AIM,0,0", 1.0), ("AIM,1800,0", 1.02)])
        self.assertEqual(rc, 1)  # bozuk satır: var olan çıkış kodu mantığı
        self.assertIn("aim hizi      : -", text)  # tek geçerli AIM

    def test_file_mode_main_with_aim(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "kayit.txt"
            f.write_text("BOOT,0.1.0,POWERON,0x70\nAIM,-125,40\nEVT,FIRE,2310,1000,54\n",
                         encoding="ascii")
            with redirect_stdout(io.StringIO()):
                self.assertEqual(event_check.main([str(f), "--expect", "AIM=1"]), 0)
                self.assertEqual(event_check.main([str(f), "--expect", "AIM=2"]), 1)

    # ----- AIMMODE onayı, sabit AIM serisi ve --send (Sürüm 4) -----

    def test_aimmode_ack_and_expect(self):
        lines = [
            "BOOT,0.1.0,POWERON,0x70\n",
            "AIM,0,0\n",
            "AIMMODE,FREE\n",
            "AIM,10,5\n",
            "AIMMODE,HOLD\n",
        ]
        r = event_check.check_lines(lines)
        self.assertEqual(r.by_type["AIMMODE"], 2)
        text, ok = event_check.report(r, {"AIMMODE": 2})
        self.assertTrue(ok)
        self.assertIn("aimmode onay  : 2", text)
        self.assertTrue(text.isascii())

    def test_aim_same_streak_file_and_live(self):
        # Dosya modu: 4 ardışık aynı AIM -> nominal 3 * 0.02 = 0.06 s
        lines = [
            "AIM,0,0\n",
            "AIM,10,20\n",
            "AIM,10,20\n",
            "AIM,10,20\n",
            "AIM,10,20\n",
            "AIM,15,20\n",
            "AIM,15,20\n",
        ]
        r = event_check.check_lines(lines)
        self.assertEqual(r.aim_max_same, 4)
        self.assertAlmostEqual(r.aim_max_same_s(), 0.06)
        text, ok = event_check.report(r, {})
        self.assertTrue(ok)
        self.assertIn("aim sabit seri: 4 satir (0.06 s)", text)

        # BOOT / CAL seriyi böler
        r2 = event_check.check_lines(["AIM,0,0", "AIM,0,0", "CAL,OK,0,0,0", "AIM,0,0", "AIM,0,0"])
        self.assertEqual(r2.aim_max_same, 2)

        # Canlı mod: gerçek zaman aralığı ölçülür
        items = [
            ("AIM,5,5", 1.00),
            ("AIM,5,5", 1.02),
            ("AIM,5,5", 1.04),
            ("AIM,5,5", 1.06),
            ("AIM,5,5", 1.08),
            ("AIM,6,5", 1.10),
        ]
        r_live = self.timed(items)
        self.assertEqual(r_live.aim_max_same, 5)
        self.assertAlmostEqual(r_live.aim_max_same_s(), 0.08)
        text_live, _ = event_check.report(r_live, {})
        self.assertIn("aim sabit seri: 5 satir (0.08 s)", text_live)

    def test_read_serial_send_after_boot(self):
        written = []
        raw_lines = iter([
            b"ets Jul 29 2019 12:21:46\n",
            b"BOOT,0.1.0,POWERON,0x68\n",
            b"AIMMODE,FREE\n",
        ])

        class FakeSerial:
            def open(self): pass
            def close(self): pass
            def readline(self): return next(raw_lines, b"")
            def write(self, data): written.append(data)

        t = [0.0]

        def fake_monotonic():
            val = t[0]
            t[0] += 0.1
            return val

        fake_serial_mod = SimpleNamespace(Serial=FakeSerial)
        with mock.patch.dict(sys.modules, {"serial": fake_serial_mod}), \
                mock.patch.object(event_check, "time", SimpleNamespace(monotonic=fake_monotonic)):
            got = list(event_check.read_serial(
                "COM9", 115200, seconds=0.5, echo=False,
                send_lines=["AIMMODE,FREE", "AIMMODE,HOLD"]))
        self.assertEqual(written, [b"AIMMODE,FREE\n", b"AIMMODE,HOLD\n"])
        self.assertIn("AIMMODE,FREE\n", got)

    def test_read_serial_send_after_fallback_timeout(self):
        written = []
        raw_lines = iter([b"AIM,0,0\n", b"AIM,1,0\n", b"AIM,2,0\n", b"AIM,3,0\n"])

        class FakeSerial:
            def open(self): pass
            def close(self): pass
            def readline(self): return next(raw_lines, b"")
            def write(self, data): written.append(data)

        # t_open=0.0, sonra her çağrıda +0.5 s -> 1.5 s'de fallback tetiklenir (BOOT yok)
        times = iter([0.0, 0.2, 0.6, 0.8, 1.2, 1.6, 1.8, 2.5, 3.0])

        fake_serial_mod = SimpleNamespace(Serial=FakeSerial)
        with mock.patch.dict(sys.modules, {"serial": fake_serial_mod}), \
                mock.patch.object(event_check, "time", SimpleNamespace(monotonic=lambda: next(times, 9.0))):
            list(event_check.read_serial(
                "COM9", 115200, seconds=2.0, echo=False, send_lines=["AIMMODE,FREE"]))
        self.assertEqual(written, [b"AIMMODE,FREE\n"])

    def test_send_rejected_in_file_mode(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "k.txt"
            f.write_text("AIM,0,0\n", encoding="ascii")
            with self.assertRaises(SystemExit), mock.patch("sys.stderr", io.StringIO()):
                event_check.main([str(f), "--send", "AIMMODE,FREE"])


# ===========================================================================
# ESP32 ROM açılış metni: atlanır, bozuk sayılmaz (konumdan bağımsız)
# ===========================================================================

# docs/test_records/2026-12-08_uart_boot.txt, event_check çıktısındaki bir resetin ROM metni (aynen)
ROM_TEXT = [
    "ets Jul 29 2019 12:21:46\n",
    "\n",
    "rst:0x1 (POWERON_RESET),boot:0x13 (SPI_FAST_FLASH_BOOT)\n",
    "configsip: 0, SPIWP:0xee\n",
    "clk_drv:0x00,q_drv:0x00,d_drv:0x00,cs0_drv:0x00,hd_drv:0x00,wp_drv:0x00\n",
    "mode:DIO, clock div:2\n",
    "load:0x3fff0030,len:1396\n",
    "load:0x40078000,len:13720\n",
    "load:0x40080400,len:3008\n",
    "entry 0x40080574\n",
    "\n",
]
ROM_LINES = 9  # ROM_TEXT'teki boş olmayan satır sayısı
BOOT_LINE = "BOOT,0.1.0,POWERON,0x00\n"


class TestRomBoot(unittest.TestCase):
    def test_prefix_list_in_pdproto(self):
        self.assertEqual(pdproto.ROM_BOOT_PREFIXES,
                         ("ets ", "rst:", "configsip:", "clk_drv:", "mode:", "load:", "entry"))

    def test_is_rom_boot_line_true_for_each_prefix(self):
        for line in [l for l in ROM_TEXT if l.strip()]:
            with self.subTest(line=line):
                self.assertTrue(pdproto.is_rom_boot_line(line))
        for p in pdproto.ROM_BOOT_PREFIXES:
            with self.subTest(prefix=p):
                self.assertTrue(pdproto.is_rom_boot_line(p + "x"))
                self.assertTrue(pdproto.is_rom_boot_line(p + "x\r\n"))

    def test_is_rom_boot_line_false(self):
        for line in [
            "", "\n", "\r\n",
            "BOOT,0.1.0,POWERON,0x00", "EVT,FIRE,2310,1000,54", "AIM,0,0", "EVT,xx", "CFG,MED\n",
            "cop satir", "xyz", "I (123) boot: ESP-IDF", "--- 0x40080400: x at y",
            "ets", "etsJul 29", " ets Jul 29 2019", "load", "rst 0x1", "Entry 0x40080574",
            "mode DIO", "Windows PowerShell 5.1",
        ]:
            with self.subTest(line=line):
                self.assertFalse(pdproto.is_rom_boot_line(line))

    def test_parse_line_unchanged_for_rom_text(self):
        # Var olan davranış: parse_line ROM satırını yine reddeder; atlama kararı araca aittir
        for line in [l for l in ROM_TEXT if l.strip()]:
            with self.subTest(line=line), self.assertRaises(ValueError):
                pdproto.parse_line(line)

    def test_real_rom_text_then_boot(self):
        r = event_check.check_lines(ROM_TEXT + [BOOT_LINE])
        self.assertEqual(r.bad, [])
        self.assertEqual(r.skipped, ROM_LINES)
        self.assertEqual(r.by_type["BOOT"], 1)
        text, ok = event_check.report(r, {"BOOT": 1})
        self.assertTrue(ok)
        self.assertIn("bozuk satir   : 0", text)
        self.assertIn(f"atlanan satir : {ROM_LINES}", text)
        self.assertTrue(text.isascii())

    def test_boot_rom_boot_mid_session_reset(self):
        # Oturum ortasında EN reseti: BOOT - ROM metni - BOOT (test kaydındaki 3 resetlik akış)
        lines = (ROM_TEXT + [BOOT_LINE, "AIM,0,0\n", "EVT,FIRE,2310,1000,54\n"]
                 + ROM_TEXT + [BOOT_LINE] + ROM_TEXT + [BOOT_LINE])
        r = event_check.check_lines(lines)
        self.assertEqual(r.bad, [])
        self.assertEqual(r.skipped, 3 * ROM_LINES)  # test kaydı: 27 satır
        self.assertEqual(r.by_type["BOOT"], 3)
        self.assertTrue(event_check.report(r, {"BOOT": 3})[1])

    def test_garbage_is_bad_before_and_after_boot(self):
        lines = ["cop satir\n", BOOT_LINE, *ROM_TEXT, "I (123) boot: ESP-IDF\n", BOOT_LINE,
                 "xyz\n"]
        r = event_check.check_lines(lines)
        self.assertEqual([b[0] for b in r.bad], [1, 14, 16])
        self.assertEqual(r.skipped, ROM_LINES)
        text, ok = event_check.report(r, {})
        self.assertFalse(ok)
        self.assertIn("bozuk satir   : 3", text)

    def test_protocol_prefixed_bad_line_stays_bad(self):
        r = event_check.check_lines([BOOT_LINE, "EVT,xx\n", *ROM_TEXT, "BOOT,ets \n"])
        self.assertEqual([b[0] for b in r.bad], [2, 3 + len(ROM_TEXT)])
        self.assertEqual(r.skipped, ROM_LINES)
        self.assertFalse(event_check.report(r, {})[1])

    def test_no_rom_reports_zero_skipped(self):
        r = event_check.check_lines(["CFG,MED"])
        self.assertEqual(r.skipped, 0)
        self.assertIn("atlanan satir : 0", event_check.report(r, {})[0])

    def test_live_main_rom_text_exit_ok(self):
        items = [(l.rstrip("\n"), 0.0) for l in ROM_TEXT + [BOOT_LINE] + ROM_TEXT + [BOOT_LINE]]
        rc, text, _ = TestEventCheck.run_live(self, items, ["--expect", "BOOT=2"])
        self.assertEqual(rc, 0)
        self.assertIn("bozuk satir   : 0", text)
        self.assertIn(f"atlanan satir : {2 * ROM_LINES}", text)
        self.assertIn("SONUC         : TAMAM", text)


# ===========================================================================
# Yol haritası Adım 4 bitti kriteri: C .bin -> decode.py -> CSV -> replay
# ===========================================================================


@unittest.skipUnless(exe("gen_signals") and exe("replay"), "once cmake --build build_host")
class TestChain(unittest.TestCase):
    def test_bin_decode_replay_equals_direct_csv(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            subprocess.run([str(exe("gen_signals")), str(d / "demo.csv"), str(d / "demo.bin")],
                           check=True, capture_output=True)

            # .bin -> CSV (Python)
            rc = decode.main([str(d / "demo.bin"), "-o", str(d / "from_bin.csv")])
            self.assertEqual(rc, 0)

            # C'nin doğrudan yazdığı CSV ile Python'un çözdüğü CSV satır satır aynı
            self.assertEqual((d / "demo.csv").read_text().splitlines(),
                             (d / "from_bin.csv").read_text().splitlines())

            # İkisi de replay'den aynı sonucu verir: WEB, ICE, FIRE
            outs = []
            for name in ("demo.csv", "from_bin.csv"):
                p = subprocess.run([str(exe("replay")), str(d / name)], check=True,
                                   capture_output=True, text=True)
                outs.append(p.stdout.splitlines())
            self.assertEqual(outs[0], outs[1])
            gestures = [ln.split(",")[1] for ln in outs[0][1:]]
            self.assertEqual(gestures, ["WEB", "ICE", "FIRE"])


if __name__ == "__main__":
    unittest.main()
