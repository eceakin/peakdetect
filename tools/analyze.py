"""
analyze.py - PeakDetect Adım 8 veri analizi, eşik önerisi ve doğrulama aracı

Kullanım (depo kökünden):
    python tools/analyze.py dagilim data/
    python tools/analyze.py esik data/ [--pay 10]
    python tools/analyze.py dogrula data/ [--th web_w_min=3600,fire_a_min=1600]

Dosya adı kuralı:
    <kisi>_<hareket>_<oturum>.bin  (aynı adda .bin yoksa .csv de kabul edilir)
    hareket: web, ice, fire, normal, webrot0, webrot30, webrot60 (webrot* -> WEB)
    Kurala uymayan dosyalar atlanır ve listelenir.

Kenara ayırma (ezber tuzağına karşı):
    --holdout 02 (varsayılan) -> oturumu 02 olan dosyalar `esik` alt komutunda
    KULLANILMAZ, yalnızca `dogrula` alt komutunda kullanılır.
"""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

TOOLS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TOOLS_DIR.parent
sys.path.insert(0, str(TOOLS_DIR))

import decode  # noqa: E402
import pdproto  # noqa: E402

# Dosya adı kuralı: <kisi>_<hareket>_<oturum>.(bin|csv)
VALID_MOTIONS = {
    "web": "WEB",
    "webrot0": "WEB",
    "webrot30": "WEB",
    "webrot60": "WEB",
    "ice": "ICE",
    "fire": "FIRE",
    "normal": "NORMAL",
}
FILENAME_RE = re.compile(r"^([A-Za-z0-9-]+)_([A-Za-z0-9]+)_([A-Za-z0-9-]+)$")

GESTURE_CLASSES = ["WEB", "ICE", "FIRE"]
ALL_CLASSES = ["WEB", "ICE", "FIRE", "NORMAL"]

# replay --all çıktısındaki özellik sütunları ve grafik meta verisi
FEATURES: list[tuple[str, str, list[tuple[str, str]]]] = [
    ("peak_mg", "Tepe doğrusal ivme |a_lin| (mg)", [("trigger_mg", "trigger_mg"), ("web_a_max", "web_a_max")]),
    ("ax_pos", "Tepe +a_lin,x (mg)", [("fire_a_min", "fire_a_min")]),
    ("ax_abs", "Tepe |a_lin,x| (mg)", []),
    ("az_pos", "Tepe +a_lin,z (mg)", [("ice_a_min", "ice_a_min")]),
    ("az_abs", "Tepe |a_lin,z| (mg)", []),
    ("wy_abs", "Tepe |w_y| (0.1 °/s)", [("trigger_w", "trigger_w"), ("web_w_min", "web_w_min")]),
]

# app_config.h eşik adları <-> thresholds_t alan adları
TH_DEFINE_MAP: list[tuple[str, str, str]] = [
    ("trigger_mg", "PD_TH_TRIGGER_MG", "mg"),
    ("trigger_w", "PD_TH_TRIGGER_W", "0.1 dps"),
    ("web_w_min", "PD_TH_WEB_W_MIN", "0.1 dps"),
    ("web_a_max", "PD_TH_WEB_A_MAX", "mg"),
    ("ice_a_min", "PD_TH_ICE_A_MIN", "mg"),
    ("fire_a_min", "PD_TH_FIRE_A_MIN", "mg"),
    ("dominance_x10", "PD_TH_DOMINANCE_X10", "x10"),
]

DEFAULT_THRESHOLDS: dict[str, int] = {
    "trigger_mg": 800,
    "trigger_w": 2500,
    "web_w_min": 3500,
    "web_a_max": 1500,
    "ice_a_min": 1200,
    "fire_a_min": 1500,
    "dominance_x10": 15,
}

TRIAL_WINDOW_MS = 1000
TARGET_ACC_PCT = 90.0
TARGET_FP_PER_2MIN = 1.0


@dataclass(frozen=True)
class Recording:
    path: Path
    person: str
    raw_motion: str
    cls: str  # WEB, ICE, FIRE, NORMAL
    session: str
    is_holdout: bool

    @property
    def is_bin(self) -> bool:
        return self.path.suffix.lower() == ".bin"


@dataclass
class PreparedRecording:
    rec: Recording
    csv_path: Path
    bias: tuple[int, int, int]
    trials: list[tuple[int, int]]  # (start_ms, end_ms) her buton basışı için
    total_rows: int
    valid_samples: int
    saturated_samples: int


@dataclass
class ThresholdProposal:
    name: str
    define_name: str
    unit: str
    old_val: int
    lo: float | None
    hi: float | None
    proposed: int | None
    status: str  # "OK", "ÇAKIŞMA – kural değişmeli", "VERİ YOK", ...
    note: str = ""


# ---------------------------------------------------------------------------
# Yardımcılar: app_config.h, replay yolu, dosya tarama, önbellekli decode
# ---------------------------------------------------------------------------


def load_current_thresholds(app_config_path: Path | None = None) -> dict[str, int]:
    """app_config.h içindeki PD_TH_* sabitlerini okur; bulunamazsa varsayılana düşer."""
    th = dict(DEFAULT_THRESHOLDS)
    cfg = app_config_path or (REPO_ROOT / "firmware" / "components" / "core" / "include" / "app_config.h")
    if not cfg.is_file():
        return th
    text = cfg.read_text(encoding="utf-8", errors="replace")
    for field_name, define_name, _ in TH_DEFINE_MAP:
        m = re.search(rf"^\s*#define\s+{define_name}\s+(\d+)\b", text, re.MULTILINE)
        if m:
            th[field_name] = int(m.group(1))
    return th


