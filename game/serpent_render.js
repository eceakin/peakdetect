// serpent_render.js - Neon Serpent Canvas cizimi, gorsel efektler ve localStorage rekoru.
// Tum gorseller Canvas sekilleriyle uretilir; dis kutuphane veya resim yoktur.

import {
  HEAD_RADIUS_PX,
  ORB_TYPES,
} from './serpent_logic.js';

export const BEST_SCORE_KEY = 'peakdetect.neonserpent.best'; // localStorage anahtari
export const SKIN_STORAGE_KEY = 'peakdetect.neonserpent.skin'; // secili kostum anahtari

// 8 ozgun, anlamli ve tamami ucretsiz solucan renk kombinasyonu
export const SERPENT_SKINS = Object.freeze([
  {
    id: 'aurora',
    name: 'Kuzey Işıkları',
    meaning: 'Kutup gökyüzünün dansı',
    accent: '#22e6ff',
    headColor: '#22e6ff',
    headCore: '#e8fdff',
    eyeColor: '#ffd23f',
    pattern: 'aurora',
    stops: [[34, 230, 255], [57, 255, 136], [168, 85, 247]],
  },
  {
    id: 'anadolu',
    name: 'Anadolu Ateşi',
    meaning: 'Volkanik kor ve yaşam enerjisi',
    accent: '#ff7b00',
    headColor: '#ff3b30',
    headCore: '#fff3c4',
    eyeColor: '#ffffff',
    pattern: 'ember',
    stops: [[255, 42, 85], [255, 123, 0], [255, 210, 63]],
  },
  {
    id: 'ege',
    name: 'Ege Derinliği',
    meaning: 'Turkuaz koylar ve deniz köpüğü',
    accent: '#06b6d4',
    headColor: '#38bdf8',
    headCore: '#f0f9ff',
    eyeColor: '#fde047',
    pattern: 'ocean',
    stops: [[29, 78, 216], [6, 182, 212], [165, 243, 252]],
  },
  {
    id: 'orkide',
    name: 'Gece Orkidesi',
    meaning: 'Ay ışığında açan gizem',
    accent: '#ff2bd6',
    headColor: '#ff2bd6',
    headCore: '#fde8ff',
    eyeColor: '#22e6ff',
    pattern: 'banded',
    stops: [[255, 43, 214], [124, 58, 237], [240, 171, 252]],
  },
  {
    id: 'anka',
    name: 'Zümrüt Anka',
    meaning: 'Ormanın ruhu ve yeniden doğuş',
    accent: '#39ff88',
    headColor: '#10b981',
    headCore: '#ecfdf5',
    eyeColor: '#ffd23f',
    pattern: 'aurora',
    stops: [[16, 185, 129], [132, 204, 22], [253, 224, 71]],
  },
  {
    id: 'prizma',
    name: 'Gökkuşağı Prizması',
    meaning: 'Işığın 7 rengi ve sonsuzluk',
    accent: '#ffd23f',
    headColor: '#ff5e7e',
    headCore: '#ffffff',
    eyeColor: '#090220',
    pattern: 'prism',
    stops: [[255, 77, 109], [255, 159, 28], [255, 210, 63], [57, 255, 136], [34, 230, 255], [168, 85, 247]],
  },
  {
    id: 'samanyolu',
    name: 'Samanyolu',
    meaning: 'Yıldız tozu ve galaksi çekirdeği',
    accent: '#a78bfa',
    headColor: '#6366f1',
    headCore: '#fef9c3',
    eyeColor: '#fde68a',
    pattern: 'starry',
    stops: [[49, 46, 129], [129, 140, 248], [253, 230, 138]],
  },
  {
    id: 'bogaz',
    name: 'Boğaz Gün Batımı',
    meaning: 'İstanbul kızıllığı ve altın ufuk',
    accent: '#fb7185',
    headColor: '#fb7185',
    headCore: '#fff1f2',
    eyeColor: '#fef08a',
    pattern: 'ember',
    stops: [[251, 113, 133], [249, 115, 22], [250, 204, 21], [147, 51, 234]],
  },
]);

export function getSerpentSkin(skinId) {
  return SERPENT_SKINS.find((s) => s.id === skinId) || SERPENT_SKINS[0];
}

