// fruit_render.js - Peak Slice Canvas cizimi, gorsel efektler ve DOM'suz saf yardimcilar.
// Tum gorseller Canvas sekilleriyle uretilir; resim dosyasi kullanilmaz.

import {
  APPLE_RADIUS,
  BLADE_TRAIL_MS,
  BOMB_RADIUS,
  GRAVITY_PX_S2,
  ITEM_TYPES,
  LEMON_RADIUS,
  ORANGE_RADIUS,
  WATERMELON_RADIUS,
} from './fruit_logic.js';

// --- Kalici rekor anahtari ---
export const BEST_SCORE_KEY = 'peakdetect.peakslice.best'; // localStorage anahtari

// --- Efekt omurleri (ms) ---
export const HALF_LIFE_MS = 900;             // kesilen meyve yariminin ekranda kalma suresi (ms)
export const DROPLET_LIFE_MS = 650;          // meyve damlaciginin omru (ms)
export const STAIN_LIFE_MS = 2400;           // arka plandaki meyve lekesinin omru (ms)
export const EXPLOSION_LIFE_MS = 480;        // bomba patlama halkasi omru (ms)
export const SHAKE_DURATION_MS = 280;        // bomba kesilince ekran sarsintisi suresi (ms)
export const MISS_MARK_LIFE_MS = 850;        // alt kenardaki kirmizi "X" omru (ms)
export const COMBO_POPUP_LIFE_MS = 1000;     // "+N KOMBO" yazisi omru (ms)

// --- Fizik ve hareket sabitleri ---
export const HALF_SEP_SPEED_PX_S = 145;      // yarimlarin kesme acisina dik ayrilma hizi (px/s)
export const HALF_LIFT_VY_PX_S = -70;        // yarimlara verilen hafif yukari ivme (px/s)
export const HALF_SPIN_RAD_S = 5.2;          // yarimlarin ters yonlu donme hizi (rad/s)
export const HALF_FADE_RATIO = 0.45;         // omrun son %45'inde yarimlar solar (0..1)
export const DROPLET_COUNT = 12;             // her meyve kesiminde uretilen damlacik sayisi (adet)
export const DROPLET_SPEED_MIN_PX_S = 120;   // en dusuk damlacik sacilma hizi (px/s)
export const DROPLET_SPEED_MAX_PX_S = 360;   // en yuksek damlacik sacilma hizi (px/s)
export const DROPLET_RADIUS_MIN_PX = 2.5;    // en kucuk damlacik yaricapi (px)
export const DROPLET_RADIUS_MAX_PX = 6.0;    // en buyuk damlacik yaricapi (px)
export const DROPLET_GRAVITY_PX_S2 = 760;    // damlacik yercekimi ivmesi (px/s^2)
export const STAIN_RADIUS_MIN_PX = 26;       // arka plan lekesi alt yaricap (px)
export const STAIN_RADIUS_MAX_PX = 44;       // arka plan lekesi ust yaricap (px)
export const STAIN_MAX_ALPHA = 0.34;         // arka plan lekesi tepe saydamligi (0..1)
export const EXPLOSION_MAX_RADIUS_PX = 105;  // bomba patlama halkasi en buyuk yaricapi (px)
export const SHAKE_AMPLITUDE_PX = 10;        // ekran sarsintisi tepe genligi (px)
export const COMBO_RISE_PX_S = 68;           // kombo yazisinin yukari suzulme hizi (px/s)
export const MISS_MARK_Y_OFFSET_PX = 34;     // alt kenardan kirmizi "X" yuksekligi (px)
export const MISS_MARK_MARGIN_PX = 28;       // yan kenarlardan kirmizi "X" boslugu (px)
export const MISS_MARK_SIZE_PX = 14;         // kirmizi "X" yarim genisligi (px)

// --- Bicak izi sabitleri ---
export const BLADE_MAX_WIDTH_PX = 10;        // bicak izi bas (en yeni) kalinligi (px)
export const BLADE_MIN_WIDTH_PX = 1.5;       // bicak izi kuyruk (en eski) kalinligi (px)

// --- Parcacik ust sinirlari (performans) ---
export const MAX_HALVES = 36;                // ayni anda tutulan en fazla meyve yarimi (adet)
export const MAX_DROPLETS = 160;             // ayni anda tutulan en fazla damlacik (adet)
export const MAX_STAINS = 18;                // ayni anda tutulan en fazla arka plan lekesi (adet)
export const MAX_EXPLOSIONS = 8;             // ayni anda tutulan en fazla patlama halkasi (adet)
export const MAX_MISS_MARKS = 12;            // ayni anda tutulan en fazla kacirma "X" isareti (adet)
export const MAX_COMBO_POPUPS = 10;          // ayni anda tutulan en fazla kombo yazisi (adet)

// --- Arka plan deseni sabitleri ---
export const BG_PATTERN_STEP_PX = 48;        // arka plan geometrik desen adimi (px)
export const CROSSHAIR_RADIUS_PX = 9;        // kucuk nisangah halka yaricapi (px)

