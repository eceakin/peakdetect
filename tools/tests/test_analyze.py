"""
analyze.py uçtan uca testleri (gerçek kart kaydı gerekmez; yapay CSV ve .bin ile).

Çalıştırma (depo kökünden):
    python -m unittest discover tools/tests -v
"""

from __future__ import annotations

import csv
import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1]
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))

import analyze  # noqa: E402
import pdproto  # noqa: E402
from pdproto import Frame  # noqa: E402

HZ = 200
G_LSB = 4096


def _make_rest_rows(n: int, gx_bias: int = 0, gy_bias: int = 0, gz_bias: int = 0) -> list[list[int]]:
    """[flags, ax, ay, az, gx, gy, gz] listesi (seq yazarken eklenir)."""
    return [[0, 0, 0, G_LSB, gx_bias, gy_bias, gz_bias] for _ in range(n)]


def _add_pulse(
    rows: list[list[int]],
    start: int,
    *,
    ax: int = 0,
    ay: int = 0,
    az_delta: int = 0,
    gx: int = 0,
    gy: int = 0,
    gz: int = 0,
    dur: int = 12,
    marker_before: int | None = 20,
) -> None:
    if marker_before is not None and start - marker_before >= 0:
        for k in range(3):  # 15 ms buton basışı (birden çok tick tek deneme sayılmalı)
            rows[start - marker_before + k][0] |= pdproto.FLAG_BUTTON
    for i in range(dur):
        idx = start + i
        if idx < len(rows):
            rows[idx][1] += ax
            rows[idx][2] += ay
            rows[idx][3] += az_delta
            rows[idx][4] += gx
            rows[idx][5] += gy
            rows[idx][6] += gz


def _write_csv(path: Path, rows: list[list[int]]) -> None:
    with open(path, "w", newline="", encoding="ascii") as fp:
        w = csv.writer(fp, lineterminator="\n")
        w.writerow(pdproto.CSV_HEADER)
        for i, r in enumerate(rows):
            w.writerow([i & 0xFF] + r)


def _write_bin(path: Path, rows: list[list[int]], prefix: bytes = b"") -> None:
    chunks = [prefix] if prefix else []
    for i, r in enumerate(rows):
        f = Frame(i & 0xFF, r[0], r[1], r[2], r[3], r[4], r[5], r[6])
        chunks.append(pdproto.pack(f))
    path.write_bytes(b"".join(chunks))


def _make_gesture_rows(kind: str, n_trials: int = 3, *, missed_extra: int = 0, sat_count: int = 0) -> list[list[int]]:
    # 1.5 s yerçekimi oturma + her deneme için 2 s
    total = int(HZ * (1.5 + 2.0 * (n_trials + missed_extra) + 0.5))
    rows = _make_rest_rows(total)
    for k in range(n_trials):
        t0 = int(HZ * (1.5 + 2.0 * k))
        if kind == "WEB":
            _add_pulse(rows, t0, ax=800, gy=29500)  # |wy| ~ 4500 (450 dps), peak_mg ~ 200
        elif kind == "ICE":
            _add_pulse(rows, t0, ax=800, az_delta=9000)  # az_pos ~ 2197 mg, ax_abs ~ 195 mg
        elif kind == "FIRE":
            _add_pulse(rows, t0, ax=10000, az_delta=800)  # ax_pos ~ 2441 mg, az_abs ~ 195 mg
    for m in range(missed_extra):
        t0 = int(HZ * (1.5 + 2.0 * (n_trials + m)))
        rows[t0 - 20][0] |= pdproto.FLAG_BUTTON  # işaret var ama hareket yok -> kaçan deneme
    for s in range(sat_count):
        rows[10 + s][0] |= pdproto.FLAG_SATURATED
    return rows


