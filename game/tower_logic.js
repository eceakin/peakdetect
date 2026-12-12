// tower_logic.js - Neon Tower (3 Kuleli Zirve Tirmanisi) saf oyun mantigi (DOM/Canvas yok).
// Bolum 1: Galata Kulesi (Istanbul) -> Bolum 2: Izmir Saat Kulesi -> Bolum 3: Bursa Tophane.

export const GAME_WIDTH = 960;               // oyun alani genisligi (px)
export const GAME_HEIGHT = 600;              // oyun alani yuksekligi (px)
export const DEFAULT_SEED = 1;               // varsayilan PRNG tohumu

export const TOWER_WIDTH_PX = 620;           // dikey kule koridoru genisligi (px)
export const PLAYER_RADIUS_PX = 16;          // oyuncu karakter yaricapi (px)
export const PLAYER_FOOT_TOLERANCE_PX = 10;  // ayak basma yatay affedici payi (px)
export const CAMERA_TRIGGER_Y_RATIO = 0.42;  // karakter bu oranin ustune cikinca kamera yukari kayar

export const GRAVITY_PX_S2 = 1480;           // yercekimi ivmesi (px/s^2)
export const JUMP_VY_PX_S = -700;            // normal basamak ziplama hizi (px/s)
export const SPRING_VY_PX_S = -1140;         // yayli basamak super ziplama hizi (px/s)
export const MAX_FALL_VY_PX_S = 980;         // en buyuk dusme hizi (px/s)
export const FOLLOW_GAIN = 14;               // yatay imlec takip katsayisi (1/s)
export const MAX_MOVE_VX_PX_S = 840;         // en buyuk yatay hareket hizi (px/s)

export const PLATFORM_HEIGHT_PX = 14;        // basamak kalinligi (px)
export const PLATFORM_MIN_WIDTH_PX = 68;     // en dar basamak genisligi (px)
export const GAP_Y_MAX_LIMIT_PX = 124;       // her zaman ulasilabilir ust dikey aralik (px)
export const MAX_HORIZ_STEP_PX = 280;        // ardisik iki basamak arasi en buyuk yatay mesafe (px)

export const FLOOR_HEIGHT_PX = 84;           // 1 kat sayilan yukseklik (px)
export const HEIGHT_SCORE_DIVISOR = 12;      // her 12 px tirmanis = 1 yukseklik puani
export const SPRING_BONUS_SCORE = 50;        // yayli ziplama bonusu (puan)
export const SUMMIT_CLEAR_BONUS = 250;       // zirveye ulasma bonusu (puan)
export const STAR_RADIUS_PX = 12;            // enerji yildizi yaricapi (px)
export const STAR_BASE_SCORE = 25;           // yildiz taban puani
export const STAR_CHANCE = 0.25;             // yeni basamakta yildiz cikma olasiligi (0..1)
export const STAR_COMBO_WINDOW_MS = 3200;    // ardisik yildiz kombo penceresi (ms)
export const STAR_COMBO_MAX = 5;             // en yuksek yildiz kombo carpani

export const FALL_OUT_MARGIN_PX = 42;        // ekran altindan bu kadar dusunce oyun biter (px)
export const MAX_SUBSTEP_MS = 16;            // fizik ve basamak carpismasi alt-adim tavani (ms)

export const PLATFORM_TYPES = Object.freeze({
  GROUND: 'ground',
  NORMAL: 'normal',
  MOVING: 'moving',
  FRAGILE: 'fragile',
  SPRING: 'spring',
  SUMMIT: 'summit',
});