const TWO_PI = Math.PI * 2;

export const FRUIT_PALETTE = Object.freeze({
  [ITEM_TYPES.APPLE]: Object.freeze({
    outer: '#dc2626',
    outerDark: '#991b1b',
    inner: '#fef3c7',
    juice: '#ef4444',
    radius: APPLE_RADIUS,
  }),
  [ITEM_TYPES.ORANGE]: Object.freeze({
    outer: '#f97316',
    outerDark: '#c2410c',
    inner: '#fb923c',
    juice: '#fb923c',
    radius: ORANGE_RADIUS,
  }),
  [ITEM_TYPES.WATERMELON]: Object.freeze({
    outer: '#16a34a',
    outerDark: '#14532d',
    inner: '#ef4444',
    juice: '#f43f5e',
    radius: WATERMELON_RADIUS,
  }),
  [ITEM_TYPES.LEMON]: Object.freeze({
    outer: '#facc15',
    outerDark: '#ca8a04',
    inner: '#fef9c3',
    juice: '#fde047',
    radius: LEMON_RADIUS,
  }),
  [ITEM_TYPES.BOMB]: Object.freeze({
    outer: '#1e293b',
    outerDark: '#020617',
    inner: '#fb923c',
    juice: '#f97316',
    radius: BOMB_RADIUS,
  }),
});

// --- Saf yardimcilar (DOM/Canvas yok) ---

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function easeOutCubic(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

/**
 * Mulberry32 tohumlu PRNG ureticisi (0..1).
 */
export function makeRenderRng(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextFxSeed(fx) {
  fx.rngState = (fx.rngState + 0x6d2b79f5) >>> 0;
  let t = fx.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) || 1;
}

/**
 * Omre bagli gorunurluk (0..1).
 * ageMs >= lifeMs olunca 0 doner. fadeRatio: omrun son kesrinde solma.
 */
export function lifeAlpha(ageMs, lifeMs, fadeRatio = 1) {
  if (!Number.isFinite(ageMs) || !Number.isFinite(lifeMs) || lifeMs <= 0) return 0;
  if (ageMs < 0 || ageMs >= lifeMs) return 0;
  const ratio = clamp(fadeRatio, 0.01, 1);
  const fadeStart = lifeMs * (1 - ratio);
  if (ageMs <= fadeStart) return 1;
  return clamp01((lifeMs - ageMs) / (lifeMs - fadeStart));
}

/**
 * Parcacik listesine yeni ogeleri ekler, ust sinir asilirsa en eskileri atar.
 */
export function addWithLimit(list, items, maxCount) {
  const limit = Math.max(0, Math.floor(maxCount));
  if (limit === 0) {
    list.length = 0;
    return list;
  }
  for (const item of items) {
    list.push(item);
  }
  if (list.length > limit) {
    list.splice(0, list.length - limit);
  }
  return list;
}

/**
 * Kesme olayindan iki meyve yarimi uretir.
 * Yarımlar kesme acisina dik zit yonlerde ayrilir ve ters yonlerde doner.
 */
export function spawnFruitHalves(cutEvent) {
  const palette = FRUIT_PALETTE[cutEvent.type] || FRUIT_PALETTE[ITEM_TYPES.APPLE];
  const angle = Number.isFinite(cutEvent.angle) ? cutEvent.angle : 0;
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const baseVx = Number.isFinite(cutEvent.vx) ? cutEvent.vx : 0;
  const baseVy = Number.isFinite(cutEvent.vy) ? cutEvent.vy : 0;
  const offset = palette.radius * 0.16;

  return [-1, 1].map((side) => ({
    type: cutEvent.type,
    side,
    x: cutEvent.x + nx * offset * side,
    y: cutEvent.y + ny * offset * side,
    vx: baseVx + nx * HALF_SEP_SPEED_PX_S * side,
    vy: baseVy + ny * HALF_SEP_SPEED_PX_S * side + HALF_LIFT_VY_PX_S,
    radius: palette.radius,
    rotation: angle,
    angularVelocity: HALF_SPIN_RAD_S * side,
    ageMs: 0,
    lifeMs: HALF_LIFE_MS,
  }));
}

/**
 * Tek bir meyve yarimini dtMs kadar ilerletir (yercekimi + donme + yas).
 * Omru dolmadiysa true, dolduysa false doner.
 */
export function stepHalf(half, dtMs) {
  const dtS = Math.max(0, dtMs) / 1000;
  half.ageMs += Math.max(0, dtMs);
  half.x += half.vx * dtS;
  half.y += half.vy * dtS + 0.5 * GRAVITY_PX_S2 * dtS * dtS;
  half.vy += GRAVITY_PX_S2 * dtS;
  half.rotation += half.angularVelocity * dtS;
  return half.ageMs < half.lifeMs;
}

/**
 * Tohumlu (deterministik) meyve suyu damlaciklari uretir.
 */
export function spawnDroplets(x, y, type, seed, count = DROPLET_COUNT) {
  const palette = FRUIT_PALETTE[type] || FRUIT_PALETTE[ITEM_TYPES.APPLE];
  const rng = makeRenderRng(seed);
  const droplets = [];
  const n = Math.max(0, Math.floor(count));

  for (let i = 0; i < n; i += 1) {
    const a = rng() * TWO_PI;
    const speed =
      DROPLET_SPEED_MIN_PX_S + rng() * (DROPLET_SPEED_MAX_PX_S - DROPLET_SPEED_MIN_PX_S);
    const radius =
      DROPLET_RADIUS_MIN_PX + rng() * (DROPLET_RADIUS_MAX_PX - DROPLET_RADIUS_MIN_PX);
    droplets.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 60,
      radius,
      color: palette.juice,
      ageMs: 0,
      lifeMs: DROPLET_LIFE_MS * (0.75 + rng() * 0.45),
    });
  }
  return droplets;
}