def find_replay_exe(explicit: Path | None = None) -> Path:
    """build_host/replay(.exe) yolunu bulur; yoksa açıklayıcı hata fırlatır."""
    if explicit is not None:
        if explicit.is_file():
            return explicit
        raise FileNotFoundError(f"replay programı bulunamadı: {explicit}")
    build_dir = Path(os.environ.get("PD_BUILD_HOST", REPO_ROOT / "build_host"))
    for cand in (build_dir / "replay.exe", build_dir / "replay"):
        if cand.is_file():
            return cand
    raise FileNotFoundError(
        f"replay programı bulunamadı ({build_dir}/replay[.exe]).\n"
        'Önce host testlerini derleyin:\n'
        '  cmake -S host_tests -B build_host -G "MinGW Makefiles" -DCMAKE_C_COMPILER=gcc\n'
        '  cmake --build build_host'
    )


def parse_holdout_set(spec: str) -> set[str]:
    return {s.strip() for s in spec.split(",") if s.strip()}


def parse_bias_arg(spec: str | None) -> tuple[int, int, int] | None:
    if spec is None:
        return None
    parts = [p.strip() for p in spec.split(",")]
    if len(parts) != 3:
        raise ValueError(f"geçersiz --bias biçimi (bx,by,bz bekleniyor): {spec!r}")
    return (int(parts[0]), int(parts[1]), int(parts[2]))


def discover_recordings(data_dir: Path, holdout_sessions: set[str]) -> tuple[list[Recording], list[Path]]:
    """
    data_dir altındaki dosyaları tarar.
    Aynı gövdede .bin varsa .csv yerine .bin kullanılır.
    Kurala uymayan dosyalar skipped listesinde döner.
    """
    if not data_dir.is_dir():
        raise FileNotFoundError(f"veri klasörü bulunamadı: {data_dir}")

    entries = sorted(p for p in data_dir.iterdir() if p.is_file())
    by_stem: dict[str, list[Path]] = {}
    skipped: list[Path] = []

    for p in entries:
        ext = p.suffix.lower()
        if ext not in (".bin", ".csv"):
            skipped.append(p)
            continue
        m = FILENAME_RE.match(p.stem)
        if not m:
            skipped.append(p)
            continue
        motion = m.group(2).lower()
        if motion not in VALID_MOTIONS:
            skipped.append(p)
            continue
        by_stem.setdefault(p.stem.lower(), []).append(p)

    recordings: list[Recording] = []
    for stem_key in sorted(by_stem):
        cands = by_stem[stem_key]
        # .bin varsa .bin tercih edilir; yoksa .csv
        bins = [c for c in cands if c.suffix.lower() == ".bin"]
        chosen = bins[0] if bins else cands[0]
        m = FILENAME_RE.match(chosen.stem)
        assert m is not None
        person, raw_motion, session = m.group(1), m.group(2).lower(), m.group(3)
        cls = VALID_MOTIONS[raw_motion]
        recordings.append(
            Recording(
                path=chosen,
                person=person,
                raw_motion=raw_motion,
                cls=cls,
                session=session,
                is_holdout=(session in holdout_sessions),
            )
        )
    return recordings, skipped


def _extract_cal_bias(text_lines: list[str]) -> tuple[int, int, int] | None:
    """text_lines içindeki son başarılı CAL satırından (bx, by, bz) okur."""
    bias: tuple[int, int, int] | None = None
    for raw in text_lines:
        try:
            ln = pdproto.parse_line(raw)
        except ValueError:
            continue
        if ln.type == "CAL" and ln.fields.get("result") == "OK":
            bias = (int(ln.fields["bx"]), int(ln.fields["by"]), int(ln.fields["bz"]))
    return bias


def ensure_csv_and_bias(
    rec: Recording,
    cache_dir: Path,
    cli_bias: tuple[int, int, int] | None,
) -> tuple[Path, tuple[int, int, int]]:
    """
    .bin dosyasını decode.py ile cache_dir/<stem>.csv'ye çevirir (güncelse önbellekten okur).
    .csv ise doğrudan kullanır. Bias önceliği: cli_bias > CAL satırı > (0, 0, 0).
    """
    file_bias: tuple[int, int, int] | None = None
    if rec.is_bin:
        cache_dir.mkdir(parents=True, exist_ok=True)
        csv_path = cache_dir / f"{rec.path.stem}.csv"
        meta_path = cache_dir / f"{rec.path.stem}.meta.json"
        src_stat = rec.path.stat()
        cache_hit = False
        if csv_path.is_file() and meta_path.is_file():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                if meta.get("mtime_ns") == src_stat.st_mtime_ns and meta.get("size") == src_stat.st_size:
                    b = meta.get("bias")
                    file_bias = (int(b[0]), int(b[1]), int(b[2])) if b is not None else None
                    cache_hit = True
            except (OSError, ValueError, TypeError, KeyError):
                cache_hit = False
        if not cache_hit:
            raw_bytes = rec.path.read_bytes()
            with open(csv_path, "w", newline="", encoding="ascii") as fp:
                res = decode.decode(raw_bytes, fp, fill_gaps=True)
            file_bias = _extract_cal_bias(res.text_lines)
            meta_obj = {
                "mtime_ns": src_stat.st_mtime_ns,
                "size": src_stat.st_size,
                "bias": list(file_bias) if file_bias is not None else None,
            }
            meta_path.write_text(json.dumps(meta_obj), encoding="utf-8")
    else:
        csv_path = rec.path

    final_bias = cli_bias if cli_bias is not None else (file_bias if file_bias is not None else (0, 0, 0))
    return csv_path, final_bias


