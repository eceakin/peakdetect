// frenzy_render.js - Neon Frenzy Canvas cizimi, biyoluminisan okyanus, baliklar ve efektler.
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
  for (let i = 0; i < 24; i += 1) {
    ambientBubbles.push({
      x: rng() * 960,
      y: 70 + rng() * 520,
      r: 1.5 + rng() * 3.5,
      vy: 16 + rng() * 34,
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
    const speed = 55 + rng() * 175;
    list.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 35,
      radius: 2 + rng() * 3.6,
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
        [{ x: ev.x, y: ev.y, color: ev.mult > 1 ? '#ffd23f' : ev.color, maxR: 34, ageMs: 0, lifeMs: RING_LIFE_MS }],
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
        [{ x: ev.x, y: ev.y, color: '#ffd23f', maxR: 110, ageMs: 0, lifeMs: RING_LIFE_MS * 1.4 }],
        MAX_RINGS,
      );
      addWithLimit(
        fx.popups,
        [{ x: ev.x, y: ev.y - 26, text: `BÜYÜDÜN! · ${ev.name}`, color: '#ffd23f', ageMs: 0, lifeMs: POPUP_LIFE_MS * 1.45 }],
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
    ab.x += Math.sin(fx.clockMs * 0.002 + ab.phase) * 10 * dtS;
    if (ab.y < 66) {
      ab.y = 595;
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
    b.vy -= 45 * dtS; // hafifce yukari suzulur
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
    grad.addColorStop(0, '#071b3f');
    grad.addColorStop(0.45, '#090f32');
    grad.addColorStop(1, '#050114');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = '#090f32';
  }
  ctx.fillRect(0, 0, width, height);

  // Ustten suzulen neon su isiklari
  const t = (fx?.clockMs || 0) * 0.0007;
  ctx.fillStyle = 'rgba(34, 230, 255, 0.045)';
  for (let i = 0; i < 4; i += 1) {
    const topX = 140 + i * 230 + Math.sin(t + i * 1.4) * 28;
    ctx.beginPath();
    ctx.moveTo(topX - 30, bounds.minY);
    ctx.lineTo(topX + 30, bounds.minY);
    ctx.lineTo(topX + 95, height);
    ctx.lineTo(topX - 60, height);
    ctx.closePath();
    ctx.fill();
  }

  // Uzak mercan silueti (alt kenar)
  ctx.fillStyle = 'rgba(18, 6, 55, 0.72)';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height - 34);
  ctx.quadraticCurveTo(110, height - 68, 220, height - 30);
  ctx.quadraticCurveTo(360, height - 58, 500, height - 26);
  ctx.quadraticCurveTo(680, height - 74, 820, height - 32);
  ctx.quadraticCurveTo(900, height - 54, width, height - 28);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // Yukselen ortam kabarciklari
  if (fx && Array.isArray(fx.ambientBubbles)) {
    ctx.strokeStyle = 'rgba(34, 230, 255, 0.22)';
    ctx.lineWidth = 1;
    for (const ab of fx.ambientBubbles) {
      ctx.beginPath();
      ctx.arc(ab.x, ab.y, ab.r, 0, TWO_PI);
      ctx.stroke();
    }
  }

  // Okyanus cercevesi
  ctx.strokeStyle = 'rgba(34, 230, 255, 0.26)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(bounds.minX, bounds.minY, bounds.width, bounds.height);
  ctx.restore();
}

/**
 * Tek bir neon baligi cizer (oyuncu veya NPC).
 * isPredator = true ise tehlikeli kirmizi vurgu + keskin yuzgec/disler.
 */
function drawFishBody(ctx, { x, y, r, facing, color, swimPhase, isPlayer, isPredator, isChasing, isApex, chomp }) {
  const wag = Math.sin(swimPhase || 0) * r * 0.26;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing >= 0 ? 1 : -1, 1);

  if (isPlayer || isChasing) {
    ctx.shadowColor = isChasing ? '#ff4d6d' : color;
    ctx.shadowBlur = isChasing ? 18 : 14;
  }

  // Kuyruk yuzgeci
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.82;
  ctx.beginPath();
  ctx.moveTo(-r * 0.82, 0);
  ctx.lineTo(-r * 1.55, -r * 0.62 + wag);
  ctx.lineTo(-r * 1.25, wag * 0.4);
  ctx.lineTo(-r * 1.55, r * 0.62 + wag);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Ust sirt yuzgeci (avcilarda daha sivri kopekbaligi yuzgeci)
  ctx.fillStyle = isPredator ? '#ff4d6d' : color;
  ctx.beginPath();
  ctx.moveTo(-r * 0.35, -r * 0.62);
  ctx.lineTo(isPredator ? -r * 0.05 : -r * 0.2, -r * (isApex ? 1.25 : 1.05));
  ctx.lineTo(r * 0.35, -r * 0.58);
  ctx.closePath();
  ctx.fill();

  // Ana govde (oval)
  ctx.fillStyle = 'rgba(12, 6, 42, 0.88)';
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(0, 0, r * 1.12, r * 0.72, 0, 0, TWO_PI);
  } else {
    ctx.arc(0, 0, r * 0.9, 0, TWO_PI);
  }
  ctx.fill();

  // Ic renkli neon katman
  ctx.fillStyle = color;
  ctx.globalAlpha = isPlayer ? 0.85 : 0.72;
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(0, 0, r * 1.02, r * 0.62, 0, 0, TWO_PI);
  } else {
    ctx.arc(0, 0, r * 0.8, 0, TWO_PI);
  }
  ctx.fill();
  ctx.globalAlpha = 1;

  // Parlak dis kontur
  ctx.strokeStyle = isChasing ? '#ff4d6d' : isPlayer ? '#ffffff' : color;
  ctx.lineWidth = isPlayer || isChasing ? 2.2 : 1.5;
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(0, 0, r * 1.12, r * 0.72, 0, 0, TWO_PI);
  } else {
    ctx.arc(0, 0, r * 0.9, 0, TWO_PI);
  }
  ctx.stroke();

  ctx.shadowBlur = 0;

  // Yan cizgi deseni
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = Math.max(1.2, r * 0.08);
  ctx.beginPath();
  ctx.moveTo(-r * 0.35, -r * 0.35);
  ctx.quadraticCurveTo(-r * 0.15, 0, -r * 0.35, r * 0.35);
  ctx.stroke();

  // Agiz / isirma animasyonu
  if (isPredator || chomp) {
    ctx.fillStyle = '#090220';
    ctx.beginPath();
    ctx.moveTo(r * 1.08, chomp ? -r * 0.18 : 0);
    ctx.lineTo(r * 0.62, r * 0.12);
    ctx.lineTo(r * 1.02, r * 0.32);
    ctx.closePath();
    ctx.fill();

    // Avci disleri
    if (isPredator && r >= 22) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(r * 0.96, 0);
      ctx.lineTo(r * 0.88, r * 0.16);
      ctx.lineTo(r * 0.8, r * 0.04);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Goz
  const eyeX = r * 0.48;
  const eyeY = -r * 0.18;
  const eyeR = Math.max(2.6, r * 0.19);
  ctx.fillStyle = isChasing ? '#ffd23f' : '#ffffff';
  ctx.beginPath();
  ctx.arc(eyeX, eyeY, eyeR, 0, TWO_PI);
  ctx.fill();

  ctx.fillStyle = isChasing ? '#ff1744' : '#090220';
  ctx.beginPath();
  ctx.arc(eyeX + eyeR * 0.28, eyeY, eyeR * 0.52, 0, TWO_PI);
  ctx.fill();

  // Saldiran dusmanda kizgin kas
  if (isChasing) {
    ctx.strokeStyle = '#ff4d6d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(eyeX - eyeR, eyeY - eyeR * 1.1);
    ctx.lineTo(eyeX + eyeR, eyeY - eyeR * 0.4);
    ctx.stroke();
  }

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
      ctx.shadowColor = '#ffd23f';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TWO_PI);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2;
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
    ctx.strokeStyle = '#ff4d6d';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * m.r * 0.7, Math.sin(a) * m.r * 0.7);
      ctx.lineTo(Math.cos(a) * m.r * 1.32, Math.sin(a) * m.r * 1.32);
      ctx.stroke();
    }
    ctx.fillStyle = '#1b072e';
    ctx.beginPath();
    ctx.arc(0, 0, m.r * 0.85, 0, TWO_PI);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = `rgba(255, 77, 109, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, 0, m.r * 0.36, 0, TWO_PI);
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
    ctx.lineWidth = 2.6 * (1 - t) + 0.6;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 8 + r.maxR * t, 0, TWO_PI);
    ctx.stroke();
  }

  for (const b of fx.bubbles) {
    ctx.globalAlpha = lifeAlpha(b.ageMs, b.lifeMs, 0.75);
    ctx.strokeStyle = b.color;
    ctx.fillStyle = b.color;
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

  // Frenzy gostergesi
  if (state.frenzyMult > 1) {
    ctx.font = '400 12px Audiowide, sans-serif';
    ctx.fillStyle = '#ffd23f';
    const label = state.frenzyMult === 3 ? 'DOUBLE FRENZY ×3!' : 'FEEDING FRENZY ×2!';
    ctx.fillText(label, width / 2, 58);
  } else {
    ctx.font = '600 12px Rajdhani, sans-serif';
    ctx.fillStyle = '#b9b0e6';
    ctx.fillText('NEON FRENZY', width / 2, 56);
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
      ctx.fillText(item.title, x + w / 2, y + h / 2);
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

  // NPC baliklari ciz
  for (const fish of state.fishes) {
    const isPredator = fish.tier >= state.player.tier;
    drawFishBody(ctx, {
      x: fish.x,
      y: fish.y,
      r: fish.r,
      facing: fish.facing,
      color: fish.color,
      swimPhase: fish.swimPhase,
      isPlayer: false,
      isPredator,
      isChasing: isPredator && fish.behavior === 'chase',
      isApex: fish.tier >= 4,
      chomp: false,
    });
  }

  // Oyuncu baligini ciz (dokunulmazlikta yanip soner)
  const p = state.player;
  const blinkVisible = p.invulnMs <= 0 || Math.floor(clockMs / 90) % 2 === 0;
  if (blinkVisible) {
    drawFishBody(ctx, {
      x: p.x,
      y: p.y,
      r: p.r,
      facing: p.facing,
      color: p.color,
      swimPhase: p.swimPhase,
      isPlayer: true,
      isPredator: false,
      isChasing: false,
      isApex: p.tier >= 4,
      chomp: p.chompMs > 0,
    });
  }

  // Kucuk imlec halkasi
  if (!state.gameOver && options.aim) {
    ctx.save();
    ctx.strokeStyle = 'rgba(34, 230, 255, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(options.aim.x, options.aim.y, 7, 0, TWO_PI);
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
