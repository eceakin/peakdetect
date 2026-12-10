"""
event_check.py - UART metin satırlarını doğrular ve sayar

Kullanım:
    python tools/event_check.py kayit.txt                 # dosyadan
    python tools/event_check.py --port COM5               # canlı, Ctrl+C ile bitir
    python tools/event_check.py --port COM5 --seconds 60
    python tools/event_check.py --port COM5 --seconds 15 --send AIMMODE,FREE
    python tools/event_check.py kayit.txt --expect FIRE=20 --expect CFG=3
    python tools/event_check.py kayit.txt --expect AIM=250       # AIM sayısı da beklenebilir

Her satır protocol.md'ye göre kontrol edilir. Sonda:
    - satır türlerine göre sayılar (BOOT, EVT, CFG, CAL, ERR, STAT, AIM, AIMMODE)
    - hareketlere göre sayılar (WEB, ICE, FIRE)
    - bozuk satırlar (satır numarasıyla): ayrıştırılamayan ve ESP32 ROM açılış metni olmayan her satır
    - atlanan satırlar: ESP32 ROM açılış metni (pdproto.is_rom_boot_line, kalıplar
      pdproto.ROM_BOOT_PREFIXES). Her resette gelir; konumdan (BOOT'tan önce/sonra) bağımsız
      atlanır ve çıkış kodunu etkilemez.
    - EVT zamanlarının ileri gittiği (t_ms azalmıyor; azalırsa araya reset girmiştir)
    - AIMMODE onay sayısı
    - AIM varsa yaw/pitch en küçük-en büyük değerleri (0.1°) ve en uzun aynı değerde kalan AIM serisi
    - önünde AIM olmayan EVT sayısı (BOOT ya da CAL'dan sonra yeniden sayılır; yalnızca UYARI)
    - canlı modda AIM hızı (Hz): (n - 1) / (son AIM anı - ilk AIM anı), RUN'da beklenen 50 Hz.
      Port açılışı ya da kartın geç RUN'a girmesi hızı düşürmez. n < 2 ya da süre 0 ise "-".
      Not: ölçüm sırasında kalibrasyon ya da reset olursa (AIM gelmeyen) aradaki boşluk hızı
      düşürür; 50 Hz kontrolünü RUN'da kesintisiz bir ölçümle yapın.
    - canlı modda --send SATIR (birden çok olabilir): ilk BOOT satırı görüldükten ya da port
      açılışından 1.5 s sonra satırları '\\n' ile karta gönderir.
Çıkış kodu: 0 = hiç bozuk satır yok ve --expect'ler tuttu, 1 = sorun var.
AIM uyarıları ve AIM hızı çıkış kodunu etkilemez.
"""

from __future__ import annotations

import argparse
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pdproto  # noqa: E402

SEND_FALLBACK_S = 1.5       # s, BOOT gelmezse --send satırlarını göndermek için bekleme
AIM_NOMINAL_PERIOD_S = 0.02 # s, 50 Hz AIM aralığı (dosya modunda sabit seri süresi tahmini)