/**
 * Arka planda kisa sure kalan meyve lekesi uretir (tohumlu).
 */
export function spawnStain(x, y, type, seed) {
  const palette = FRUIT_PALETTE[type] || FRUIT_PALETTE[ITEM_TYPES.APPLE];
  const rng = makeRenderRng(seed);
  const radius = STAIN_RADIUS_MIN_PX + rng() * (STAIN_RADIUS_MAX_PX - STAIN_RADIUS_MIN_PX);
  const blobs = [];
  const blobCount = 5;
  for (let i = 0; i < blobCount; i += 1) {
    const a = (i / blobCount) * TWO_PI + rng() * 0.7;
    const dist = radius * (0.35 + rng() * 0.55);
    blobs.push({
      dx: Math.cos(a) * dist,
      dy: Math.sin(a) * dist,
      r: radius * (0.22 + rng() * 0.25),
    });
  }
  return {
    x,
    y,
    radius,
    color: palette.juice,
    blobs,
    ageMs: 0,
    lifeMs: STAIN_LIFE_MS,
  };
}

/**
 * Bicak izi segmenti icin kalinlik (px) ve saydamlik (0..1) hesaplar.
 * index=0 en eski kuyruk, index=total-1 en yeni uctur (kuyruk incelir ve solar).
 */
export function bladeSegmentStyle(index, total, ageMs = 0, maxAgeMs = BLADE_TRAIL_MS) {
  if (total <= 0) {
    return { width: BLADE_MIN_WIDTH_PX, alpha: 0 };
  }
  const posRatio = total <= 1 ? 1 : clamp01(index / (total - 1));
  const ageFactor = maxAgeMs > 0 ? clamp01(1 - Math.max(0, ageMs) / maxAgeMs) : 0;
  const width = BLADE_MIN_WIDTH_PX + (BLADE_MAX_WIDTH_PX - BLADE_MIN_WIDTH_PX) * posRatio;
  const alpha = clamp01(posRatio * ageFactor);
  return { width, alpha };
}

/**
 * Gorsel efekt durumunu olusturur (her sahne girisinde/restart'ta sifirlanir).
 */
export function createFruitEffects(seed = 1) {
  return {
    rngState: (Number(seed) >>> 0) || 1,
    clockMs: 0,
    shakeMs: 0,
    halves: [],
    droplets: [],
    stains: [],
    explosions: [],
    missMarks: [],
    comboPopups: [],
  };
}

/**
 * fruit_logic.js tarafindan uretilen cutEvents, missEvents, comboEvents kayitlarini efektlere aktarir.
 */
export function ingestFruitEvents(fx, state) {
  if (!fx || !state) return;

  for (const ev of state.cutEvents || []) {
    if (ev.type === ITEM_TYPES.BOMB) {
      addWithLimit(
        fx.explosions,
        [{ x: ev.x, y: ev.y, ageMs: 0, lifeMs: EXPLOSION_LIFE_MS, seed: nextFxSeed(fx) }],
        MAX_EXPLOSIONS,
      );
      fx.shakeMs = SHAKE_DURATION_MS;
    } else {
      addWithLimit(fx.halves, spawnFruitHalves(ev), MAX_HALVES);
      addWithLimit(
        fx.droplets,
        spawnDroplets(ev.x, ev.y, ev.type, nextFxSeed(fx), DROPLET_COUNT),
        MAX_DROPLETS,
      );
      addWithLimit(
        fx.stains,
        [spawnStain(ev.x, ev.y, ev.type, nextFxSeed(fx))],
        MAX_STAINS,
      );
    }
  }

  for (const ev of state.missEvents || []) {
    const mx = clamp(ev.x, MISS_MARK_MARGIN_PX, state.width - MISS_MARK_MARGIN_PX);
    addWithLimit(
      fx.missMarks,
      [{ x: mx, y: state.height - MISS_MARK_Y_OFFSET_PX, ageMs: 0, lifeMs: MISS_MARK_LIFE_MS }],
      MAX_MISS_MARKS,
    );
  }

  for (const ev of state.comboEvents || []) {
    addWithLimit(
      fx.comboPopups,
      [
        {
          x: ev.x,
          y: ev.y,
          count: ev.count,
          bonus: ev.bonus,
          ageMs: 0,
          lifeMs: COMBO_POPUP_LIFE_MS,
        },
      ],
      MAX_COMBO_POPUPS,
    );
  }
}