// 3 kule bolum tanimlari
export const TOWER_STAGES = Object.freeze([
  Object.freeze({
    index: 0,
    id: 'galata',
    number: 1,
    name: 'Galata Kulesi',
    city: 'İstanbul',
    subtitle: 'Boğaz gecesinde ilk tırmanış',
    targetFloors: 40,
    accent: '#ffd23f',
    secondary: '#22e6ff',
    skyTop: '#161042',
    skyMid: '#0b0828',
    skyBot: '#050212',
    platformWidth: 104,
    gapMin: 64,
    gapMax: 92,
    movingChance: 0.08,
    fragileChance: 0.04,
    springChance: 0.16,
    movingSpeedPxS: 78,
  }),
  Object.freeze({
    index: 1,
    id: 'izmir',
    number: 2,
    name: 'İzmir Saat Kulesi',
    city: 'İzmir',
    subtitle: 'Ege esintisinde hareketli basamaklar',
    targetFloors: 55,
    accent: '#22e6ff',
    secondary: '#ff9f1c',
    skyTop: '#241145',
    skyMid: '#0c1b3a',
    skyBot: '#050819',
    platformWidth: 90,
    gapMin: 70,
    gapMax: 104,
    movingChance: 0.22,
    fragileChance: 0.14,
    springChance: 0.14,
    movingSpeedPxS: 112,
  }),
  Object.freeze({
    index: 2,
    id: 'tophane',
    number: 3,
    name: 'Bursa Tophane',
    city: 'Bursa',
    subtitle: 'Uludağ ışığında büyük final',
    targetFloors: 70,
    accent: '#ff2bd6',
    secondary: '#39ff88',
    skyTop: '#2b094e',
    skyMid: '#120732',
    skyBot: '#040914',
    platformWidth: 78,
    gapMin: 76,
    gapMax: 116,
    movingChance: 0.32,
    fragileChance: 0.22,
    springChance: 0.12,
    movingSpeedPxS: 148,
  }),
]);

export function getStageSpec(stageIndex = 0) {
  const idx = Math.max(0, Math.min(TOWER_STAGES.length - 1, Math.floor(Number(stageIndex) || 0)));
  return TOWER_STAGES[idx];
}

/**
 * Mulberry32 tohumlu PRNG adimi. [0, 1) araliginda deterministik sayi doner.
 */
