// frenzy_render.js - Neon Frenzy Canvas cizimi: gercekci baliklar, kopekbaliklari ve 3D donus animasyonu.
// Tum gorseller Canvas sekilleriyle uretilir; dis kutuphane veya resim yoktur.

import {
  DASH_COOLDOWN_MS,
  getOceanBounds,
  getPlayerTierInfo,
} from './frenzy_logic.js';

export const BEST_SCORE_KEY = 'peakdetect.neonfrenzy.best'; // localStorage anahtari

export const BUBBLE_LIFE_MS = 680;           // yeme kabarcigi omru (ms)
export const RING_LIFE_MS = 520;             // sok halkasi omru (ms)
export const POPUP_LIFE_MS = 920;            // yuzen puan/uyari yazisi omru (ms)
export const SHAKE_DURATION_MS = 280;        // hasarda ekran sarsintisi suresi (ms)

export const BUBBLE_COUNT_EAT = 10;          // balik yeme kabarcik sayisi
export const BUBBLE_COUNT_DAMAGE = 18;       // hasar parcacik sayisi
export const SHAKE_AMPLITUDE_PX = 9;         // sarsinti genligi (px)
export const POPUP_RISE_PX_S = 54;           // yuzen yazi yukari hizi (px/s)

export const MAX_BUBBLES = 130;              // en fazla efekt parcacigi (adet)
export const MAX_RINGS = 16;                 // en fazla sok halkasi (adet)
export const MAX_POPUPS = 14;                // en fazla yuzen yazi (adet)

const TWO_PI = Math.PI * 2;

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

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

function lifeAlpha(ageMs, lifeMs, fadeRatio = 1) {
  if (!Number.isFinite(ageMs) || !Number.isFinite(lifeMs) || lifeMs <= 0) return 0;
  if (ageMs < 0 || ageMs >= lifeMs) return 0;
  const ratio = clamp(fadeRatio, 0.01, 1);
  const fadeStart = lifeMs * (1 - ratio);
  if (ageMs <= fadeStart) return 1;
  return clamp01((lifeMs - ageMs) / (lifeMs - fadeStart));
}

function addWithLimit(list, items, maxCount) {
  for (const item of items) {
    list.push(item);
  }
  if (list.length > maxCount) {
    list.splice(0, list.length - maxCount);
  }
}

export function createFrenzyEffects(seed = 1) {
  const rng = makeRenderRng(seed);
  const ambientBubbles = [];
  for (let i = 0; i < 28; i += 1) {
    ambientBubbles.push({
      x: rng() * 960,
      y: 70 + rng() * 520,
      r: 1.8 + rng() * 3.8,
      vy: 14 + rng() * 28,
      phase: rng() * TWO_PI,
    });
  }
  return {
    rngState: (Number(seed) >>> 0) || 1,
    clockMs: 0,
    shakeMs: 0,
    bubbles: [],
    rings: [],
    popups: [],
    ambientBubbles,
  };
}

export function spawnBurstBubbles(x, y, color, seed, count = BUBBLE_COUNT_EAT) {
  const rng = makeRenderRng(seed);
  const list = [];
  for (let i = 0; i < count; i += 1) {
    const a = rng() * TWO_PI;
    const speed = 50 + rng() * 155;
    list.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 35,
      radius: 2 + rng() * 3.8,
      color,
      ageMs: 0,
      lifeMs: BUBBLE_LIFE_MS * (0.65 + rng() * 0.45),
    });
  }
  return list;
}

export function ingestFrenzyEvents(fx, state) {
  if (!fx || !state) return;

  if (Array.isArray(state.eatEvents)) {
    for (const ev of state.eatEvents) {
      addWithLimit(fx.bubbles, spawnBurstBubbles(ev.x, ev.y, ev.color, nextFxSeed(fx), BUBBLE_COUNT_EAT), MAX_BUBBLES);
      addWithLimit(
        fx.rings,
        [{ x: ev.x, y: ev.y, color: ev.mult > 1 ? '#ffd23f' : '#7dd3fc', maxR: 32, ageMs: 0, lifeMs: RING_LIFE_MS }],
        MAX_RINGS,
      );
      const label = ev.mult === 3 ? `+${ev.points} ×3!` : ev.mult === 2 ? `+${ev.points} ×2` : `+${ev.points}`;
      addWithLimit(
        fx.popups,
        [{ x: ev.x, y: ev.y - 10, text: label, color: ev.mult > 1 ? '#ffd23f' : '#e9e4ff', ageMs: 0, lifeMs: POPUP_LIFE_MS }],
        MAX_POPUPS,
      );
    }
  }

  if (Array.isArray(state.growthEvents)) {
    for (const ev of state.growthEvents) {
      addWithLimit(fx.bubbles, spawnBurstBubbles(ev.x, ev.y, ev.color, nextFxSeed(fx), 22), MAX_BUBBLES);
      addWithLimit(
        fx.rings,
        [{ x: ev.x, y: ev.y, color: '#ffd23f', maxR: 112, ageMs: 0, lifeMs: RING_LIFE_MS * 1.4 }],
        MAX_RINGS,
      );
      addWithLimit(
        fx.popups,
        [{ x: ev.x, y: ev.y - 28, text: `BÜYÜDÜN! · ${ev.name}`, color: '#ffd23f', ageMs: 0, lifeMs: POPUP_LIFE_MS * 1.45 }],
        MAX_POPUPS,
      );
    }
  }

  if (Array.isArray(state.aggroEvents)) {
    for (const ev of state.aggroEvents) {
      addWithLimit(
        fx.popups,
        [{ x: ev.x, y: ev.y, text: '!', color: '#ff4d6d', ageMs: 0, lifeMs: 520 }],
        MAX_POPUPS,
      );
    }
  }

  if (Array.isArray(state.bonusEvents)) {
    for (const ev of state.bonusEvents) {
      const col = ev.kind === 'star' ? '#39ff88' : '#ffd23f';
      addWithLimit(fx.bubbles, spawnBurstBubbles(ev.x, ev.y, col, nextFxSeed(fx), 14), MAX_BUBBLES);
      addWithLimit(
        fx.popups,
        [{ x: ev.x, y: ev.y - 12, text: ev.label, color: col, ageMs: 0, lifeMs: POPUP_LIFE_MS * 1.15 }],
        MAX_POPUPS,
      );
    }
  }

  if (Array.isArray(state.damageEvents) && state.damageEvents.length > 0) {
    fx.shakeMs = SHAKE_DURATION_MS;
    for (const ev of state.damageEvents) {
      addWithLimit(fx.bubbles, spawnBurstBubbles(ev.x, ev.y, '#ff4d6d', nextFxSeed(fx), BUBBLE_COUNT_DAMAGE), MAX_BUBBLES);
      addWithLimit(
        fx.rings,
        [{ x: ev.x, y: ev.y, color: '#ff4d6d', maxR: 76, ageMs: 0, lifeMs: RING_LIFE_MS }],
        MAX_RINGS,
      );
      addWithLimit(
        fx.popups,
        [{ x: ev.x, y: ev.y - 16, text: ev.cause === 'mine' ? 'MAYIN!' : 'ISIRILDIN!', color: '#ff4d6d', ageMs: 0, lifeMs: POPUP_LIFE_MS }],
        MAX_POPUPS,
      );
    }
  }
}