/**
 * Tum gorsel efektleri dtMs kadar ilerletir ve omru bitenleri temizler.
 */
export function stepFruitEffects(fx, dtMs) {
  if (!fx) return;
  const safeDt = Math.max(0, Number(dtMs) || 0);
  const dtS = safeDt / 1000;
  fx.clockMs += safeDt;

  if (fx.shakeMs > 0) {
    fx.shakeMs = Math.max(0, fx.shakeMs - safeDt);
  }

  for (let i = fx.halves.length - 1; i >= 0; i -= 1) {
    if (!stepHalf(fx.halves[i], safeDt)) {
      fx.halves.splice(i, 1);
    }
  }

  for (let i = fx.droplets.length - 1; i >= 0; i -= 1) {
    const d = fx.droplets[i];
    d.ageMs += safeDt;
    if (d.ageMs >= d.lifeMs) {
      fx.droplets.splice(i, 1);
      continue;
    }
    d.x += d.vx * dtS;
    d.y += d.vy * dtS + 0.5 * DROPLET_GRAVITY_PX_S2 * dtS * dtS;
    d.vy += DROPLET_GRAVITY_PX_S2 * dtS;
  }

  for (let i = fx.stains.length - 1; i >= 0; i -= 1) {
    fx.stains[i].ageMs += safeDt;
    if (fx.stains[i].ageMs >= fx.stains[i].lifeMs) {
      fx.stains.splice(i, 1);
    }
  }

  for (let i = fx.explosions.length - 1; i >= 0; i -= 1) {
    fx.explosions[i].ageMs += safeDt;
    if (fx.explosions[i].ageMs >= fx.explosions[i].lifeMs) {
      fx.explosions.splice(i, 1);
    }
  }

  for (let i = fx.missMarks.length - 1; i >= 0; i -= 1) {
    fx.missMarks[i].ageMs += safeDt;
    if (fx.missMarks[i].ageMs >= fx.missMarks[i].lifeMs) {
      fx.missMarks.splice(i, 1);
    }
  }

  for (let i = fx.comboPopups.length - 1; i >= 0; i -= 1) {
    const p = fx.comboPopups[i];
    p.ageMs += safeDt;
    if (p.ageMs >= p.lifeMs) {
      fx.comboPopups.splice(i, 1);
      continue;
    }
    p.y -= COMBO_RISE_PX_S * dtS;
  }
}

// --- En yuksek skor (localStorage, try/catch ile) ---

function getDefaultStorage() {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function loadBestScore(storage = getDefaultStorage()) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return 0;
    const raw = storage.getItem(BEST_SCORE_KEY);
    const val = Number.parseInt(raw, 10);
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score, storage = getDefaultStorage()) {
  const safeScore = Math.max(0, Math.floor(Number(score) || 0));
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem(BEST_SCORE_KEY, String(safeScore));
    return true;
  } catch {
    return false;
  }
}

// --- Arka plan offscreen onbellegi ---

let bgCache = null; // { w, h, canvas }

export function resetBgCache() {
  bgCache = null;
}