function nextRandom(state) {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function clamp(v, min, max) {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

/**
 * Kule yatay sinirlarini hesaplar (ekranin ortasinda dikey koridor).
 */
export function getTowerBounds(width = GAME_WIDTH, height = GAME_HEIGHT) {
  const towerW = Math.min(TOWER_WIDTH_PX, Math.max(240, width - 80));
  const minX = Math.round((width - towerW) / 2);
  const maxX = minX + towerW;
  return {
    minX,
    maxX,
    width: towerW,
    height,
  };
}

/**
 * Verilen bolum ve tirmanis ilerlemesine (0..1) gore dinamik basamak ayarlarini doner.
 */
export function getStageStepConfig(stageSpec, progress01 = 0) {
  const p = clamp(Number(progress01) || 0, 0, 1);
  // Ilk %15 isinma bolgesi: hareketli ve kirilan basamak cikmaz
  const warmup = p < 0.15;
  const platformWidth = Math.max(
    PLATFORM_MIN_WIDTH_PX,
    Math.round(stageSpec.platformWidth - p * 8),
  );
  const gapMin = Math.min(GAP_Y_MAX_LIMIT_PX - 22, Math.round(stageSpec.gapMin + p * 8));
  const gapMax = Math.min(GAP_Y_MAX_LIMIT_PX, Math.round(stageSpec.gapMax + p * 8));
  return {
    platformWidth,
    gapMin,
    gapMax,
    movingChance: warmup ? 0 : stageSpec.movingChance,
    fragileChance: warmup ? 0 : stageSpec.fragileChance,
    springChance: stageSpec.springChance,
    movingSpeedPxS: Math.round(stageSpec.movingSpeedPxS * (1 + p * 0.2)),
  };
}

function choosePlatformType(state, cfg) {
  const r = nextRandom(state);
  if (r < cfg.springChance) return PLATFORM_TYPES.SPRING;
  if (r < cfg.springChance + cfg.movingChance) return PLATFORM_TYPES.MOVING;
  if (r < cfg.springChance + cfg.movingChance + cfg.fragileChance && !state.lastWasFragile) {
    return PLATFORM_TYPES.FRAGILE;
  }
  return PLATFORM_TYPES.NORMAL;
}

function spawnSummitPlatform(state) {
  if (state.summitSpawned) return null;
  state.summitSpawned = true;
  const b = state.bounds;
  const plat = {
    id: state.nextEntityId++,
    type: PLATFORM_TYPES.SUMMIT,
    x: b.minX + 12,
    y: state.summitY,
    w: b.width - 24,
    h: PLATFORM_HEIGHT_PX + 6,
    vx: 0,
    broken: false,
    springPulseMs: 0,
  };
  state.platforms.push(plat);
  state.highestPlatformY = state.summitY;
  state.lastPlatformCx = (b.minX + b.maxX) / 2;
  state.lastWasFragile = false;
  return plat;
}

function spawnNextPlatform(state) {
  if (state.summitSpawned) return null;

  const remainingToSummit = state.highestPlatformY - state.summitY;
  if (remainingToSummit <= GAP_Y_MAX_LIMIT_PX - 12) {
    return spawnSummitPlatform(state);
  }

  const progress = clamp((state.startY - state.highestPlatformY) / Math.max(1, state.targetHeightPx), 0, 1);
  const cfg = getStageStepConfig(state.stage, progress);

  let gapY = cfg.gapMin + nextRandom(state) * (cfg.gapMax - cfg.gapMin);
  // Zirveye cok yaklasinca son adimi temiz bol ki zirve rahat ulasilabilir olsun
  if (remainingToSummit - gapY < 56) {
    gapY = Math.max(54, remainingToSummit * 0.52);
  }
  const nextY = state.highestPlatformY - gapY;
  if (nextY <= state.summitY + 32) {
    return spawnSummitPlatform(state);
  }

  const type = choosePlatformType(state, cfg);
  const w = cfg.platformWidth;

  const b = state.bounds;
  const pad = 16;
  const xMin = b.minX + pad;
  const xMax = Math.max(xMin, b.maxX - pad - w);

  const prevCx = state.lastPlatformCx;
  const reachMin = clamp(prevCx - MAX_HORIZ_STEP_PX - w / 2, xMin, xMax);
  const reachMax = clamp(prevCx + MAX_HORIZ_STEP_PX - w / 2, xMin, xMax);
  const lo = Math.min(reachMin, reachMax);
  const hi = Math.max(reachMin, reachMax);
  const x = lo + nextRandom(state) * (hi - lo);

  const dir = nextRandom(state) < 0.5 ? -1 : 1;
  const platform = {
    id: state.nextEntityId++,
    type,
    x,
    y: nextY,
    w,
    h: PLATFORM_HEIGHT_PX,
    vx: type === PLATFORM_TYPES.MOVING ? cfg.movingSpeedPxS * dir : 0,
    broken: false,
    springPulseMs: 0,
  };

  state.platforms.push(platform);
  state.highestPlatformY = nextY;
  state.lastPlatformCx = x + w / 2;
  state.lastWasFragile = type === PLATFORM_TYPES.FRAGILE;

  if (
    (type === PLATFORM_TYPES.NORMAL || type === PLATFORM_TYPES.MOVING) &&
    nextRandom(state) < STAR_CHANCE
  ) {
    state.stars.push({
      id: state.nextEntityId++,
      x: x + w / 2,
      y: nextY - 26,
      radius: STAR_RADIUS_PX,
      phase: nextRandom(state) * Math.PI * 2,
      collected: false,
    });
  }

  return platform;
}

function fillPlatformsAbove(state) {
  const targetTopY = state.cameraY - 220;
  while (!state.summitSpawned && state.highestPlatformY > targetTopY) {
    spawnNextPlatform(state);
  }
}

function resetStateInPlace(state, seed, stageIndex) {
  const normalizedSeed = (Number(seed) >>> 0) || DEFAULT_SEED;
  const stage = getStageSpec(stageIndex);
  const bounds = getTowerBounds(state.width, state.height);
  const startY = state.height - 46;
  const startX = (bounds.minX + bounds.maxX) / 2;
  const targetHeightPx = stage.targetFloors * FLOOR_HEIGHT_PX;

  state.seed = normalizedSeed;
  state.rngState = normalizedSeed;
  state.stageIndex = stage.index;
  state.stage = stage;
  state.level = stage.number;
  state.targetFloors = stage.targetFloors;
  state.targetHeightPx = targetHeightPx;
  state.summitY = startY - targetHeightPx;
  state.summitSpawned = false;

  state.bounds = bounds;
  state.timeMs = 0;
  state.nextEntityId = 1;
  state.gameOver = false;
  state.victory = false;
  state.startY = startY;
  state.cameraY = 0;
  state.maxHeightPx = 0;
  state.floor = 0;
  state.progress = 0;
  state.heightScore = 0;
  state.bonusScore = 0;
  state.score = 0;
  state.starsCollected = 0;
  state.starCombo = 0;
  state.starComboTimerMs = 0;
  state.highestPlatformY = startY;
  state.lastPlatformCx = startX;
  state.lastWasFragile = false;

  state.player = {
    x: startX,
    y: startY - PLAYER_RADIUS_PX,
    vx: 0,
    vy: JUMP_VY_PX_S,
    radius: PLAYER_RADIUS_PX,
    facing: 1,
    squash: 0,
    boostMs: 0,
  };

  state.aim = {
    x: startX,
    y: state.height / 2,
  };

  state.platforms = [
    {
      id: state.nextEntityId++,
      type: PLATFORM_TYPES.GROUND,
      x: bounds.minX + 8,
      y: startY,
      w: bounds.width - 16,
      h: PLATFORM_HEIGHT_PX + 4,
      vx: 0,
      broken: false,
      springPulseMs: 0,
    },
  ];
  state.stars = [];
  state.jumpEvents = [];
  state.breakEvents = [];
  state.starEvents = [];
  state.victoryEvents = [];

  fillPlatformsAbove(state);
}

/**
 * Yeni Neon Tower oyun durumu olusturur.
 * options: { width, height, stageIndex: 0 | 1 | 2 }
 */
export function createTowerGame(seed = DEFAULT_SEED, options = {}) {
  const width = options.width ?? GAME_WIDTH;
  const height = options.height ?? GAME_HEIGHT;
  const stageIndex = options.stageIndex ?? 0;
  const state = { width, height };
  resetStateInPlace(state, seed, stageIndex);
  return state;
}

function stepPhysics(state, dtMs) {
  if (state.gameOver || state.victory || dtMs <= 0) return;

  const dtS = dtMs / 1000;
  state.timeMs += dtMs;

  if (state.starComboTimerMs > 0) {
    state.starComboTimerMs = Math.max(0, state.starComboTimerMs - dtMs);
    if (state.starComboTimerMs === 0) {
      state.starCombo = 0;
    }
  }

  const p = state.player;
  const b = state.bounds;

  if (p.boostMs > 0) {
    p.boostMs = Math.max(0, p.boostMs - dtMs);
  }
  if (p.squash > 0) {
    p.squash = Math.max(0, p.squash - dtS * 4.5);
  }

  // 1) Hareketli basamaklari ilerlet
  const minPlatX = b.minX + 12;
  const maxPlatRight = b.maxX - 12;
  for (const plat of state.platforms) {
    if (plat.springPulseMs > 0) {
      plat.springPulseMs = Math.max(0, plat.springPulseMs - dtMs);
    }
    if (plat.broken || plat.vx === 0) continue;
    plat.x += plat.vx * dtS;
    if (plat.x < minPlatX) {
      plat.x = minPlatX;
      plat.vx = Math.abs(plat.vx);
    } else if (plat.x + plat.w > maxPlatRight) {
      plat.x = maxPlatRight - plat.w;
      plat.vx = -Math.abs(plat.vx);
    }
  }

  // 2) Yatayda imlece yumusak ve tepkisel takip
  const targetX = clamp(state.aim.x, b.minX + p.radius, b.maxX - p.radius);
  const dx = targetX - p.x;
  const desiredVx = clamp(dx * FOLLOW_GAIN, -MAX_MOVE_VX_PX_S, MAX_MOVE_VX_PX_S);
  p.vx = desiredVx;
  p.x = clamp(p.x + p.vx * dtS, b.minX + p.radius, b.maxX - p.radius);
  if (Math.abs(p.vx) > 25) {
    p.facing = p.vx > 0 ? 1 : -1;
  }

  // 3) Dikey fizik (yercekimi)
  const prevBottom = p.y + p.radius;
  p.vy = Math.min(MAX_FALL_VY_PX_S, p.vy + GRAVITY_PX_S2 * dtS);
  p.y += p.vy * dtS;
  const currBottom = p.y + p.radius;

  // 4) Asagi duserken basamak / zirve platformu kontrolu
  if (p.vy > 0) {
    for (const plat of state.platforms) {
      if (plat.broken) continue;
      const withinX =
        p.x + p.radius * 0.65 + PLAYER_FOOT_TOLERANCE_PX >= plat.x &&
        p.x - p.radius * 0.65 - PLAYER_FOOT_TOLERANCE_PX <= plat.x + plat.w;
      if (!withinX) continue;

      const crossedTop = prevBottom <= plat.y + 8 && currBottom >= plat.y;
      if (!crossedTop) continue;

      p.y = plat.y - p.radius;
      p.squash = 1;

      if (plat.type === PLATFORM_TYPES.SUMMIT) {
        p.vy = 0;
        p.boostMs = 0;
        state.victory = true;
        state.maxHeightPx = state.targetHeightPx;
        state.floor = state.targetFloors;
        state.progress = 1;
        state.bonusScore += SUMMIT_CLEAR_BONUS;
        state.heightScore = Math.floor(state.maxHeightPx / HEIGHT_SCORE_DIVISOR);
        state.score = state.heightScore + state.bonusScore;
        state.victoryEvents.push({
          x: p.x,
          y: plat.y,
          stageIndex: state.stageIndex,
          stageName: state.stage.name,
        });
        return;
      }

      if (plat.type === PLATFORM_TYPES.SPRING) {
        p.vy = SPRING_VY_PX_S;
        p.boostMs = 650;
        plat.springPulseMs = 360;
        state.bonusScore += SPRING_BONUS_SCORE;
        state.jumpEvents.push({
          x: p.x,
          y: plat.y,
          type: PLATFORM_TYPES.SPRING,
          bonus: SPRING_BONUS_SCORE,
        });
      } else {
        p.vy = JUMP_VY_PX_S;
        state.jumpEvents.push({
          x: p.x,
          y: plat.y,
          type: plat.type,
          bonus: 0,
        });
        if (plat.type === PLATFORM_TYPES.FRAGILE) {
          plat.broken = true;
          state.breakEvents.push({
            x: plat.x + plat.w / 2,
            y: plat.y + plat.h / 2,
            w: plat.w,
          });
        }
      }
      break;
    }
  }

  // 5) Yildiz toplama kontrolu
  for (let i = state.stars.length - 1; i >= 0; i -= 1) {
    const st = state.stars[i];
    if (st.collected) continue;
    const hitR = p.radius + st.radius + 6;
    const sdx = p.x - st.x;
    const sdy = p.y - st.y;
    if (sdx * sdx + sdy * sdy <= hitR * hitR) {
      st.collected = true;
      state.starsCollected += 1;
      state.starCombo =
        state.starComboTimerMs > 0 ? Math.min(STAR_COMBO_MAX, state.starCombo + 1) : 1;
      state.starComboTimerMs = STAR_COMBO_WINDOW_MS;
      const points = STAR_BASE_SCORE * state.starCombo;
      state.bonusScore += points;
      state.starEvents.push({
        x: st.x,
        y: st.y,
        points,
        combo: state.starCombo,
      });
      state.stars.splice(i, 1);
    }
  }

  // 6) Kamera yukari kaydirma (zirvenin cok ustune tasmasin)
  const triggerY = state.cameraY + state.height * CAMERA_TRIGGER_Y_RATIO;
  if (p.y < triggerY) {
    state.cameraY = p.y - state.height * CAMERA_TRIGGER_Y_RATIO;
  }
  const minCameraY = state.summitY - 190;
  if (state.cameraY < minCameraY) {
    state.cameraY = minCameraY;
  }

  // Yukseklik, kat, ilerleme ve skor guncelleme
  const currentHeight = clamp(state.startY - (p.y + p.radius), 0, state.targetHeightPx);
  if (currentHeight > state.maxHeightPx) {
    state.maxHeightPx = currentHeight;
  }

  state.floor = Math.min(state.targetFloors, Math.floor(state.maxHeightPx / FLOOR_HEIGHT_PX));
  state.progress = clamp(state.maxHeightPx / Math.max(1, state.targetHeightPx), 0, 1);
  state.heightScore = Math.floor(state.maxHeightPx / HEIGHT_SCORE_DIVISOR);
  state.score = state.heightScore + state.bonusScore;

  // 7) Yukarida yeni basamak uret, altta kalanlari temizle
  fillPlatformsAbove(state);

  const cullY = state.cameraY + state.height + 80;
  for (let i = state.platforms.length - 1; i >= 0; i -= 1) {
    if (state.platforms[i].y > cullY || state.platforms[i].broken) {
      state.platforms.splice(i, 1);
    }
  }
  for (let i = state.stars.length - 1; i >= 0; i -= 1) {
    if (state.stars[i].y > cullY) {
      state.stars.splice(i, 1);
    }
  }

  // 8) Ekranin altindan dustuyse oyun biter
  if (p.y - p.radius > state.cameraY + state.height + FALL_OUT_MARGIN_PX) {
    state.gameOver = true;
  }
}

/**
 * Neon Tower oyun durumunu dtMs ve gelen olaylarla ilerletir.
 * events: [{ type: 'aim', x, y } | { type: 'recenter', x, y } | { type: 'restart', seed, stageIndex }]
 */
export function updateTower(state, dtMs = 0, events = []) {
  if (!state) return state;

  state.jumpEvents = [];
  state.breakEvents = [];
  state.starEvents = [];
  state.victoryEvents = [];

  if (Array.isArray(events)) {
    for (const ev of events) {
      if (!ev || typeof ev.type !== 'string') continue;
      if (ev.type === 'restart') {
        resetStateInPlace(state, ev.seed ?? state.seed, ev.stageIndex ?? state.stageIndex);
        return state;
      }
      if (state.gameOver || state.victory) continue;

      if (ev.type === 'aim' || ev.type === 'recenter') {
        if (Number.isFinite(ev.x) && Number.isFinite(ev.y)) {
          state.aim.x = clamp(ev.x, 0, state.width);
          state.aim.y = clamp(ev.y, 0, state.height);
        }
      }
    }
  }

  if (state.gameOver || state.victory) return state;

  const totalDt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  let remaining = totalDt;
  while (remaining > 0 && !state.gameOver && !state.victory) {
    const step = Math.min(remaining, MAX_SUBSTEP_MS);
    stepPhysics(state, step);
    remaining -= step;
  }

  return state;
}