export function stepFrenzyEffects(fx, dtMs) {
  if (!fx) return;
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  if (dt === 0) return;

  const dtS = dt / 1000;
  fx.clockMs += dt;
  fx.shakeMs = Math.max(0, fx.shakeMs - dt);

  for (const ab of fx.ambientBubbles) {
    ab.y -= ab.vy * dtS;
    ab.x += Math.sin(fx.clockMs * 0.002 + ab.phase) * 9 * dtS;
    if (ab.y < 66) {
      ab.y = 596;
    }
  }

  for (let i = fx.bubbles.length - 1; i >= 0; i -= 1) {
    const b = fx.bubbles[i];
    b.ageMs += dt;
    if (b.ageMs >= b.lifeMs) {
      fx.bubbles.splice(i, 1);
      continue;
    }
    b.x += b.vx * dtS;
    b.y += b.vy * dtS;
    b.vx *= Math.pow(0.25, dtS);
    b.vy -= 42 * dtS;
  }

  for (let i = fx.rings.length - 1; i >= 0; i -= 1) {
    const r = fx.rings[i];
    r.ageMs += dt;
    if (r.ageMs >= r.lifeMs) {
      fx.rings.splice(i, 1);
    }
  }

  for (let i = fx.popups.length - 1; i >= 0; i -= 1) {
    const p = fx.popups[i];
    p.ageMs += dt;
    if (p.ageMs >= p.lifeMs) {
      fx.popups.splice(i, 1);
      continue;
    }
    p.y -= POPUP_RISE_PX_S * dtS;
  }
}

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
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    const clean = Math.max(0, Math.floor(Number(score) || 0));
    storage.setItem(BEST_SCORE_KEY, String(clean));
    return true;
  } catch {
    return false;
  }
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawHeart(ctx, cx, cy, size, filled) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.38);
  ctx.bezierCurveTo(-size * 0.95, -size * 0.2, -size * 0.55, -size * 0.9, 0, -size * 0.34);
  ctx.bezierCurveTo(size * 0.55, -size * 0.9, size * 0.95, -size * 0.2, 0, size * 0.38);
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = '#ff4d6d';
    ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(255, 77, 109, 0.38)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
}

function drawOceanBackdrop(ctx, width, height, bounds, fx) {
  ctx.save();
  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#0a3560');
    grad.addColorStop(0.28, '#082147');
    grad.addColorStop(0.7, '#061232');
    grad.addColorStop(1, '#04081c');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = '#082147';
  }
  ctx.fillRect(0, 0, width, height);

  // Su yuzeyinden suzulen hacimsel gunes isiklari
  const t = (fx?.clockMs || 0) * 0.00055;
  for (let i = 0; i < 5; i += 1) {
    const topX = 110 + i * 200 + Math.sin(t + i * 1.3) * 32;
    if (typeof ctx.createLinearGradient === 'function') {
      const ray = ctx.createLinearGradient(topX, bounds.minY, topX + 35, height);
      ray.addColorStop(0, 'rgba(125, 228, 255, 0.10)');
      ray.addColorStop(0.55, 'rgba(56, 189, 248, 0.04)');
      ray.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = ray;
    } else {
      ctx.fillStyle = 'rgba(125, 228, 255, 0.05)';
    }
    ctx.beginPath();
    ctx.moveTo(topX - 24, bounds.minY);
    ctx.lineTo(topX + 26, bounds.minY);
    ctx.lineTo(topX + 108, height);
    ctx.lineTo(topX - 58, height);
    ctx.closePath();
    ctx.fill();
  }

  // Arka plan resif / kayalik katmani (uzak derinlik)
  ctx.fillStyle = 'rgba(6, 20, 48, 0.72)';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height - 56);
  ctx.quadraticCurveTo(130, height - 108, 270, height - 52);
  ctx.quadraticCurveTo(430, height - 92, 580, height - 48);
  ctx.quadraticCurveTo(750, height - 110, width, height - 46);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // On deniz tabani kum + yosun siluetleri
  ctx.fillStyle = 'rgba(4, 10, 28, 0.9)';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height - 26);
  ctx.quadraticCurveTo(180, height - 46, 360, height - 22);
  ctx.quadraticCurveTo(560, height - 42, 760, height - 20);
  ctx.quadraticCurveTo(880, height - 34, width, height - 18);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // Dalgalanan su alti yosunlari
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.22)';
  ctx.lineWidth = 3;
  const kelpSpots = [78, 102, 268, 496, 742, 864, 888];
  for (let i = 0; i < kelpSpots.length; i += 1) {
    const kx = kelpSpots[i];
    const h = 44 + (i % 3) * 18;
    const sway = Math.sin(t * 2.2 + i * 1.1) * 10;
    ctx.beginPath();
    ctx.moveTo(kx, height - 14);
    ctx.quadraticCurveTo(kx + sway, height - 14 - h * 0.55, kx - sway * 0.5, height - 14 - h);
    ctx.stroke();
  }

  // 3D isiltili ortam kabarciklari
  if (fx && Array.isArray(fx.ambientBubbles)) {
    for (const ab of fx.ambientBubbles) {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(ab.x, ab.y, ab.r, 0, TWO_PI);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.arc(ab.x - ab.r * 0.32, ab.y - ab.r * 0.32, Math.max(0.7, ab.r * 0.28), 0, TWO_PI);
      ctx.fill();
    }
  }

  // Okyanus cercevesi
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(bounds.minX, bounds.minY, bounds.width, bounds.height);
  ctx.restore();
}

