// tower_render.js - Neon Tower (3 Kule) Canvas cizimi, mimari siluetler,
// kule secim ekrani, ilerleme cubugu, zafer efektleri ve localStorage kaydi.

import {
  FLOOR_HEIGHT_PX,
  GRAVITY_PX_S2,
  PLATFORM_TYPES,
  TOWER_STAGES,
} from './tower_logic.js';

export const BEST_SCORE_KEY = 'peakdetect.neontower.best';         // en yuksek skor anahtari
export const PROGRESS_STORAGE_KEY = 'peakdetect.neontower.progress'; // bolum kilidi/tamamlanma anahtari

export const SPARK_LIFE_MS = 480;          // ziplama/yildiz kivilcim omru (ms)
export const SHARD_LIFE_MS = 700;          // kirilan basamak parcasi omru (ms)
export const POPUP_LIFE_MS = 900;          // yuzen bonus yazisi omru (ms)
export const TRAIL_LIFE_MS = 260;          // super ziplama izi omru (ms)
export const CONFETTI_LIFE_MS = 2200;      // zirve havai fisek konfeti omru (ms)

export const MAX_SPARKS = 140;             // en fazla kivilcim (adet)
export const MAX_SHARDS = 36;              // en fazla kirik basamak parcasi (adet)
export const MAX_POPUPS = 12;              // en fazla yuzen yazi (adet)
export const MAX_TRAIL = 24;               // en fazla roket izi noktasi (adet)
export const MAX_CONFETTI = 90;            // en fazla konfeti parcacigi (adet)

export const CROSSHAIR_RADIUS_PX = 8;      // kucuk nisangah yaricapi (px)
const TWO_PI = Math.PI * 2;

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function toTrUpper(text) {
  return String(text || '').toLocaleUpperCase('tr-TR');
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

function addWithLimit(list, items, maxCount) {
  for (const item of items) {
    list.push(item);
  }
  if (list.length > maxCount) {
    list.splice(0, list.length - maxCount);
  }
}

export function createTowerEffects(seed = 1) {
  return {
    rngState: (Number(seed) >>> 0) || 1,
    clockMs: 0,
    sparks: [],
    shards: [],
    popups: [],
    trail: [],
    confetti: [],
  };
}

export function spawnSparks(x, y, color, seed, count = 10) {
  const rng = makeRenderRng(seed);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const a = rng() * TWO_PI;
    const speed = 75 + rng() * 210;
    out.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 40,
      radius: 2 + rng() * 2.8,
      color,
      ageMs: 0,
      lifeMs: SPARK_LIFE_MS * (0.7 + rng() * 0.45),
    });
  }
  return out;
}

export function spawnBreakShards(x, y, width, seed) {
  const rng = makeRenderRng(seed);
  const parts = [];
  const halfW = Math.max(14, width / 2 - 4);
  for (const side of [-1, 1]) {
    parts.push({
      x: x + side * (halfW * 0.5),
      y,
      w: halfW,
      h: 10,
      vx: side * (55 + rng() * 65),
      vy: -40 - rng() * 45,
      rot: 0,
      vRot: side * (3.2 + rng() * 2.4),
      ageMs: 0,
      lifeMs: SHARD_LIFE_MS,
    });
  }
  return parts;
}

export function spawnVictoryConfetti(width, height, seed, count = 56) {
  const rng = makeRenderRng(seed);
  const palette = ['#ffd23f', '#22e6ff', '#ff2bd6', '#39ff88', '#ff9f1c', '#ffffff'];
  const list = [];
  for (let i = 0; i < count; i += 1) {
    list.push({
      x: width * (0.2 + rng() * 0.6),
      y: height * (0.18 + rng() * 0.25),
      vx: (rng() - 0.5) * 340,
      vy: -140 - rng() * 220,
      w: 5 + rng() * 6,
      h: 3 + rng() * 4,
      rot: rng() * TWO_PI,
      vRot: (rng() - 0.5) * 9,
      color: palette[Math.floor(rng() * palette.length)],
      ageMs: 0,
      lifeMs: CONFETTI_LIFE_MS * (0.75 + rng() * 0.45),
    });
  }
  return list;
}

export function ingestTowerEvents(fx, state) {
  if (!fx || !state) return;

  if (Array.isArray(state.jumpEvents)) {
    for (const ev of state.jumpEvents) {
      const isSpring = ev.type === PLATFORM_TYPES.SPRING;
      const color = isSpring
        ? '#39ff88'
        : ev.type === PLATFORM_TYPES.MOVING
          ? '#ff2bd6'
          : state.stage?.accent || '#22e6ff';
      addWithLimit(
        fx.sparks,
        spawnSparks(ev.x, ev.y, color, nextFxSeed(fx), isSpring ? 18 : 7),
        MAX_SPARKS,
      );
      if (isSpring && ev.bonus > 0) {
        addWithLimit(
          fx.popups,
          [
            {
              x: ev.x,
              y: ev.y - 20,
              text: `SÜPER +${ev.bonus}`,
              color: '#39ff88',
              ageMs: 0,
              lifeMs: POPUP_LIFE_MS,
            },
          ],
          MAX_POPUPS,
        );
      }
    }
  }

  if (Array.isArray(state.breakEvents)) {
    for (const ev of state.breakEvents) {
      addWithLimit(
        fx.shards,
        spawnBreakShards(ev.x, ev.y, ev.w, nextFxSeed(fx)),
        MAX_SHARDS,
      );
      addWithLimit(
        fx.sparks,
        spawnSparks(ev.x, ev.y, '#ff9f1c', nextFxSeed(fx), 10),
        MAX_SPARKS,
      );
    }
  }

  if (Array.isArray(state.starEvents)) {
    for (const ev of state.starEvents) {
      addWithLimit(
        fx.sparks,
        spawnSparks(ev.x, ev.y, '#ffd23f', nextFxSeed(fx), 14),
        MAX_SPARKS,
      );
      const label = ev.combo > 1 ? `+${ev.points} x${ev.combo}` : `+${ev.points}`;
      addWithLimit(
        fx.popups,
        [
          {
            x: ev.x,
            y: ev.y - 12,
            text: label,
            color: '#ffd23f',
            ageMs: 0,
            lifeMs: POPUP_LIFE_MS,
          },
        ],
        MAX_POPUPS,
      );
    }
  }

  if (Array.isArray(state.victoryEvents) && state.victoryEvents.length > 0) {
    addWithLimit(
      fx.confetti,
      spawnVictoryConfetti(state.width || 960, state.height || 600, nextFxSeed(fx), 64),
      MAX_CONFETTI,
    );
  }

  if (state.player && state.player.boostMs > 0 && !state.gameOver && !state.victory) {
    addWithLimit(
      fx.trail,
      [
        {
          x: state.player.x,
          y: state.player.y + state.player.radius * 0.6,
          ageMs: 0,
          lifeMs: TRAIL_LIFE_MS,
        },
      ],
      MAX_TRAIL,
    );
  }
}

export function stepTowerEffects(fx, dtMs) {
  if (!fx) return;
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  const dtS = dt / 1000;
  fx.clockMs += dt;

  for (let i = fx.sparks.length - 1; i >= 0; i -= 1) {
    const sp = fx.sparks[i];
    sp.ageMs += dt;
    if (sp.ageMs >= sp.lifeMs) {
      fx.sparks.splice(i, 1);
      continue;
    }
    sp.x += sp.vx * dtS;
    sp.y += sp.vy * dtS;
    sp.vy += 420 * dtS;
  }

  for (let i = fx.shards.length - 1; i >= 0; i -= 1) {
    const sh = fx.shards[i];
    sh.ageMs += dt;
    if (sh.ageMs >= sh.lifeMs) {
      fx.shards.splice(i, 1);
      continue;
    }
    sh.x += sh.vx * dtS;
    sh.y += sh.vy * dtS;
    sh.vy += GRAVITY_PX_S2 * 0.75 * dtS;
    sh.rot += sh.vRot * dtS;
  }

  for (let i = fx.popups.length - 1; i >= 0; i -= 1) {
    const p = fx.popups[i];
    p.ageMs += dt;
    if (p.ageMs >= p.lifeMs) {
      fx.popups.splice(i, 1);
      continue;
    }
    p.y -= 55 * dtS;
  }

  for (let i = fx.trail.length - 1; i >= 0; i -= 1) {
    const tr = fx.trail[i];
    tr.ageMs += dt;
    if (tr.ageMs >= tr.lifeMs) {
      fx.trail.splice(i, 1);
    }
  }

  for (let i = fx.confetti.length - 1; i >= 0; i -= 1) {
    const c = fx.confetti[i];
    c.ageMs += dt;
    if (c.ageMs >= c.lifeMs) {
      fx.confetti.splice(i, 1);
      continue;
    }
    c.x += c.vx * dtS;
    c.y += c.vy * dtS;
    c.vy += 480 * dtS;
    c.vx *= 0.99;
    c.rot += c.vRot * dtS;
  }
}

// --- localStorage rekor ve bolum kilidi yardimcilari ---

function resolveStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadBestScore(storage) {
  try {
    const st = resolveStorage(storage);
    if (!st || typeof st.getItem !== 'function') return 0;
    const raw = st.getItem(BEST_SCORE_KEY);
    const val = Number.parseInt(raw, 10);
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score, storage) {
  try {
    const st = resolveStorage(storage);
    if (!st || typeof st.setItem !== 'function') return false;
    const clean = Math.max(0, Math.floor(Number(score) || 0));
    st.setItem(BEST_SCORE_KEY, String(clean));
    return true;
  } catch {
    return false;
  }
}

export function createDefaultProgress() {
  return {
    unlockedCount: 1, // yalnizca Bolum 1 (Galata Kulesi) acik
    completed: TOWER_STAGES.map(() => false),
  };
}

export function loadTowerProgress(storage) {
  const def = createDefaultProgress();
  try {
    const st = resolveStorage(storage);
    if (!st || typeof st.getItem !== 'function') return def;
    const raw = st.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    const unlockedCount = Math.max(
      1,
      Math.min(TOWER_STAGES.length, Math.floor(Number(parsed?.unlockedCount) || 1)),
    );
    const completed = TOWER_STAGES.map((_, idx) => Boolean(parsed?.completed?.[idx]));
    return { unlockedCount, completed };
  } catch {
    return def;
  }
}

export function saveTowerProgress(progress, storage) {
  try {
    const st = resolveStorage(storage);
    if (!st || typeof st.setItem !== 'function') return false;
    const payload = {
      unlockedCount: Math.max(
        1,
        Math.min(TOWER_STAGES.length, Math.floor(Number(progress?.unlockedCount) || 1)),
      ),
      completed: TOWER_STAGES.map((_, idx) => Boolean(progress?.completed?.[idx])),
    };
    st.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

// --- Kule secim ve sonuc ekrani yerlesimleri ---

export function createStageSelectLayout(width = 960, height = 600) {
  const cardW = 264;
  const cardH = 304;
  const gap = 28;
  const totalW = cardW * TOWER_STAGES.length + gap * (TOWER_STAGES.length - 1);
  const startX = Math.round((width - totalW) / 2);
  const y = Math.round((height - cardH) / 2 + 22);

  return TOWER_STAGES.map((stage, i) => ({
    id: `stage-${stage.index}`,
    stageIndex: stage.index,
    stage,
    rect: {
      x: startX + i * (cardW + gap),
      y,
      w: cardW,
      h: cardH,
    },
  }));
}

export function createStageResultLayout(width = 960, height = 600, { hasNextStage = false, victory = false } = {}) {
  const btnW = 224;
  const btnH = 52;
  const gap = 26;
  const totalW = btnW * 2 + gap;
  const startX = Math.round((width - totalW) / 2);
  const y = Math.round(height / 2 + 86);

  const primary =
    victory && hasNextStage
      ? { id: 'next', label: 'Sonraki Kule (Enter)' }
      : { id: 'restart', label: 'Tekrar Oyna (Enter)' };

  return [
    {
      ...primary,
      rect: { x: startX, y, w: btnW, h: btnH },
    },
    {
      id: 'select',
      label: 'Kule Seçimi (Esc)',
      rect: { x: startX + btnW + gap, y, w: btnW, h: btnH },
    },
  ];
}

// --- Ortak cizim yardimcilari ve 3 kule mimari siluetleri ---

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

/**
 * Secim kartlari icin (galata | izmir | tophane) detayli olceklenebilir neon mimari cizim.
 * (cx, bottomY) taban merkezidir; heightPx kulenin toplam boyudur.
 */
export function drawLandmarkSilhouette(ctx, stageId, cx, bottomY, heightPx, color, alpha = 1) {
  const s = heightPx / 160;
  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.fillStyle = 'rgba(18, 9, 52, 0.78)';
  ctx.lineWidth = Math.max(1.3, 1.8 * s);

  if (stageId === 'galata') {
    // Bogaz suyu yansima cizgileri
    ctx.save();
    ctx.globalAlpha = alpha * 0.4;
    ctx.beginPath();
    ctx.moveTo(-62 * s, 0);
    ctx.lineTo(62 * s, 0);
    ctx.moveTo(-46 * s, 5 * s);
    ctx.lineTo(46 * s, 5 * s);
    ctx.restore();

    // Silindirik kesme tas govde + yatay tas kusaklari
    const bodyW = 36 * s;
    const bodyH = 96 * s;
    ctx.beginPath();
    ctx.rect(-bodyW / 2, -bodyH, bodyW, bodyH);
    ctx.fill();
    ctx.stroke();

    // Yatay tas silme cizgileri
    ctx.save();
    ctx.globalAlpha = alpha * 0.45;
    ctx.beginPath();
    for (const ry of [-22, -46, -70]) {
      ctx.moveTo(-bodyW / 2, ry * s);
      ctx.lineTo(bodyW / 2, ry * s);
    }
    ctx.stroke();
    ctx.restore();

    // Giris kemerli kapi
    ctx.beginPath();
    ctx.arc(0, -10 * s, 6 * s, Math.PI, 0);
    ctx.lineTo(6 * s, 0);
    ctx.lineTo(-6 * s, 0);
    ctx.closePath();
    ctx.stroke();

    // Serefe balkonu + tas konsollar + korkuluk
    ctx.beginPath();
    ctx.rect(-24 * s, -bodyH - 10 * s, 48 * s, 10 * s);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    for (let kx = -18; kx <= 18; kx += 9) {
      ctx.moveTo(kx * s, -bodyH);
      ctx.lineTo(kx * s, -bodyH + 5 * s);
      ctx.moveTo(kx * s, -bodyH - 10 * s);
      ctx.lineTo(kx * s, -bodyH - 15 * s);
    }
    ctx.moveTo(-24 * s, -bodyH - 15 * s);
    ctx.lineTo(24 * s, -bodyH - 15 * s);
    ctx.stroke();

    // Kemerli seyir galerisi
    ctx.beginPath();
    ctx.rect(-17 * s, -bodyH - 28 * s, 34 * s, 18 * s);
    ctx.fill();
    ctx.stroke();

    // Konik cati + dikey kursun dilimleri
    ctx.beginPath();
    ctx.moveTo(-22 * s, -bodyH - 28 * s);
    ctx.lineTo(0, -153 * s);
    ctx.lineTo(22 * s, -bodyH - 28 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-8 * s, -bodyH - 28 * s);
    ctx.lineTo(0, -153 * s);
    ctx.lineTo(8 * s, -bodyH - 28 * s);
    ctx.stroke();

    // Alem (tepe cubugu + kure)
    ctx.beginPath();
    ctx.moveTo(0, -153 * s);
    ctx.lineTo(0, -163 * s);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, -158 * s, 2.2 * s, 0, TWO_PI);
    ctx.fill();

    // Isikli kemerli pencereler (cift sira)
    for (const wy of [-34, -58, -82]) {
      for (const wx of [-8, 8]) {
        ctx.beginPath();
        ctx.arc(wx * s, wy * s, 2.6 * s, Math.PI, 0);
        ctx.lineTo((wx + 2.6) * s, (wy + 5) * s);
        ctx.lineTo((wx - 2.6) * s, (wy + 5) * s);
        ctx.closePath();
        ctx.fill();
      }
    }
    for (const wx of [-9, 0, 9]) {
      ctx.beginPath();
      ctx.arc(wx * s, (-bodyH - 20) * s, 2.4 * s, Math.PI, 0);
      ctx.lineTo((wx + 2.4) * s, (-bodyH - 14) * s);
      ctx.lineTo((wx - 2.4) * s, (-bodyH - 14) * s);
      ctx.closePath();
      ctx.fill();
    }
  } else if (stageId === 'izmir') {
    // Izmir Saat Kulesi: 4 basamakli sekizgen kaide + fiskiyeli kemerler + zarif kule + saat + kubbe
    ctx.beginPath();
    ctx.rect(-38 * s, -10 * s, 76 * s, 10 * s);
    ctx.rect(-31 * s, -22 * s, 62 * s, 12 * s);
    ctx.rect(-24 * s, -36 * s, 48 * s, 14 * s);
    ctx.fill();
    ctx.stroke();

    // Kaidedeki kemerli fiskiye nisleri
    for (const fx of [-16, 0, 16]) {
      ctx.beginPath();
      ctx.arc(fx * s, -22 * s, 4.5 * s, Math.PI, 0);
      ctx.stroke();
    }

    // Ince zarif govde + yan dikey kolonlar + Magribi kemer
    ctx.beginPath();
    ctx.rect(-17 * s, -106 * s, 34 * s, 70 * s);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-11 * s, -36 * s);
    ctx.lineTo(-11 * s, -106 * s);
    ctx.moveTo(11 * s, -36 * s);
    ctx.lineTo(11 * s, -106 * s);
    ctx.stroke();

    // Govde ortasindaki suslu at nali kemer pencere
    ctx.beginPath();
    ctx.arc(0, -76 * s, 6 * s, Math.PI, 0);
    ctx.lineTo(6 * s, -54 * s);
    ctx.lineTo(-6 * s, -54 * s);
    ctx.closePath();
    ctx.stroke();

    // Suslu saat kosku
    ctx.beginPath();
    ctx.rect(-22 * s, -134 * s, 44 * s, 28 * s);
    ctx.fill();
    ctx.stroke();

    // Parlayan saat kadrani + cizgiler + akrep/yelkovan
    ctx.fillStyle = 'rgba(255, 210, 63, 0.22)';
    ctx.beginPath();
    ctx.arc(0, -120 * s, 9.5 * s, 0, TWO_PI);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -120 * s);
    ctx.lineTo(0, -127 * s);
    ctx.moveTo(0, -120 * s);
    ctx.lineTo(6 * s, -120 * s);
    ctx.stroke();

    // Kubbeli tac + yan kucuk kulecikler
    ctx.fillStyle = 'rgba(18, 9, 52, 0.78)';
    ctx.beginPath();
    ctx.arc(0, -134 * s, 15 * s, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-18 * s, -134 * s);
    ctx.lineTo(-18 * s, -142 * s);
    ctx.moveTo(18 * s, -134 * s);
    ctx.lineTo(18 * s, -142 * s);
    ctx.moveTo(0, -149 * s);
    ctx.lineTo(0, -162 * s);
    ctx.stroke();
  } else {
    // Bursa Tophane Saat Kulesi: Uludag silueti + surlar + 6 katli tas kule + saat + piramit cati
    ctx.save();
    ctx.globalAlpha = alpha * 0.45;
    ctx.beginPath();
    ctx.moveTo(-72 * s, 0);
    ctx.lineTo(-42 * s, -50 * s);
    ctx.lineTo(-14 * s, -22 * s);
    ctx.lineTo(30 * s, -62 * s);
    ctx.lineTo(74 * s, 0);
    ctx.stroke();
    ctx.restore();

    // 4 kademeli daralan tas kule katlari
    const tiers = [
      { w: 54, y: -32, h: 32 },
      { w: 46, y: -64, h: 32 },
      { w: 40, y: -96, h: 32 },
      { w: 36, y: -134, h: 38 },
    ];
    for (const tr of tiers) {
      ctx.beginPath();
      ctx.rect((-tr.w / 2) * s, tr.y * s, tr.w * s, tr.h * s);
      ctx.fill();
      ctx.stroke();
      // Kat kornisi
      ctx.beginPath();
      ctx.moveTo((-tr.w / 2 - 3) * s, tr.y * s);
      ctx.lineTo((tr.w / 2 + 3) * s, tr.y * s);
      ctx.stroke();
    }

    // Alt katlarda cift kemerli pencereler
    ctx.fillStyle = color;
    for (const wy of [-48, -80]) {
      for (const wx of [-9, 9]) {
        ctx.beginPath();
        ctx.arc(wx * s, wy * s, 2.8 * s, Math.PI, 0);
        ctx.lineTo((wx + 2.8) * s, (wy + 6) * s);
        ctx.lineTo((wx - 2.8) * s, (wy + 6) * s);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Ust saat kadrani
    ctx.fillStyle = 'rgba(57, 255, 136, 0.2)';
    ctx.beginPath();
    ctx.arc(0, -116 * s, 9 * s, 0, TWO_PI);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -116 * s);
    ctx.lineTo(-4 * s, -122 * s);
    ctx.moveTo(0, -116 * s);
    ctx.lineTo(6 * s, -115 * s);
    ctx.stroke();

    // Sivri piramit cati + alem
    ctx.fillStyle = 'rgba(18, 9, 52, 0.78)';
    ctx.beginPath();
    ctx.moveTo(-22 * s, -134 * s);
    ctx.lineTo(0, -159 * s);
    ctx.lineTo(22 * s, -134 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -159 * s);
    ctx.lineTo(0, -165 * s);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Dunya olceginde (startY -> summitY) dev mimari kuleyi cizer.
 * Oyuncu tirmanirken yalnizca gorunen katlar cizilir; kulenin tepesi (cati/kubbe/saat)
 * ancak zirveye yaklasinca yukaridan kadraja girer!
 */
function drawFullScaleTower(ctx, state, clockMs) {
  const { width, height, cameraY, startY, summitY, stage } = state;
  const cx = width / 2;
  const viewTopWorld = cameraY - 160;
  const viewBotWorld = cameraY + height + 160;
  const accent = stage.accent;
  const secondary = stage.secondary;

  ctx.save();

  if (stage.id === 'galata') {
    const bodyHalfW = 148;
    const crownBaseWorld = summitY + 28; // serefe + seyir galerisi + konik cati summitY cevresinde
    const shaftTop = crownBaseWorld;
    const shaftBot = startY;

    // 1) Taban cevre: Bogaz suyu yansimalari ve sur/merdiven kaidesi (yalnizca alt katlarda gorunur)
    if (startY >= viewTopWorld - 80 && startY <= viewBotWorld + 120) {
      const sy = startY - cameraY;
      // Bogaz ufuk isiklari
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 230, 255, 0.25)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i += 1) {
        const wy = sy + 10 + i * 10;
        ctx.beginPath();
        ctx.moveTo(cx - 290 + i * 25, wy);
        ctx.lineTo(cx + 290 - i * 25, wy);
        ctx.stroke();
      }

      // Genis tas kaide ve kemerli ana giris kapisi
      ctx.fillStyle = 'rgba(22, 13, 56, 0.72)';
      ctx.strokeStyle = 'rgba(255, 210, 63, 0.42)';
      ctx.lineWidth = 2;
      ctx.fillRect(cx - bodyHalfW - 22, sy - 64, (bodyHalfW + 22) * 2, 68);
      ctx.strokeRect(cx - bodyHalfW - 22, sy - 64, (bodyHalfW + 22) * 2, 68);

      // Kemerli dev giris kapisi
      ctx.fillStyle = 'rgba(8, 3, 24, 0.85)';
      ctx.beginPath();
      ctx.arc(cx, sy - 22, 26, Math.PI, 0);
      ctx.lineTo(cx + 26, sy + 4);
      ctx.lineTo(cx - 26, sy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 2) Silindirik kesme tas govde (yalnizca ekranda gorunen bolum)
    const visTop = Math.max(shaftTop, viewTopWorld);
    const visBot = Math.min(shaftBot, viewBotWorld);
    if (visBot > visTop) {
      const syTop = visTop - cameraY;
      const syH = visBot - visTop;

      // Silindirik derinlik veren yatay degrade
      if (typeof ctx.createLinearGradient === 'function') {
        const wallGrad = ctx.createLinearGradient(cx - bodyHalfW, 0, cx + bodyHalfW, 0);
        wallGrad.addColorStop(0, 'rgba(15, 9, 42, 0.78)');
        wallGrad.addColorStop(0.28, 'rgba(38, 22, 82, 0.62)');
        wallGrad.addColorStop(0.5, 'rgba(54, 32, 102, 0.56)');
        wallGrad.addColorStop(0.72, 'rgba(38, 22, 82, 0.62)');
        wallGrad.addColorStop(1, 'rgba(15, 9, 42, 0.78)');
        ctx.fillStyle = wallGrad;
      } else {
        ctx.fillStyle = 'rgba(34, 20, 74, 0.65)';
      }
      ctx.fillRect(cx - bodyHalfW, syTop, bodyHalfW * 2, syH);

      // Sol ve sag kule silindir kenarlari
      ctx.strokeStyle = 'rgba(255, 210, 63, 0.42)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - bodyHalfW, syTop);
      ctx.lineTo(cx - bodyHalfW, syTop + syH);
      ctx.moveTo(cx + bodyHalfW, syTop);
      ctx.lineTo(cx + bodyHalfW, syTop + syH);
      ctx.stroke();

      // Kesme tas blok siralari (her 36 px bir tas sirasi)
      const rowStep = 36;
      const firstRow = Math.floor(visTop / rowStep) * rowStep;
      ctx.strokeStyle = 'rgba(255, 210, 63, 0.14)';
      ctx.lineWidth = 1;
      for (let wy = firstRow; wy <= visBot; wy += rowStep) {
        if (wy < shaftTop || wy > shaftBot) continue;
        const sy = wy - cameraY;
        const rowIdx = Math.round(wy / rowStep);
        ctx.beginPath();
        ctx.moveTo(cx - bodyHalfW, sy);
        ctx.lineTo(cx + bodyHalfW, sy);
        // Dikey derz cizgileri (tugla orgu gibi kaydirmali)
        const brickW = 48;
        const offset = (rowIdx % 2 === 0 ? 0 : brickW / 2);
        for (let bx = cx - bodyHalfW + offset; bx < cx + bodyHalfW; bx += brickW) {
          ctx.moveTo(bx, sy);
          ctx.lineTo(bx, Math.min(sy + rowStep, shaftBot - cameraY));
        }
        ctx.stroke();
      }

      // Her 210 px yukseklikte tas kusak ve 3'lu isikli kemerli Galata pencereleri
      const winStep = 210;
      const firstWin = Math.floor(visTop / winStep) * winStep;
      for (let wy = firstWin; wy <= visBot; wy += winStep) {
        if (wy < shaftTop + 50 || wy > shaftBot - 90) continue;
        const sy = wy - cameraY;

        // Tas silme kusagi
        ctx.strokeStyle = 'rgba(255, 210, 63, 0.34)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - bodyHalfW - 4, sy + 42);
        ctx.lineTo(cx + bodyHalfW + 4, sy + 42);
        ctx.stroke();

        // 3 kemerli pencere
        for (const wx of [-84, 0, 84]) {
          ctx.save();
          ctx.fillStyle = 'rgba(255, 210, 63, 0.22)';
          ctx.strokeStyle = 'rgba(255, 210, 63, 0.58)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(cx + wx, sy, 14, Math.PI, 0);
          ctx.lineTo(cx + wx + 14, sy + 26);
          ctx.lineTo(cx + wx - 14, sy + 26);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Pencere ic kafes cizgisi
          ctx.beginPath();
          ctx.moveTo(cx + wx, sy - 14);
          ctx.lineTo(cx + wx, sy + 26);
          ctx.moveTo(cx + wx - 14, sy + 6);
          ctx.lineTo(cx + wx + 14, sy + 6);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 3) Zirve bolumu: Serefe balkonu + kemerli seyir galerisi + konik kursun cati + alem!
    // Yalnizca zirveye yaklasinca gorunur!
    if (summitY - 210 <= viewBotWorld && crownBaseWorld + 40 >= viewTopWorld) {
      const sy = summitY - cameraY;
      ctx.save();

      // Tas konsollar + cikintili serefe balkonu
      const balcHalfW = bodyHalfW + 34;
      ctx.fillStyle = 'rgba(38, 22, 78, 0.88)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.fillRect(cx - balcHalfW, sy + 6, balcHalfW * 2, 24);
      ctx.strokeRect(cx - balcHalfW, sy + 6, balcHalfW * 2, 24);

      // Demir balkon korkuluklari
      ctx.strokeStyle = 'rgba(255, 210, 63, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - balcHalfW, sy - 10);
      ctx.lineTo(cx + balcHalfW, sy - 10);
      for (let rx = -balcHalfW; rx <= balcHalfW; rx += 16) {
        ctx.moveTo(cx + rx, sy + 6);
        ctx.lineTo(cx + rx, sy - 10);
      }
      ctx.stroke();

      // Kemerli seyir galerisi (zirvenin hemen ustunde)
      const galHalfW = bodyHalfW - 14;
      ctx.fillStyle = 'rgba(28, 16, 66, 0.84)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.fillRect(cx - galHalfW, sy - 58, galHalfW * 2, 64);
      ctx.strokeRect(cx - galHalfW, sy - 58, galHalfW * 2, 64);

      // 5 kemerli seyir penceresi (sicak altin isik)
      for (let i = -2; i <= 2; i += 1) {
        const wx = cx + i * 48;
        ctx.fillStyle = 'rgba(255, 210, 63, 0.34)';
        ctx.beginPath();
        ctx.arc(wx, sy - 34, 13, Math.PI, 0);
        ctx.lineTo(wx + 13, sy - 6);
        ctx.lineTo(wx - 13, sy - 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Ikonik sivri konik kursun cati + dilim cizgileri
      const roofHalfW = galHalfW + 22;
      const roofBaseY = sy - 58;
      const roofTipY = sy - 178;
      ctx.fillStyle = 'rgba(24, 14, 62, 0.9)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - roofHalfW, roofBaseY);
      ctx.lineTo(cx, roofTipY);
      ctx.lineTo(cx + roofHalfW, roofBaseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(34, 230, 255, 0.42)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const ratio of [-0.6, -0.25, 0.25, 0.6]) {
        ctx.moveTo(cx + roofHalfW * ratio, roofBaseY);
        ctx.lineTo(cx, roofTipY);
      }
      ctx.stroke();

      // Altin alem
      ctx.shadowColor = '#ffd23f';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = '#ffd23f';
      ctx.fillStyle = '#ffd23f';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx, roofTipY);
      ctx.lineTo(cx, roofTipY - 26);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, roofTipY - 12, 4.5, 0, TWO_PI);
      ctx.arc(cx, roofTipY - 22, 3, 0, TWO_PI);
      ctx.fill();

      ctx.restore();
    }
  } else if (stage.id === 'izmir') {
    const bodyHalfW = 116;
    const crownBaseWorld = summitY + 26;
    const shaftTop = crownBaseWorld;
    const shaftBot = startY - 96;

    // 1) Konak Meydani basamakli mermer kaide + 4 fiskiyeli sadirvan kemeri
    if (startY >= viewTopWorld - 120 && startY <= viewBotWorld + 120) {
      const sy = startY - cameraY;
      ctx.save();
      ctx.fillStyle = 'rgba(18, 28, 66, 0.8)';
      ctx.strokeStyle = 'rgba(34, 230, 255, 0.5)';
      ctx.lineWidth = 2;

      // 3 mermer basamak
      ctx.fillRect(cx - 210, sy - 24, 420, 28);
      ctx.strokeRect(cx - 210, sy - 24, 420, 28);
      ctx.fillRect(cx - 178, sy - 54, 356, 30);
      ctx.strokeRect(cx - 178, sy - 54, 356, 30);
      ctx.fillRect(cx - 146, sy - 96, 292, 42);
      ctx.strokeRect(cx - 146, sy - 96, 292, 42);

      // Kemerli mermer fiskiyeler + parlayan su fiskiyesi
      for (const fx of [-96, 0, 96]) {
        ctx.fillStyle = 'rgba(34, 230, 255, 0.2)';
        ctx.beginPath();
        ctx.arc(cx + fx, sy - 54, 22, Math.PI, 0);
        ctx.lineTo(cx + fx + 22, sy - 24);
        ctx.lineTo(cx + fx - 22, sy - 24);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Su damlasi yayi
        ctx.strokeStyle = 'rgba(34, 230, 255, 0.55)';
        ctx.beginPath();
        ctx.arc(cx + fx, sy - 30, 8, Math.PI, 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2) Zarif suslu govde: dikey kolonlar + Magribi at nali kemerli nisler
    const visTop = Math.max(shaftTop, viewTopWorld);
    const visBot = Math.min(shaftBot, viewBotWorld);
    if (visBot > visTop) {
      const syTop = visTop - cameraY;
      const syH = visBot - visTop;

      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(cx - bodyHalfW, 0, cx + bodyHalfW, 0);
        g.addColorStop(0, 'rgba(12, 22, 58, 0.78)');
        g.addColorStop(0.5, 'rgba(28, 48, 92, 0.56)');
        g.addColorStop(1, 'rgba(12, 22, 58, 0.78)');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = 'rgba(20, 38, 76, 0.65)';
      }
      ctx.fillRect(cx - bodyHalfW, syTop, bodyHalfW * 2, syH);

      // Dis kenar ve ince kabartma dikey sutunlar
      ctx.strokeStyle = 'rgba(34, 230, 255, 0.45)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (const sx of [-bodyHalfW, -bodyHalfW + 24, bodyHalfW - 24, bodyHalfW]) {
        ctx.moveTo(cx + sx, syTop);
        ctx.lineTo(cx + sx, syTop + syH);
      }
      ctx.stroke();

      // Tekrarlayan Magribi at nali kemerli suslemeler + turuncu kornisler
      const panelStep = 220;
      const firstPanel = Math.floor(visTop / panelStep) * panelStep;
      for (let wy = firstPanel; wy <= visBot; wy += panelStep) {
        if (wy < shaftTop + 55 || wy > shaftBot - 55) continue;
        const sy = wy - cameraY;

        ctx.strokeStyle = 'rgba(255, 159, 28, 0.36)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - bodyHalfW - 6, sy + 64);
        ctx.lineTo(cx + bodyHalfW + 6, sy + 64);
        ctx.stroke();

        // Ortadaki buyuk suslu at nali kemer
        ctx.fillStyle = 'rgba(255, 159, 28, 0.14)';
        ctx.strokeStyle = 'rgba(34, 230, 255, 0.46)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, sy - 8, 34, Math.PI * 0.85, Math.PI * 0.15);
        ctx.lineTo(cx + 30, sy + 52);
        ctx.lineTo(cx - 30, sy + 52);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Ic baklava motifi
        ctx.beginPath();
        ctx.moveTo(cx, sy - 20);
        ctx.lineTo(cx + 14, sy + 12);
        ctx.lineTo(cx, sy + 42);
        ctx.lineTo(cx - 14, sy + 12);
        ctx.closePath();
        ctx.stroke();
      }
    }

    // 3) Zirve bolumu: Izmir Saat Kulesi buyuk calisan saat kadrani + suslu kosk + kubbe + kucuk kulecikler!
    if (summitY - 210 <= viewBotWorld && crownBaseWorld + 40 >= viewTopWorld) {
      const sy = summitY - cameraY;
      ctx.save();

      // Suslu kornis balkonu
      const deckHalfW = bodyHalfW + 28;
      ctx.fillStyle = 'rgba(18, 36, 78, 0.88)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.fillRect(cx - deckHalfW, sy + 4, deckHalfW * 2, 22);
      ctx.strokeRect(cx - deckHalfW, sy + 4, deckHalfW * 2, 22);

      // Saat kosku
      const clockBoxW = bodyHalfW + 10;
      ctx.fillStyle = 'rgba(16, 28, 68, 0.9)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      ctx.fillRect(cx - clockBoxW, sy - 96, clockBoxW * 2, 100);
      ctx.strokeRect(cx - clockBoxW, sy - 96, clockBoxW * 2, 100);

      // Buyuk parlayan saat kadrani (gercek zamanli donen yelkovan!)
      const clockCy = sy - 46;
      const clockR = 38;
      ctx.shadowColor = '#ffd23f';
      ctx.shadowBlur = 14;
      ctx.fillStyle = 'rgba(255, 245, 210, 0.16)';
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cx, clockCy, clockR, 0, TWO_PI);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // 12 saat cizgisi
      ctx.strokeStyle = 'rgba(255, 210, 63, 0.78)';
      ctx.lineWidth = 1.6;
      for (let h = 0; h < 12; h += 1) {
        const a = (h / 12) * TWO_PI;
        const rIn = h % 3 === 0 ? clockR - 9 : clockR - 5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, clockCy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * (clockR - 2), clockCy + Math.sin(a) * (clockR - 2));
        ctx.stroke();
      }

      // Akrep ve yelkovan
      const minA = -Math.PI / 2 + clockMs * 0.0005;
      const hrA = -Math.PI / 2 + 0.8 + clockMs * 0.00004;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, clockCy);
      ctx.lineTo(cx + Math.cos(hrA) * 20, clockCy + Math.sin(hrA) * 20);
      ctx.stroke();
      ctx.strokeStyle = '#22e6ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, clockCy);
      ctx.lineTo(cx + Math.cos(minA) * 30, clockCy + Math.sin(minA) * 30);
      ctx.stroke();

      // Kubbe taci ve iki kosede kucuk sus kulecikleri
      ctx.fillStyle = 'rgba(18, 34, 74, 0.9)';
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, sy - 96, 62, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      for (const sx of [-clockBoxW + 12, clockBoxW - 12]) {
        ctx.beginPath();
        ctx.rect(cx + sx - 8, sy - 118, 16, 22);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + sx, sy - 118, 8, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
      }

      // Kubbe ustu alem
      ctx.strokeStyle = '#ffd23f';
      ctx.fillStyle = '#ffd23f';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx, sy - 158);
      ctx.lineTo(cx, sy - 184);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, sy - 170, 4, 0, TWO_PI);
      ctx.fill();

      ctx.restore();
    }
  } else {
    // BURSA TOPHANE SAAT KULESI: Uludag silueti + surlar + 6 katli tas kule + saat + piramit cati
    const bodyHalfW = 132;
    const crownBaseWorld = summitY + 26;
    const shaftTop = crownBaseWorld;
    const shaftBot = startY - 68;

    // 1) Alt bolum: Uludag silueti ve Tophane sur duvari
    if (startY >= viewTopWorld - 240 && startY <= viewBotWorld + 140) {
      const sy = startY - cameraY;
      ctx.save();

      // Uludag dag silueti (mor-zumrut parlama)
      ctx.fillStyle = 'rgba(26, 12, 62, 0.55)';
      ctx.strokeStyle = 'rgba(57, 255, 136, 0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 310, sy + 20);
      ctx.lineTo(cx - 195, sy - 165);
      ctx.lineTo(cx - 90, sy - 75);
      ctx.lineTo(cx + 150, sy - 210);
      ctx.lineTo(cx + 310, sy + 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tophane sur kaidesi ve mazgallar
      ctx.fillStyle = 'rgba(24, 10, 56, 0.84)';
      ctx.strokeStyle = 'rgba(255, 43, 214, 0.45)';
      ctx.fillRect(cx - bodyHalfW - 34, sy - 68, (bodyHalfW + 34) * 2, 72);
      ctx.strokeRect(cx - bodyHalfW - 34, sy - 68, (bodyHalfW + 34) * 2, 72);

      // Kemerli Tophane giris kapisi
      ctx.fillStyle = 'rgba(8, 3, 24, 0.85)';
      ctx.beginPath();
      ctx.arc(cx, sy - 24, 24, Math.PI, 0);
      ctx.lineTo(cx + 24, sy + 4);
      ctx.lineTo(cx - 24, sy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    // 2) Kademeli kesme tas Bursa Tophane govdesi
    const visTop = Math.max(shaftTop, viewTopWorld);
    const visBot = Math.min(shaftBot, viewBotWorld);
    if (visBot > visTop) {
      const syTop = visTop - cameraY;
      const syH = visBot - visTop;

      if (typeof ctx.createLinearGradient === 'function') {
        const g = ctx.createLinearGradient(cx - bodyHalfW, 0, cx + bodyHalfW, 0);
        g.addColorStop(0, 'rgba(20, 8, 52, 0.8)');
        g.addColorStop(0.5, 'rgba(46, 18, 96, 0.56)');
        g.addColorStop(1, 'rgba(20, 8, 52, 0.8)');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = 'rgba(36, 14, 78, 0.65)';
      }
      ctx.fillRect(cx - bodyHalfW, syTop, bodyHalfW * 2, syH);

      // Kule koselerinde belirgin tas pilastr cizgileri
      ctx.strokeStyle = 'rgba(255, 43, 214, 0.45)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - bodyHalfW, syTop);
      ctx.lineTo(cx - bodyHalfW, syTop + syH);
      ctx.moveTo(cx + bodyHalfW, syTop);
      ctx.lineTo(cx + bodyHalfW, syTop + syH);
      ctx.stroke();

      // Kesme tas dokusu
      const rowStep = 40;
      const firstRow = Math.floor(visTop / rowStep) * rowStep;
      ctx.strokeStyle = 'rgba(255, 43, 214, 0.13)';
      ctx.lineWidth = 1;
      for (let wy = firstRow; wy <= visBot; wy += rowStep) {
        if (wy < shaftTop || wy > shaftBot) continue;
        const sy = wy - cameraY;
        ctx.beginPath();
        ctx.moveTo(cx - bodyHalfW, sy);
        ctx.lineTo(cx + bodyHalfW, sy);
        ctx.stroke();
      }

      // Her 250 px'te bir kornis cizgisi + cift kemerli zumrut-isikli pencereler
      const tierStep = 250;
      const firstTier = Math.floor(visTop / tierStep) * tierStep;
      for (let wy = firstTier; wy <= visBot; wy += tierStep) {
        if (wy < shaftTop + 55 || wy > shaftBot - 70) continue;
        const sy = wy - cameraY;

        // Disa tasan tas kat silmesi
        ctx.fillStyle = 'rgba(48, 18, 98, 0.8)';
        ctx.strokeStyle = 'rgba(57, 255, 136, 0.44)';
        ctx.lineWidth = 2;
        ctx.fillRect(cx - bodyHalfW - 8, sy + 46, (bodyHalfW + 8) * 2, 10);
        ctx.strokeRect(cx - bodyHalfW - 8, sy + 46, (bodyHalfW + 8) * 2, 10);

        // Cift kemerli pencere
        for (const wx of [-48, 48]) {
          ctx.fillStyle = 'rgba(57, 255, 136, 0.2)';
          ctx.strokeStyle = 'rgba(57, 255, 136, 0.58)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(cx + wx, sy, 17, Math.PI, 0);
          ctx.lineTo(cx + wx + 17, sy + 32);
          ctx.lineTo(cx + wx - 17, sy + 32);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // 3) Zirve bolumu: Tophane Saat Kati + balkon korkulugu + piramit cati + alem!
    if (summitY - 210 <= viewBotWorld && crownBaseWorld + 40 >= viewTopWorld) {
      const sy = summitY - cameraY;
      ctx.save();

      // Ust balkon terasi
      const balcHalfW = bodyHalfW + 24;
      ctx.fillStyle = 'rgba(34, 12, 74, 0.9)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.fillRect(cx - balcHalfW, sy + 4, balcHalfW * 2, 22);
      ctx.strokeRect(cx - balcHalfW, sy + 4, balcHalfW * 2, 22);

      // Saat kati govdesi
      const topHalfW = bodyHalfW - 6;
      ctx.fillStyle = 'rgba(28, 10, 68, 0.9)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      ctx.fillRect(cx - topHalfW, sy - 92, topHalfW * 2, 96);
      ctx.strokeRect(cx - topHalfW, sy - 92, topHalfW * 2, 96);

      // Buyuk yesil-altin parlayan Tophane saati
      const clockCy = sy - 44;
      const clockR = 36;
      ctx.shadowColor = secondary;
      ctx.shadowBlur = 14;
      ctx.fillStyle = 'rgba(57, 255, 136, 0.16)';
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cx, clockCy, clockR, 0, TWO_PI);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      for (let h = 0; h < 12; h += 1) {
        const a = (h / 12) * TWO_PI;
        const rIn = h % 3 === 0 ? clockR - 8 : clockR - 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, clockCy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * (clockR - 2), clockCy + Math.sin(a) * (clockR - 2));
        ctx.stroke();
      }
      const minA = -Math.PI / 2 + clockMs * 0.0005;
      const hrA = -Math.PI / 2 + 1.8 + clockMs * 0.00004;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx, clockCy);
      ctx.lineTo(cx + Math.cos(hrA) * 19, clockCy + Math.sin(hrA) * 19);
      ctx.moveTo(cx, clockCy);
      ctx.lineTo(cx + Math.cos(minA) * 28, clockCy + Math.sin(minA) * 28);
      ctx.stroke();

      // Sivri piramit cati + yan kule sacaklari + alem
      const roofHalfW = topHalfW + 18;
      const roofBaseY = sy - 92;
      const roofTipY = sy - 178;
      ctx.fillStyle = 'rgba(26, 10, 62, 0.92)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - roofHalfW, roofBaseY);
      ctx.lineTo(cx, roofTipY);
      ctx.lineTo(cx + roofHalfW, roofBaseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(57, 255, 136, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, roofBaseY);
      ctx.lineTo(cx, roofTipY);
      ctx.stroke();

      ctx.shadowColor = '#ffd23f';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = '#ffd23f';
      ctx.fillStyle = '#ffd23f';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cx, roofTipY);
      ctx.lineTo(cx, roofTipY - 22);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, roofTipY - 12, 4, 0, TWO_PI);
      ctx.fill();

      ctx.restore();
    }
  }

  ctx.restore();
}

function drawLockIcon(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#b9b0e6';
  ctx.fillStyle = 'rgba(18, 6, 55, 0.9)';
  ctx.lineWidth = 2.4;

  // Kilit halkasi
  ctx.beginPath();
  ctx.arc(0, -8, 10, Math.PI, 0);
  ctx.stroke();

  // Kilit govdesi
  drawRoundedRect(ctx, -15, -8, 30, 24, 5);
  ctx.fill();
  ctx.stroke();

  // Anahtar deligi
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(0, 2, 3, 0, TWO_PI);
  ctx.fill();
  ctx.restore();
}

// --- Kule Secim Ekrani ---

export function renderTowerSelectScene(
  ctx,
  {
    width = 960,
    height = 600,
    chooser = null,
    progress = createDefaultProgress(),
    bestScore = 0,
    aim = null,
    lockedNotice = '',
  } = {},
) {
  ctx.save();

  // Neon Arcade arka plan
  if (typeof ctx.createRadialGradient === 'function') {
    const bg = ctx.createRadialGradient(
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
    ctx.fillStyle = bg;
  } else {
    ctx.fillStyle = '#0b0326';
  }
  ctx.fillRect(0, 0, width, height);

  // Baslik
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '400 42px Audiowide, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 22;
  ctx.fillText('KULE TIRMANIŞI', width / 2, 68);
  ctx.shadowBlur = 0;

  ctx.font = '700 15px Rajdhani, sans-serif';
  ctx.fillStyle = '#22e6ff';
  ctx.fillText('3 KULE · ZİRVEYE ÇIK VE SONRAKİ KULEYİ AÇ', width / 2, 96);

  if (bestScore > 0) {
    ctx.textAlign = 'left';
    ctx.font = '400 12px Audiowide, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(`EN YÜKSEK · ${bestScore}`, 22, 30);
  }

  // 3 kule karti
  if (chooser) {
    for (let i = 0; i < chooser.items.length; i += 1) {
      const item = chooser.items[i];
      const stage = item.stage;
      const unlocked = i < progress.unlockedCount;
      const completed = Boolean(progress.completed[i]);
      const isFocused = i === chooser.focusedIndex;
      const isHovered = i === chooser.hoveredIndex;
      const { x, w, h } = item.rect;
      const y = isFocused && unlocked ? item.rect.y - 7 : item.rect.y;

      ctx.save();
      if (isFocused && unlocked) {
        ctx.shadowColor = stage.accent;
        ctx.shadowBlur = 24;
      }
      drawRoundedRect(ctx, x, y, w, h, 16);
      ctx.fillStyle = unlocked ? 'rgba(18, 6, 55, 0.88)' : 'rgba(10, 4, 30, 0.72)';
      ctx.fill();
      ctx.lineWidth = isFocused ? 2.2 : 1.6;
      ctx.strokeStyle = unlocked
        ? isFocused
          ? stage.accent
          : '#49348f'
        : '#2b2054';
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Sol ust bolum numarasi
      drawRoundedRect(ctx, x + 16, y + 16, 30, 30, 7);
      ctx.fillStyle = 'rgba(11, 3, 38, 0.75)';
      ctx.fill();
      ctx.strokeStyle = unlocked ? stage.accent : '#5a4e8c';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '400 14px Audiowide, sans-serif';
      ctx.fillStyle = unlocked ? stage.accent : '#6d629c';
      ctx.fillText(String(stage.number), x + 31, y + 32);

      // Sag ust sehir / durum etiketi
      ctx.textAlign = 'right';
      ctx.font = '700 13px Rajdhani, sans-serif';
      ctx.fillStyle = isHovered && unlocked ? '#ffd23f' : '#b9b0e6';
      ctx.fillText(toTrUpper(stage.city), x + w - 16, y + 32);

      // Kule silueti
      drawLandmarkSilhouette(
        ctx,
        stage.id,
        x + w / 2,
        y + 174,
        114,
        unlocked ? stage.accent : '#584c82',
        unlocked ? 0.95 : 0.38,
      );

      // Kuleye ozel sehir maskotu (Galata: Kedi, Izmir: Boyoz, Bursa: Tahanli Pide)
      if (unlocked) {
        drawStageMascot(ctx, stage.id, x + w - 42, y + 148, 16, 1, 0, false);
      }

      if (!unlocked) {
        drawLockIcon(ctx, x + w / 2, y + 122);
      }

      // Kule adi
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = '400 16px Audiowide, sans-serif';
      ctx.fillStyle = unlocked ? '#ffffff' : '#7f74ad';
      ctx.fillText(toTrUpper(stage.name), x + w / 2, y + 206);

      // Hedef kat + karakter etiketi
      ctx.font = '700 13px Rajdhani, sans-serif';
      ctx.fillStyle = unlocked ? stage.secondary : '#6b6096';
      const mascotLabel =
        stage.id === 'galata'
          ? 'KEDİ'
          : stage.id === 'izmir'
            ? 'SİMİT'
            : 'TAHANLI PİDE';
      ctx.fillText(`HEDEF: ${stage.targetFloors} KAT · ${mascotLabel}`, x + w / 2, y + 230);

      // Alt durum rozeti
      if (completed) {
        ctx.font = '400 12px Audiowide, sans-serif';
        ctx.fillStyle = '#ffd23f';
        ctx.fillText('★ TAMAMLANDI', x + w / 2, y + 276);
      } else if (unlocked) {
        ctx.font = '700 14px Rajdhani, sans-serif';
        ctx.fillStyle = '#39ff88';
        ctx.fillText('AÇIK · BAŞLAMAK İÇİN SEÇ', x + w / 2, y + 276);
      } else {
        ctx.font = '700 13px Rajdhani, sans-serif';
        ctx.fillStyle = '#ff4d6d';
        ctx.fillText(`KİLİTLİ · ÖNCE ${TOWER_STAGES[i - 1].name}`, x + w / 2, y + 276);
      }

      ctx.restore();
    }
  }

  // Kilitli uyari veya alt bilgi
  ctx.textAlign = 'center';
  if (lockedNotice) {
    ctx.font = '700 16px Rajdhani, sans-serif';
    ctx.fillStyle = '#ff4d6d';
    ctx.fillText(lockedNotice, width / 2, height - 38);
  } else {
    ctx.font = '700 15px Rajdhani, sans-serif';
    ctx.fillStyle = '#b9b0e6';
    ctx.fillText('1 / 2 / 3 · ← → Enter · fare tıkla · Esc: Ana Menü', width / 2, height - 38);
  }

  ctx.restore();
  drawSmallCrosshair(ctx, aim);
}

// --- Oyun Ici Cizim ---

function drawTowerBackdrop(ctx, state, clockMs) {
  const { width, height, bounds, cameraY, startY, stage } = state;

  ctx.save();
  if (typeof ctx.createRadialGradient === 'function') {
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.35,
      24,
      width * 0.5,
      height * 0.35,
      Math.max(width, height) * 0.78,
    );
    bg.addColorStop(0, stage.skyTop);
    bg.addColorStop(0.58, stage.skyMid);
    bg.addColorStop(1, stage.skyBot);
    ctx.fillStyle = bg;
  } else {
    ctx.fillStyle = stage.skyMid;
  }
  ctx.fillRect(0, 0, width, height);

  // Kule disindaki yan bosluklarda paralaks yildizlar
  ctx.fillStyle = 'rgba(233, 228, 255, 0.28)';
  const parallaxOffset = ((cameraY * 0.2) % height + height) % height;
  for (let i = 0; i < 24; i += 1) {
    const sideLeft = i % 2 === 0;
    const bandW = Math.max(20, bounds.minX - 18);
    const sx = sideLeft
      ? 10 + ((i * 37) % bandW)
      : bounds.maxX + 8 + ((i * 53) % bandW);
    const sy = ((i * 89) - parallaxOffset + height * 2) % height;
    const sr = i % 3 === 0 ? 2.1 : 1.3;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TWO_PI);
    ctx.fill();
  }

  // Kule ici koyu panel
  ctx.fillStyle = 'rgba(8, 2, 28, 0.52)';
  ctx.fillRect(bounds.minX, 0, bounds.width, height);

  // Dunya olceginde dev mimari kule (tabandan zirveye gercek tirmanis)
  ctx.save();
  ctx.beginPath();
  ctx.rect(bounds.minX, 0, bounds.width, height);
  ctx.clip();
  drawFullScaleTower(ctx, state, clockMs);
  ctx.restore();

  // Hafif akan neon izgara
  const gridStep = 44;
  const offsetY = ((-cameraY) % gridStep + gridStep) % gridStep;
  ctx.strokeStyle = 'rgba(34, 230, 255, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = bounds.minX + gridStep; x < bounds.maxX; x += gridStep) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = offsetY; y < height; y += gridStep) {
    ctx.moveTo(bounds.minX, y);
    ctx.lineTo(bounds.maxX, y);
  }
  ctx.stroke();

  // Her 5 katta bir kat cizgisi ve etiketi
  const minFloor = Math.max(5, Math.floor((startY - (cameraY + height)) / FLOOR_HEIGHT_PX / 5) * 5);
  const maxFloor = Math.min(
    state.targetFloors - 1,
    Math.ceil((startY - cameraY) / FLOOR_HEIGHT_PX / 5) * 5,
  );
  ctx.font = '400 11px Audiowide, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let fl = minFloor; fl <= maxFloor; fl += 5) {
    if (fl <= 0) continue;
    const worldY = startY - fl * FLOOR_HEIGHT_PX;
    const screenY = worldY - cameraY;
    if (screenY < -10 || screenY > height + 10) continue;

    ctx.strokeStyle = 'rgba(34, 230, 255, 0.14)';
    ctx.beginPath();
    ctx.moveTo(bounds.minX + 6, screenY);
    ctx.lineTo(bounds.maxX - 6, screenY);
    ctx.stroke();

    ctx.fillStyle = 'rgba(233, 228, 255, 0.42)';
    ctx.fillText(`KAT ${fl}/${state.targetFloors}`, bounds.minX + 12, screenY - 9);
  }

  // Kule sag/sol parlayan neon sutun duvarlari
  ctx.shadowColor = stage.accent;
  ctx.shadowBlur = 14;
  ctx.strokeStyle = stage.accent;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(bounds.minX, 0);
  ctx.lineTo(bounds.minX, height);
  ctx.moveTo(bounds.maxX, 0);
  ctx.lineTo(bounds.maxX, height);
  ctx.stroke();

  ctx.restore();
}