@dataclass
class CheckResult:
    by_type: Counter = field(default_factory=Counter)
    by_gesture: Counter = field(default_factory=Counter)
    bad: list[tuple[int, str, str]] = field(default_factory=list)  # (satır no, metin, sebep)
    skipped: int = 0  # atlanan ESP32 ROM açılış satırı (bozuk sayılmaz)
    time_backwards: int = 0
    _last_t: int | None = None
    # AIM istatistikleri, 0.1° (AIM gelmediyse None)
    yaw_min: int | None = None
    yaw_max: int | None = None
    pitch_min: int | None = None
    pitch_max: int | None = None
    evt_without_aim: int = 0  # önünde (son BOOT ya da CAL'dan beri) hiç AIM olmayan EVT
    live: bool = False        # canlı mod: rapora AIM hızı satırı yazılır
    aim_timed: int = 0                  # alınma anı bilinen AIM sayısı
    aim_t_first: float | None = None    # ilk AIM'in alınma anı, s (time.monotonic)
    aim_t_last: float | None = None     # son AIM'in alınma anı, s
    aim_max_same: int = 0               # ardışık birebir aynı AIM sayısı (en uzun seri)
    aim_max_same_span_s: float | None = None  # canlı modda o serinin ölçülen süresi, s
    _aim_seen: bool = False
    _last_aim: tuple[int, int] | None = None
    _cur_aim_same: int = 0
    _cur_aim_same_start: float | None = None

    def add(self, lineno: int, text: str, now: float | None = None) -> pdproto.Line | None:
        """now: satırın alınma anı, s (canlı modda; AIM hızı için). Dosyada None."""
        if not text.strip():
            return None
        try:
            ln = pdproto.parse_line(text)
        except ValueError as e:
            if pdproto.is_rom_boot_line(text):
                self.skipped += 1
                return None
            self.bad.append((lineno, text.rstrip("\r\n"), str(e)))
            return None
        self.by_type[ln.type] += 1
        if ln.type == "EVT":
            self.by_gesture[ln.fields["gesture"]] += 1
            t = ln.fields["t_ms"]
            if self._last_t is not None and t < self._last_t:
                self.time_backwards += 1
            self._last_t = t
            if not self._aim_seen:
                self.evt_without_aim += 1
        elif ln.type == "BOOT":
            self._last_t = None  # yeniden başlatma: zaman sıfırdan başlar
            self._aim_seen = False  # yeniden başlatma: önceki nişan geçersiz
            self._last_aim = None
            self._cur_aim_same = 0
            self._cur_aim_same_start = None
        elif ln.type == "CAL":
            self._aim_seen = False  # kalibrasyondan RUN'a dönüş: nişanın sıfır noktası değişti
            self._last_aim = None
            self._cur_aim_same = 0
            self._cur_aim_same_start = None
        elif ln.type == "AIM":
            self._aim_seen = True
            if now is not None:
                if self.aim_t_first is None:
                    self.aim_t_first = now
                self.aim_t_last = now
                self.aim_timed += 1
            yaw, pitch = ln.fields["yaw"], ln.fields["pitch"]
            self.yaw_min = yaw if self.yaw_min is None else min(self.yaw_min, yaw)
            self.yaw_max = yaw if self.yaw_max is None else max(self.yaw_max, yaw)
            self.pitch_min = pitch if self.pitch_min is None else min(self.pitch_min, pitch)
            self.pitch_max = pitch if self.pitch_max is None else max(self.pitch_max, pitch)
            pair = (yaw, pitch)
            if pair == self._last_aim:
                self._cur_aim_same += 1
            else:
                self._last_aim = pair
                self._cur_aim_same = 1
                self._cur_aim_same_start = now
            span = (now - self._cur_aim_same_start) if (
                now is not None and self._cur_aim_same_start is not None) else None
            if (self._cur_aim_same > self.aim_max_same or
                    (self._cur_aim_same == self.aim_max_same and span is not None and
                     (self.aim_max_same_span_s is None or span > self.aim_max_same_span_s))):
                self.aim_max_same = self._cur_aim_same
                self.aim_max_same_span_s = span
        return ln

    def aim_span_s(self) -> float | None:
        """İlk ve son AIM arasındaki süre, s. İki zamanlı AIM yoksa None."""
        if self.aim_timed < 2 or self.aim_t_first is None or self.aim_t_last is None:
            return None
        return self.aim_t_last - self.aim_t_first

    def aim_rate_hz(self) -> float | None:
        """AIM hızı = (n - 1) / (son - ilk), satır/s. n < 2 ya da süre <= 0 ise None."""
        span = self.aim_span_s()
        if span is None or span <= 0:
            return None
        return (self.aim_timed - 1) / span

    def aim_max_same_s(self) -> float | None:
        """En uzun aynı değerde kalan AIM serisinin süresi, s. AIM yoksa None."""
        if self.aim_max_same == 0:
            return None
        if self.aim_max_same_span_s is not None:
            return self.aim_max_same_span_s
        return (self.aim_max_same - 1) * AIM_NOMINAL_PERIOD_S


def check_lines(lines) -> CheckResult:
    r = CheckResult()
    for i, text in enumerate(lines, start=1):
        r.add(i, text)
    return r


def parse_expect(items: list[str]) -> dict[str, int]:
    out = {}
    for it in items:
        name, _, num = it.partition("=")
        if not num.isdigit():
            raise argparse.ArgumentTypeError(f"--expect bicimi AD=SAYI olmali: {it}")
        out[name.upper()] = int(num)
    return out