function getFishPalette(kind, isPlayer, tier) {
  if (isPlayer) {
    if (tier === 1) {
      return {
        bodyStyle: 'clown',
        top: '#ff5a1f',
        mid: '#ff8a3d',
        belly: '#fff1df',
        fin: '#ff6b2b',
        finEdge: '#1e1b2e',
        accent: '#ffffff',
        eyeIris: '#fde047',
      };
    }
    if (tier === 2) {
      return {
        bodyStyle: 'angelfish',
        top: '#f59e0b',
        mid: '#fde047',
        belly: '#fef9c3',
        fin: '#fb923c',
        finEdge: '#78350f',
        accent: '#1f2937',
        eyeIris: '#38bdf8',
      };
    }
    if (tier === 3) {
      return {
        bodyStyle: 'dorado',
        top: '#0ea5e9',
        mid: '#2dd4bf',
        belly: '#fef08a',
        fin: '#38bdf8',
        finEdge: '#0369a1',
        accent: '#fde047',
        eyeIris: '#fef08a',
      };
    }
    if (tier === 4) {
      return {
        bodyStyle: 'shark',
        sharkVariant: 'reef_player',
        top: '#0f766e',
        mid: '#2dd4bf',
        belly: '#e6fffa',
        fin: '#115e59',
        finEdge: '#5eead4',
        accent: '#042f2e',
        eyeIris: '#fef08a',
      };
    }
    return {
      bodyStyle: 'shark',
      sharkVariant: 'orca',
      top: '#0f172a',
      mid: '#1e293b',
      belly: '#f8fafc',
      fin: '#0f172a',
      finEdge: '#38bdf8',
      accent: '#f8fafc',
      eyeIris: '#38bdf8',
    };
  }

  if (kind === 'sardine') {
    return {
      bodyStyle: 'sardine',
      top: '#1d4ed8',
      mid: '#7dd3fc',
      belly: '#f0f9ff',
      fin: 'rgba(186, 230, 253, 0.72)',
      finEdge: '#38bdf8',
      accent: '#bae6fd',
      eyeIris: '#e0f2fe',
    };
  }
  if (kind === 'angelfish') {
    return {
      bodyStyle: 'angelfish',
      top: '#d97706',
      mid: '#fbbf24',
      belly: '#fef3c7',
      fin: '#f59e0b',
      finEdge: '#451a03',
      accent: '#1e1b4b',
      eyeIris: '#fde68a',
    };
  }
  if (kind === 'reef_shark') {
    return {
      bodyStyle: 'shark',
      sharkVariant: 'reef',
      top: '#475569',
      mid: '#7b8fa6',
      belly: '#e2e8f0',
      fin: '#475569',
      finEdge: '#1e293b',
      accent: '#1e293b',
      eyeIris: '#cbd5e1',
    };
  }
  if (kind === 'tiger_shark') {
    return {
      bodyStyle: 'shark',
      sharkVariant: 'tiger',
      top: '#334155',
      mid: '#64748b',
      belly: '#dbeafe',
      fin: '#334155',
      finEdge: '#0f172a',
      accent: '#1e293b',
      eyeIris: '#fbbf24',
    };
  }
  if (kind === 'great_white') {
    return {
      bodyStyle: 'shark',
      sharkVariant: 'great_white',
      top: '#374151',
      mid: '#6b7280',
      belly: '#f8fafc',
      fin: '#374151',
      finEdge: '#111827',
      accent: '#111827',
      eyeIris: '#f8fafc',
    };
  }
  return {
    bodyStyle: 'shark',
    sharkVariant: 'megalodon',
    top: '#1e293b',
    mid: '#475569',
    belly: '#cbd5e1',
    fin: '#1e293b',
    finEdge: '#991b1b',
    accent: '#ef4444',
    eyeIris: '#ef4444',
  };
}

