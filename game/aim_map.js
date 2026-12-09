// aim_map.js - AIM acisini (0.1°) ekran konumuna (piksel) esler.
// Saf JS modulu: DOM/Canvas kullanmaz.
// "Kenar yontemi" (docs/oyun-mvp-plani.md): nisangah ekran kenarinda durur,
// kenari asan hareket merkezi kaydirir. recenter() su anki bakisi ekran ortasi yapar.

export const DEFAULT_PX_PER_DEG = 12; // derece basina piksel (varsayilan)
const DDEG_PER_DEG = 10;              // protokol birimi: 0.1 derece
const YAW_SPAN = 3600;                // 360.0 derece (0.1° biriminde)
const YAW_HALF = 1800;                // 180.0 derece (0.1° biriminde)

function clamp(v, min, max) {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

/**
 * Yaw farkini [-1800, 1799] (0.1°) araligina indirger (docs/protocol.md).
 * Ornek: wrapYawDelta(-1790 - 1790) === +20 (saga 2°). Tam 180° fark -1800 olur.
 */
export function wrapYawDelta(deltaDdeg) {
  const wrapped = (((deltaDdeg + YAW_HALF) % YAW_SPAN) + YAW_SPAN) % YAW_SPAN - YAW_HALF;
  return wrapped === 0 ? 0 : wrapped; // -0'dan kacin
}

/**
 * AIM -> ekran konumu esleyici olusturur.
 *
 * @param {object} [opts]
 * @param {number} [opts.width=960]     Ekran/canvas genisligi (px)
 * @param {number} [opts.height=600]    Ekran/canvas yuksekligi (px)
 * @param {number} [opts.pxPerDeg=12]   Kazanc (derece basina piksel, > 0)
 */
export function createAimMapper(opts = {}) {
  let width = opts.width ?? 960;
  let height = opts.height ?? 600;
  let pxPerDeg = opts.pxPerDeg ?? DEFAULT_PX_PER_DEG;

  if (!(width > 0) || !(height > 0)) {
    throw new RangeError('width ve height pozitif olmali');
  }
  if (!(pxPerDeg > 0)) {
    throw new RangeError('pxPerDeg pozitif olmali');
  }

  let hasAim = false;
  let lastYaw = 0;   // 0.1°
  let lastPitch = 0; // 0.1°
  let x = width / 2;
  let y = height / 2;

  /**
   * Yeni AIM ornegini (yaw, pitch: 0.1°) isler ve guncel { x, y } konumunu doner.
   * Isaret yonu: yaw + = saga (x artar), pitch + = yukari (y azalir).
   */
  function update(yaw, pitch) {
    if (!hasAim) {
      hasAim = true;
      lastYaw = yaw;
      lastPitch = pitch;
      x = width / 2;
      y = height / 2;
      return { x, y };
    }

    const dyaw = wrapYawDelta(yaw - lastYaw);
    const dpitch = pitch - lastPitch;
    lastYaw = yaw;
    lastPitch = pitch;

    const pxPerDdeg = pxPerDeg / DDEG_PER_DEG;
    x = clamp(x + dyaw * pxPerDdeg, 0, width);
    y = clamp(y - dpitch * pxPerDdeg, 0, height);
    return { x, y };
  }

  /**
   * "Su an baktigim yer ekranin ortasi" (Space tusu).
   * Son aci referansi korunur, nisangah ekran merkezine alinir.
   */
  function recenter() {
    x = width / 2;
    y = height / 2;
    return { x, y };
  }

  /**
   * BOOT veya CAL sonrasi sifirlama: onceki AIM gecersizdir,
   * yeni AIM gelene kadar nisangah ortada bekler.
   */
  function reset() {
    hasAim = false;
    lastYaw = 0;
    lastPitch = 0;
    x = width / 2;
    y = height / 2;
    return { x, y };
  }

  function setGain(nextPxPerDeg) {
    if (!(nextPxPerDeg > 0)) {
      throw new RangeError('pxPerDeg pozitif olmali');
    }
    pxPerDeg = nextPxPerDeg;
  }

  function setViewport(nextWidth, nextHeight) {
    if (!(nextWidth > 0) || !(nextHeight > 0)) {
      throw new RangeError('width ve height pozitif olmali');
    }
    width = nextWidth;
    height = nextHeight;
    x = clamp(x, 0, width);
    y = clamp(y, 0, height);
  }

  function getState() {
    return { x, y, hasAim, lastYaw, lastPitch, pxPerDeg, width, height };
  }

  return {
    update,
    recenter,
    reset,
    setGain,
    setViewport,
    getState,
  };
}