def report(r: CheckResult, expect: dict[str, int]) -> tuple[str, bool]:
    ok = not r.bad
    out = ["satir turleri : " + (", ".join(f"{k}={v}" for k, v in sorted(r.by_type.items())) or "-")]
    out.append("hareketler    : " + ", ".join(f"{g}={r.by_gesture.get(g, 0)}" for g in ("WEB", "ICE", "FIRE")))
    out.append(f"bozuk satir   : {len(r.bad)}")
    for lineno, text, why in r.bad[:20]:
        out.append(f"   {lineno}: {text!r}  -> {why}")
    out.append(f"atlanan satir : {r.skipped}")
    out.append(f"aimmode onay  : {r.by_type.get('AIMMODE', 0)}")
    if r.time_backwards:
        out.append(f"UYARI: EVT zamani {r.time_backwards} kez geri gitti (arada reset olmus olabilir)")
    if r.yaw_min is not None:
        out.append(f"aim yaw       : min={r.yaw_min}, max={r.yaw_max} (0.1 derece)")
        out.append(f"aim pitch     : min={r.pitch_min}, max={r.pitch_max} (0.1 derece)")
        out.append(f"aim sabit seri: {r.aim_max_same} satir ({r.aim_max_same_s():.2f} s)")
    if r.live:
        rate = r.aim_rate_hz()
        if rate is None:
            out.append("aim hizi      : -")
        else:
            out.append(f"aim hizi      : {rate:.1f} Hz ({r.aim_timed} satir, ilk-son AIM arasi "
                       f"{r.aim_span_s():.2f} s)")
    if r.evt_without_aim:
        out.append(f"UYARI: {r.evt_without_aim} EVT satirindan once AIM yok (BOOT/CAL'dan beri)")
    for name, want in expect.items():
        got = r.by_gesture.get(name, r.by_type.get(name, 0))
        mark = "tamam" if got == want else "HATA"
        ok = ok and got == want
        out.append(f"beklenen {name}: {want}, gelen: {got}  [{mark}]")
    out.append("SONUC         : " + ("TAMAM" if ok else "SORUN VAR"))
    return "\n".join(out), ok


def read_serial(port: str, baud: int, seconds: float | None, echo: bool,
                send_lines: list[str] | tuple[str, ...] = ()):
    import serial  # pyserial; sadece canlı modda gerekli

    ser = serial.Serial()
    ser.port, ser.baudrate, ser.timeout = port, baud, 0.2
    ser.dtr = False  # DevKit'te DTR/RTS kartı resetleyebilir
    ser.rts = False
    ser.open()
    t_open = time.monotonic()
    t_end = t_open + seconds if seconds else None
    pending = list(send_lines)

    def flush_send() -> None:
        for ln in pending:
            clean = ln.rstrip("\r\n")
            ser.write((clean + "\n").encode("ascii"))
            if echo:
                print(f">> {clean}")
        pending.clear()

    try:
        while t_end is None or time.monotonic() < t_end:
            raw = ser.readline()
            if raw:
                text = raw.decode("ascii", errors="replace")
                if echo:
                    print(text.rstrip("\r\n"))
                if pending and text.startswith("BOOT,"):
                    flush_send()
                yield text
            if pending and (time.monotonic() - t_open) >= SEND_FALLBACK_S:
                flush_send()
    except KeyboardInterrupt:
        pass
    finally:
        ser.close()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="PeakDetect UART satir dogrulayici")
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("file", nargs="?", type=Path)
    src.add_argument("--port")
    ap.add_argument("--baud", type=int, default=115200)
    ap.add_argument("--seconds", type=float)
    ap.add_argument("--expect", action="append", default=[], help="AD=SAYI, or. FIRE=20")
    ap.add_argument("--send", action="append", default=[],
                    help="canli modda karta gonderilecek satir (birden cok olabilir), or. AIMMODE,FREE")
    ap.add_argument("--quiet", action="store_true", help="canli modda satirlari ekrana yazma")
    args = ap.parse_args(argv)
    if args.send and not args.port:
        ap.error("--send yalnizca --port ile kullanilir")
    expect = parse_expect(args.expect)

    if args.port:
        r = CheckResult(live=True)
        src_iter = (read_serial(args.port, args.baud, args.seconds, not args.quiet,
                                send_lines=args.send)
                    if args.send else
                    read_serial(args.port, args.baud, args.seconds, not args.quiet))
        for i, text in enumerate(src_iter, 1):
            r.add(i, text, time.monotonic())
    else:
        with open(args.file, encoding="ascii", errors="replace") as fp:
            r = check_lines(fp)

    text, ok = report(r, expect)
    print(text)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