function traceBodyPath(ctx, r, bodyStyle) {
  ctx.beginPath();
  if (bodyStyle === 'shark') {
    // Gercekci hidrodinamik kopekbaligi govdesi (sivri burun, kasli sirt, ince kuyruk sapi)
    ctx.moveTo(r * 1.42, r * 0.04);
    ctx.bezierCurveTo(r * 1.15, -r * 0.34, r * 0.42, -r * 0.56, -r * 0.25, -r * 0.44);
    ctx.bezierCurveTo(-r * 0.72, -r * 0.36, -r * 1.05, -r * 0.16, -r * 1.24, -r * 0.09);
    ctx.lineTo(-r * 1.24, r * 0.11);
    ctx.bezierCurveTo(-r * 1.0, r * 0.19, -r * 0.65, r * 0.35, -r * 0.12, r * 0.43);
    ctx.bezierCurveTo(r * 0.45, r * 0.49, r * 0.96, r * 0.35, r * 1.42, r * 0.04);
    ctx.closePath();
  } else if (bodyStyle === 'angelfish') {
    // Uzun yuksek melek baligi elmas govdesi
    ctx.moveTo(r * 1.05, 0);
    ctx.bezierCurveTo(r * 0.68, -r * 0.62, r * 0.06, -r * 0.96, -r * 0.42, -r * 0.74);
    ctx.bezierCurveTo(-r * 0.75, -r * 0.56, -r * 0.92, -r * 0.22, -r * 0.96, 0);
    ctx.bezierCurveTo(-r * 0.92, r * 0.22, -r * 0.75, r * 0.56, -r * 0.42, r * 0.74);
    ctx.bezierCurveTo(r * 0.06, r * 0.96, r * 0.68, r * 0.62, r * 1.05, 0);
    ctx.closePath();
  } else if (bodyStyle === 'sardine') {
    // Ince zarif sardalya / hamsi
    ctx.moveTo(r * 1.22, 0);
    ctx.bezierCurveTo(r * 0.75, -r * 0.46, -r * 0.35, -r * 0.46, -r * 1.02, -r * 0.1);
    ctx.lineTo(-r * 1.02, r * 0.1);
    ctx.bezierCurveTo(-r * 0.35, r * 0.46, r * 0.75, r * 0.46, r * 1.22, 0);
    ctx.closePath();
  } else {
    // Tropikal mercan / palyaco / dorado govdesi
    const hScale = bodyStyle === 'dorado' ? 0.62 : 0.72;
    const lenScale = bodyStyle === 'dorado' ? 1.28 : 1.12;
    ctx.moveTo(r * lenScale, r * 0.02);
    ctx.bezierCurveTo(r * 0.8, -r * hScale, -r * 0.2, -r * (hScale * 1.06), -r * 0.98, -r * 0.14);
    ctx.lineTo(-r * 0.98, r * 0.14);
    ctx.bezierCurveTo(-r * 0.2, r * (hScale * 1.06), r * 0.8, r * hScale, r * lenScale, r * 0.02);
    ctx.closePath();
  }
}

/**
 * Gercekci anatomik balik / kopekbaligi cizer ve turnScale (-1..+1) ile 3D donus uygular.
 */