def inspect_csv(csv_path: Path) -> tuple[list[tuple[int, int]], int, int, int]:
    """
    CSV dosyasından:
      - buton basış aralıkları [(start_ms, end_ms), ...] (flags bit 2)
      - toplam satır sayısı (zaman = satır * 5 ms)
      - geçerli örnek sayısı
      - doymuş örnek sayısı (flags bit 3)
    """
    df = pd.read_csv(csv_path, dtype=str, keep_default_na=False)
    total_rows = len(df)
    if total_rows == 0 or "flags" not in df.columns:
        return [], total_rows, total_rows, 0

    flags_num = pd.to_numeric(df["flags"], errors="coerce")
    valid_mask = flags_num.notna()
    valid_samples = int(valid_mask.sum())
    flags_arr = flags_num.fillna(0).astype(np.int64).to_numpy()

    sat_mask = valid_mask.to_numpy() & ((flags_arr & pdproto.FLAG_SATURATED) != 0)
    saturated_samples = int(sat_mask.sum())

    btn_mask = valid_mask.to_numpy() & ((flags_arr & pdproto.FLAG_BUTTON) != 0)
    trials: list[tuple[int, int]] = []
    in_press = False
    start_idx = 0
    for idx, pressed in enumerate(btn_mask):
        if pressed and not in_press:
            in_press = True
            start_idx = idx
        elif not pressed and in_press:
            in_press = False
            trials.append((start_idx * pdproto.TICK_MS, (idx - 1) * pdproto.TICK_MS))
    if in_press:
        trials.append((start_idx * pdproto.TICK_MS, (total_rows - 1) * pdproto.TICK_MS))

    return trials, total_rows, valid_samples, saturated_samples


def prepare_recordings(
    recs: list[Recording],
    cache_dir: Path,
    cli_bias: tuple[int, int, int] | None,
) -> list[PreparedRecording]:
    out: list[PreparedRecording] = []
    for rec in recs:
        csv_path, bias = ensure_csv_and_bias(rec, cache_dir, cli_bias)
        trials, total_rows, valid_samples, sat_samples = inspect_csv(csv_path)
        out.append(
            PreparedRecording(
                rec=rec,
                csv_path=csv_path,
                bias=bias,
                trials=trials,
                total_rows=total_rows,
                valid_samples=valid_samples,
                saturated_samples=sat_samples,
            )
        )
    return out


def run_replay(
    replay_exe: Path,
    csv_path: Path,
    *,
    all_windows: bool = False,
    sens: str = "MED",
    bias: tuple[int, int, int] = (0, 0, 0),
    th: str | None = None,
) -> pd.DataFrame:
    cmd = [str(replay_exe), str(csv_path), "--sens", sens]
    if all_windows:
        cmd.append("--all")
    if bias != (0, 0, 0):
        cmd.extend(["--bias", f"{bias[0]},{bias[1]},{bias[2]}"])
    if th:
        cmd.extend(["--th", th])

    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(
            f"replay hatası ({csv_path.name}, kod {proc.returncode}): {proc.stderr.strip()}"
        )
    if not proc.stdout.strip():
        return pd.DataFrame()
    return pd.read_csv(io.StringIO(proc.stdout))


# ---------------------------------------------------------------------------
# Deneme eşleştirme (--all çıktısından tepe değer seçimi)
# ---------------------------------------------------------------------------


def collect_window_samples(
    prepared: list[PreparedRecording],
    replay_exe: Path,
    sens: str,
) -> tuple[pd.DataFrame, dict[str, int], dict[str, int]]:
    """
    Her kaydı `replay --all` ile çalıştırır:
      - Hareket dosyaları: her buton işaretinden sonraki 1 s içinde açılan pencerelerden
        en büyük tepeli olanı o denemenin örneği (WEB için wy_abs, ICE/FIRE için peak_mg).
        İşarete pencere düşmezse kaçan deneme sayılır.
      - NORMAL dosyaları: açılan bütün pencereler negatif örnek.
    Dönüş: (örnekler DataFrame, toplam_deneme_sayısı, kaçan_deneme_sayısı)
    """
    rows: list[dict] = []
    total_trials = {c: 0 for c in GESTURE_CLASSES}
    missed_trials = {c: 0 for c in GESTURE_CLASSES}

    for pr in prepared:
        wdf = run_replay(replay_exe, pr.csv_path, all_windows=True, sens=sens, bias=pr.bias)
        cls = pr.rec.cls

        if cls == "NORMAL":
            if not wdf.empty:
                for _, r in wdf.iterrows():
                    d = r.to_dict()
                    d["cls"] = "NORMAL"
                    d["file"] = pr.rec.path.name
                    d["session"] = pr.rec.session
                    rows.append(d)
            continue

        total_trials[cls] += len(pr.trials)
        for i, (start_ms, end_ms) in enumerate(pr.trials):
            hi_ms = end_ms + TRIAL_WINDOW_MS
            if i + 1 < len(pr.trials):
                hi_ms = min(hi_ms, pr.trials[i + 1][0] - 1)
            if wdf.empty:
                missed_trials[cls] += 1
                continue
            cand = wdf[(wdf["t_ms"] >= start_ms) & (wdf["t_ms"] <= hi_ms)]
            if cand.empty:
                missed_trials[cls] += 1
                continue
            if cls == "WEB":
                best = cand.sort_values(["wy_abs", "peak_mg"], ascending=[False, False]).iloc[0]
            else:
                best = cand.sort_values(["peak_mg", "wy_abs"], ascending=[False, False]).iloc[0]
            d = best.to_dict()
            d["cls"] = cls
            d["file"] = pr.rec.path.name
            d["session"] = pr.rec.session
            rows.append(d)

    samples_df = pd.DataFrame(rows)
    return samples_df, total_trials, missed_trials


