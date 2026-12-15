// brick_render.js - Neon Brick Canvas cizimi, gorsel efektler ve localStorage rekoru.
// Tum gorseller Canvas sekilleriyle uretilir; dis kutuphane veya resim yoktur.

import {
  BRICK_TYPES,
  FIRE_DURATION_MS,
  POWERUP_TYPES,
  WIDE_DURATION_MS,
  getArenaBounds,
} from './brick_logic.js';

export const BEST_SCORE_KEY = 'peakdetect.neonbrick.best'; // localStorage anahtari

export const SPARK_LIFE_MS = 500;            // tugla kirilma kivilcim omru (ms)
export const RING_LIFE_MS = 440;             // genisleyen sok halkasi omru (ms)
export const POPUP_LIFE_MS = 860;            // yuzen puan/power-up yazisi omru (ms)
export const SHAKE_DURATION_MS = 240;        // can kaybinda ekran sarsintisi suresi (ms)
export const TRAIL_MAX_POINTS = 10;          // top izi nokta sayisi (adet)

export const SPARK_COUNT_BRICK = 12;         // tugla kirilma kivilcim sayisi
export const SPARK_COUNT_DAMAGE = 20;        // can kaybi kivilcim sayisi
export const SHAKE_AMPLITUDE_PX = 8;         // ekran sarsintisi genligi (px)
export const POPUP_RISE_PX_S = 58;           // yuzen yazi yukari hizi (px/s)

export const MAX_SPARKS = 140;               // en fazla kivilcim (adet)
export const MAX_RINGS = 16;                 // en fazla sok halkasi (adet)
export const MAX_POPUPS = 14;                // en fazla yuzen yazi (adet)

const TWO_PI = Math.PI * 2;

const POWERUP_STYLE = Object.freeze({
  [POWERUP_TYPES.WIDE]: { color: '#39ff88', badge: 'W' },
  [POWERUP_TYPES.MULTI]: { color: '#22e6ff', badge: '3×' },
  [POWERUP_TYPES.FIRE]: { color: '#ff9f1c', badge: 'F' },
  [POWERUP_TYPES.LIFE]: { color: '#ff2bd6', badge: '+' },
});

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

export function createBrickEffects(seed = 1) {
  return {
    rngState: (Number(seed) >>> 0) || 1,
    clockMs: 0,
    shakeMs: 0,
    paddleFlashMs: 0,
    sparks: [],
    rings: [],
    popups: [],
    trails: new Map(),
  };
}

export function spawnSparks(x, y, color, seed, count = SPARK_COUNT_BRICK) {
  const rng = makeRenderRng(seed);
  const list = [];
  for (let i = 0; i < count; i += 1) {
    const a = rng() * TWO_PI;
    const speed = 85 + rng() * 225;
    list.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      radius: 2 + rng() * 3.2,
      color,
      ageMs: 0,
      lifeMs: SPARK_LIFE_MS * (0.65 + rng() * 0.45),
    });
  }
  return list;
}

