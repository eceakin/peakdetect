// protocol.js - PeakDetect UART metin satiri ayristiricisi (docs/protocol.md, Surum 4)
// Saf JS modulu: DOM/Canvas kullanmaz, Node ve tarayicida ayni sekilde calisir.

export const LINE_MAX = 64; // '\n' dahil en fazla 64 byte

// AIM aci araliklari, birim 0.1 derece
export const AIM_YAW_MIN = -1800;   // -180.0°, dahil
export const AIM_YAW_MAX = 1799;    // +179.9° (+180.0° -180.0°'ye sarar)
export const AIM_PITCH_MIN = -900;  // -90.0°, sinirlanir
export const AIM_PITCH_MAX = 900;   // +90.0°, sinirlanir

const UINT32_MAX = 0xFFFFFFFF;

// ESP32 ROM acilis metninin satir baslari (yazilimla kapatilamaz; tools/pdproto.py ile ayni)
export const ROM_BOOT_PREFIXES = Object.freeze([
  'ets ',
  'rst:',
  'configsip:',
  'clk_drv:',
  'mode:',
  'load:',
  'entry',
]);

const RESET_REASONS = new Set([
  'POWERON', 'EXT', 'SW', 'PANIC', 'INT_WDT', 'TASK_WDT', 'WDT', 'BROWNOUT', 'OTHER',
]);
const GESTURES = new Set(['WEB', 'ICE', 'FIRE']);
const LEVELS = new Set(['LOW', 'MED', 'HIGH']);
const CAL_RESULTS = new Set(['OK', 'FAIL']);
const FAULTS = new Set(['I2C', 'WHOAMI', 'STUCK', 'OVERRUN', 'NVS']);

const RE_ASCII_NO_SPACE = /^[\x21-\x7E]+$/;
const RE_FW = /^[0-9A-Za-z._-]+$/;
const RE_IMU_ID = /^(?:0x[0-9A-F]{2}|NONE)$/;
const RE_INT = /^-?\d+$/;
const RE_UINT = /^\d+$/;

function parseStrictInt(text) {
  if (!RE_INT.test(text)) return null;
  const n = Number(text);
  if (!Number.isSafeInteger(n)) return null;
  return n === 0 ? 0 : n; // -0 -> 0 (pdproto.py ile ayni)
}

function parseStrictUint32(text) {
  if (!RE_UINT.test(text)) return null;
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n < 0 || n > UINT32_MAX) return null;
  return n;
}

function stripLineEnding(text) {
  let end = text.length;
  while (end > 0 && (text[end - 1] === '\n' || text[end - 1] === '\r')) {
    end -= 1;
  }
  return text.slice(0, end);
}

/**
 * Satir ESP32 ROM acilis metninden mi?
 */
export function isRomBootLine(line) {
  if (typeof line !== 'string') return false;
  const s = stripLineEnding(line);
  return ROM_BOOT_PREFIXES.some((prefix) => s.startsWith(prefix));
}

/**
 * Satir bring-up aciklama/dokum satiri mi ("# " ile baslar)?
 */
export function isBringupLine(line) {
  if (typeof line !== 'string') return false;
  const s = stripLineEnding(line);
  return s.startsWith('# ');
}

/**
 * Tek bir UART metin satirini dogrular ve ayristirir.
 * Gecerli protokol satiriysa nesne, degilse (bos, "# ", ROM acilis, bilinmeyen, bozuk) null doner.
 * Asla istisna atmaz.
 */
export function parseLine(line) {
  if (typeof line !== 'string') return null;

  const s = stripLineEnding(line);
  if (s.length === 0) return null;
  if (s.startsWith('# ') || isRomBootLine(s)) return null;
  if (s.length + 1 > LINE_MAX) return null;
  if (!RE_ASCII_NO_SPACE.test(s)) return null;

  const parts = s.split(',');
  const type = parts[0];

  switch (type) {
    case 'BOOT': {
      if (parts.length !== 4) return null;
      const [, fw, reset, imuId] = parts;
      if (!RE_FW.test(fw)) return null;
      if (!RESET_REASONS.has(reset)) return null;
      if (!RE_IMU_ID.test(imuId)) return null;
      return { type: 'BOOT', fw, reset, imu_id: imuId };
    }

    case 'EVT': {
      if (parts.length !== 5) return null;
      const [, gesture, peakStr, tMsStr, marginStr] = parts;
      if (!GESTURES.has(gesture)) return null;
      const peakMg = parseStrictInt(peakStr);
      const tMs = parseStrictUint32(tMsStr);
      const marginPct = parseStrictInt(marginStr);
      if (peakMg === null || tMs === null || marginPct === null) return null;
      return { type: 'EVT', gesture, peak_mg: peakMg, t_ms: tMs, margin_pct: marginPct };
    }

    case 'AIM': {
      if (parts.length !== 3) return null;
      const yaw = parseStrictInt(parts[1]);
      const pitch = parseStrictInt(parts[2]);
      if (yaw === null || pitch === null) return null;
      if (yaw < AIM_YAW_MIN || yaw > AIM_YAW_MAX) return null;
      if (pitch < AIM_PITCH_MIN || pitch > AIM_PITCH_MAX) return null;
      return { type: 'AIM', yaw, pitch };
    }

    case 'CFG': {
      if (parts.length !== 2) return null;
      const level = parts[1];
      if (!LEVELS.has(level)) return null;
      return { type: 'CFG', level };
    }

    case 'CAL': {
      if (parts.length !== 5) return null;
      const [, result, bxStr, byStr, bzStr] = parts;
      if (!CAL_RESULTS.has(result)) return null;
      const bx = parseStrictInt(bxStr);
      const by = parseStrictInt(byStr);
      const bz = parseStrictInt(bzStr);
      if (bx === null || by === null || bz === null) return null;
      return { type: 'CAL', result, bx, by, bz };
    }

    case 'ERR': {
      if (parts.length !== 2) return null;
      const fault = parts[1];
      if (!FAULTS.has(fault)) return null;
      return { type: 'ERR', fault };
    }

    case 'STAT': {
      if (parts.length !== 4) return null;
      const loopMaxUs = parseStrictUint32(parts[1]);
      const overruns = parseStrictUint32(parts[2]);
      const i2cErrors = parseStrictUint32(parts[3]);
      if (loopMaxUs === null || overruns === null || i2cErrors === null) return null;
      return { type: 'STAT', loop_max_us: loopMaxUs, overruns, i2c_errors: i2cErrors };
    }

    case 'AIMMODE': {
      if (parts.length !== 2) return null;
      if (parts[1] === 'FREE') return { type: 'AIMMODE', free: true };
      if (parts[1] === 'HOLD') return { type: 'AIMMODE', free: false };
      return null;
    }

    default:
      return null;
  }
}