function makeOffscreen(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function paintBackground(bctx, width, height) {
  // Neon Arcade radyal zemin (neon-arcade.md §2)
  const bg = bctx.createRadialGradient(
    width * 0.5,
    height * 0.3,
    20,
    width * 0.5,
    height * 0.3,
    Math.max(width, height) * 0.78,
  );
  bg.addColorStop(0, '#2a0b5e');
  bg.addColorStop(0.55, '#0b0326');
  bg.addColorStop(1, '#05010f');
  bctx.fillStyle = bg;
  bctx.fillRect(0, 0, width, height);

  // Oyun icinde cok soluk (%15) alt perspektif izgara (meyveler one ciksin)
  const horizonY = height - 110;
  bctx.save();
  bctx.beginPath();
  bctx.rect(0, horizonY, width, height - horizonY);
  bctx.clip();

  const hLines = 7;
  for (let i = 1; i <= hLines; i += 1) {
    const t = i / hLines;
    const y = horizonY + t * t * (height - horizonY);
    bctx.strokeStyle = `rgba(255, 43, 214, ${(0.04 + 0.12 * t).toFixed(3)})`;
    bctx.lineWidth = 1;
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(width, y);
    bctx.stroke();
  }

  const vanishX = width * 0.5;
  for (let i = -12; i <= 12; i += 1) {
    const alpha = Math.max(0.03, 0.14 - Math.abs(i) * 0.008);
    bctx.strokeStyle = `rgba(34, 230, 255, ${alpha.toFixed(3)})`;
    bctx.lineWidth = 1;
    bctx.beginPath();
    bctx.moveTo(vanishX + i * 16, horizonY);
    bctx.lineTo(vanishX + i * 74, height);
    bctx.stroke();
  }
  bctx.restore();

  // Alt kenarda ince turuncu vurgu cizgisi (Peak Slice vurgusu)
  bctx.strokeStyle = 'rgba(255, 159, 28, 0.22)';
  bctx.lineWidth = 1.5;
  bctx.beginPath();
  bctx.moveTo(0, height - 2);
  bctx.lineTo(width, height - 2);
  bctx.stroke();
}

export function drawFruitBackground(ctx, width, height) {
  if (!bgCache || bgCache.w !== width || bgCache.h !== height) {
    const canvas = makeOffscreen(width, height);
    paintBackground(canvas.getContext('2d'), width, height);
    bgCache = { w: width, h: height, canvas };
  }
  ctx.drawImage(bgCache.canvas, 0, 0);
}

// --- Meyve ve bomba cizimleri ---

function drawAppleShape(ctx, r) {
  // Kirmizi govde
  ctx.fillStyle = '#dc2626';
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TWO_PI);
  ctx.fill();
  ctx.stroke();

  // Parlak yansima
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, -r * 0.3, r * 0.22, r * 0.34, -0.45, 0, TWO_PI);
  ctx.fill();

  // Kahverengi sap
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.85);
  ctx.quadraticCurveTo(r * 0.08, -r * 1.28, r * 0.22, -r * 1.38);
  ctx.stroke();

  // Yesil yaprak
  ctx.fillStyle = '#22c55e';
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(r * 0.32, -r * 1.06, r * 0.32, r * 0.16, -0.45, 0, TWO_PI);
  ctx.fill();
  ctx.stroke();
}

function drawOrangeShape(ctx, r) {
  // Turuncu govde
  ctx.fillStyle = '#f97316';
  ctx.strokeStyle = '#c2410c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TWO_PI);
  ctx.fill();
  ctx.stroke();

  // Kucuk nokta dokusu (gozenekler)
  ctx.fillStyle = 'rgba(154, 52, 18, 0.42)';
  const pores = [
    [-0.45, -0.25], [-0.2, -0.55], [0.22, -0.48], [0.5, -0.15],
    [-0.5, 0.22], [-0.12, 0.15], [0.28, 0.1], [0.46, 0.35],
    [-0.22, 0.55], [0.14, 0.52],
  ];
  for (const [px, py] of pores) {
    ctx.beginPath();
    ctx.arc(px * r, py * r, 1.8, 0, TWO_PI);
    ctx.fill();
  }

  // Ustte kucuk yesil sap noktasi
  ctx.fillStyle = '#16a34a';
  ctx.beginPath();
  ctx.arc(0, -r * 0.82, 3.2, 0, TWO_PI);
  ctx.fill();

  // Parlak yansima
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, -r * 0.32, r * 0.2, r * 0.3, -0.5, 0, TWO_PI);
  ctx.fill();
}

function drawWatermelonShape(ctx, r) {
  // Yesil govde
  ctx.fillStyle = '#16a34a';
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TWO_PI);
  ctx.fill();
  ctx.stroke();

  // Koyu yesil cizgiler (daire icine kirpilmis)
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r - 1, 0, TWO_PI);
  ctx.clip();

  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = Math.max(3, r * 0.12);
  ctx.lineCap = 'round';
  const offsets = [-0.62, -0.22, 0.22, 0.62];
  for (const ox of offsets) {
    ctx.beginPath();
    ctx.moveTo(ox * r, -r * 1.1);
    ctx.quadraticCurveTo((ox + 0.12) * r, 0, ox * r, r * 1.1);
    ctx.stroke();
  }
  ctx.restore();

  // Hafif parlaklik
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, -r * 0.32, r * 0.18, r * 0.34, -0.5, 0, TWO_PI);
  ctx.fill();
}

function drawLemonShape(ctx, r) {
  // Sari oval govde
  const rx = r * 1.18;
  const ry = r * 0.82;
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TWO_PI);
  ctx.fill();
  ctx.stroke();

  // Iki ucta kucuk limon cikintisi
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.arc(-rx * 0.96, 0, r * 0.18, 0, TWO_PI);
  ctx.arc(rx * 0.96, 0, r * 0.18, 0, TWO_PI);
  ctx.fill();

  // Parlak yansima
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.ellipse(-rx * 0.25, -ry * 0.32, rx * 0.32, ry * 0.2, -0.2, 0, TWO_PI);
  ctx.fill();
}