export const SPARK_LIFE_MS = 520;           // kure/hasar kivilcim omru (ms)
export const RING_LIFE_MS = 460;            // genisleyen sok halkasi omru (ms)
export const POPUP_LIFE_MS = 850;           // yuzen puan/kombo yazisi omru (ms)
export const SHAKE_DURATION_MS = 260;       // hasarda ekran sarsintisi suresi (ms)
export const WALL_FLASH_DURATION_MS = 320;  // duvara carpmada cerceve kirmizi parlamasi (ms)

export const SPARK_COUNT_ORB = 12;          // kure yeme kivilcim sayisi (adet)
export const SPARK_COUNT_DAMAGE = 20;       // hasar kivilcim sayisi (adet)
export const SHAKE_AMPLITUDE_PX = 9;        // ekran sarsintisi tepe genligi (px)
export const POPUP_RISE_PX_S = 62;          // yuzen puan yazisi yukari hizi (px/s)
export const GRID_STEP_PX = 40;             // arena arka plan izgarasi adimi (px)
export const CROSSHAIR_RADIUS_PX = 9;       // kucuk nisangah yaricapi (px)

export const MAX_SPARKS = 140;              // ayni anda en fazla kivilcim (adet)
export const MAX_RINGS = 16;                // ayni anda en fazla sok halkasi (adet)
export const MAX_POPUPS = 12;               // ayni anda en fazla yuzen yazi (adet)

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

export function lifeAlpha(ageMs, lifeMs, fadeRatio = 1) {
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

export function createSerpentEffects(seed = 1) {
  return {
    rngState: (Number(seed) >>> 0) || 1,
    clockMs: 0,
    shakeMs: 0,
    wallFlashMs: 0,
    sparks: [],
    rings: [],
    popups: [],
  };
}

export function spawnSparks(x, y, color, seed, count = SPARK_COUNT_ORB) {
  const rng = makeRenderRng(seed);
  const list = [];
  for (let i = 0; i < count; i += 1) {
    const a = rng() * TWO_PI;
    const speed = 90 + rng() * 230;
    list.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      radius: 2 + rng() * 3.2,
      color,
      ageMs: 0,
      lifeMs: SPARK_LIFE_MS * (0.7 + rng() * 0.45),
    });
  }
  return list;
}

/**
 * serpent_logic olaylarini (eatEvents, damageEvents) gorsel efektlere cevirir.
 */
export function ingestSerpentEvents(fx, state) {
  if (!fx || !state) return;

  if (Array.isArray(state.eatEvents)) {
    for (const ev of state.eatEvents) {
      const isSuper = ev.type === ORB_TYPES.SUPER;
      const color = isSuper ? '#ffd23f' : '#22e6ff';
      addWithLimit(
        fx.sparks,
        spawnSparks(ev.x, ev.y, color, nextFxSeed(fx), isSuper ? 18 : SPARK_COUNT_ORB),
        MAX_SPARKS,
      );
      addWithLimit(
        fx.rings,
        [
          {
            x: ev.x,
            y: ev.y,
            color,
            startR: isSuper ? 12 : 8,
            maxR: isSuper ? 68 : 46,
            ageMs: 0,
            lifeMs: RING_LIFE_MS,
          },
        ],
        MAX_RINGS,
      );
      const label = ev.combo > 1 ? `+${ev.points}  x${ev.combo}` : `+${ev.points}`;
      addWithLimit(
        fx.popups,
        [
          {
            x: ev.x,
            y: ev.y - 10,
            text: label,
            color: isSuper || ev.combo > 1 ? '#ffd23f' : '#22e6ff',
            ageMs: 0,
            lifeMs: POPUP_LIFE_MS,
          },
        ],
        MAX_POPUPS,
      );
    }
  }

  if (Array.isArray(state.damageEvents)) {
    for (const ev of state.damageEvents) {
      fx.shakeMs = SHAKE_DURATION_MS;
      if (ev.reason === 'wall') {
        fx.wallFlashMs = WALL_FLASH_DURATION_MS;
      }
      addWithLimit(
        fx.sparks,
        spawnSparks(ev.x, ev.y, '#ff4d6d', nextFxSeed(fx), SPARK_COUNT_DAMAGE),
        MAX_SPARKS,
      );
      addWithLimit(
        fx.rings,
        [
          {
            x: ev.x,
            y: ev.y,
            color: '#ff2bd6',
            startR: 12,
            maxR: 92,
            ageMs: 0,
            lifeMs: RING_LIFE_MS,
          },
        ],
        MAX_RINGS,
      );
      const reasonText =
        ev.reason === 'wall'
          ? 'DUVAR!'
          : ev.reason === 'self'
            ? 'KUYRUK!'
            : 'TUZAK!';
      addWithLimit(
        fx.popups,
        [
          {
            x: ev.x,
            y: ev.y - 12,
            text: reasonText,
            color: '#ff4d6d',
            ageMs: 0,
            lifeMs: POPUP_LIFE_MS,
          },
        ],
        MAX_POPUPS,
      );
    }
  }
}