export function ingestBrickEvents(fx, state) {
  if (!fx || !state) return;

  if (Array.isArray(state.hitEvents)) {
    for (const ev of state.hitEvents) {
      const count = ev.destroyed ? SPARK_COUNT_BRICK : 6;
      addWithLimit(fx.sparks, spawnSparks(ev.x, ev.y, ev.color, nextFxSeed(fx), count), MAX_SPARKS);
      if (ev.destroyed) {
        addWithLimit(
          fx.rings,
          [{ x: ev.x, y: ev.y, color: ev.color, maxR: 38, ageMs: 0, lifeMs: RING_LIFE_MS }],
          MAX_RINGS,
        );
        const text = ev.mult > 1 ? `+${ev.points} ×${ev.mult}` : `+${ev.points}`;
        addWithLimit(
          fx.popups,
          [{ x: ev.x, y: ev.y - 6, text, color: ev.mult > 1 ? '#ffd23f' : ev.color, ageMs: 0, lifeMs: POPUP_LIFE_MS }],
          MAX_POPUPS,
        );
      }
    }
  }

  if (Array.isArray(state.bounceEvents)) {
    for (const ev of state.bounceEvents) {
      if (ev.type === 'paddle') {
        fx.paddleFlashMs = 180;
        addWithLimit(fx.sparks, spawnSparks(ev.x, ev.y, '#ffd23f', nextFxSeed(fx), 6), MAX_SPARKS);
      }
    }
  }

  if (Array.isArray(state.powerupEvents)) {
    for (const ev of state.powerupEvents) {
      const style = POWERUP_STYLE[ev.kind] || { color: '#ffd23f' };
      addWithLimit(fx.sparks, spawnSparks(ev.x, ev.y, style.color, nextFxSeed(fx), 14), MAX_SPARKS);
      addWithLimit(
        fx.rings,
        [{ x: ev.x, y: ev.y, color: style.color, maxR: 54, ageMs: 0, lifeMs: RING_LIFE_MS }],
        MAX_RINGS,
      );
      addWithLimit(
        fx.popups,
        [{ x: ev.x, y: ev.y - 14, text: ev.label, color: style.color, ageMs: 0, lifeMs: POPUP_LIFE_MS * 1.15 }],
        MAX_POPUPS,
      );
    }
  }

  if (Array.isArray(state.levelEvents)) {
    for (const ev of state.levelEvents) {
      addWithLimit(
        fx.rings,
        [{ x: ev.x, y: ev.y, color: '#ffd23f', maxR: 120, ageMs: 0, lifeMs: RING_LIFE_MS * 1.3 }],
        MAX_RINGS,
      );
      addWithLimit(
        fx.popups,
        [{ x: ev.x, y: ev.y, text: `SEVİYE ${ev.level} · +${ev.bonus}`, color: '#ffd23f', ageMs: 0, lifeMs: POPUP_LIFE_MS * 1.4 }],
        MAX_POPUPS,
      );
    }
  }

  if (Array.isArray(state.damageEvents) && state.damageEvents.length > 0) {
    fx.shakeMs = SHAKE_DURATION_MS;
    for (const ev of state.damageEvents) {
      addWithLimit(fx.sparks, spawnSparks(ev.x, ev.y, '#ff4d6d', nextFxSeed(fx), SPARK_COUNT_DAMAGE), MAX_SPARKS);
      addWithLimit(
        fx.rings,
        [{ x: ev.x, y: ev.y, color: '#ff4d6d', maxR: 68, ageMs: 0, lifeMs: RING_LIFE_MS }],
        MAX_RINGS,
      );
    }
  }

  // Top hareket izlerini guncelle
  if (Array.isArray(state.balls)) {
    const activeIds = new Set();
    for (const b of state.balls) {
      activeIds.add(b.id);
      let trail = fx.trails.get(b.id);
      if (!trail) {
        trail = [];
        fx.trails.set(b.id, trail);
      }
      trail.push({ x: b.x, y: b.y });
      if (trail.length > TRAIL_MAX_POINTS) {
        trail.splice(0, trail.length - TRAIL_MAX_POINTS);
      }
    }
    for (const id of fx.trails.keys()) {
      if (!activeIds.has(id)) {
        fx.trails.delete(id);
      }
    }
  }
}