function drawPlatforms(ctx, state, clockMs) {
  const { platforms, cameraY, height, stage } = state;

  for (const plat of platforms) {
    if (plat.broken) continue;
    const sy = plat.y - cameraY;
    if (sy < -50 || sy > height + 50) continue;

    ctx.save();

    if (plat.type === PLATFORM_TYPES.SUMMIT) {
      // Altin Zirve Platformu!
      const glow = 16 + 6 * Math.sin(clockMs * 0.008);
      ctx.shadowColor = '#ffd23f';
      ctx.shadowBlur = glow;
      drawRoundedRect(ctx, plat.x, sy, plat.w, plat.h, 9);
      ctx.fillStyle = 'rgba(60, 38, 8, 0.92)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffd23f';
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffd23f';
      drawRoundedRect(ctx, plat.x + 6, sy + 3, plat.w - 12, 4, 2);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.font = '400 15px Audiowide, sans-serif';
      ctx.shadowColor = '#ffd23f';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(`★ ZİRVE · ${toTrUpper(stage.name)} ★`, plat.x + plat.w / 2, sy - 8);
      ctx.restore();
      continue;
    }

    let mainColor = stage.secondary || '#22e6ff';
    let glowColor = mainColor;
    if (plat.type === PLATFORM_TYPES.GROUND) {
      mainColor = stage.accent;
      glowColor = stage.accent;
    } else if (plat.type === PLATFORM_TYPES.MOVING) {
      mainColor = '#ff2bd6';
      glowColor = '#ff2bd6';
    } else if (plat.type === PLATFORM_TYPES.FRAGILE) {
      mainColor = '#ff9f1c';
      glowColor = '#ff9f1c';
    } else if (plat.type === PLATFORM_TYPES.SPRING) {
      mainColor = '#39ff88';
      glowColor = '#39ff88';
    }

    if (plat.type === PLATFORM_TYPES.SPRING) {
      const springCx = plat.x + plat.w / 2;
      const stretch = plat.springPulseMs > 0 ? 1 + (plat.springPulseMs / 360) * 0.75 : 1;
      const coilH = 11 * stretch;
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(springCx - 11, sy);
      ctx.lineTo(springCx + 11, sy - coilH * 0.35);
      ctx.lineTo(springCx - 11, sy - coilH * 0.7);
      ctx.lineTo(springCx + 11, sy - coilH);
      ctx.stroke();

      ctx.shadowColor = '#ffd23f';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ffd23f';
      drawRoundedRect(ctx, springCx - 15, sy - coilH - 4, 30, 5, 2.5);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 12;
    drawRoundedRect(ctx, plat.x, sy, plat.w, plat.h, 7);
    ctx.fillStyle = 'rgba(14, 5, 42, 0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = mainColor;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = mainColor;
    drawRoundedRect(ctx, plat.x + 4, sy + 2.5, Math.max(8, plat.w - 8), 3.2, 2);
    ctx.fill();

    if (plat.type === PLATFORM_TYPES.FRAGILE) {
      const mid = plat.x + plat.w / 2;
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(mid - 7, sy + 2);
      ctx.lineTo(mid + 1, sy + plat.h * 0.55);
      ctx.lineTo(mid - 4, sy + plat.h - 2);
      ctx.stroke();
    }

    if (plat.type === PLATFORM_TYPES.MOVING) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(plat.x + 9, sy + plat.h / 2, 2, 0, TWO_PI);
      ctx.arc(plat.x + plat.w - 9, sy + plat.h / 2, 2, 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawStars(ctx, state, clockMs) {
  const { stars, cameraY, height } = state;
  for (const st of stars) {
    if (st.collected) continue;
    const sy = st.y - cameraY;
    if (sy < -30 || sy > height + 30) continue;

    const bob = Math.sin(clockMs * 0.007 + st.phase) * 3.5;
    const r = st.radius;

    ctx.save();
    ctx.translate(st.x, sy + bob);
    ctx.rotate(clockMs * 0.002 + st.phase);

    ctx.shadowColor = '#ffd23f';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r : r * 0.45;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.3, 0, TWO_PI);
    ctx.fill();

    ctx.restore();
  }
}

/**
 * Galata Kulesi maskotu: sevimli Istanbul tekir kedisi.
 */
function drawGalataCat(ctx, r, facing, clockMs, boosted) {
  const dir = facing >= 0 ? 1 : -1;
  const tailWag = Math.sin(clockMs * 0.01) * 3;
  const glow = boosted ? '#39ff88' : '#ff9f1c';

  ctx.save();

  // Arkada kivrilan kedi kuyrugu
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = Math.max(3, r * 0.24);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-dir * r * 0.65, r * 0.35);
  ctx.quadraticCurveTo(-dir * r * 1.45, r * 0.1 + tailWag, -dir * r * 1.15, -r * 0.65 + tailWag);
  ctx.stroke();
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = Math.max(1.6, r * 0.12);
  ctx.beginPath();
  ctx.moveTo(-dir * r * 1.22, -r * 0.48 + tailWag);
  ctx.lineTo(-dir * r * 1.15, -r * 0.65 + tailWag);
  ctx.stroke();

  // Patiler
  ctx.fillStyle = '#fff7ed';
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(-r * 0.42, r * 0.88, r * 0.3, r * 0.2, 0, 0, TWO_PI);
    ctx.ellipse(r * 0.42, r * 0.88, r * 0.3, r * 0.2, 0, 0, TWO_PI);
  } else {
    ctx.arc(-r * 0.42, r * 0.88, r * 0.24, 0, TWO_PI);
    ctx.arc(r * 0.42, r * 0.88, r * 0.24, 0, TWO_PI);
  }
  ctx.fill();

  // Sivri kedi kulaklari (sol ve sag)
  ctx.shadowColor = glow;
  ctx.shadowBlur = boosted ? 22 : 12;
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(-r * 0.78, -r * 0.32);
  ctx.lineTo(-r * 0.88, -r * 1.24);
  ctx.lineTo(-r * 0.18, -r * 0.78);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(r * 0.78, -r * 0.32);
  ctx.lineTo(r * 0.88, -r * 1.24);
  ctx.lineTo(r * 0.18, -r * 0.78);
  ctx.closePath();
  ctx.fill();

  // Pembe ic kulaklar
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fda4af';
  ctx.beginPath();
  ctx.moveTo(-r * 0.7, -r * 0.45);
  ctx.lineTo(-r * 0.78, -r * 1.02);
  ctx.lineTo(-r * 0.32, -r * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(r * 0.7, -r * 0.45);
  ctx.lineTo(r * 0.78, -r * 1.02);
  ctx.lineTo(r * 0.32, -r * 0.72);
  ctx.closePath();
  ctx.fill();

  // Yuvarlak tekir govde
  ctx.shadowColor = glow;
  ctx.shadowBlur = boosted ? 22 : 12;
  if (typeof ctx.createRadialGradient === 'function') {
    const g = ctx.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r * 1.05);
    g.addColorStop(0, '#fbbf24');
    g.addColorStop(0.7, '#f59e0b');
    g.addColorStop(1, '#c2410c');
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = '#f59e0b';
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.98, 0, TWO_PI);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Alin tekir cizgileri
  ctx.strokeStyle = '#9a3412';
  ctx.lineWidth = Math.max(1.4, r * 0.09);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.92);
  ctx.lineTo(0, -r * 0.54);
  ctx.moveTo(-r * 0.26, -r * 0.86);
  ctx.lineTo(-r * 0.18, -r * 0.58);
  ctx.moveTo(r * 0.26, -r * 0.86);
  ctx.lineTo(r * 0.18, -r * 0.58);
  ctx.stroke();

  // Krem yanak/burun yamasi
  const lookX = dir * r * 0.16;
  ctx.fillStyle = '#fff7ed';
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(lookX, r * 0.26, r * 0.48, r * 0.36, 0, 0, TWO_PI);
  } else {
    ctx.arc(lookX, r * 0.26, r * 0.38, 0, TWO_PI);
  }
  ctx.fill();

  // Parlak yesil kedi gozleri
  ctx.fillStyle = '#39ff88';
  ctx.beginPath();
  ctx.arc(lookX - r * 0.3, -r * 0.12, r * 0.2, 0, TWO_PI);
  ctx.arc(lookX + r * 0.3, -r * 0.12, r * 0.2, 0, TWO_PI);
  ctx.fill();

  ctx.fillStyle = '#090220';
  ctx.beginPath();
  ctx.arc(lookX - r * 0.28, -r * 0.12, r * 0.11, 0, TWO_PI);
  ctx.arc(lookX + r * 0.32, -r * 0.12, r * 0.11, 0, TWO_PI);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(lookX - r * 0.33, -r * 0.18, r * 0.06, 0, TWO_PI);
  ctx.arc(lookX + r * 0.27, -r * 0.18, r * 0.06, 0, TWO_PI);
  ctx.fill();

  // Pembe ucgen burun + sevimli agiz
  ctx.fillStyle = '#fb7185';
  ctx.beginPath();
  ctx.moveTo(lookX - r * 0.12, r * 0.08);
  ctx.lineTo(lookX + r * 0.12, r * 0.08);
  ctx.lineTo(lookX, r * 0.22);
  ctx.closePath();
  ctx.fill();

  // Biyiklar
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = Math.max(1, r * 0.065);
  ctx.beginPath();
  ctx.moveTo(lookX - r * 0.36, r * 0.14);
  ctx.lineTo(lookX - r * 0.92, r * 0.04);
  ctx.moveTo(lookX - r * 0.36, r * 0.24);
  ctx.lineTo(lookX - r * 0.9, r * 0.28);
  ctx.moveTo(lookX + r * 0.36, r * 0.14);
  ctx.lineTo(lookX + r * 0.92, r * 0.04);
  ctx.moveTo(lookX + r * 0.36, r * 0.24);
  ctx.lineTo(lookX + r * 0.9, r * 0.28);
  ctx.stroke();

  ctx.restore();
}