export function stepSerpentEffects(fx, dtMs) {
  if (!fx) return;
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  const dtS = dt / 1000;
  fx.clockMs += dt;
  fx.shakeMs = Math.max(0, fx.shakeMs - dt);
  fx.wallFlashMs = Math.max(0, fx.wallFlashMs - dt);

  for (let i = fx.sparks.length - 1; i >= 0; i -= 1) {
    const sp = fx.sparks[i];
    sp.ageMs += dt;
    if (sp.ageMs >= sp.lifeMs) {
      fx.sparks.splice(i, 1);
      continue;
    }
    sp.x += sp.vx * dtS;
    sp.y += sp.vy * dtS;
    sp.vx *= 0.96;
    sp.vy *= 0.96;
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

// --- localStorage rekor yardimcilari ---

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

export function loadSelectedSkinId(storage) {
  try {
    const st = resolveStorage(storage);
    if (!st || typeof st.getItem !== 'function') return SERPENT_SKINS[0].id;
    const raw = st.getItem(SKIN_STORAGE_KEY);
    return getSerpentSkin(raw).id;
  } catch {
    return SERPENT_SKINS[0].id;
  }
}

export function saveSelectedSkinId(skinId, storage) {
  try {
    const st = resolveStorage(storage);
    if (!st || typeof st.setItem !== 'function') return false;
    const valid = getSerpentSkin(skinId).id;
    st.setItem(SKIN_STORAGE_KEY, valid);
    return true;
  } catch {
    return false;
  }
}

/**
 * Verilen kostum icin segment rengini (rgb) hesaplar.
 */
export function sampleSkinColor(skin, t, index = 0, clockMs = 0) {
  const s = skin || SERPENT_SKINS[0];
  const stops = s.stops;
  let pos = clamp01(t);

  if (s.pattern === 'prism') {
    pos = (t + (clockMs * 0.00035)) % 1;
  } else if (s.pattern === 'banded') {
    pos = index % 4 < 2 ? clamp01(t * 0.55) : clamp01(0.45 + t * 0.55);
  } else if (s.pattern === 'aurora') {
    pos = clamp01(t + Math.sin(clockMs * 0.002 + index * 0.35) * 0.08);
  }

  const scaled = pos * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const c0 = stops[idx];
  const c1 = stops[idx + 1];
  const r = Math.round(c0[0] + (c1[0] - c0[0]) * frac);
  const g = Math.round(c0[1] + (c1[1] - c0[1]) * frac);
  const b = Math.round(c0[2] + (c1[2] - c0[2]) * frac);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Renk Magazasi yerlesimi: 8 kostum karti (2x4) + altta OYNA dugmesi.
 */
export function createSerpentShopLayout(width = 960, height = 600) {
  const cols = 4;
  const cardW = 214;
  const cardH = 152;
  const gapX = 14;
  const gapY = 14;
  const totalW = cols * cardW + (cols - 1) * gapX;
  const startX = Math.round((width - totalW) / 2);
  const startY = 116;

  const items = SERPENT_SKINS.map((skin, idx) => {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    return {
      id: `skin:${skin.id}`,
      skinId: skin.id,
      skin,
      label: skin.name,
      rect: {
        x: startX + col * (cardW + gapX),
        y: startY + row * (cardH + gapY),
        w: cardW,
        h: cardH,
      },
    };
  });

  const playW = 248;
  const playH = 48;
  items.push({
    id: 'play',
    label: 'OYNA (Enter)',
    rect: {
      x: Math.round((width - playW) / 2),
      y: Math.min(height - 76, startY + cardH * 2 + gapY + 26),
      w: playW,
      h: playH,
    },
  });

  return items;
}

/**
 * Oyun bitti ekrani icin 3 dugme: Tekrar, Magaza, Menu.
 */
export function createSerpentGameOverLayout(width = 960, height = 600) {
  const btnW = 196;
  const btnH = 50;
  const gap = 18;
  const totalW = btnW * 3 + gap * 2;
  const startX = Math.round((width - totalW) / 2);
  const y = Math.round(height / 2 + 76);

  return [
    { id: 'restart', label: 'Tekrar (Enter)', rect: { x: startX, y, w: btnW, h: btnH } },
    { id: 'shop', label: 'Renk Mağazası', rect: { x: startX + btnW + gap, y, w: btnW, h: btnH } },
    { id: 'menu', label: 'Menü (Esc)', rect: { x: startX + (btnW + gap) * 2, y, w: btnW, h: btnH } },
  ];
}

// --- Cizim yardimcilari ---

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

function drawArenaBackground(ctx, state, wallFlashMs) {
  const { width, height, bounds } = state;

  ctx.save();
  if (typeof ctx.createRadialGradient === 'function') {
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      20,
      width * 0.5,
      height * 0.48,
      Math.max(width, height) * 0.78,
    );
    bg.addColorStop(0, '#1e084b');
    bg.addColorStop(0.6, '#0a0324');
    bg.addColorStop(1, '#04010e');
    ctx.fillStyle = bg;
  } else {
    ctx.fillStyle = '#0a0324';
  }
  ctx.fillRect(0, 0, width, height);

  // Arena ici neon izgara
  ctx.save();
  ctx.beginPath();
  ctx.rect(bounds.minX, bounds.minY, bounds.width, bounds.height);
  ctx.clip();

  ctx.strokeStyle = 'rgba(34, 230, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = bounds.minX; x <= bounds.maxX; x += GRID_STEP_PX) {
    ctx.moveTo(x, bounds.minY);
    ctx.lineTo(x, bounds.maxY);
  }
  for (let y = bounds.minY; y <= bounds.maxY; y += GRID_STEP_PX) {
    ctx.moveTo(bounds.minX, y);
    ctx.lineTo(bounds.maxX, y);
  }
  ctx.stroke();
  ctx.restore();

  // Arena duvari (duvar carpmasinda kirmizi parlar)
  const flash = wallFlashMs > 0 ? clamp01(wallFlashMs / WALL_FLASH_DURATION_MS) : 0;
  const borderColor = flash > 0.15 ? '#ff4d6d' : '#22e6ff';

  ctx.save();
  ctx.shadowColor = borderColor;
  ctx.shadowBlur = flash > 0.15 ? 20 : 12;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = flash > 0.15 ? 3 : 2;
  drawRoundedRect(ctx, bounds.minX, bounds.minY, bounds.width, bounds.height, 12);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawOrbs(ctx, orbs, clockMs) {
  for (const orb of orbs) {
    const isSuper = orb.type === ORB_TYPES.SUPER;
    const pulse = 1 + 0.14 * Math.sin(clockMs * 0.008 + orb.phase);
    const r = orb.radius * pulse;

    ctx.save();
    ctx.translate(orb.x, orb.y);

    if (isSuper) {
      // Kalan sure yayi
      const remain = orb.lifeMs > 0 ? clamp01(1 - orb.ageMs / orb.lifeMs) : 1;
      ctx.strokeStyle = 'rgba(255, 210, 63, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, orb.radius + 7, -Math.PI / 2, -Math.PI / 2 + TWO_PI * remain);
      ctx.stroke();

      // Altin dis hale
      ctx.shadowColor = '#ff9f1c';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, TWO_PI);
      ctx.fill();

      // Parlak beyaz yildiz cekirdegi
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.4, 0, TWO_PI);
      ctx.fill();
    } else {
      ctx.shadowColor = '#22e6ff';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#22e6ff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, 0, TWO_PI);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e6fbff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.38, 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawHazards(ctx, hazards, clockMs) {
  for (const h of hazards) {
    ctx.save();
    ctx.translate(h.x, h.y);

    if (h.phase === 'arming') {
      const progress = clamp01(h.ageMs / Math.max(1, h.armingMs));
      // Kesikli uyari halkasi
      ctx.strokeStyle = 'rgba(255, 77, 109, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, h.radius + 4, 0, TWO_PI);
      ctx.stroke();
      ctx.setLineDash([]);

      // Dolan aktivasyon yayi
      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius + 4, -Math.PI / 2, -Math.PI / 2 + TWO_PI * progress);
      ctx.stroke();

      // Buyuyen kirmizi cekirdek
      ctx.fillStyle = `rgba(255, 43, 214, ${(0.2 + 0.5 * progress).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(3, h.radius * 0.55 * progress), 0, TWO_PI);
      ctx.fill();
    } else {
      const remainMs = Math.max(0, h.activeLifeMs - h.ageMs);
      const fade = remainMs < 1200 ? clamp01(remainMs / 1200) : 1;
      const rot = h.spin + clockMs * 0.0028;

      ctx.globalAlpha = fade;
      ctx.rotate(rot);

      // Dis kirmizi-pembe parlayan mayin dikenleri
      ctx.shadowColor = '#ff2bd6';
      ctx.shadowBlur = 16;
      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      const spikes = 6;
      for (let i = 0; i < spikes; i += 1) {
        const a = (i / spikes) * TWO_PI;
        const rIn = h.radius * 0.52;
        const rOut = h.radius + 3;
        ctx.moveTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
        ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
      }
      ctx.stroke();

      ctx.fillStyle = '#3b0622';
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * 0.72, 0, TWO_PI);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ff9bb3';
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * 0.28, 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawSerpent(ctx, state, clockMs, skin) {
  const segs = state.segments;
  if (!segs || segs.length === 0) return;
  const activeSkin = skin || SERPENT_SKINS[0];

  // Dokunulmazlik yanip sonmesi
  const blinking = state.invulnMs > 0 && Math.floor(clockMs / 80) % 2 === 0;
  const baseAlpha = blinking ? 0.42 : 1;

  ctx.save();
  ctx.globalAlpha = baseAlpha;

  // Bas ile imlec arasi cok hafif yon kilavuzu
  const head = segs[0];
  if (state.aim && !state.gameOver) {
    ctx.save();
    ctx.strokeStyle = activeSkin.accent;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(head.x, head.y);
    ctx.lineTo(state.aim.x, state.aim.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Govde (kuyruktan basa dogru cizerek ust uste dogal derinlik ver)
  const n = segs.length;
  for (let i = n - 1; i >= 1; i -= 1) {
    const t = i / Math.max(1, n - 1); // 0 = bas yakini, 1 = kuyruk ucu
    const seg = segs[i];
    const radius = HEAD_RADIUS_PX * (0.94 - 0.62 * t);
    const color = sampleSkinColor(activeSkin, t, i, clockMs);

    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(seg.x, seg.y, radius, 0, TWO_PI);
    ctx.fill();

    // Ic parlak enerji seridi / Samanyolu yildiz tozu pariltisi
    if (radius > 4.6) {
      ctx.beginPath();
      if (activeSkin.pattern === 'starry') {
        const twinkle = (i + Math.floor(clockMs / 180)) % 3 === 0;
        ctx.fillStyle = twinkle ? '#fef08a' : 'rgba(240, 252, 255, 0.35)';
        ctx.arc(seg.x, seg.y, radius * (twinkle ? 0.42 : 0.24), 0, TWO_PI);
      } else {
        ctx.fillStyle = 'rgba(245, 253, 255, 0.42)';
        ctx.arc(seg.x, seg.y, radius * 0.4, 0, TWO_PI);
      }
      ctx.fill();
    }
  }

  // Parlayan yilan basi
  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(state.angle);

  ctx.shadowColor = activeSkin.headColor;
  ctx.shadowBlur = 18;
  ctx.fillStyle = activeSkin.headColor;
  ctx.beginPath();
  ctx.ellipse(1, 0, HEAD_RADIUS_PX * 1.12, HEAD_RADIUS_PX * 0.96, 0, 0, TWO_PI);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = activeSkin.headCore;
  ctx.beginPath();
  ctx.ellipse(2, 0, HEAD_RADIUS_PX * 0.52, HEAD_RADIUS_PX * 0.42, 0, 0, TWO_PI);
  ctx.fill();

  // Gozler
  ctx.fillStyle = '#090220';
  ctx.beginPath();
  ctx.arc(5, -4.6, 2.6, 0, TWO_PI);
  ctx.arc(5, 4.6, 2.6, 0, TWO_PI);
  ctx.fill();

  ctx.fillStyle = activeSkin.eyeColor;
  ctx.beginPath();
  ctx.arc(5.8, -4.6, 1.15, 0, TWO_PI);
  ctx.arc(5.8, 4.6, 1.15, 0, TWO_PI);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

function drawEffects(ctx, fx) {
  if (!fx) return;

  for (const r of fx.rings) {
    const t = clamp01(r.ageMs / Math.max(1, r.lifeMs));
    const alpha = 1 - t;
    const rad = r.startR + (r.maxR - r.startR) * t;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2.5 * (1 - t * 0.5);
    ctx.beginPath();
    ctx.arc(r.x, r.y, rad, 0, TWO_PI);
    ctx.stroke();
    ctx.restore();
  }

  for (const sp of fx.sparks) {
    const alpha = lifeAlpha(sp.ageMs, sp.lifeMs, 0.8);
    if (alpha <= 0) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.radius, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  for (const p of fx.popups) {
    const alpha = lifeAlpha(p.ageMs, p.lifeMs, 0.65);
    if (alpha <= 0) continue;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '400 18px Audiowide, sans-serif';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(11, 3, 38, 0.9)';
    if (typeof ctx.strokeText === 'function') {
      ctx.strokeText(p.text, p.x, p.y);
    }
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  }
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

  // Sol ust: Canlar + Uzunluk + aktif kombo
  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.textAlign = 'left';
  ctx.fillText('CAN', 20, 22);
  for (let i = 0; i < state.maxLives; i += 1) {
    drawHeart(ctx, 28 + i * 24, 40, 10, i < state.lives);
  }

  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#22e6ff';
  ctx.fillText(`UZUNLUK: ${state.segments.length}`, 114, 44);

  if (state.comboCount > 1 && state.comboTimerMs > 0) {
    ctx.font = '400 14px Audiowide, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.shadowColor = '#ffd23f';
    ctx.shadowBlur = 10;
    ctx.fillText(`x${state.comboCount} KOMBO`, 220, 44);
    ctx.shadowBlur = 0;
  }

  // Orta ust: Seviye + oyun adi (camgobegi vurgu)
  ctx.textAlign = 'center';
  ctx.font = '400 18px Audiowide, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 10;
  ctx.fillText(`SEVİYE ${state.level}`, width / 2, 28);
  ctx.shadowBlur = 0;

  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#22e6ff';
  ctx.fillText('NEON SERPENT', width / 2, 46);

  // Sag ust: Skor + En yuksek (sag ustteki HTML baglanti rozetinin altinda)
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

  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = 'rgba(233, 228, 255, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, CROSSHAIR_RADIUS_PX, 0, TWO_PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.lineTo(-5, 0);
  ctx.moveTo(5, 0);
  ctx.lineTo(13, 0);
  ctx.moveTo(0, -13);
  ctx.lineTo(0, -5);
  ctx.moveTo(0, 5);
  ctx.lineTo(0, 13);
  ctx.stroke();

  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, TWO_PI);
  ctx.fill();

  ctx.restore();
}

function drawGameOverOverlay(ctx, state, bestScore, isNewBest, chooser) {
  const { width, height } = state;

  ctx.save();
  ctx.fillStyle = 'rgba(5, 1, 15, 0.84)';
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 24;
  ctx.font = '400 46px Audiowide, sans-serif';
  ctx.fillText('OYUN BİTTİ', width / 2, height / 2 - 48);
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffd23f';
  ctx.font = '400 20px Audiowide, sans-serif';
  ctx.fillText(`SKOR: ${state.score}   ·   EN YÜKSEK: ${bestScore}`, width / 2, height / 2 - 4);

  if (isNewBest) {
    ctx.fillStyle = '#ffd23f';
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 12;
    ctx.font = '400 18px Audiowide, sans-serif';
    ctx.fillText('Yeni rekor!', width / 2, height / 2 + 30);
    ctx.shadowBlur = 0;
  } else {
    ctx.fillStyle = '#b9b0e6';
    ctx.font = '700 16px Rajdhani, sans-serif';
    ctx.fillText(`Seviye ${state.level} · Uzunluk ${state.segments.length}`, width / 2, height / 2 + 28);
  }

  if (chooser) {
    for (let i = 0; i < chooser.items.length; i += 1) {
      const item = chooser.items[i];
      const { x, y, w, h } = item.rect;
      const isFocused = i === chooser.focusedIndex;
      const isHovered = i === chooser.hoveredIndex;
      const accent = isHovered ? '#ffd23f' : '#22e6ff';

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

function drawMiniSerpentPreview(ctx, cx, cy, skin, clockMs) {
  const count = 13;
  const spanX = 112;
  ctx.save();
  for (let i = count - 1; i >= 0; i -= 1) {
    const t = i / (count - 1);
    const px = cx + spanX * 0.44 - t * spanX;
    const py = cy + Math.sin(t * 5.2 - clockMs * 0.0045) * 11;
    const rad = i === 0 ? 10 : 8.5 * (1 - 0.55 * t);

    ctx.fillStyle = i === 0 ? skin.headColor : sampleSkinColor(skin, t, i, clockMs);
    if (i === 0) {
      ctx.shadowColor = skin.headColor;
      ctx.shadowBlur = 12;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, TWO_PI);
    ctx.fill();

    if (i > 0 && rad > 4) {
      ctx.fillStyle = skin.pattern === 'starry' && i % 3 === 0 ? '#fef08a' : 'rgba(255, 255, 255, 0.38)';
      ctx.beginPath();
      ctx.arc(px, py, rad * 0.36, 0, TWO_PI);
      ctx.fill();
    }
  }

  // Mini gozler
  const headX = cx + spanX * 0.44;
  const headY = cy + Math.sin(-clockMs * 0.0045) * 11;
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#090220';
  ctx.beginPath();
  ctx.arc(headX + 3.5, headY - 3.2, 2, 0, TWO_PI);
  ctx.arc(headX + 3.5, headY + 3.2, 2, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = skin.eyeColor;
  ctx.beginPath();
  ctx.arc(headX + 4.1, headY - 3.2, 0.9, 0, TWO_PI);
  ctx.arc(headX + 4.1, headY + 3.2, 0.9, 0, TWO_PI);
  ctx.fill();
  ctx.restore();
}

/**
 * Neon Serpent Renk Magazasi ekranini cizer (8 ucretsiz kostum + OYNA dugmesi).
 */
export function renderSerpentShopScene(
  ctx,
  {
    width = 960,
    height = 600,
    chooser = null,
    selectedSkinId = SERPENT_SKINS[0].id,
    bestScore = 0,
    clockMs = 0,
    aim = null,
  } = {},
) {
  ctx.save();

  // Radyal neon arka plan
  if (typeof ctx.createRadialGradient === 'function') {
    const bg = ctx.createRadialGradient(width / 2, height * 0.25, 30, width / 2, height * 0.5, width * 0.72);
    bg.addColorStop(0, '#2a0b5e');
    bg.addColorStop(0.55, '#0b0326');
    bg.addColorStop(1, '#05010f');
    ctx.fillStyle = bg;
  } else {
    ctx.fillStyle = '#0b0326';
  }
  ctx.fillRect(0, 0, width, height);

  // Ust baslik
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '400 32px Audiowide, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 18;
  ctx.fillText('SOLUCAN MAĞAZASI', width / 2, 58);
  ctx.shadowBlur = 0;

  ctx.font = '600 14px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  const sub = bestScore > 0
    ? `Tüm renkler ücretsiz · Bir kostüm seç ve oyna · En yüksek: ${bestScore}`
    : 'Tüm renkler ücretsiz · Bir kostüm seç ve oyna';
  ctx.fillText(sub, width / 2, 84);

  if (chooser && Array.isArray(chooser.items)) {
    for (let i = 0; i < chooser.items.length; i += 1) {
      const item = chooser.items[i];
      const { x, y, w, h } = item.rect;
      const isFocused = i === chooser.focusedIndex;

      if (item.id === 'play') {
        const activeSkin = getSerpentSkin(selectedSkinId);
        ctx.save();
        if (isFocused) {
          ctx.shadowColor = activeSkin.accent;
          ctx.shadowBlur = 22;
        }
        drawRoundedRect(ctx, x, y, w, h, 14);
        ctx.fillStyle = isFocused ? activeSkin.accent : 'rgba(34, 230, 255, 0.2)';
        ctx.fill();
        ctx.strokeStyle = activeSkin.accent;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.font = '400 17px Audiowide, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isFocused ? '#090220' : '#ffffff';
        ctx.fillText(item.label, x + w / 2, y + h / 2 + 1);
        ctx.restore();
        continue;
      }

      const skin = item.skin;
      const isEquipped = skin.id === selectedSkinId;

      ctx.save();
      if (isFocused || isEquipped) {
        ctx.shadowColor = skin.accent;
        ctx.shadowBlur = isFocused ? 22 : 12;
      }
      drawRoundedRect(ctx, x, y, w, h, 14);
      ctx.fillStyle = isEquipped ? 'rgba(26, 12, 72, 0.94)' : 'rgba(18, 6, 55, 0.85)';
      ctx.fill();
      ctx.lineWidth = isEquipped ? 2.4 : isFocused ? 2 : 1.5;
      ctx.strokeStyle = isEquipped || isFocused ? skin.accent : '#3b2a7a';
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Sag ust durum rozeti: SECILI veya UCRETSIZ
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.font = '700 11px Rajdhani, sans-serif';
      ctx.fillStyle = isEquipped ? '#39ff88' : '#ffd23f';
      ctx.fillText(isEquipped ? 'SEÇİLİ ✓' : 'ÜCRETSİZ', x + w - 12, y + 20);

      // Canli mini solucan onizlemesi
      drawMiniSerpentPreview(ctx, x + w / 2, y + 60, skin, clockMs);

      // Kostum adi
      ctx.textAlign = 'center';
      ctx.font = '400 13px Audiowide, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(skin.name, x + w / 2, y + 114);

      // Temsil ettigi anlam
      ctx.font = '500 12px Rajdhani, sans-serif';
      ctx.fillStyle = '#b9b0e6';
      ctx.fillText(skin.meaning, x + w / 2, y + 135);
      ctx.restore();
    }
  }

  ctx.restore();

  if (aim) {
    drawSmallCrosshair(ctx, aim);
  }
}

/**
 * Neon Serpent sahnesinin tamamini cizer.
 */
export function renderSerpentScene(
  ctx,
  state,
  fx,
  { bestScore = 0, isNewBest = false, chooser = null, aim = null, skin = null } = {},
) {
  const activeAim = aim || state.aim;
  const activeSkin = skin || SERPENT_SKINS[0];

  ctx.save();

  if (fx && fx.shakeMs > 0) {
    const ratio = fx.shakeMs / SHAKE_DURATION_MS;
    const amp = SHAKE_AMPLITUDE_PX * ratio;
    const sx = Math.sin(fx.clockMs * 0.09) * amp;
    const sy = Math.cos(fx.clockMs * 0.11) * amp;
    ctx.translate(sx, sy);
  }

  drawArenaBackground(ctx, state, fx ? fx.wallFlashMs : 0);
  drawOrbs(ctx, state.orbs, fx ? fx.clockMs : state.timeMs);
  drawHazards(ctx, state.hazards, fx ? fx.clockMs : state.timeMs);
  drawSerpent(ctx, state, fx ? fx.clockMs : state.timeMs, activeSkin);
  drawEffects(ctx, fx);

  ctx.restore();

  drawHud(ctx, state, bestScore);

  if (state.gameOver) {
    drawGameOverOverlay(ctx, state, bestScore, isNewBest, chooser);
  }

  drawSmallCrosshair(ctx, activeAim);
}