def compute_saturation_by_class(prepared: list[PreparedRecording]) -> dict[str, tuple[int, int]]:
    """Sınıf başına (doymuş_örnek, geçerli_örnek) toplamını döndürür."""
    sat = {c: 0 for c in ALL_CLASSES}
    tot = {c: 0 for c in ALL_CLASSES}
    for pr in prepared:
        sat[pr.rec.cls] += pr.saturated_samples
        tot[pr.rec.cls] += pr.valid_samples
    return {c: (sat[c], tot[c]) for c in ALL_CLASSES}


# ---------------------------------------------------------------------------
# Alt komut 1: dagilim
# ---------------------------------------------------------------------------


def plot_feature_distributions(
    samples_df: pd.DataFrame,
    thresholds: dict[str, int],
    out_dir: Path,
) -> list[Path]:
    """Her özellik için sınıf başına kutu + nokta dağılım grafiği üretir."""
    out_dir.mkdir(parents=True, exist_ok=True)
    saved: list[Path] = []
    rng = np.random.default_rng(2026)

    for col, ylabel, th_lines in FEATURES:
        fig, ax = plt.subplots(figsize=(7.5, 4.5))
        data_per_cls: list[np.ndarray] = []
        positions: list[int] = []
        labels: list[str] = []

        for idx, cls in enumerate(ALL_CLASSES, start=1):
            if not samples_df.empty and col in samples_df.columns:
                vals = samples_df.loc[samples_df["cls"] == cls, col].to_numpy(dtype=float)
            else:
                vals = np.array([], dtype=float)
            labels.append(f"{cls}\n(n={len(vals)})")
            if len(vals) > 0:
                data_per_cls.append(vals)
                positions.append(idx)

        if data_per_cls:
            ax.boxplot(
                data_per_cls,
                positions=positions,
                widths=0.45,
                showfliers=False,
                patch_artist=True,
                boxprops=dict(facecolor="#dce8f5", edgecolor="#2b5b84"),
                medianprops=dict(color="#c0392b", linewidth=1.6),
            )
            for pos, vals in zip(positions, data_per_cls):
                jitter = rng.uniform(-0.14, 0.14, size=len(vals))
                ax.scatter(
                    np.full(len(vals), pos, dtype=float) + jitter,
                    vals,
                    s=22,
                    alpha=0.75,
                    color="#1f4e79",
                    zorder=3,
                )

        line_styles = ["--", ":"]
        line_colors = ["#d35400", "#8e44ad"]
        for i, (th_key, th_label) in enumerate(th_lines):
            val = thresholds[th_key]
            ax.axhline(
                val,
                linestyle=line_styles[i % len(line_styles)],
                color=line_colors[i % len(line_colors)],
                linewidth=1.5,
                label=f"{th_label} = {val}",
            )

        ax.set_xticks(range(1, len(ALL_CLASSES) + 1))
        ax.set_xticklabels(labels)
        ax.set_ylabel(ylabel)
        ax.set_title(f"PeakDetect – {col} dağılımı")
        ax.grid(axis="y", linestyle=":", alpha=0.5)
        if th_lines:
            ax.legend(loc="best")
        fig.tight_layout()

        out_path = out_dir / f"{col}.png"
        fig.savefig(out_path, dpi=140)
        plt.close(fig)
        saved.append(out_path)

    return saved