export function stepBrickEffects(fx, dtMs) {
  if (!fx) return;
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  if (dt === 0) return;

  const dtS = dt / 1000;
  fx.clockMs += dt;
  fx.shakeMs = Math.max(0, fx.shakeMs - dt);
  fx.paddleFlashMs = Math.max(0, fx.paddleFlashMs - dt);

  for (let i = fx.sparks.length - 1; i >= 0; i -= 1) {
    const s = fx.sparks[i];
    s.ageMs += dt;
    if (s.ageMs >= s.lifeMs) {
      fx.sparks.splice(i, 1);
      continue;
    }
    s.x += s.vx * dtS;
    s.y += s.vy * dtS;
    s.vx *= Math.pow(0.2, dtS);
    s.vy *= Math.pow(0.2, dtS);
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

function drawBackdrop(ctx, width, height, bounds) {
  ctx.save();
  if (typeof ctx.createRadialGradient === 'function') {
    const bg = ctx.createRadialGradient(width * 0.5, height * 0.3, 40, width * 0.5, height * 0.5, width * 0.72);
    bg.addColorStop(0, '#230a52');
    bg.addColorStop(0.55, '#0b0326');
    bg.addColorStop(1, '#05010f');
    ctx.fillStyle = bg;
  } else {
    ctx.fillStyle = '#0b0326';
  }
  ctx.fillRect(0, 0, width, height);

  // Soluk arena izgarasi
  ctx.strokeStyle = 'rgba(255, 210, 63, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = bounds.minX; x <= bounds.maxX; x += 40) {
    ctx.moveTo(x, bounds.minY);
    ctx.lineTo(x, height - 16);
  }
  for (let y = bounds.minY; y <= height - 16; y += 40) {
    ctx.moveTo(bounds.minX, y);
    ctx.lineTo(bounds.maxX, y);
  }
  ctx.stroke();

  // Arena ust ve yan neon duvarlari (alt acik)
  ctx.strokeStyle = 'rgba(255, 210, 63, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bounds.minX, height - 14);
  ctx.lineTo(bounds.minX, bounds.minY);
  ctx.lineTo(bounds.maxX, bounds.minY);
  ctx.lineTo(bounds.maxX, height - 14);
  ctx.stroke();
  ctx.restore();
}

function drawBricks(ctx, bricks) {
  ctx.save();
  for (const brick of bricks) {
    drawRoundedRect(ctx, brick.x, brick.y, brick.w, brick.h, 5);
    ctx.fillStyle = 'rgba(18, 6, 55, 0.85)';
    ctx.fill();

    // Ic renkli dolgu
    drawRoundedRect(ctx, brick.x + 2, brick.y + 2, brick.w - 4, brick.h - 4, 3);
    ctx.fillStyle = brick.color;
    ctx.globalAlpha = brick.type === BRICK_TYPES.ARMORED ? (brick.hp === 2 ? 0.88 : 0.45) : 0.78;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Ust parlaklik cizgisi
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(brick.x + 5, brick.y + 3, brick.w - 10, 3);

    // Kenar cizgisi
    drawRoundedRect(ctx, brick.x, brick.y, brick.w, brick.h, 5);
    ctx.strokeStyle = brick.color;
    ctx.lineWidth = brick.type === BRICK_TYPES.GOLD ? 2 : 1.4;
    ctx.stroke();

    // Zirhli tugla hasar catlagi
    if (brick.type === BRICK_TYPES.ARMORED && brick.hp === 1) {
      ctx.strokeStyle = '#090220';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(brick.x + brick.w * 0.35, brick.y + 2);
      ctx.lineTo(brick.x + brick.w * 0.48, brick.y + brick.h * 0.55);
      ctx.lineTo(brick.x + brick.w * 0.62, brick.y + brick.h - 2);
      ctx.stroke();
    }

    // Altin tugla orta yildiz isareti
    if (brick.type === BRICK_TYPES.GOLD) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(brick.x + brick.w / 2, brick.y + brick.h / 2, 3, 0, TWO_PI);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawPaddle(ctx, state, fx) {
  const { paddle } = state;
  const x = paddle.x - paddle.w / 2;
  const y = paddle.y - paddle.h / 2;
  const isWide = state.wideTimerMs > 0;
  const accent = isWide ? '#39ff88' : '#ffd23f';

  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = fx && fx.paddleFlashMs > 0 ? 24 : 14;
  drawRoundedRect(ctx, x, y, paddle.w, paddle.h, 7);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.shadowBlur = 0;
  drawRoundedRect(ctx, x + 5, y + 3, paddle.w - 10, paddle.h - 6, 4);
  ctx.fillStyle = '#fff9d6';
  ctx.fill();

  // Yan uc vurgular
  ctx.fillStyle = '#ff2bd6';
  ctx.fillRect(x + 6, y + 2, 6, paddle.h - 4);
  ctx.fillRect(x + paddle.w - 12, y + 2, 6, paddle.h - 4);
  ctx.restore();
}

function drawBalls(ctx, state, fx) {
  const isFire = state.fireTimerMs > 0;
  const ballColor = isFire ? '#ff9f1c' : '#22e6ff';

  ctx.save();
  for (const ball of state.balls) {
    // Hareket izi
    const trail = fx?.trails?.get(ball.id);
    if (trail && trail.length > 1) {
      for (let i = 0; i < trail.length - 1; i += 1) {
        const ratio = (i + 1) / trail.length;
        ctx.globalAlpha = ratio * 0.42;
        ctx.fillStyle = ballColor;
        ctx.beginPath();
        ctx.arc(trail[i].x, trail[i].y, ball.r * (0.35 + ratio * 0.55), 0, TWO_PI);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Topun kendisi
    ctx.shadowColor = ballColor;
    ctx.shadowBlur = isFire ? 18 : 12;
    ctx.fillStyle = ballColor;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, TWO_PI);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x - 1.5, ball.y - 1.5, ball.r * 0.48, 0, TWO_PI);
    ctx.fill();
  }
  ctx.restore();
}

function drawPowerups(ctx, powerups) {
  ctx.save();
  for (const pu of powerups) {
    const style = POWERUP_STYLE[pu.kind] || { color: '#ffd23f', badge: '?' };
    const w = pu.r * 2.2;
    const h = pu.r * 1.5;
    drawRoundedRect(ctx, pu.x - w / 2, pu.y - h / 2, w, h, h / 2);
    ctx.fillStyle = 'rgba(11, 3, 38, 0.9)';
    ctx.fill();
    ctx.strokeStyle = style.color;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = '700 12px Audiowide, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = style.color;
    ctx.fillText(style.badge, pu.x, pu.y + 1);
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
    ctx.arc(r.x, r.y, 6 + r.maxR * t, 0, TWO_PI);
    ctx.stroke();
  }

  for (const s of fx.sparks) {
    ctx.globalAlpha = lifeAlpha(s.ageMs, s.lifeMs, 0.8);
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius, 0, TWO_PI);
    ctx.fill();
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
  ctx.save();

  // Sol ust: Can kalpleri
  const maxShown = Math.max(3, state.lives);
  for (let i = 0; i < maxShown; i += 1) {
    drawHeart(ctx, 34 + i * 26, 30, 10, i < state.lives);
  }

  // Ust orta: Seviye + oyun adi
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '400 16px Audiowide, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(`SEVİYE ${state.level}`, width / 2, 28);

  ctx.font = '600 12px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.fillText('TUĞLA FIRTINASI', width / 2, 46);

  // Aktif buff cubuklari (sol ust altina)
  let buffX = 24;
  if (state.wideTimerMs > 0) {
    const ratio = clamp01(state.wideTimerMs / WIDE_DURATION_MS);
    ctx.fillStyle = 'rgba(57, 255, 136, 0.22)';
    ctx.fillRect(buffX, 50, 74, 6);
    ctx.fillStyle = '#39ff88';
    ctx.fillRect(buffX, 50, 74 * ratio, 6);
    buffX += 84;
  }
  if (state.fireTimerMs > 0) {
    const ratio = clamp01(state.fireTimerMs / FIRE_DURATION_MS);
    ctx.fillStyle = 'rgba(255, 159, 28, 0.22)';
    ctx.fillRect(buffX, 50, 74, 6);
    ctx.fillStyle = '#ff9f1c';
    ctx.fillRect(buffX, 50, 74 * ratio, 6);
  }

  // Sag ust: Skor (sag ustteki baglanti rozetinden sola kaydirilmis)
  ctx.textAlign = 'right';
  ctx.font = '400 24px Audiowide, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 10;
  ctx.fillText(String(state.score), width - 190, 36);
  ctx.shadowBlur = 0;

  if (state.combo >= 3) {
    const mult = Math.min(5, 1 + Math.floor((state.combo - 1) / 3));
    ctx.font = '700 13px Rajdhani, sans-serif';
    ctx.fillStyle = '#22e6ff';
    ctx.fillText(`SERİ ×${mult} (${state.combo})`, width - 190, 52);
  }

  // Rakette bekleyen top varsa kisa ipucu
  if (!state.gameOver && state.balls.some((b) => b.stuck)) {
    ctx.textAlign = 'center';
    ctx.font = '600 14px Rajdhani, sans-serif';
    ctx.fillStyle = 'rgba(233, 228, 255, 0.85)';
    ctx.fillText('FIRLATMAK İÇİN TIKLA VEYA BEKLE', width / 2, state.paddle.y - 42);
  }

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
  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 22;
  ctx.fillText('OYUN BİTTİ', width / 2, height / 2 - 78);
  ctx.shadowBlur = 0;

  ctx.font = '400 26px Audiowide, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(`SKOR · ${state.score}`, width / 2, height / 2 - 28);

  ctx.font = '600 16px Rajdhani, sans-serif';
  ctx.fillStyle = isNewBest ? '#39ff88' : '#b9b0e6';
  const sub = isNewBest
    ? `YENİ REKOR! · SEVİYE ${state.level} · ${state.bricksBroken} TUĞLA`
    : `EN YÜKSEK · ${bestScore} · SEVİYE ${state.level}`;
  ctx.fillText(sub, width / 2, height / 2 + 4);

  if (chooser && Array.isArray(chooser.items)) {
    for (let i = 0; i < chooser.items.length; i += 1) {
      const item = chooser.items[i];
      const focused = i === chooser.focusedIndex;
      const { x, y, w, h } = item.rect;

      drawRoundedRect(ctx, x, y, w, h, 12);
      ctx.fillStyle = focused ? 'rgba(255, 210, 63, 0.2)' : 'rgba(18, 6, 55, 0.88)';
      ctx.fill();
      ctx.strokeStyle = focused ? '#ffd23f' : '#3b2a7a';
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
 * Tum Neon Brick sahnesini cizer.
 */
export function renderBrickScene(ctx, state, fx, options = {}) {
  if (!ctx || !state) return;
  const { width, height } = state;
  const bounds = getArenaBounds(width, height);

  ctx.save();
  if (fx && fx.shakeMs > 0) {
    const ratio = fx.shakeMs / SHAKE_DURATION_MS;
    const dx = Math.sin(fx.clockMs * 0.08) * SHAKE_AMPLITUDE_PX * ratio;
    const dy = Math.cos(fx.clockMs * 0.11) * SHAKE_AMPLITUDE_PX * ratio;
    ctx.translate(dx, dy);
  }

  drawBackdrop(ctx, width, height, bounds);
  drawBricks(ctx, state.bricks);
  drawPowerups(ctx, state.powerups);
  drawPaddle(ctx, state, fx);
  drawBalls(ctx, state, fx);
  drawEffects(ctx, fx);
  drawHud(ctx, state);

  ctx.restore();

  if (state.gameOver) {
    drawGameOverOverlay(ctx, state, options);
  }
}