function drawBombShape(ctx, r, clockMs) {
  // Tehlike halesi (kolay fark edilsin)
  const pulse = 0.5 + 0.5 * Math.sin(clockMs * 0.018);
  ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 + 0.35 * pulse})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, r + 4 + pulse * 2.5, 0, TWO_PI);
  ctx.stroke();

  // Siyah govde
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  grad.addColorStop(0, '#475569');
  grad.addColorStop(0.45, '#1e293b');
  grad.addColorStop(1, '#020617');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TWO_PI);
  ctx.fill();
  ctx.stroke();

  // Govdede kirmizi uyari "X" isareti
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  const m = r * 0.34;
  ctx.beginPath();
  ctx.moveTo(-m, -m);
  ctx.lineTo(m, m);
  ctx.moveTo(m, -m);
  ctx.lineTo(-m, m);
  ctx.stroke();

  // Fitil yuvasi
  ctx.fillStyle = '#475569';
  ctx.fillRect(-5, -r - 4, 10, 7);

  // Fitil ipi
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, -r - 4);
  ctx.quadraticCurveTo(r * 0.35, -r * 1.45, r * 0.55, -r * 1.25);
  ctx.stroke();

  // Parlayan fitil kivilcimi
  const sx = r * 0.55;
  const sy = -r * 1.25;
  const sparkR = 5.5 + pulse * 3.5;

  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(sx, sy, sparkR, 0, TWO_PI);
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(sx, sy, sparkR * 0.55, 0, TWO_PI);
  ctx.fill();

  // Kivilcim isinlari
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TWO_PI + clockMs * 0.01;
    ctx.moveTo(sx + Math.cos(a) * (sparkR * 0.7), sy + Math.sin(a) * (sparkR * 0.7));
    ctx.lineTo(sx + Math.cos(a) * (sparkR * 1.6), sy + Math.sin(a) * (sparkR * 1.6));
  }
  ctx.stroke();
}

function drawFruits(ctx, fruits, clockMs) {
  for (const item of fruits) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);

    if (item.type === ITEM_TYPES.APPLE) {
      drawAppleShape(ctx, item.radius);
    } else if (item.type === ITEM_TYPES.ORANGE) {
      drawOrangeShape(ctx, item.radius);
    } else if (item.type === ITEM_TYPES.WATERMELON) {
      drawWatermelonShape(ctx, item.radius);
    } else if (item.type === ITEM_TYPES.LEMON) {
      drawLemonShape(ctx, item.radius);
    } else if (item.type === ITEM_TYPES.BOMB) {
      drawBombShape(ctx, item.radius, clockMs);
    }
    ctx.restore();
  }
}

// --- Kesilen yarimlar, damlaciklar, lekeler, patlama ---

function drawHalf(ctx, half) {
  const alpha = lifeAlpha(half.ageMs, half.lifeMs, HALF_FADE_RATIO);
  if (alpha <= 0) return;

  const palette = FRUIT_PALETTE[half.type] || FRUIT_PALETTE[ITEM_TYPES.APPLE];
  const r = half.radius;
  const startAngle = half.side < 0 ? Math.PI : 0;
  const endAngle = half.side < 0 ? TWO_PI : Math.PI;

  ctx.save();
  ctx.translate(half.x, half.y);
  ctx.rotate(half.rotation);
  ctx.globalAlpha = alpha;

  // Dis kabuk yarim daire
  ctx.fillStyle = palette.outer;
  ctx.strokeStyle = palette.outerDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (half.type === ITEM_TYPES.LEMON) {
    ctx.ellipse(0, 0, r * 1.15, r * 0.82, 0, startAngle, endAngle);
  } else {
    ctx.arc(0, 0, r, startAngle, endAngle);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Meyve ici
  const innerR = r * 0.82;
  if (half.type === ITEM_TYPES.WATERMELON) {
    // Beyaz ince kabuk + kirmizi ic + siyah cekirdekler
    ctx.fillStyle = '#dcfce7';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, startAngle, endAngle);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, startAngle, endAngle);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    const seedAngles = half.side < 0
      ? [Math.PI + 0.55, Math.PI + 1.15, Math.PI + 1.95, Math.PI + 2.55]
      : [0.55, 1.15, 1.95, 2.55];
    for (const sa of seedAngles) {
      ctx.beginPath();
      ctx.ellipse(Math.cos(sa) * r * 0.48, Math.sin(sa) * r * 0.48, 2.6, 1.5, sa, 0, TWO_PI);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = palette.inner;
    ctx.beginPath();
    if (half.type === ITEM_TYPES.LEMON) {
      ctx.ellipse(0, 0, r * 0.96, r * 0.66, 0, startAngle, endAngle);
    } else {
      ctx.arc(0, 0, innerR, startAngle, endAngle);
    }
    ctx.closePath();
    ctx.fill();

    // Portakal / limon dilim cizgileri
    if (half.type === ITEM_TYPES.ORANGE || half.type === ITEM_TYPES.LEMON) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const segs = 4;
      for (let i = 1; i < segs; i += 1) {
        const a = startAngle + (i / segs) * Math.PI;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * innerR * 0.92, Math.sin(a) * innerR * 0.78);
      }
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawStains(ctx, stains) {
  for (const s of stains) {
    const alpha = lifeAlpha(s.ageMs, s.lifeMs, 0.7) * STAIN_MAX_ALPHA;
    if (alpha <= 0) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius * 0.62, 0, TWO_PI);
    ctx.fill();
    for (const b of s.blobs) {
      ctx.beginPath();
      ctx.arc(s.x + b.dx, s.y + b.dy, b.r, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawDroplets(ctx, droplets) {
  for (const d of droplets) {
    const alpha = lifeAlpha(d.ageMs, d.lifeMs, 0.6);
    if (alpha <= 0) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.radius, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }
}

function drawExplosions(ctx, explosions) {
  for (const ex of explosions) {
    const t = clamp01(ex.ageMs / ex.lifeMs);
    const r = EXPLOSION_MAX_RADIUS_PX * easeOutCubic(t);
    const fade = 1 - t;
    if (fade <= 0) continue;

    ctx.save();
    ctx.translate(ex.x, ex.y);
    ctx.globalAlpha = fade;

    // Ic beyaz-turuncu parlama
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, r));
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.45, 'rgba(251, 146, 60, 0.65)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1, r), 0, TWO_PI);
    ctx.fill();

    // Genisleyen beyaz-turuncu patlama halkasi
    ctx.strokeStyle = '#fed7aa';
    ctx.lineWidth = Math.max(1.5, 7 * fade);
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, r), 0, TWO_PI);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, 3 * fade);
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, r * 0.72), 0, TWO_PI);
    ctx.stroke();

    ctx.restore();
  }
}