/**
 * Izmir Saat Kulesi maskotu: gercekci burgu orgulu, bol susamli citir simit!
 */
function drawIzmirSimit(ctx, r, facing, clockMs, boosted) {
  const dir = facing >= 0 ? 1 : -1;
  const steam = Math.sin(clockMs * 0.008) * 2;
  const glow = boosted ? '#39ff88' : '#ffd23f';
  const ringR = r * 0.84;
  const tubeW = r * 0.44;

  ctx.save();

  // Sicak firin buhari
  ctx.strokeStyle = 'rgba(255, 248, 220, 0.42)';
  ctx.lineWidth = Math.max(1.2, r * 0.075);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.28, -r * 1.06);
  ctx.quadraticCurveTo(-r * 0.38 + steam, -r * 1.38, -r * 0.22, -r * 1.58);
  ctx.moveTo(r * 0.24, -r * 1.04);
  ctx.quadraticCurveTo(r * 0.36 - steam, -r * 1.36, r * 0.2, -r * 1.56);
  ctx.stroke();

  // 1) Pekmezle kizarmis dis halka govdesi (ortasi gercek bos simit deligi!)
  ctx.shadowColor = glow;
  ctx.shadowBlur = boosted ? 22 : 10;
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = tubeW + 2;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, TWO_PI);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Ana altin-pekmez hamur halkasi
  ctx.strokeStyle = '#c2691c';
  ctx.lineWidth = tubeW;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, TWO_PI);
  ctx.stroke();

  // Ust isik parlamasi (3D silindirik halka derinligi)
  ctx.strokeStyle = '#eab354';
  ctx.lineWidth = tubeW * 0.48;
  ctx.beginPath();
  ctx.arc(0, -r * 0.04, ringR, 0, TWO_PI);
  ctx.stroke();

  // 2) Simidin ikonik capraz burgu orgu bogumlari
  const twists = 10;
  for (let i = 0; i < twists; i += 1) {
    const a = (i / twists) * TWO_PI;
    const x1 = Math.cos(a) * (ringR - tubeW * 0.48);
    const y1 = Math.sin(a) * (ringR - tubeW * 0.48);
    const x2 = Math.cos(a + 0.24) * (ringR + tubeW * 0.48);
    const y2 = Math.sin(a + 0.24) * (ringR + tubeW * 0.48);
    ctx.strokeStyle = 'rgba(92, 34, 8, 0.65)';
    ctx.lineWidth = Math.max(1.3, r * 0.085);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Ic halka kenar golgesi (deligin 3D derinligi)
  ctx.strokeStyle = 'rgba(67, 20, 7, 0.72)';
  ctx.lineWidth = Math.max(1.2, r * 0.08);
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, ringR - tubeW * 0.48), 0, TWO_PI);
  ctx.stroke();

  // 3) Bol kavrulmus susam taneleri (tum halka boyunca yogun)
  const sesameCount = 26;
  for (let i = 0; i < sesameCount; i += 1) {
    const a = (i / sesameCount) * TWO_PI + (i % 2) * 0.07;
    const radialOffset = ((i % 3) - 1) * tubeW * 0.28;
    const sr = ringR + radialOffset;
    const sx = Math.cos(a) * sr;
    const sy = Math.sin(a) * sr;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a + 0.7);
    ctx.fillStyle = i % 3 === 0 ? '#fde68a' : '#fffbeb';
    ctx.beginPath();
    if (typeof ctx.ellipse === 'function') {
      ctx.ellipse(0, 0, Math.max(1.2, r * 0.095), Math.max(0.7, r * 0.05), 0, 0, TWO_PI);
    } else {
      ctx.arc(0, 0, Math.max(1, r * 0.07), 0, TWO_PI);
    }
    ctx.fill();
    ctx.restore();
  }

  // Ust kemerde ufak sevimli gozler (simit gorunumunu bozmadan canlilik verir)
  const lookX = dir * r * 0.12;
  ctx.fillStyle = '#1c0f05';
  ctx.beginPath();
  ctx.arc(lookX - r * 0.22, -ringR, r * 0.12, 0, TWO_PI);
  ctx.arc(lookX + r * 0.22, -ringR, r * 0.12, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(lookX - r * 0.25, -ringR - r * 0.04, r * 0.045, 0, TWO_PI);
  ctx.arc(lookX + r * 0.19, -ringR - r * 0.04, r * 0.045, 0, TWO_PI);
  ctx.fill();

  ctx.restore();
}