function drawRealisticFish(ctx, opts) {
  const {
    x,
    y,
    r,
    facing = 1,
    turnScale,
    pitchAngle = 0,
    swimPhase = 0,
    kind = 'sardine',
    tier = 0,
    isPlayer = false,
    isPredator = false,
    isChasing = false,
    chomp = false,
  } = opts;

  const palette = getFishPalette(kind, isPlayer, tier);
  const isShark = palette.bodyStyle === 'shark';

  // 3D donus projeksiyonu: turnScale +1 <-> -1 arasi akici gecerken govde kagit gibi sifirlanmaz
  const ts = Number.isFinite(turnScale) ? clamp(turnScale, -1, 1) : (facing >= 0 ? 1 : -1);
  const dir = ts >= 0 ? 1 : -1;
  const profile = Math.abs(ts);               // 1 = tam yan profil, 0 = bize donuk (on gorunum)
  const frontness = 1 - profile;              // 0 = yan, 1 = donus ortasi 3D on gorunum
  const horizScale = dir * (0.34 + 0.66 * profile);
  const bulgeY = 1 + frontness * 0.12;
  const effPitch = clamp(pitchAngle, -0.4, 0.4) * profile;
  const wag = Math.sin(swimPhase) * r * (isShark ? 0.24 : 0.28);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir * effPitch);
  ctx.scale(horizScale, bulgeY);

  // Saldiran kopekbaliginda hafif kirmizi tehlike parlamasi; oyuncuda yumusak vurgu
  if (isChasing) {
    ctx.shadowColor = 'rgba(255, 59, 92, 0.85)';
    ctx.shadowBlur = 18;
  } else if (isPlayer) {
    ctx.shadowColor = 'rgba(125, 228, 255, 0.45)';
    ctx.shadowBlur = 10;
  }

  // 1) Uzak taraftaki gogus yuzgeci (3D donuste karsi taraftan gorunur!)
  if (frontness > 0.14) {
    ctx.save();
    ctx.globalAlpha = clamp01((frontness - 0.14) * 1.4) * 0.88;
    ctx.fillStyle = palette.fin;
    ctx.beginPath();
    ctx.moveTo(r * 0.12, r * 0.2);
    ctx.quadraticCurveTo(r * 0.65, r * 0.56, r * 0.92, r * 0.44);
    ctx.quadraticCurveTo(r * 0.62, r * 0.18, r * 0.2, r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 2) Kuyruk yuzgeci (govdenin arkasinda; 3D donuste geriye dogru kavislenir)
  const tailBaseX = isShark ? -r * 1.18 : -r * 0.92;
  const tailWag = wag + frontness * r * 0.35;
  ctx.save();
  ctx.fillStyle = palette.fin;
  ctx.beginPath();
  if (isShark) {
    // Kopekbaligi ikonik asimetrik hilal kuyrugu (ust lob uzun!)
    ctx.moveTo(tailBaseX, -r * 0.1);
    ctx.quadraticCurveTo(tailBaseX - r * 0.32, -r * 0.42, tailBaseX - r * 0.72, -r * 0.92 + tailWag * 0.65);
    ctx.quadraticCurveTo(tailBaseX - r * 0.44, -r * 0.16, tailBaseX - r * 0.34, tailWag * 0.25);
    ctx.quadraticCurveTo(tailBaseX - r * 0.42, r * 0.26, tailBaseX - r * 0.56, r * 0.58 + tailWag * 0.65);
    ctx.quadraticCurveTo(tailBaseX - r * 0.26, r * 0.28, tailBaseX, r * 0.12);
    ctx.closePath();
  } else if (palette.bodyStyle === 'sardine' || palette.bodyStyle === 'dorado') {
    // Catal kuyruk
    ctx.moveTo(tailBaseX, -r * 0.1);
    ctx.lineTo(tailBaseX - r * 0.68, -r * 0.56 + tailWag * 0.7);
    ctx.lineTo(tailBaseX - r * 0.36, tailWag * 0.25);
    ctx.lineTo(tailBaseX - r * 0.68, r * 0.56 + tailWag * 0.7);
    ctx.lineTo(tailBaseX, r * 0.1);
    ctx.closePath();
  } else {
    // Yelpaze mercan kuyrugu
    ctx.moveTo(tailBaseX, -r * 0.12);
    ctx.quadraticCurveTo(tailBaseX - r * 0.55, -r * 0.58 + tailWag * 0.6, tailBaseX - r * 0.62, tailWag * 0.4);
    ctx.quadraticCurveTo(tailBaseX - r * 0.55, r * 0.58 + tailWag * 0.6, tailBaseX, r * 0.12);
    ctx.closePath();
  }
  ctx.fill();
  ctx.strokeStyle = palette.finEdge;
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.stroke();
  ctx.restore();

  // 3) Sirt ve alt yuzgecler (govdeden once cizilir ki eklem yeri dogal dursun)
  ctx.save();
  ctx.fillStyle = palette.fin;
  ctx.strokeStyle = palette.finEdge;
  ctx.lineWidth = Math.max(1, r * 0.04);
  if (isShark) {
    // Ana kopekbaligi sirt yuzgeci (geriye egik, sivri)
    ctx.beginPath();
    ctx.moveTo(r * 0.24, -r * 0.44);
    ctx.quadraticCurveTo(-r * 0.02, -r * 1.18, -r * 0.34, -r * 1.12);
    ctx.quadraticCurveTo(-r * 0.18, -r * 0.64, -r * 0.36, -r * 0.39);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Kucuk ikinci arka sirt yuzgeci
    ctx.beginPath();
    ctx.moveTo(-r * 0.64, -r * 0.28);
    ctx.lineTo(-r * 0.84, -r * 0.52);
    ctx.lineTo(-r * 0.9, -r * 0.2);
    ctx.closePath();
    ctx.fill();

    // Alt pelvik yuzgec
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, r * 0.34);
    ctx.lineTo(-r * 0.66, r * 0.58);
    ctx.lineTo(-r * 0.72, r * 0.25);
    ctx.closePath();
    ctx.fill();
  } else if (palette.bodyStyle === 'angelfish') {
    // Melek baligi uzun suzulen ust & alt yuzgecler
    ctx.beginPath();
    ctx.moveTo(r * 0.15, -r * 0.72);
    ctx.quadraticCurveTo(-r * 0.28, -r * 1.48, -r * 0.94, -r * 1.24);
    ctx.quadraticCurveTo(-r * 0.56, -r * 0.82, -r * 0.58, -r * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(r * 0.15, r * 0.72);
    ctx.quadraticCurveTo(-r * 0.28, r * 1.48, -r * 0.94, r * 1.24);
    ctx.quadraticCurveTo(-r * 0.56, r * 0.82, -r * 0.58, r * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Normal ust sirt yuzgeci
    ctx.beginPath();
    ctx.moveTo(r * 0.3, -r * 0.55);
    ctx.quadraticCurveTo(-r * 0.08, -r * 1.05, -r * 0.56, -r * 0.72);
    ctx.quadraticCurveTo(-r * 0.45, -r * 0.42, -r * 0.52, -r * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 4) 3D Golgeli Ana Govde
  ctx.save();
  traceBodyPath(ctx, r, palette.bodyStyle);

  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(0, -r * 0.75, 0, r * 0.72);
    grad.addColorStop(0, palette.top);
    grad.addColorStop(isShark ? 0.56 : 0.52, palette.mid);
    grad.addColorStop(isShark ? 0.64 : 0.82, palette.belly);
    grad.addColorStop(1, palette.belly);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = palette.mid;
  }
  ctx.fill();
  ctx.shadowBlur = 0;

  // Govde icindeki desenler & 3D isik yansimasi (govdeye kirpilmis!)
  ctx.save();
  ctx.clip();

  // Tur desenleri
  if (palette.bodyStyle === 'clown') {
    // Palyaco baligi 3 beyaz + koyu kenarli serit
    const bars = [0.46, -0.08, -0.58];
    for (const bx of bars) {
      ctx.fillStyle = '#1e1b2e';
      ctx.fillRect(r * bx - r * 0.14, -r, r * 0.28, r * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(r * bx - r * 0.1, -r, r * 0.2, r * 2);
    }
  } else if (palette.bodyStyle === 'angelfish') {
    // Melek baligi dikey mercan seritleri
    ctx.fillStyle = 'rgba(24, 24, 52, 0.72)';
    ctx.fillRect(r * 0.36, -r, r * 0.16, r * 2);
    ctx.fillRect(-r * 0.12, -r, r * 0.2, r * 2);
    ctx.fillRect(-r * 0.58, -r, r * 0.16, r * 2);
  } else if (palette.bodyStyle === 'sardine') {
    // Sardalya gumus yan cizgi pariltisi
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.fillRect(-r * 1.1, -r * 0.08, r * 2.3, r * 0.14);
  } else if (palette.sharkVariant === 'tiger') {
    // Kaplan kopekbaligi koyu dikey cizgileri
    ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
    for (let i = 0; i < 6; i += 1) {
      const sx = r * (0.45 - i * 0.26);
      ctx.beginPath();
      ctx.moveTo(sx, -r * 0.6);
      ctx.lineTo(sx + r * 0.09, -r * 0.6);
      ctx.lineTo(sx - r * 0.02, r * 0.1);
      ctx.closePath();
      ctx.fill();
    }
  } else if (palette.sharkVariant === 'orca') {
    // Orka ikonik beyaz goz yamasi + gri eyer yamasi
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    if (typeof ctx.ellipse === 'function') {
      ctx.ellipse(r * 0.58, -r * 0.18, r * 0.22, r * 0.1, -0.15, 0, TWO_PI);
    } else {
      ctx.arc(r * 0.58, -r * 0.18, r * 0.14, 0, TWO_PI);
    }
    ctx.fill();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.beginPath();
    if (typeof ctx.ellipse === 'function') {
      ctx.ellipse(-r * 0.32, -r * 0.28, r * 0.26, r * 0.16, 0.25, 0, TWO_PI);
    } else {
      ctx.arc(-r * 0.32, -r * 0.28, r * 0.18, 0, TWO_PI);
    }
    ctx.fill();
  } else if (palette.sharkVariant === 'megalodon') {
    // Megalodon savas yara izleri
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
    ctx.lineWidth = Math.max(1.5, r * 0.045);
    ctx.beginPath();
    ctx.moveTo(r * 0.15, -r * 0.35);
    ctx.lineTo(-r * 0.12, r * 0.05);
    ctx.moveTo(r * 0.02, -r * 0.38);
    ctx.lineTo(-r * 0.24, r * 0.0);
    ctx.stroke();
  }

  // 3D ust isik parlakligi (specular highlight — donus acisina gore kayar)
  const specX = r * (0.18 + frontness * 0.22);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(specX, -r * 0.24, r * 0.64, r * 0.16, -0.06, 0, TWO_PI);
  } else {
    ctx.arc(specX, -r * 0.24, r * 0.24, 0, TWO_PI);
  }
  ctx.fill();

  // 3D alt karin derinlik golgesi
  ctx.fillStyle = 'rgba(2, 6, 23, 0.24)';
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(-r * 0.05, r * 0.42, r * 0.95, r * 0.18, 0, 0, TWO_PI);
  } else {
    ctx.arc(-r * 0.05, r * 0.42, r * 0.22, 0, TWO_PI);
  }
  ctx.fill();
  ctx.restore();

  // Govde ince kenar konturu
  traceBodyPath(ctx, r, palette.bodyStyle);
  ctx.strokeStyle = isChasing ? '#ff4d6d' : isPlayer ? 'rgba(255, 255, 255, 0.65)' : 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = isChasing ? 2.2 : 1.3;
  ctx.stroke();
  ctx.restore();

  // 5) Solungac yariklari (kopekbaliginda 4-5 gercekci yarik, normal balikta kavisli kapak)
  ctx.save();
  if (isShark && palette.sharkVariant !== 'orca') {
    const slitCount = tier >= 3 ? 5 : 4;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.68)';
    ctx.lineWidth = Math.max(1.2, r * 0.045);
    for (let i = 0; i < slitCount; i += 1) {
      const gx = r * (0.44 - i * 0.095);
      ctx.beginPath();
      ctx.moveTo(gx, -r * 0.14);
      ctx.quadraticCurveTo(gx - r * 0.05, r * 0.04, gx, r * 0.2);
      ctx.stroke();
    }
  } else if (!isShark) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.36)';
    ctx.lineWidth = Math.max(1.1, r * 0.06);
    ctx.beginPath();
    ctx.arc(r * 0.36, 0, r * 0.26, Math.PI * 0.65, Math.PI * 1.35);
    ctx.stroke();
  }
  ctx.restore();

  // 6) Agiz & Kopekbaligi Disleri
  if (isShark || chomp) {
    ctx.save();
    const jawOpen = chomp ? 1.35 : isChasing ? 1.25 : 0.85;
    if (isShark) {
      // Alt cene kopekbaligi agzi
      ctx.fillStyle = '#2b0914';
      ctx.beginPath();
      ctx.moveTo(r * 1.18, r * 0.14);
      ctx.quadraticCurveTo(r * 0.86, r * (0.14 + 0.18 * jawOpen), r * 0.56, r * 0.22);
      ctx.quadraticCurveTo(r * 0.85, r * 0.11, r * 1.18, r * 0.14);
      ctx.closePath();
      ctx.fill();

      // Keskin ucgen beyaz kopekbaligi disleri
      ctx.fillStyle = '#ffffff';
      const teeth = r >= 30 ? 5 : 3;
      for (let i = 0; i < teeth; i += 1) {
        const tx = r * (1.06 - i * 0.11);
        const tw = r * 0.048;
        const th = r * 0.1 * jawOpen;
        ctx.beginPath();
        ctx.moveTo(tx - tw, r * 0.15);
        ctx.lineTo(tx + tw, r * 0.15);
        ctx.lineTo(tx, r * 0.15 + th);
        ctx.closePath();
        ctx.fill();
      }
    } else if (chomp) {
      ctx.fillStyle = '#1e1b2e';
      ctx.beginPath();
      ctx.moveTo(r * 1.08, -r * 0.1);
      ctx.lineTo(r * 0.68, r * 0.08);
      ctx.lineTo(r * 1.04, r * 0.26);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // 7) Yakin taraftaki gogus yuzgeci (yuzerken dalgalanir, 3D donuste one acilir)
  ctx.save();
  const finFlutter = Math.sin(swimPhase * 1.1 + 0.8) * 0.16;
  ctx.translate(r * (isShark ? 0.12 : 0.06), r * (isShark ? 0.26 : 0.2));
  ctx.rotate(finFlutter + frontness * 0.35);
  ctx.fillStyle = palette.fin;
  ctx.strokeStyle = palette.finEdge;
  ctx.lineWidth = Math.max(1, r * 0.04);
  ctx.beginPath();
  if (isShark) {
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-r * 0.28, r * 0.56, -r * 0.64, r * 0.64);
    ctx.quadraticCurveTo(-r * 0.38, r * 0.22, -r * 0.26, -r * 0.04);
  } else {
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-r * 0.22, r * 0.42, -r * 0.48, r * 0.34);
    ctx.quadraticCurveTo(-r * 0.26, r * 0.06, -r * 0.14, -r * 0.05);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 8) 3D Parlak Gozler (3D donuste burun bize dondugunde iki goz birden gorunur!)
  const eyeX = r * (isShark ? 0.88 : 0.62);
  const eyeY = -r * (isShark ? 0.1 : 0.15);
  const eyeR = Math.max(2.6, r * (isShark ? 0.125 : 0.185));

  // Uzak goz (yalnizca 3D donus ortasinda burun ucunun diger yaninda belirir)
  if (frontness > 0.35) {
    const farAlpha = clamp01((frontness - 0.35) * 1.8);
    ctx.save();
    ctx.globalAlpha = farAlpha;
    ctx.fillStyle = isChasing ? '#ffd23f' : palette.eyeIris;
    ctx.beginPath();
    ctx.arc(eyeX + r * 0.22, eyeY, eyeR * 0.82, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = isChasing ? '#dc2626' : '#090d1a';
    ctx.beginPath();
    ctx.arc(eyeX + r * 0.24, eyeY, eyeR * 0.45, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  // Ana yakin goz
  ctx.save();
  ctx.fillStyle = isChasing ? '#ffd23f' : palette.eyeIris;
  ctx.beginPath();
  ctx.arc(eyeX, eyeY, eyeR, 0, TWO_PI);
  ctx.fill();

  ctx.fillStyle = isChasing ? '#b91c1c' : '#090d1a';
  ctx.beginPath();
  ctx.arc(eyeX + eyeR * 0.22, eyeY, eyeR * 0.56, 0, TWO_PI);
  ctx.fill();

  // Islak beyaz isik yansimasi (catchlight)
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(eyeX - eyeR * 0.18, eyeY - eyeR * 0.24, Math.max(1, eyeR * 0.28), 0, TWO_PI);
  ctx.fill();

  // Saldiran dusman avcida keskin kizgin kas
  if (isChasing || (isPredator && isShark)) {
    ctx.strokeStyle = isChasing ? '#ff4d6d' : 'rgba(15, 23, 42, 0.78)';
    ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.beginPath();
    ctx.moveTo(eyeX - eyeR * 1.05, eyeY - eyeR * 1.15);
    ctx.lineTo(eyeX + eyeR * 1.0, eyeY - eyeR * 0.45);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

function drawBonuses(ctx, bonuses) {
  ctx.save();
  for (const b of bonuses) {
    if (b.kind === 'star') {
      ctx.shadowColor = '#39ff88';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#39ff88';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.95, 0, TWO_PI);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.font = '700 13px Audiowide, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#090220';
      ctx.fillText('+', b.x, b.y + 1);
    } else {
      // Gercekci sedef inci
      ctx.shadowColor = '#ffd23f';
      ctx.shadowBlur = 10;
      if (typeof ctx.createRadialGradient === 'function') {
        const pg = ctx.createRadialGradient(b.x - 3, b.y - 3, 2, b.x, b.y, b.r);
        pg.addColorStop(0, '#ffffff');
        pg.addColorStop(0.65, '#fef3c7');
        pg.addColorStop(1, '#f59e0b');
        ctx.fillStyle = pg;
      } else {
        ctx.fillStyle = '#fff5cc';
      }
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TWO_PI);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawMines(ctx, mines, clockMs) {
  ctx.save();
  const pulse = 0.65 + 0.35 * Math.sin(clockMs * 0.01);
  for (const m of mines) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.8;
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * m.r * 0.7, Math.sin(a) * m.r * 0.7);
      ctx.lineTo(Math.cos(a) * m.r * 1.32, Math.sin(a) * m.r * 1.32);
      ctx.stroke();
    }
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, 0, m.r * 0.88, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = `rgba(255, 77, 109, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, 0, m.r * 0.34, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawWarnings(ctx, warnings, width, clockMs) {
  if (!Array.isArray(warnings) || warnings.length === 0) return;
  const blink = Math.sin(clockMs * 0.024) > -0.2;
  if (!blink) return;

  ctx.save();
  for (const w of warnings) {
    const x = w.side === 'left' ? 42 : width - 42;
    ctx.shadowColor = '#ff4d6d';
    ctx.shadowBlur = 14;
    ctx.fillStyle = 'rgba(255, 23, 68, 0.25)';
    ctx.beginPath();
    ctx.arc(x, w.y, 18, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = '#ff4d6d';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.font = '700 16px Audiowide, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('!', x, w.y + 1);
  }
  ctx.restore();
}

function drawEffects(ctx, fx) {
  if (!fx) return;
  ctx.save();

  for (const r of fx.rings) {
    const t = clamp01(r.ageMs / r.lifeMs);
    ctx.globalAlpha = (1 - t) * 0.85;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2.4 * (1 - t) + 0.6;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 8 + r.maxR * t, 0, TWO_PI);
    ctx.stroke();
  }

  for (const b of fx.bubbles) {
    ctx.globalAlpha = lifeAlpha(b.ageMs, b.lifeMs, 0.75);
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, TWO_PI);
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 15px Audiowide, sans-serif';
  for (const p of fx.popups) {
    ctx.globalAlpha = lifeAlpha(p.ageMs, p.lifeMs, 0.55);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
  }

  ctx.restore();
}

function drawHud(ctx, state) {
  const { width } = state;
  const tierInfo = getPlayerTierInfo(state.growth);

  ctx.save();

  // Sol ust: Canlar + atilma (dash) hazirlik cubugu
  const maxShown = Math.max(3, state.lives);
  for (let i = 0; i < maxShown; i += 1) {
    drawHeart(ctx, 34 + i * 26, 28, 10, i < state.lives);
  }
  const dashReady = clamp01(1 - state.player.dashCooldownMs / DASH_COOLDOWN_MS);
  ctx.fillStyle = 'rgba(34, 230, 255, 0.2)';
  ctx.fillRect(24, 46, 92, 6);
  ctx.fillStyle = dashReady >= 1 ? '#22e6ff' : '#6b5bb8';
  ctx.fillRect(24, 46, 92 * dashReady, 6);

  // Ust orta: Buyume kademesi + ilerleme cubugu
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '400 15px Audiowide, sans-serif';
  ctx.fillStyle = tierInfo.color;
  ctx.fillText(`BOY ${tierInfo.tier}/5 · ${tierInfo.name}`, width / 2, 26);

  const barW = 190;
  const barX = width / 2 - barW / 2;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  drawRoundedRect(ctx, barX, 34, barW, 8, 4);
  ctx.fill();
  ctx.fillStyle = tierInfo.color;
  drawRoundedRect(ctx, barX, 34, Math.max(6, barW * tierInfo.progress), 8, 4);
  ctx.fill();

  if (state.frenzyMult > 1) {
    ctx.font = '400 12px Audiowide, sans-serif';
    ctx.fillStyle = '#ffd23f';
    const label = state.frenzyMult === 3 ? 'DOUBLE FRENZY ×3!' : 'FEEDING FRENZY ×2!';
    ctx.fillText(label, width / 2, 58);
  } else {
    ctx.font = '600 12px Rajdhani, sans-serif';
    ctx.fillStyle = '#b9b0e6';
    ctx.fillText('BÜYÜK LOKMA', width / 2, 56);
  }

  // Sag ust: Skor (baglanti rozetinden sola kaydirilmis)
  ctx.textAlign = 'right';
  ctx.font = '400 24px Audiowide, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 10;
  ctx.fillText(String(state.score), width - 190, 36);
  ctx.shadowBlur = 0;

  ctx.font = '600 12px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.fillText(`YENEN: ${state.eatenCount}`, width - 190, 52);

  ctx.restore();
}

function drawGameOverOverlay(ctx, state, { bestScore = 0, isNewBest = false, chooser = null, aim = null } = {}) {
  const { width, height } = state;
  ctx.save();

  ctx.fillStyle = 'rgba(5, 1, 15, 0.78)';
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '400 44px Audiowide, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ff5e7e';
  ctx.shadowBlur = 22;
  ctx.fillText('OYUN BİTTİ', width / 2, height / 2 - 78);
  ctx.shadowBlur = 0;

  ctx.font = '400 26px Audiowide, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(`SKOR · ${state.score}`, width / 2, height / 2 - 28);

  ctx.font = '600 16px Rajdhani, sans-serif';
  ctx.fillStyle = isNewBest ? '#39ff88' : '#b9b0e6';
  const sub = isNewBest
    ? `YENİ REKOR! · BOY ${state.player.tier}/5 · ${state.eatenCount} BALIK`
    : `EN YÜKSEK · ${bestScore} · BOY ${state.player.tier}/5`;
  ctx.fillText(sub, width / 2, height / 2 + 4);

  if (chooser && Array.isArray(chooser.items)) {
    for (let i = 0; i < chooser.items.length; i += 1) {
      const item = chooser.items[i];
      const focused = i === chooser.focusedIndex;
      const { x, y, w, h } = item.rect;

      drawRoundedRect(ctx, x, y, w, h, 12);
      ctx.fillStyle = focused ? 'rgba(255, 94, 126, 0.22)' : 'rgba(18, 6, 55, 0.88)';
      ctx.fill();
      ctx.strokeStyle = focused ? '#ff5e7e' : '#3b2a7a';
      ctx.lineWidth = focused ? 2.2 : 1.6;
      ctx.stroke();

      ctx.font = '700 17px Rajdhani, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = focused ? '#ffffff' : '#b9b0e6';
      ctx.fillText(item.label || item.title || '', x + w / 2, y + h / 2);
    }
  }

  if (aim) {
    ctx.strokeStyle = '#22e6ff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(aim.x, aim.y, 11, 0, TWO_PI);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Tum Neon Frenzy sahnesini cizer.
 */
export function renderFrenzyScene(ctx, state, fx, options = {}) {
  if (!ctx || !state) return;
  const { width, height } = state;
  const bounds = getOceanBounds(width, height);
  const clockMs = fx?.clockMs || 0;

  ctx.save();
  if (fx && fx.shakeMs > 0) {
    const ratio = fx.shakeMs / SHAKE_DURATION_MS;
    const dx = Math.sin(clockMs * 0.08) * SHAKE_AMPLITUDE_PX * ratio;
    const dy = Math.cos(clockMs * 0.11) * SHAKE_AMPLITUDE_PX * ratio;
    ctx.translate(dx, dy);
  }

  drawOceanBackdrop(ctx, width, height, bounds, fx);
  drawBonuses(ctx, state.bonuses);
  drawMines(ctx, state.mines, clockMs);

  // NPC baliklari ciz (sardalya, melek baligi, resif/kaplan/buyuk beyaz kopekbaligi, megalodon)
  for (const fish of state.fishes) {
    const isPredator = fish.tier >= state.player.tier;
    drawRealisticFish(ctx, {
      x: fish.x,
      y: fish.y,
      r: fish.r,
      facing: fish.facing,
      turnScale: fish.turnScale,
      pitchAngle: fish.pitchAngle,
      swimPhase: fish.swimPhase,
      kind: fish.kind,
      tier: fish.tier,
      isPlayer: false,
      isPredator,
      isChasing: isPredator && fish.behavior === 'chase',
      chomp: false,
    });
  }

  // Oyuncu baligini ciz (dokunulmazlikta yanip soner)
  const p = state.player;
  const blinkVisible = p.invulnMs <= 0 || Math.floor(clockMs / 90) % 2 === 0;
  if (blinkVisible) {
    drawRealisticFish(ctx, {
      x: p.x,
      y: p.y,
      r: p.r,
      facing: p.facing,
      turnScale: p.turnScale,
      pitchAngle: p.pitchAngle,
      swimPhase: p.swimPhase,
      kind: 'player',
      tier: p.tier,
      isPlayer: true,
      isPredator: false,
      isChasing: false,
      chomp: p.chompMs > 0,
    });
  }

  // Kucuk su alti imlec halkasi
  if (!state.gameOver && options.aim) {
    ctx.save();
    ctx.strokeStyle = 'rgba(125, 228, 255, 0.48)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(options.aim.x, options.aim.y, 6.5, 0, TWO_PI);
    ctx.stroke();
    ctx.restore();
  }

  drawWarnings(ctx, state.warnings, width, clockMs);
  drawEffects(ctx, fx);
  drawHud(ctx, state);

  ctx.restore();

  if (state.gameOver) {
    drawGameOverOverlay(ctx, state, options);
  }
}