def cmd_dagilim(args: argparse.Namespace) -> int:
    replay_exe = find_replay_exe(args.replay)
    holdout_set = parse_holdout_set(args.holdout)
    cli_bias = parse_bias_arg(args.bias)
    thresholds = load_current_thresholds()

    recs, skipped = discover_recordings(args.data_dir, holdout_set)
    _print_skipped(skipped)
    if not recs:
        print("İşlenecek geçerli kayıt bulunamadı.", file=sys.stderr)
        return 1

    prepared = prepare_recordings(recs, args.cache_dir, cli_bias)
    samples_df, total_trials, missed_trials = collect_window_samples(prepared, replay_exe, args.sens)
    sat_stats = compute_saturation_by_class(prepared)
    plots = plot_feature_distributions(samples_df, thresholds, args.out_dir)

    n_tune = sum(1 for r in recs if not r.is_holdout)
    n_hold = sum(1 for r in recs if r.is_holdout)
    print(f"=== DAĞILIM ÖZETİ ({args.data_dir}) ===")
    print(f"Kayıtlar: {len(recs)} geçerli ({n_tune} ayar, {n_hold} holdout='{args.holdout}'), {len(skipped)} atlanan")
    for cls in GESTURE_CLASSES:
        tot = total_trials[cls]
        miss = missed_trials[cls]
        got = tot - miss
        print(f"  {cls:<6}: {got}/{tot} deneme yakalandı, kaçan deneme: {miss}")
    n_norm_win = int((samples_df["cls"] == "NORMAL").sum()) if not samples_df.empty else 0
    print(f"  NORMAL: {n_norm_win} negatif pencere")
    print("Doymuş örnek oranı (flags bit 3):")
    for cls in ALL_CLASSES:
        s_cnt, v_cnt = sat_stats[cls]
        pct = (100.0 * s_cnt / v_cnt) if v_cnt else 0.0
        print(f"  {cls:<6}: {s_cnt}/{v_cnt} (%{pct:.3f})")
    print(f"Grafikler ({len(plots)} dosya): {args.out_dir}")
    return 0


# ---------------------------------------------------------------------------
# Alt komut 2: esik
# ---------------------------------------------------------------------------


def suggest_between(lo: float, hi: float, pay_pct: float) -> tuple[int | None, str]:
    """
    [lo, hi] aralığına iki yandan pay_pct (%10 varsayılan) bırakarak eşik önerir.
    lo >= hi veya iki yandan pay bırakınca aralık kapanıyorsa çakışma bildirir.
    """
    if not (0.0 <= pay_pct < 100.0):
        raise ValueError(f"geçersiz --pay değeri (0 <= pay < 100 olmalı): {pay_pct}")
    if lo >= hi:
        return None, "ÇAKIŞMA – kural değişmeli"
    p = pay_pct / 100.0
    lo_safe = lo * (1.0 + p)
    hi_safe = hi * (1.0 - p)
    if lo_safe >= hi_safe:
        return None, f"ÇAKIŞMA – kural değişmeli (%{pay_pct:g} pay sığmıyor)"
    return int(round((lo_safe + hi_safe) / 2.0)), "OK"


def _col_vals(df: pd.DataFrame, classes: list[str], col: str) -> np.ndarray:
    if df.empty or col not in df.columns:
        return np.array([], dtype=float)
    return df.loc[df["cls"].isin(classes), col].to_numpy(dtype=float)