function drawMissMarks(ctx, missMarks) {
  for (const m of missMarks) {
    const alpha = lifeAlpha(m.ageMs, m.lifeMs, 0.75);
    if (alpha <= 0) continue;
    const s = MISS_MARK_SIZE_PX;

    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s, -s);
    ctx.lineTo(s, s);
    ctx.moveTo(s, -s);
    ctx.lineTo(-s, s);
    ctx.stroke();
    ctx.restore();
  }
}

function drawComboPopups(ctx, popups) {
  for (const p of popups) {
    const alpha = lifeAlpha(p.ageMs, p.lifeMs, 0.65);
    if (alpha <= 0) continue;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '400 24px Audiowide, sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(11, 3, 38, 0.9)';
    const label = `+${p.count} KOMBO`;
    ctx.strokeText(label, p.x, p.y);
    ctx.shadowColor = '#ff9f1c';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(label, p.x, p.y);
    ctx.restore();
  }
}

// --- Bicak izi ---

function drawBladeTrail(ctx, blade) {
  if (!blade || blade.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 1; i < blade.length; i += 1) {
    const prev = blade[i - 1];
    const curr = blade[i];
    const style = bladeSegmentStyle(i, blade.length, curr.ageMs, BLADE_TRAIL_MS);
    if (style.alpha <= 0.01) continue;

    // Acik mavi dis hale
    ctx.strokeStyle = `rgba(125, 211, 252, ${style.alpha * 0.55})`;
    ctx.lineWidth = style.width * 1.55;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.stroke();

    // Parlak beyaz cekirdek
    ctx.strokeStyle = `rgba(248, 250, 252, ${style.alpha})`;
    ctx.lineWidth = style.width * 0.72;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.stroke();
  }

  ctx.restore();
}

// --- Nisangah, HUD ve Oyun Bitti ---

function drawSmallCrosshair(ctx, aim) {
  if (!aim) return;
  ctx.save();
  ctx.translate(aim.x, aim.y);

  ctx.shadowColor = '#ff9f1c';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = 'rgba(233, 228, 255, 0.92)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, CROSSHAIR_RADIUS_PX, 0, TWO_PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-5, 0);
  ctx.moveTo(5, 0);
  ctx.lineTo(14, 0);
  ctx.moveTo(0, -14);
  ctx.lineTo(0, -5);
  ctx.moveTo(0, 5);
  ctx.lineTo(0, 14);
  ctx.stroke();

  ctx.shadowColor = '#22e6ff';
  ctx.fillStyle = '#22e6ff';
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, TWO_PI);
  ctx.fill();

  ctx.restore();
}