/**
 * Bursa Tophane maskotu: gercek tas firin Bursa tahanli (tahinli) pidesi!
 * Kabarik yumusak kizarmis hamur kenari + icte koyu karamelize tahin-seker havuzu.
 */
function drawBursaTahanli(ctx, r, facing, clockMs, boosted) {
  const dir = facing >= 0 ? 1 : -1;
  const steam = Math.sin(clockMs * 0.0085 + 1) * 2;
  const glow = boosted ? '#39ff88' : '#ff9f1c';
  const rx = r * 1.24;
  const ry = r * 0.98;

  ctx.save();

  // Tas firindan yeni cikmis sicak buhar
  ctx.strokeStyle = 'rgba(255, 245, 225, 0.45)';
  ctx.lineWidth = Math.max(1.2, r * 0.075);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, -ry - r * 0.04);
  ctx.quadraticCurveTo(-r * 0.42 + steam, -ry - r * 0.38, -r * 0.22, -ry - r * 0.58);
  ctx.moveTo(r * 0.28, -ry - r * 0.02);
  ctx.quadraticCurveTo(r * 0.4 - steam, -ry - r * 0.34, r * 0.2, -ry - r * 0.54);
  ctx.stroke();

  // 1) Alt 3D kabarik firin tabani golgesi
  ctx.fillStyle = '#5c280b';
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(0, r * 0.14, rx * 1.01, ry * 0.98, 0, 0, TWO_PI);
  } else {
    ctx.arc(0, r * 0.1, r * 1.08, 0, TWO_PI);
  }
  ctx.fill();

  // 2) Kabarik, krem-altin kizarmis yumusak pide hamuru kenari
  ctx.shadowColor = glow;
  ctx.shadowBlur = boosted ? 22 : 10;
  if (typeof ctx.createRadialGradient === 'function') {
    const dough = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.2, 0, 0, rx * 1.08);
    dough.addColorStop(0, '#fae0b0');
    dough.addColorStop(0.62, '#e2a962');
    dough.addColorStop(0.88, '#b56728');
    dough.addColorStop(1, '#7c3a12');
    ctx.fillStyle = dough;
  } else {
    ctx.fillStyle = '#d99b52';
  }
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(0, 0, rx, ry, 0, 0, TWO_PI);
  } else {
    ctx.arc(0, 0, r * 1.1, 0, TWO_PI);
  }
  ctx.fill();
  ctx.shadowBlur = 0;

  // Hamur kenarindaki dogal tas firin kizarma lekeleri (kabarciklar)
  const blisters = [
    { a: -2.4, d: 0.88, s: 0.15 },
    { a: -1.1, d: 0.9, s: 0.13 },
    { a: -0.2, d: 0.89, s: 0.14 },
    { a: 0.9, d: 0.88, s: 0.16 },
    { a: 2.1, d: 0.89, s: 0.14 },
    { a: 2.9, d: 0.87, s: 0.13 },
  ];
  ctx.fillStyle = 'rgba(130, 58, 16, 0.55)';
  for (const bl of blisters) {
    ctx.beginPath();
    if (typeof ctx.ellipse === 'function') {
      ctx.ellipse(
        Math.cos(bl.a) * rx * bl.d,
        Math.sin(bl.a) * ry * bl.d,
        r * bl.s,
        r * bl.s * 0.65,
        bl.a + Math.PI / 2,
        0,
        TWO_PI,
      );
    } else {
      ctx.arc(Math.cos(bl.a) * rx * bl.d, Math.sin(bl.a) * ry * bl.d, r * bl.s * 0.8, 0, TWO_PI);
    }
    ctx.fill();
  }

  // 3) Ortadaki derin tahin cukuru + ic hamur kenar golgesi
  ctx.fillStyle = '#472009';
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(0, r * 0.03, rx * 0.73, ry * 0.69, 0, 0, TWO_PI);
  } else {
    ctx.arc(0, r * 0.02, r * 0.76, 0, TWO_PI);
  }
  ctx.fill();

  // Gercek kavrulmus susam tahini + erimis seker karamel havuzu
  if (typeof ctx.createRadialGradient === 'function') {
    const tahini = ctx.createRadialGradient(-r * 0.14, -r * 0.1, r * 0.06, 0, r * 0.04, rx * 0.72);
    tahini.addColorStop(0, '#dca152');
    tahini.addColorStop(0.38, '#b6712a');
    tahini.addColorStop(0.75, '#7e4214');
    tahini.addColorStop(1, '#4f2409');
    ctx.fillStyle = tahini;
  } else {
    ctx.fillStyle = '#9a581f';
  }
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(0, r * 0.05, rx * 0.69, ry * 0.64, 0, 0, TWO_PI);
  } else {
    ctx.arc(0, r * 0.04, r * 0.72, 0, TWO_PI);
  }
  ctx.fill();

  // Tahin yuzeyindeki kremamsi mermerimsi tahin dalgalari ve erimis seker isiltisi
  ctx.strokeStyle = 'rgba(243, 210, 153, 0.58)';
  ctx.lineWidth = Math.max(1.3, r * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-rx * 0.42, -ry * 0.12);
  ctx.quadraticCurveTo(-rx * 0.08, -ry * 0.34, rx * 0.34, -ry * 0.08);
  ctx.moveTo(-rx * 0.34, ry * 0.22);
  ctx.quadraticCurveTo(rx * 0.05, ry * 0.06, rx * 0.38, ry * 0.24);
  ctx.stroke();

  // Firinda karamelize olmus koyu tahin kabarciklari
  ctx.fillStyle = 'rgba(69, 26, 3, 0.52)';
  ctx.beginPath();
  ctx.arc(-r * 0.28, r * 0.24, r * 0.11, 0, TWO_PI);
  ctx.arc(r * 0.34, -r * 0.12, r * 0.09, 0, TWO_PI);
  ctx.arc(r * 0.14, r * 0.3, r * 0.08, 0, TWO_PI);
  ctx.fill();

  // Islak erimis tahin parlama yansimasi
  ctx.fillStyle = 'rgba(255, 250, 235, 0.38)';
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(-r * 0.22, -r * 0.2, r * 0.24, r * 0.08, -0.35, 0, TWO_PI);
  } else {
    ctx.arc(-r * 0.22, -r * 0.2, r * 0.12, 0, TWO_PI);
  }
  ctx.fill();

  // Sevimli kucuk gozler (ust hamur kenarinda, tahin havuzunu kapatmadan)
  const lookX = dir * r * 0.12;
  ctx.fillStyle = '#1c0f05';
  ctx.beginPath();
  ctx.arc(lookX - r * 0.22, -ry * 0.78, r * 0.12, 0, TWO_PI);
  ctx.arc(lookX + r * 0.22, -ry * 0.78, r * 0.12, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(lookX - r * 0.25, -ry * 0.82, r * 0.045, 0, TWO_PI);
  ctx.arc(lookX + r * 0.19, -ry * 0.82, r * 0.045, 0, TWO_PI);
  ctx.fill();

  ctx.restore();
}