def compute_threshold_proposals(
    samples_df: pd.DataFrame,
    current_th: dict[str, int],
    pay_pct: float,
) -> list[ThresholdProposal]:
    proposals: list[ThresholdProposal] = []

    def add_lower_bound(name: str, define: str, unit: str, pos_classes: list[str], neg_classes: list[str], col: str):
        pos = _col_vals(samples_df, pos_classes, col)
        neg = _col_vals(samples_df, neg_classes, col)
        if len(pos) == 0:
            proposals.append(
                ThresholdProposal(name, define, unit, current_th[name], None, None, None, "VERİ YOK")
            )
            return
        hi = float(np.min(pos))
        lo = float(np.max(neg)) if len(neg) > 0 else 0.0
        val, status = suggest_between(lo, hi, pay_pct)
        note = "" if len(neg) > 0 else "negatif pencere yok (alt=0)"
        proposals.append(ThresholdProposal(name, define, unit, current_th[name], lo, hi, val, status, note))

    # 1. trigger_mg: ICE/FIRE en düşük peak_mg vs NORMAL en yüksek peak_mg
    add_lower_bound("trigger_mg", "PD_TH_TRIGGER_MG", "mg", ["ICE", "FIRE"], ["NORMAL"], "peak_mg")

    # 2. trigger_w: WEB en düşük wy_abs vs NORMAL en yüksek wy_abs
    add_lower_bound("trigger_w", "PD_TH_TRIGGER_W", "0.1 dps", ["WEB"], ["NORMAL"], "wy_abs")

    # 3. web_w_min: WEB en düşük wy_abs vs NORMAL/ICE/FIRE en yüksek wy_abs
    add_lower_bound("web_w_min", "PD_TH_WEB_W_MIN", "0.1 dps", ["WEB"], ["NORMAL", "ICE", "FIRE"], "wy_abs")

    # 4. web_a_max (ÜST SINIR): WEB en yüksek peak_mg < web_a_max < ICE/FIRE en düşük peak_mg
    web_peak = _col_vals(samples_df, ["WEB"], "peak_mg")
    lin_peak = _col_vals(samples_df, ["ICE", "FIRE"], "peak_mg")
    if len(web_peak) == 0 or len(lin_peak) == 0:
        proposals.append(
            ThresholdProposal("web_a_max", "PD_TH_WEB_A_MAX", "mg", current_th["web_a_max"], None, None, None, "VERİ YOK")
        )
    else:
        lo = float(np.max(web_peak))
        hi = float(np.min(lin_peak))
        val, status = suggest_between(lo, hi, pay_pct)
        proposals.append(
            ThresholdProposal("web_a_max", "PD_TH_WEB_A_MAX", "mg", current_th["web_a_max"], lo, hi, val, status)
        )

    # 5. ice_a_min: ICE en düşük az_pos vs NORMAL/WEB/FIRE en yüksek az_pos
    add_lower_bound("ice_a_min", "PD_TH_ICE_A_MIN", "mg", ["ICE"], ["NORMAL", "WEB", "FIRE"], "az_pos")

    # 6. fire_a_min: FIRE en düşük ax_pos vs NORMAL/WEB/ICE en yüksek ax_pos
    add_lower_bound("fire_a_min", "PD_TH_FIRE_A_MIN", "mg", ["FIRE"], ["NORMAL", "WEB", "ICE"], "ax_pos")

    # 7. dominance_x10: ICE (az_pos/ax_abs) ve FIRE (ax_pos/az_abs) baskınlık oranları x10
    pos_ratios: list[float] = []
    cross_ratios: list[float] = []
    has_ice_or_fire = False
    if not samples_df.empty:
        ice_df = samples_df[samples_df["cls"] == "ICE"]
        fire_df = samples_df[samples_df["cls"] == "FIRE"]
        has_ice_or_fire = (len(ice_df) > 0) or (len(fire_df) > 0)
        for _, r in ice_df.iterrows():
            if r["ax_abs"] > 0:
                pos_ratios.append(10.0 * float(r["az_pos"]) / float(r["ax_abs"]))
            if r["az_abs"] > 0:
                cross_ratios.append(10.0 * float(r["ax_pos"]) / float(r["az_abs"]))
        for _, r in fire_df.iterrows():
            if r["az_abs"] > 0:
                pos_ratios.append(10.0 * float(r["ax_pos"]) / float(r["az_abs"]))
            if r["ax_abs"] > 0:
                cross_ratios.append(10.0 * float(r["az_pos"]) / float(r["ax_abs"]))

    if not has_ice_or_fire:
        proposals.append(
            ThresholdProposal(
                "dominance_x10", "PD_TH_DOMINANCE_X10", "x10", current_th["dominance_x10"], None, None, None, "VERİ YOK"
            )
        )
    elif not pos_ratios:
        proposals.append(
            ThresholdProposal(
                "dominance_x10",
                "PD_TH_DOMINANCE_X10",
                "x10",
                current_th["dominance_x10"],
                max(cross_ratios) if cross_ratios else 0.0,
                None,
                current_th["dominance_x10"],
                "OK",
                "çapraz eksen 0, eski değer korundu",
            )
        )
    else:
        hi = min(pos_ratios)
        lo = max(cross_ratios) if cross_ratios else 0.0
        val, status = suggest_between(lo, hi, pay_pct)
        if val is not None and val < 10:
            hi_safe = hi * (1.0 - pay_pct / 100.0)
            if hi <= 10.0 or 10.0 >= hi_safe:
                val = None
                status = f"ÇAKIŞMA – kural değişmeli (1.0x için %{pay_pct:g} pay sığmıyor)"
            else:
                val = 10  # oran en az 1.0x
        proposals.append(
            ThresholdProposal("dominance_x10", "PD_TH_DOMINANCE_X10", "x10", current_th["dominance_x10"], lo, hi, val, status)
        )

    return proposals


def format_define_lines(proposals: list[ThresholdProposal]) -> list[str]:
    lines: list[str] = []
    for p in proposals:
        if p.proposed is not None:
            lines.append(f"#define {p.define_name} {p.proposed} /* {p.unit}, eski: {p.old_val} */")
        else:
            lines.append(f"/* {p.define_name}: {p.status} (eski: {p.old_val}) */")
    return lines