def _make_normal_rows(dur_s: float = 6.0, *, mild_bump: bool = True, huge_ice_spike: bool = False) -> list[list[int]]:
    rows = _make_rest_rows(int(HZ * dur_s))
    if mild_bump:
        # ~950 mg kısa darbe: trigger_mg (800) üstü pencere açar ama hiçbir kuralı geçmez (REJECT)
        _add_pulse(rows, int(HZ * 2.0), ax=3900, az_delta=100, marker_before=None)
    if huge_ice_spike:
        # ICE ile çakışan devasa Z darbesi (~3000 mg)
        _add_pulse(rows, int(HZ * 4.0), ax=400, az_delta=12500, marker_before=None)
    return rows


class TestAnalyze(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        try:
            cls.replay_exe = analyze.find_replay_exe()
        except FileNotFoundError:
            cls.replay_exe = None

    def _need_replay(self) -> Path:
        if self.replay_exe is None:
            self.skipTest("build_host/replay bulunamadı (önce ctest/cmake build çalıştırın)")
        return self.replay_exe

    def _run_cli(self, argv: list[str]) -> tuple[int, str, str]:
        out_buf = io.StringIO()
        err_buf = io.StringIO()
        with redirect_stdout(out_buf), redirect_stderr(err_buf):
            rc = analyze.main(argv)
        return rc, out_buf.getvalue(), err_buf.getvalue()

    def test_dagilim_esik_dogrula_end_to_end(self) -> None:
        replay_exe = self._need_replay()
        with tempfile.TemporaryDirectory() as tmp:
            tmp_p = Path(tmp)
            data_dir = tmp_p / "data"
            cache_dir = tmp_p / "cache"
            out_dir = tmp_p / "out"
            data_dir.mkdir()

            # Oturum 01 (ayar): web, webrot30, ice, fire, normal
            _write_csv(data_dir / "ece_web_01.csv", _make_gesture_rows("WEB", 3, missed_extra=1, sat_count=2))
            _write_csv(data_dir / "ece_webrot30_01.csv", _make_gesture_rows("WEB", 2))
            _write_csv(data_dir / "ece_ice_01.csv", _make_gesture_rows("ICE", 3))
            _write_csv(data_dir / "ece_fire_01.csv", _make_gesture_rows("FIRE", 3))
            _write_csv(data_dir / "ece_normal_01.csv", _make_normal_rows(6.0, mild_bump=True))

            # Oturum 02 (holdout): web, ice, fire, normal
            _write_csv(data_dir / "ece_web_02.csv", _make_gesture_rows("WEB", 3))
            _write_csv(data_dir / "ece_ice_02.csv", _make_gesture_rows("ICE", 3))
            _write_csv(data_dir / "ece_fire_02.csv", _make_gesture_rows("FIRE", 3))
            _write_csv(data_dir / "ece_normal_02.csv", _make_normal_rows(6.0, mild_bump=True))

            # Kurala uymayan dosyalar (atlanıp listelenmeli)
            (data_dir / "notlar.txt").write_text("merhaba", encoding="utf-8")
            (data_dir / "ece_zipla_01.csv").write_text("ax,ay,az,gx,gy,gz\n", encoding="utf-8")

            common = [
                str(data_dir),
                "--replay",
                str(replay_exe),
                "--cache-dir",
                str(cache_dir),
                "--out-dir",
                str(out_dir),
            ]

            # 1) dagilim: 6 grafik üretiyor, kaçan deneme ve atlanan dosya görünüyor
            rc, out, err = self._run_cli(["dagilim", *common])
            self.assertEqual(rc, 0, msg=err)
            for feat, _, _ in analyze.FEATURES:
                png = out_dir / f"{feat}.png"
                self.assertTrue(png.is_file(), msg=f"grafik eksik: {png}")
                self.assertGreater(png.stat().st_size, 1000)
            self.assertIn("notlar.txt", out)
            self.assertIn("ece_zipla_01.csv", out)
            self.assertIn("kaçan deneme: 1", out)
            self.assertIn("Doymuş örnek oranı", out)

            # 2) esik: öneri üretiyor ve #define satırlarını yazıyor
            rc, out, err = self._run_cli(["esik", *common, "--pay", "10"])
            self.assertEqual(rc, 0, msg=err)
            self.assertIn("#define PD_TH_WEB_W_MIN", out)
            self.assertIn("#define PD_TH_ICE_A_MIN", out)
            self.assertIn("#define PD_TH_FIRE_A_MIN", out)
            self.assertNotIn("ÇAKIŞMA", out)
            esik_md = (out_dir / "esik_onerisi.md").read_text(encoding="utf-8")
            self.assertIn("#define PD_TH_TRIGGER_MG", esik_md)
            self.assertIn("eski:", esik_md)

            # 3) dogrula: holdout'ta 3/3 (%100) ve 0 yanlış tetik -> GEÇTİ
            rc, out, err = self._run_cli(["dogrula", *common])
            self.assertEqual(rc, 0, msg=err)
            self.assertIn("WEB   : 3/3 (%100.0)", out)
            self.assertIn("ICE   : 3/3 (%100.0)", out)
            self.assertIn("FIRE  : 3/3 (%100.0)", out)
            self.assertIn("GEÇTİ", out)
            dog_md = (out_dir / "dogrulama.md").read_text(encoding="utf-8")
            self.assertIn("Karışıklık Tablosu", dog_md)
            self.assertIn("GEÇTİ", dog_md)

            # 4) dogrula --th ile eşiği boz -> FIRE 0/3 ve KALDI
            rc, out, err = self._run_cli(["dogrula", *common, "--th", "fire_a_min=9000"])
            self.assertEqual(rc, 0, msg=err)
            self.assertIn("FIRE  : 0/3 (%0.0)", out)
            self.assertIn("KALDI", out)

    def test_esik_catches_overlap_and_ignores_holdout(self) -> None:
        replay_exe = self._need_replay()
        with tempfile.TemporaryDirectory() as tmp:
            tmp_p = Path(tmp)
            data_dir = tmp_p / "data"
            cache_dir = tmp_p / "cache"
            out_dir = tmp_p / "out"
            data_dir.mkdir()

            # Oturum 01 (ayar) temiz
            _write_csv(data_dir / "ece_web_01.csv", _make_gesture_rows("WEB", 2))
            _write_csv(data_dir / "ece_ice_01.csv", _make_gesture_rows("ICE", 2))
            _write_csv(data_dir / "ece_fire_01.csv", _make_gesture_rows("FIRE", 2))
            _write_csv(data_dir / "ece_normal_01.csv", _make_normal_rows(6.0, mild_bump=True))

            # Oturum 02 (holdout) içinde ICE ile çakışan dev normal darbesi var -> esik bunu GÖRMEMELİ
            _write_csv(data_dir / "ece_normal_02.csv", _make_normal_rows(6.0, mild_bump=False, huge_ice_spike=True))

            common = [
                str(data_dir),
                "--replay",
                str(replay_exe),
                "--cache-dir",
                str(cache_dir),
                "--out-dir",
                str(out_dir),
            ]
            rc, out, err = self._run_cli(["esik", *common])
            self.assertEqual(rc, 0, msg=err)
            self.assertNotIn("ÇAKIŞMA", out)

            # Şimdi aynı çakışmayı oturum 01'e (ayar) koy -> esik ÇAKIŞMA yakalamalı
            _write_csv(data_dir / "ece_normal_01.csv", _make_normal_rows(6.0, mild_bump=False, huge_ice_spike=True))
            rc, out, err = self._run_cli(["esik", *common])
            self.assertEqual(rc, 0, msg=err)
            self.assertIn("ÇAKIŞMA – kural değişmeli", out)
            esik_md = (out_dir / "esik_onerisi.md").read_text(encoding="utf-8")
            self.assertIn("PD_TH_ICE_A_MIN: ÇAKIŞMA – kural değişmeli", esik_md)

    def test_bin_decode_cache_and_cal_bias(self) -> None:
        replay_exe = self._need_replay()
        with tempfile.TemporaryDirectory() as tmp:
            tmp_p = Path(tmp)
            data_dir = tmp_p / "data"
            cache_dir = tmp_p / "cache"
            out_dir = tmp_p / "out"
            data_dir.mkdir()

            # -10000 LSB sabit gyro bias ekleyip CAL satırına yazalım.
            # Darbe +29500 -> ham değer +19500 (~2977 < 3500): bias çıkarılmazsa WEB geçmez;
            # CAL'den -10000 okunup çıkarılınca 29500 (~4503 >= 3500) ile WEB geçer.
            bias_y = -10000
            rows = _make_rest_rows(HZ * 5, gy_bias=bias_y)
            _add_pulse(rows, int(HZ * 2.0), ax=800, gy=29500)
            prefix = f"BOOT,0.1.0,POWERON,0x68\nCAL,OK,0,{bias_y},0\n".encode("ascii")
            _write_bin(data_dir / "ece_web_02.bin", rows, prefix=prefix)

            rc, out, err = self._run_cli(
                [
                    "dogrula",
                    str(data_dir),
                    "--replay",
                    str(replay_exe),
                    "--cache-dir",
                    str(cache_dir),
                    "--out-dir",
                    str(out_dir),
                ]
            )
            self.assertEqual(rc, 0, msg=err)
            self.assertTrue((cache_dir / "ece_web_02.csv").is_file())
            self.assertTrue((cache_dir / "ece_web_02.meta.json").is_file())
            self.assertIn("WEB   : 1/1 (%100.0)", out)
            self.assertIn("GEÇTİ", out)

    def test_missing_replay_returns_error(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            rc, _, err = self._run_cli(["dagilim", tmp, "--replay", str(Path(tmp) / "yok_replay.exe")])
            self.assertEqual(rc, 2)
            self.assertIn("replay", err)

    def test_missing_data_dir_returns_error(self) -> None:
        replay_exe = self._need_replay()
        with tempfile.TemporaryDirectory() as tmp:
            yok = Path(tmp) / "olmayan_klasor"
            for subcmd in ("dagilim", "esik", "dogrula"):
                with self.subTest(subcmd=subcmd):
                    rc, _, err = self._run_cli([subcmd, str(yok), "--replay", str(replay_exe)])
                    self.assertEqual(rc, 2)
                    self.assertIn("veri klasörü bulunamadı", err)

    def test_dogrula_fp_rate_confusion_and_ignores_tune(self) -> None:
        replay_exe = self._need_replay()
        with tempfile.TemporaryDirectory() as tmp:
            tmp_p = Path(tmp)
            data_dir = tmp_p / "data"
            cache_dir = tmp_p / "cache"
            out_dir = tmp_p / "out"
            data_dir.mkdir()

            # Ayar (01) oturumunda dev yanlış tetik var -> dogrula bunu GÖRMEMELİ
            _write_csv(data_dir / "ece_normal_01.csv", _make_normal_rows(6.0, mild_bump=False, huge_ice_spike=True))
            # Holdout (02): 1 doğru ICE, 1 FIRE gibi görünen ICE (yanlış sınıf), 1 kaçan ICE + 6 s normalde 1 yanlış tetik
            ice_rows = _make_rest_rows(int(HZ * 8.0))
            _add_pulse(ice_rows, int(HZ * 1.5), ax=800, az_delta=9000)   # doğru -> ICE
            _add_pulse(ice_rows, int(HZ * 3.5), ax=10000, az_delta=800)  # yanlış sınıf -> FIRE
            ice_rows[int(HZ * 5.5) - 20][0] |= pdproto.FLAG_BUTTON       # kaçan -> NONE
            _write_csv(data_dir / "ece_ice_02.csv", ice_rows)
            _write_csv(data_dir / "ece_normal_02.csv", _make_normal_rows(6.0, mild_bump=False, huge_ice_spike=True))

            rc, out, err = self._run_cli(
                [
                    "dogrula",
                    str(data_dir),
                    "--replay",
                    str(replay_exe),
                    "--cache-dir",
                    str(cache_dir),
                    "--out-dir",
                    str(out_dir),
                ]
            )
            self.assertEqual(rc, 0, msg=err)
            # 6.0 s'de 1 yanlış tetik => 1 * 120 / 6 = 20.00 / 2 dk (01'deki tetik eklenmemiş olmalı)
            self.assertIn("NORMAL: 1 yanlış tetik / 6.0 s (20.00 / 2 dk)", out)
            self.assertIn("ICE   : 1/3 (%33.3)", out)
            self.assertIn("KALDI", out)
            dog_md = (out_dir / "dogrulama.md").read_text(encoding="utf-8")
            self.assertIn("| ICE | 0 | 1 | 1 | 1 |", dog_md)

            # Şimdi holdout normal'ı temiz yap -> ayar (01) hala kirli ama dogrula GEÇTİ/0 FP görmeli
            _write_csv(data_dir / "ece_ice_02.csv", _make_gesture_rows("ICE", 2))
            _write_csv(data_dir / "ece_normal_02.csv", _make_normal_rows(6.0, mild_bump=True))
            rc, out, err = self._run_cli(
                [
                    "dogrula",
                    str(data_dir),
                    "--replay",
                    str(replay_exe),
                    "--cache-dir",
                    str(cache_dir),
                    "--out-dir",
                    str(out_dir),
                ]
            )
            self.assertEqual(rc, 0, msg=err)
            self.assertIn("NORMAL: 0 yanlış tetik / 6.0 s (0.00 / 2 dk)", out)
            self.assertIn("GEÇTİ", out)

    def test_collect_picks_largest_peak_in_trial_window(self) -> None:
        replay_exe = self._need_replay()
        with tempfile.TemporaryDirectory() as tmp:
            tmp_p = Path(tmp)
            data_dir = tmp_p / "data"
            cache_dir = tmp_p / "cache"
            data_dir.mkdir()

            # Tek buton işaretinden sonraki 1 s içinde iki pencere:
            # 1) küçük darbe (~1000 mg, REJECT -> 50 ms sonra REARM->IDLE)
            # 2) büyük FIRE darbesi (~2441 mg) -> en büyük tepeli olan seçilmeli
            rows = _make_rest_rows(int(HZ * 4.0))
            t_mark = int(HZ * 1.5)
            rows[t_mark][0] |= pdproto.FLAG_BUTTON
            _add_pulse(rows, t_mark + 10, ax=4100, az_delta=0, marker_before=None)     # ~1000 mg
            _add_pulse(rows, t_mark + 100, ax=10000, az_delta=400, marker_before=None) # ~2441 mg
            _write_csv(data_dir / "ece_fire_01.csv", rows)

            recs, _ = analyze.discover_recordings(data_dir, {"02"})
            prep = analyze.prepare_recordings(recs, cache_dir, None)
            df, total, missed = analyze.collect_window_samples(prep, replay_exe, "MED")
            self.assertEqual(total["FIRE"], 1)
            self.assertEqual(missed["FIRE"], 0)
            self.assertEqual(len(df), 1)
            self.assertGreater(float(df.iloc[0]["peak_mg"]), 2000.0)

    def test_dominance_overlap_and_invalid_pay(self) -> None:
        import pandas as pd

        # ICE örneğinde az_pos < ax_abs (oran = 8.0 < 10.0) -> dominance_x10 10'a çekilip OK dememeli, ÇAKIŞMA vermeli
        df = pd.DataFrame(
            [
                {"cls": "ICE", "peak_mg": 2000, "ax_pos": 200, "ax_abs": 1000, "az_pos": 800, "az_abs": 800, "wy_abs": 100},
            ]
        )
        props = {p.name: p for p in analyze.compute_threshold_proposals(df, analyze.DEFAULT_THRESHOLDS, pay_pct=10.0)}
        dom = props["dominance_x10"]
        self.assertIsNone(dom.proposed)
        self.assertIn("ÇAKIŞMA", dom.status)

        # Geçersiz --pay (negatif veya >= 100) ValueError vermeli
        with self.assertRaises(ValueError):
            analyze.suggest_between(100.0, 500.0, -5.0)
        with self.assertRaises(ValueError):
            analyze.suggest_between(100.0, 500.0, 100.0)


if __name__ == "__main__":
    unittest.main()