function drawHeart(ctx, x, y, size, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.35);
  ctx.bezierCurveTo(-size, -size * 0.35, -size * 0.5, -size, 0, -size * 0.35);
  ctx.bezierCurveTo(size * 0.5, -size, size, -size * 0.35, 0, size * 0.35);
  ctx.closePath();

  if (filled) {
    ctx.shadowColor = '#ff4d6d';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ff4d6d';
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(185, 176, 230, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 77, 109, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

function drawHud(ctx, state, bestScore) {
  const { width } = state;
  ctx.save();

  // Sol ust: 5 kalp
  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.textAlign = 'left';
  ctx.fillText('CAN', 20, 22);
  for (let i = 0; i < state.maxLives; i += 1) {
    drawHeart(ctx, 28 + i * 24, 40, 10, i < state.lives);
  }

  // Orta ust: Seviye + oyun adi (turuncu vurgu)
  ctx.textAlign = 'center';
  ctx.font = '400 18px Audiowide, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ff9f1c';
  ctx.shadowBlur = 10;
  ctx.fillText(`SEVİYE ${state.level}`, width / 2, 28);
  ctx.shadowBlur = 0;

  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#ff9f1c';
  ctx.fillText('MEYVE KILICI', width / 2, 46);

  // Sag ust: Skor + En yuksek skor (sag ustteki HTML baglanti rozetinin altinda)
  ctx.textAlign = 'right';
  ctx.font = '700 12px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.fillText('SKOR', width - 20, 62);

  ctx.font = '400 24px Audiowide, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 12;
  ctx.fillText(String(state.score).padStart(5, '0'), width - 20, 88);
  ctx.shadowBlur = 0;

  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.fillText(`EN YÜKSEK: ${bestScore}`, width - 20, 108);

  ctx.restore();
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawGameOverOverlay(ctx, state, bestScore, isNewBest, chooser) {
  const { width, height } = state;

  ctx.save();
  ctx.fillStyle = 'rgba(5, 1, 15, 0.84)';
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 24;
  ctx.font = '400 46px Audiowide, sans-serif';
  ctx.fillText('OYUN BİTTİ', width / 2, height / 2 - 48);
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffd23f';
  ctx.font = '400 20px Audiowide, sans-serif';
  ctx.fillText(`SKOR: ${state.score}   ·   EN YÜKSEK: ${bestScore}`, width / 2, height / 2 - 4);

  if (isNewBest) {
    ctx.fillStyle = '#ffd23f';
    ctx.shadowColor = '#ff9f1c';
    ctx.shadowBlur = 12;
    ctx.font = '400 18px Audiowide, sans-serif';
    ctx.fillText('Yeni rekor!', width / 2, height / 2 + 30);
    ctx.shadowBlur = 0;
  } else {
    ctx.fillStyle = '#b9b0e6';
    ctx.font = '700 16px Rajdhani, sans-serif';
    ctx.fillText(`Seviye ${state.level}`, width / 2, height / 2 + 28);
  }

  // Dugmeler (Tekrar / Menu) - Neon Arcade kart stili, turuncu Peak Slice vurgusu
  if (chooser) {
    for (let i = 0; i < chooser.items.length; i += 1) {
      const item = chooser.items[i];
      const { x, y, w, h } = item.rect;
      const isFocused = i === chooser.focusedIndex;
      const isHovered = i === chooser.hoveredIndex;
      const accent = isHovered ? '#ffd23f' : '#ff9f1c';

      ctx.save();
      if (isFocused) {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 18;
      }
      drawRoundedRect(ctx, x, y, w, h, 12);
      ctx.fillStyle = 'rgba(18, 6, 55, 0.88)';
      ctx.fill();
      ctx.lineWidth = isFocused ? 2.2 : 1.6;
      ctx.strokeStyle = isFocused ? accent : '#3b2a7a';
      ctx.stroke();
      ctx.restore();

      ctx.font = '700 17px Rajdhani, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isFocused ? '#ffffff' : '#b9b0e6';
      ctx.fillText(item.label, x + w / 2, y + h / 2 + 1);
    }
  }

  ctx.restore();
}

/**
 * Peak Slice sahnesinin tamamini cizer.
 */
export function renderFruitScene(
  ctx,
  state,
  fx,
  { bestScore = 0, isNewBest = false, chooser = null, aim = null } = {},
) {
  const { width, height } = state;
  const activeAim = aim || state.aim;

  ctx.save();

  // Bomba patlamasi ekran sarsintisi
  if (fx && fx.shakeMs > 0) {
    const ratio = fx.shakeMs / SHAKE_DURATION_MS;
    const amp = SHAKE_AMPLITUDE_PX * ratio;
    const sx = Math.sin(fx.clockMs * 0.09) * amp;
    const sy = Math.cos(fx.clockMs * 0.11) * amp;
    ctx.translate(sx, sy);
  }

  drawFruitBackground(ctx, width, height);

  if (fx) {
    drawStains(ctx, fx.stains);
  }

  drawFruits(ctx, state.fruits, fx ? fx.clockMs : state.timeMs);

  if (fx) {
    for (const half of fx.halves) {
      drawHalf(ctx, half);
    }
    drawDroplets(ctx, fx.droplets);
    drawExplosions(ctx, fx.explosions);
    drawMissMarks(ctx, fx.missMarks);
    drawComboPopups(ctx, fx.comboPopups);
  }

  drawBladeTrail(ctx, state.blade);

  ctx.restore();

  drawHud(ctx, state, bestScore);

  if (state.gameOver) {
    drawGameOverOverlay(ctx, state, bestScore, isNewBest, chooser);
  }

  // Kucuk nisangah her zaman gorunur
  drawSmallCrosshair(ctx, activeAim);
}