def write_esik_markdown(
    out_path: Path,
    tune_recs: list[Recording],
    holdout_spec: str,
    pay_pct: float,
    proposals: list[ThresholdProposal],
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    defines = format_define_lines(proposals)
    th_pairs = [f"{p.name}={p.proposed}" for p in proposals if p.proposed is not None]
    th_arg = ",".join(th_pairs)

    md: list[str] = [
        "# PeakDetect – Eşik Önerisi",
        "",
        f"- Ayar kayıt sayısı: {len(tune_recs)} (kenara ayrılan oturum: `{holdout_spec}` — burada KULLANILMADI)",
        f"- Pay oranı: %{pay_pct:g} (iki yandan)",
        "",
        "| Eşik | Birim | Eski | Karışan maks (lo) | Hedef min (hi) | Öneri | Durum |",
        "|---|---|---:|---:|---:|---:|---|",
    ]
    for p in proposals:
        lo_s = f"{p.lo:.1f}" if p.lo is not None else "—"
        hi_s = f"{p.hi:.1f}" if p.hi is not None else "—"
        pr_s = str(p.proposed) if p.proposed is not None else "—"
        st = f"{p.status} ({p.note})" if p.note else p.status
        md.append(f"| `{p.name}` | {p.unit} | {p.old_val} | {lo_s} | {hi_s} | {pr_s} | {st} |")

    md.extend(
        [
            "",
            "## `app_config.h` için önerilen sabitler",
            "",
            "```c",
            *defines,
            "```",
        ]
    )
    if th_arg:
        md.extend(
            [
                "",
                "## Doğrulama komutu",
                "",
                "```powershell",
                f"python tools/analyze.py dogrula data/ --th {th_arg}",
                "```",
            ]
        )
    out_path.write_text("\n".join(md) + "\n", encoding="utf-8")


def cmd_esik(args: argparse.Namespace) -> int:
    replay_exe = find_replay_exe(args.replay)
    holdout_set = parse_holdout_set(args.holdout)
    cli_bias = parse_bias_arg(args.bias)
    current_th = load_current_thresholds()

    recs, skipped = discover_recordings(args.data_dir, holdout_set)
    _print_skipped(skipped)

    tune_recs = [r for r in recs if not r.is_holdout]
    hold_recs = [r for r in recs if r.is_holdout]
    if not tune_recs:
        print(f"Ayar için kayıt yok (tüm kayıtlar holdout='{args.holdout}' içinde).", file=sys.stderr)
        return 1

    prepared = prepare_recordings(tune_recs, args.cache_dir, cli_bias)
    samples_df, total_trials, missed_trials = collect_window_samples(prepared, replay_exe, args.sens)
    proposals = compute_threshold_proposals(samples_df, current_th, args.pay)

    out_md = args.out_dir / "esik_onerisi.md"
    write_esik_markdown(out_md, tune_recs, args.holdout, args.pay, proposals)

    print(f"=== EŞİK ÖNERİSİ (ayar: {len(tune_recs)} dosya, hariç tutulan holdout: {len(hold_recs)}, pay: %{args.pay:g}) ===")
    for line in format_define_lines(proposals):
        print(line)
    conflicts = [p.name for p in proposals if "ÇAKIŞMA" in p.status]
    if conflicts:
        print(f"UYARI: Çakışma saptanan eşikler: {', '.join(conflicts)}")
    print(f"Rapor yazıldı: {out_md}")
    return 0


# ---------------------------------------------------------------------------
# Alt komut 3: dogrula
# ---------------------------------------------------------------------------


def cmd_dogrula(args: argparse.Namespace) -> int:
    replay_exe = find_replay_exe(args.replay)
    holdout_set = parse_holdout_set(args.holdout)
    cli_bias = parse_bias_arg(args.bias)
    th_arg = ",".join(args.th) if args.th else None

    recs, skipped = discover_recordings(args.data_dir, holdout_set)
    _print_skipped(skipped)

    hold_recs = [r for r in recs if r.is_holdout]
    if not hold_recs:
        print(f"Doğrulama için kenara ayrılan kayıt yok (holdout='{args.holdout}').", file=sys.stderr)
        return 1

    prepared = prepare_recordings(hold_recs, args.cache_dir, cli_bias)

    # Karışıklık tablosu: confusion[true_cls][pred_cls]
    pred_cols = ["WEB", "ICE", "FIRE", "NONE"]
    confusion: dict[str, dict[str, int]] = {c: {p: 0 for p in pred_cols} for c in GESTURE_CLASSES}
    trials_per_cls = {c: 0 for c in GESTURE_CLASSES}
    correct_per_cls = {c: 0 for c in GESTURE_CLASSES}

    normal_fp = 0
    normal_dur_s = 0.0

    for pr in prepared:
        edf = run_replay(replay_exe, pr.csv_path, all_windows=False, sens=args.sens, bias=pr.bias, th=th_arg)
        cls = pr.rec.cls

        if cls == "NORMAL":
            normal_dur_s += pr.total_rows * pdproto.TICK_MS / 1000.0
            normal_fp += len(edf)
            continue

        trials_per_cls[cls] += len(pr.trials)
        for i, (start_ms, end_ms) in enumerate(pr.trials):
            hi_ms = end_ms + TRIAL_WINDOW_MS
            if i + 1 < len(pr.trials):
                hi_ms = min(hi_ms, pr.trials[i + 1][0] - 1)
            if edf.empty:
                confusion[cls]["NONE"] += 1
                continue
            cand = edf[(edf["t_ms"] >= start_ms) & (edf["t_ms"] <= hi_ms)]
            if cand.empty:
                confusion[cls]["NONE"] += 1
                continue
            pred = str(cand.iloc[0]["gesture"]).strip()
            if pred not in confusion[cls]:
                pred = "NONE"
            confusion[cls][pred] += 1
            if pred == cls:
                correct_per_cls[cls] += 1

    # Hedef değerlendirmesi
    acc_by_cls: dict[str, float | None] = {}
    gestures_ok = True
    any_gesture = False
    for cls in GESTURE_CLASSES:
        tot = trials_per_cls[cls]
        if tot > 0:
            any_gesture = True
            acc = 100.0 * correct_per_cls[cls] / tot
            acc_by_cls[cls] = acc
            if acc < TARGET_ACC_PCT:
                gestures_ok = False
        else:
            acc_by_cls[cls] = None

    fp_per_2min = (normal_fp * 120.0 / normal_dur_s) if normal_dur_s > 0 else 0.0
    fp_ok = (fp_per_2min <= TARGET_FP_PER_2MIN) if normal_dur_s > 0 else True
    passed = any_gesture and gestures_ok and fp_ok
    verdict = "GEÇTİ" if passed else "KALDI"

    out_md = args.out_dir / "dogrulama.md"
    out_md.parent.mkdir(parents=True, exist_ok=True)
    md: list[str] = [
        "# PeakDetect – Doğrulama Raporu (Kenara Ayrılan Kayıtlar)",
        "",
        f"- Kenara ayrılan oturum: `{args.holdout}` ({len(hold_recs)} dosya)",
        f"- Hassasiyet: `{args.sens}`",
        f"- Eşik geçersiz kılma (`--th`): `{th_arg or 'yok (mevcut app_config.h)'}`",
        "",
        "## Hareket Başına Doğruluk",
        "",
        "| Hareket | Doğru | Deneme | Doğruluk |",
        "|---|---:|---:|---:|",
    ]
    for cls in GESTURE_CLASSES:
        tot = trials_per_cls[cls]
        acc = acc_by_cls[cls]
        acc_s = f"%{acc:.1f}" if acc is not None else "—"
        md.append(f"| {cls} | {correct_per_cls[cls]} | {tot} | {acc_s} |")

    md.extend(
        [
            "",
            "## Karışıklık Tablosu",
            "",
            "| Gerçek \\ Tahmin | WEB | ICE | FIRE | NONE (kaçan) |",
            "|---|---:|---:|---:|---:|",
        ]
    )
    for cls in GESTURE_CLASSES:
        c = confusion[cls]
        md.append(f"| {cls} | {c['WEB']} | {c['ICE']} | {c['FIRE']} | {c['NONE']} |")

    md.extend(
        [
            "",
            "## Normal Kayıtlar (Yanlış Tetik)",
            "",
            f"- Toplam normal süre: {normal_dur_s:.1f} s",
            f"- Yanlış tetik sayısı: {normal_fp}",
            f"- 2 dakikaya oranlı yanlış tetik: {fp_per_2min:.2f} / 2 dk",
            "",
            f"**Hedef:** her hareket >= %{TARGET_ACC_PCT:g}, yanlış tetik <= {TARGET_FP_PER_2MIN:g} / 2 dk → **{verdict}**",
        ]
    )
    out_md.write_text("\n".join(md) + "\n", encoding="utf-8")

    print(f"=== DOĞRULAMA ÖZETİ (holdout='{args.holdout}', {len(hold_recs)} dosya) ===")
    for cls in GESTURE_CLASSES:
        tot = trials_per_cls[cls]
        acc = acc_by_cls[cls]
        if acc is not None:
            print(f"  {cls:<6}: {correct_per_cls[cls]}/{tot} (%{acc:.1f})")
        else:
            print(f"  {cls:<6}: deneme yok")
    print(f"  NORMAL: {normal_fp} yanlış tetik / {normal_dur_s:.1f} s ({fp_per_2min:.2f} / 2 dk)")
    print(f"Hedef: her hareket >= %{TARGET_ACC_PCT:g}, yanlış tetik <= {TARGET_FP_PER_2MIN:g} / 2 dk -> {verdict}")
    print(f"Rapor yazıldı: {out_md}")
    return 0


def _print_skipped(skipped: list[Path]) -> None:
    if skipped:
        print(f"Atlanan dosyalar ({len(skipped)}):")
        for p in skipped:
            print(f"  - {p.name}")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="analyze.py",
        description="PeakDetect Adım 8 veri analizi, eşik önerisi ve doğrulama aracı",
    )
    sub = ap.add_subparsers(dest="cmd", required=True)

    def add_common(p: argparse.ArgumentParser) -> None:
        p.add_argument("data_dir", type=Path, help="Kayıt klasörü (ör. data/)")
        p.add_argument(
            "--holdout",
            default="02",
            help="Kenara ayrılan oturum(lar), virgülle (varsayılan: 02)",
        )
        p.add_argument("--sens", choices=["LOW", "MED", "HIGH"], default="MED", help="Hassasiyet (varsayılan: MED)")
        p.add_argument("--bias", default=None, help="Jiroskop bias bx,by,bz (verilmezse CAL satırı ya da 0)")
        p.add_argument("--replay", type=Path, default=None, help="replay programı yolu (varsayılan: build_host/replay)")
        p.add_argument(
            "--cache-dir",
            type=Path,
            default=REPO_ROOT / "build" / "analyze",
            help="Decode CSV önbellek klasörü (varsayılan: build/analyze)",
        )
        p.add_argument(
            "--out-dir",
            type=Path,
            default=REPO_ROOT / "docs" / "analysis",
            help="Grafik ve rapor çıktı klasörü (varsayılan: docs/analysis)",
        )

    p_dag = sub.add_parser("dagilim", help="Özellik dağılım grafikleri ve doyma oranları")
    add_common(p_dag)
    p_dag.set_defaults(func=cmd_dagilim)

    p_esik = sub.add_parser("esik", help="Yalnızca ayar kayıtlarından eşik önerisi")
    add_common(p_esik)
    p_esik.add_argument("--pay", type=float, default=10.0, help="İki yandan pay oranı, %% (varsayılan: 10)")
    p_esik.set_defaults(func=cmd_esik)

    p_dog = sub.add_parser("dogrula", help="Yalnızca kenara ayrılan kayıtlarda doğrulama")
    add_common(p_dog)
    p_dog.add_argument(
        "--th",
        action="append",
        default=None,
        help="Eşik geçersiz kılma (ad=deger[,ad=deger...]; birden çok kez verilebilir)",
    )
    p_dog.set_defaults(func=cmd_dogrula)

    return ap


def main(argv: list[str] | None = None) -> int:
    ap = build_parser()
    args = ap.parse_args(argv)
    try:
        return args.func(args)
    except (FileNotFoundError, ValueError, RuntimeError) as exc:
        print(f"analyze.py: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