function drawStageMascot(ctx, stageId, cx, cy, r, facing, clockMs, boosted) {
  ctx.save();
  ctx.translate(cx, cy);
  if (stageId === 'galata') {
    drawGalataCat(ctx, r, facing, clockMs, boosted);
  } else if (stageId === 'izmir') {
    drawIzmirSimit(ctx, r, facing, clockMs, boosted);
  } else {
    drawBursaTahanli(ctx, r, facing, clockMs, boosted);
  }
  ctx.restore();
}

function drawPlayer(ctx, state, fx) {
  const { player, cameraY, stage } = state;
  const sx = player.x;
  const sy = player.y - cameraY;
  const clockMs = fx ? fx.clockMs : state.timeMs || 0;

  if (fx && fx.trail.length > 0) {
    for (const tr of fx.trail) {
      const alpha = clamp01(1 - tr.ageMs / Math.max(1, tr.lifeMs));
      const ty = tr.y - cameraY;
      ctx.save();
      ctx.globalAlpha = alpha * 0.7;
      ctx.fillStyle = '#39ff88';
      ctx.beginPath();
      ctx.arc(tr.x, ty, player.radius * (0.35 + 0.5 * alpha), 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.save();
  ctx.translate(sx, sy);

  const squashAmt = player.squash * 0.24;
  const riseStretch = player.vy < -280 ? 0.12 : 0;
  const scaleX = 1 + squashAmt - riseStretch * 0.6;
  const scaleY = 1 - squashAmt + riseStretch;
  if (typeof ctx.scale === 'function') {
    ctx.scale(scaleX, scaleY);
  }

  const stageId = stage ? stage.id : 'galata';
  drawStageMascot(ctx, stageId, 0, 0, player.radius, player.facing, clockMs, player.boostMs > 0);

  ctx.restore();
}

function drawEffects(ctx, state, fx) {
  if (!fx) return;
  const { cameraY } = state;

  for (const sh of fx.shards) {
    const alpha = clamp01(1 - sh.ageMs / Math.max(1, sh.lifeMs));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sh.x, sh.y - cameraY);
    ctx.rotate(sh.rot);
    ctx.fillStyle = '#ff9f1c';
    ctx.fillRect(-sh.w / 2, -sh.h / 2, sh.w, sh.h);
    ctx.restore();
  }

  for (const sp of fx.sparks) {
    const alpha = clamp01(1 - sp.ageMs / Math.max(1, sp.lifeMs));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y - cameraY, sp.radius, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  for (const p of fx.popups) {
    const alpha = clamp01(1 - p.ageMs / Math.max(1, p.lifeMs));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '400 17px Audiowide, sans-serif';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(11, 3, 38, 0.9)';
    if (typeof ctx.strokeText === 'function') {
      ctx.strokeText(p.text, p.x, p.y - cameraY);
    }
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y - cameraY);
    ctx.restore();
  }

  for (const c of fx.confetti) {
    const alpha = clamp01(1 - c.ageMs / Math.max(1, c.lifeMs));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
}

function drawProgressGauge(ctx, state) {
  const { height, stage, progress, floor, targetFloors } = state;
  const barX = 34;
  const barTop = 148;
  const barH = Math.max(160, height - 220);
  const barW = 10;

  ctx.save();

  // Zirve yildizi
  ctx.textAlign = 'center';
  ctx.font = '400 11px Audiowide, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('★ ZİRVE', barX + barW / 2, barTop - 12);

  // Arka ray
  drawRoundedRect(ctx, barX, barTop, barW, barH, 5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(233, 228, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Dolan kisim (alttan yukari)
  const fillH = Math.max(0, Math.round(barH * clamp01(progress)));
  if (fillH > 0) {
    ctx.shadowColor = stage.accent;
    ctx.shadowBlur = 10;
    drawRoundedRect(ctx, barX, barTop + barH - fillH, barW, fillH, 5);
    ctx.fillStyle = stage.accent;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Oyuncu isaretcisi
  const markerY = barTop + barH - fillH;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(barX + barW / 2, markerY, 6, 0, TWO_PI);
  ctx.fill();

  // Yuzde ve kalan kat
  const pct = Math.round(clamp01(progress) * 100);
  ctx.textAlign = 'left';
  ctx.font = '400 12px Audiowide, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`%${pct}`, barX + 20, markerY + 4);

  ctx.font = '700 12px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.fillText(`${floor}/${targetFloors} KAT`, 18, barTop + barH + 22);

  ctx.restore();
}

function drawHud(ctx, state, bestScore) {
  const { width, stage } = state;
  ctx.save();

  // Sol ust: Kat / Hedef + Yildizlar
  ctx.textAlign = 'left';
  ctx.font = '700 12px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.fillText('KAT', 20, 22);

  ctx.font = '400 22px Audiowide, sans-serif';
  ctx.fillStyle = stage.accent;
  ctx.shadowColor = stage.accent;
  ctx.shadowBlur = 10;
  ctx.fillText(`${state.floor}/${state.targetFloors}`, 20, 48);
  ctx.shadowBlur = 0;

  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(`YILDIZ: ${state.starsCollected}`, 20, 68);

  if (state.starCombo > 1 && state.starComboTimerMs > 0) {
    ctx.font = '400 13px Audiowide, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(`x${state.starCombo} KOMBO`, 20, 88);
  }

  // Orta ust: Bolum + Kule Adi
  ctx.textAlign = 'center';
  ctx.font = '400 17px Audiowide, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = stage.accent;
  ctx.shadowBlur = 10;
  ctx.fillText(`BÖLÜM ${stage.number} · ${toTrUpper(stage.name)}`, width / 2, 28);
  ctx.shadowBlur = 0;

  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = stage.accent;
  ctx.fillText(`${toTrUpper(stage.city)} · KULE TIRMANIŞI`, width / 2, 46);

  // Sag ust: Skor + En yuksek (HTML baglanti rozetinin altinda)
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

function drawSmallCrosshair(ctx, aim) {
  if (!aim) return;
  ctx.save();
  ctx.translate(aim.x, aim.y);

  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = 'rgba(233, 228, 255, 0.85)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, CROSSHAIR_RADIUS_PX, 0, TWO_PI);
  ctx.stroke();

  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, TWO_PI);
  ctx.fill();

  ctx.restore();
}

function drawResultButtons(ctx, chooser, accentColor) {
  if (!chooser) return;
  for (let i = 0; i < chooser.items.length; i += 1) {
    const item = chooser.items[i];
    const { x, y, w, h } = item.rect;
    const isFocused = i === chooser.focusedIndex;
    const isHovered = i === chooser.hoveredIndex;
    const accent = isHovered ? '#ffd23f' : accentColor;

    ctx.save();
    if (isFocused) {
      ctx.shadowColor = accent;
      ctx.shadowBlur = 18;
    }
    drawRoundedRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = 'rgba(18, 6, 55, 0.9)';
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

function drawGameOverOverlay(ctx, state, bestScore, isNewBest, chooser) {
  const { width, height, stage } = state;

  ctx.save();
  ctx.fillStyle = 'rgba(5, 1, 15, 0.84)';
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ff4d6d';
  ctx.shadowBlur = 24;
  ctx.font = '400 44px Audiowide, sans-serif';
  ctx.fillText('OYUN BİTTİ', width / 2, height / 2 - 54);
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffd23f';
  ctx.font = '400 19px Audiowide, sans-serif';
  ctx.fillText(`SKOR: ${state.score}   ·   EN YÜKSEK: ${bestScore}`, width / 2, height / 2 - 10);

  if (isNewBest) {
    ctx.fillStyle = '#ffd23f';
    ctx.font = '400 17px Audiowide, sans-serif';
    ctx.fillText('Yeni rekor!', width / 2, height / 2 + 26);
  } else {
    ctx.fillStyle = '#b9b0e6';
    ctx.font = '700 16px Rajdhani, sans-serif';
    ctx.fillText(
      `${stage.name} · ${state.floor}/${state.targetFloors} Kat`,
      width / 2,
      height / 2 + 26,
    );
  }

  drawResultButtons(ctx, chooser, stage.accent);
  ctx.restore();
}

function drawVictoryOverlay(ctx, state, bestScore, unlockedNextName, chooser) {
  const { width, height, stage } = state;
  const isFinal = stage.index === TOWER_STAGES.length - 1;

  ctx.save();
  ctx.fillStyle = 'rgba(5, 1, 18, 0.84)';
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 24;
  ctx.font = '400 34px Audiowide, sans-serif';
  const title = isFinal
    ? 'TÜM KULELER TAMAMLANDI!'
    : `${toTrUpper(stage.name)} ZİRVESİ!`;
  ctx.fillText(title, width / 2, height / 2 - 66);
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#39ff88';
  ctx.font = '700 19px Rajdhani, sans-serif';
  const sub = unlockedNextName
    ? `Yeni kule açıldı: ${unlockedNextName}!`
    : isFinal
      ? 'Galata · İzmir Saat Kulesi · Bursa Tophane Şampiyonu!'
      : `${stage.city} zirvesine ulaştın!`;
  ctx.fillText(sub, width / 2, height / 2 - 24);

  ctx.fillStyle = '#ffffff';
  ctx.font = '400 19px Audiowide, sans-serif';
  ctx.fillText(`SKOR: ${state.score}   ·   EN YÜKSEK: ${bestScore}`, width / 2, height / 2 + 16);

  ctx.fillStyle = '#b9b0e6';
  ctx.font = '700 15px Rajdhani, sans-serif';
  ctx.fillText(`Yıldızlar: ${state.starsCollected} · Zirve Bonusu +250`, width / 2, height / 2 + 46);

  drawResultButtons(ctx, chooser, '#39ff88');
  ctx.restore();
}

/**
 * Neon Tower aktif oyun sahnesinin tamamini cizer.
 */
export function renderTowerScene(
  ctx,
  state,
  fx,
  {
    bestScore = 0,
    isNewBest = false,
    unlockedNextName = '',
    chooser = null,
    aim = null,
  } = {},
) {
  const activeAim = aim || state.aim;

  const clockMs = fx ? fx.clockMs : state.timeMs;
  drawTowerBackdrop(ctx, state, clockMs);
  drawPlatforms(ctx, state, clockMs);
  drawStars(ctx, state, clockMs);
  drawPlayer(ctx, state, fx);
  drawEffects(ctx, state, fx);
  drawProgressGauge(ctx, state);
  drawHud(ctx, state, bestScore);

  if (state.victory) {
    drawVictoryOverlay(ctx, state, bestScore, unlockedNextName, chooser);
  } else if (state.gameOver) {
    drawGameOverOverlay(ctx, state, bestScore, isNewBest, chooser);
  }

  drawSmallCrosshair(ctx, activeAim);
}
