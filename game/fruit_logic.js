// fruit_logic.js - Peak Slice (meyve kesme) saf oyun mantigi (DOM/Canvas yok).
// createFruitGame(seed, { width, height }) ve updateFruit(state, dtMs, events)
// ile deterministik calisir.

export const GAME_WIDTH = 960;               // oyun alani genisligi (px)
export const GAME_HEIGHT = 600;              // oyun alani yuksekligi (px)
export const DEFAULT_SEED = 1;               // varsayilan PRNG tohumu

export const FRUIT_MAX_LIVES = 5;            // baslangic cani (adet)
export const GRAVITY_PX_S2 = 900;            // yercekimi ivmesi (px/s^2)
export const SLICE_SPEED_MIN_PX_S = 600;     // kesme icin en dusuk bicak hizi (px/s)
export const BLADE_TRAIL_MS = 150;           // bicak izinin tutulma suresi (ms)
export const SLICE_PADDING_PX = 10;          // affedici kesme payi (px)
export const MIN_SEGMENT_DT_MS = 5;          // parca hiz hesabinda alt dt siniri (ms)
export const SEGMENT_MAX_PX = 300;           // bu uzunluktan buyuk sicramalar kesmez (px)

export const COMBO_WINDOW_MS = 250;          // ayni supurme sayilan en uzun bosluk (ms)
export const COMBO_MIN_COUNT = 3;            // kombo icin en az meyve sayisi (adet)
export const COMBO_BONUS_PER_FRUIT = 10;     // kombo bonusu = meyve sayisi * bu deger (puan)

export const LEVEL_DURATION_MS = 20000;      // zorluk artis suresi (ms)
export const INITIAL_SPAWN_DELAY_MS = 500;   // ilk atis gecikmesi (ms)
export const SPAWN_INTERVAL_BASE_MS = 1600;  // 1. seviye dogum araligi (ms)
export const SPAWN_INTERVAL_STEP_MS = 150;   // her seviyede aralik azalmasi (ms)
export const SPAWN_INTERVAL_MIN_MS = 700;    // en kisa dogum araligi (ms)

export const BATCH_MIN_BASE = 1;             // 1. seviyede bir atistaki en az meyve (adet)
export const BATCH_MIN_CAP = 3;              // yuksek seviyede atis alt sinir tavani (adet)
export const BATCH_MAX_LIMIT = 5;            // bir atistaki en fazla meyve (adet)

export const BOMB_CHANCE_BASE = 0.08;        // 1. seviye bomba olasiligi (%8)
export const BOMB_CHANCE_STEP = 0.02;        // her seviyede bomba olasiligi artisi (+%2)
export const BOMB_CHANCE_MAX = 0.20;         // en yuksek bomba olasiligi (%20)

export const PEAK_HEIGHT_MIN_RATIO = 0.45;   // en dusuk tepe yuksekligi orani (ekran yuksekligi)
export const PEAK_HEIGHT_MAX_RATIO = 0.85;   // en yuksek tepe yuksekligi orani (ekran yuksekligi)
export const SPAWN_SIDE_MARGIN_PX = 80;      // dogumda yan kenarlardan bosluk (px)
export const FLIGHT_SIDE_MARGIN_PX = 20;     // ucus boyunca yan kenarlardan bosluk (px)
export const TOP_SAFE_MARGIN_PX = 8;         // tepe noktasinda ust kenardan guvenlik payi (px)
export const MAX_VX_PX_S = 220;              // en buyuk yatay ucus hizi (px/s)
export const ANGULAR_VEL_MAX_RAD_S = 3.2;    // meyve donme hizi siniri (rad/s)

export const MAX_SUBSTEP_MS = 20;            // fizik ve carpismada tek alt-adim tavan suresi (ms)

export const ITEM_TYPES = Object.freeze({
  APPLE: 'apple',
  ORANGE: 'orange',
  WATERMELON: 'watermelon',
  LEMON: 'lemon',
  BOMB: 'bomb',
});

// Meyve ve bomba ozellikleri (yaricap: px, puan)
export const APPLE_RADIUS = 28;              // elma yaricapi (px)
export const APPLE_SCORE = 20;               // elma puani
export const ORANGE_RADIUS = 32;             // portakal yaricapi (px)
export const ORANGE_SCORE = 15;              // portakal puani
export const WATERMELON_RADIUS = 40;         // karpuz yaricapi (px)
export const WATERMELON_SCORE = 10;          // karpuz puani
export const LEMON_RADIUS = 24;              // limon yaricapi (px)
export const LEMON_SCORE = 30;               // limon puani
export const BOMB_RADIUS = 28;               // bomba yaricapi (px)
export const BOMB_SCORE = 0;                 // bomba puani

export const FRUIT_SPECS = Object.freeze([
  Object.freeze({ type: ITEM_TYPES.APPLE, radius: APPLE_RADIUS, score: APPLE_SCORE }),
  Object.freeze({ type: ITEM_TYPES.ORANGE, radius: ORANGE_RADIUS, score: ORANGE_SCORE }),
  Object.freeze({ type: ITEM_TYPES.WATERMELON, radius: WATERMELON_RADIUS, score: WATERMELON_SCORE }),
  Object.freeze({ type: ITEM_TYPES.LEMON, radius: LEMON_RADIUS, score: LEMON_SCORE }),
]);

/**
 * Mulberry32 tohumlu PRNG adimi. Durumu state.rngState icinde tutar.
 * [0, 1) araliginda deterministik sayi doner.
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
 * Verilen seviye (1'den baslar) icin dogum araligi, atis meyve sayisi ve bomba olasiligi.
 * Yuksek seviyelerde tum degerler belirlenen sinirlar icinde kalir.
 */
export function getLevelConfig(level) {
  const l = Math.max(1, Math.floor(Number(level) || 1));
  const spawnIntervalMs = Math.max(
    SPAWN_INTERVAL_MIN_MS,
    SPAWN_INTERVAL_BASE_MS - (l - 1) * SPAWN_INTERVAL_STEP_MS,
  );
  const maxBatch = Math.min(BATCH_MAX_LIMIT, BATCH_MIN_BASE + (l - 1));
  const minBatch = Math.min(BATCH_MIN_CAP, maxBatch, 1 + Math.floor((l - 1) / 2));
  const rawBomb = BOMB_CHANCE_BASE + (l - 1) * BOMB_CHANCE_STEP;
  const bombChance = Math.min(BOMB_CHANCE_MAX, Math.round(rawBomb * 10000) / 10000);
  return {
    level: l,
    spawnIntervalMs,
    minBatch,
    maxBatch,
    bombChance,
  };
}

/**
 * (ax, ay)-(bx, by) cizgi parcasi ile (cx, cy) merkezli radius yaricapli dairenin kesisimi.
 */
export function segmentIntersectsCircle(ax, ay, bx, by, cx, cy, radius) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = ((cx - ax) * dx + (cy - ay) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const nearX = ax + t * dx;
  const nearY = ay + t * dy;
  const distSq = (cx - nearX) * (cx - nearX) + (cy - nearY) * (cy - nearY);
  return distSq <= radius * radius;
}

/**
 * Yeni Peak Slice oyun durumu olusturur. Ayni tohum ayni dogum dizisini uretir.
 */
export function createFruitGame(seed = DEFAULT_SEED, options = {}) {
  const width = options.width ?? GAME_WIDTH;
  const height = options.height ?? GAME_HEIGHT;
  const normalizedSeed = (Number(seed) >>> 0) || DEFAULT_SEED;
  const cfg = getLevelConfig(1);

  return {
    seed: normalizedSeed,
    rngState: normalizedSeed,
    width,
    height,
    timeMs: 0,
    nextEntityId: 1,
    gameOver: false,
    lives: FRUIT_MAX_LIVES,
    maxLives: FRUIT_MAX_LIVES,
    score: 0,
    level: cfg.level,
    spawnIntervalMs: cfg.spawnIntervalMs,
    spawnTimerMs: INITIAL_SPAWN_DELAY_MS,
    aim: {
      x: width / 2,
      y: height / 2,
    },
    blade: [],
    fruits: [],
    cutEvents: [],
    missEvents: [],
    comboEvents: [],
    comboCount: 0,
    comboAwarded: 0,
    lastCutTMs: null,
  };
}

function resetStateInPlace(state, nextSeed) {
  const fresh = createFruitGame(nextSeed, { width: state.width, height: state.height });
  Object.assign(state, fresh);
}

function pickItemSpec(state, bombChance) {
  if (nextRandom(state) < bombChance) {
    return { type: ITEM_TYPES.BOMB, radius: BOMB_RADIUS, score: BOMB_SCORE };
  }
  const idx = Math.floor(nextRandom(state) * FRUIT_SPECS.length);
  return FRUIT_SPECS[idx];
}

function spawnSingleItem(state, bombChance) {
  const spec = pickItemSpec(state, bombChance);
  const r = spec.radius;

  // Dogum x konumu: yan kenarlardan pay birak
  const sideMargin = Math.min(SPAWN_SIDE_MARGIN_PX, Math.max(r, state.width / 4));
  const xMin = sideMargin;
  const xMax = Math.max(xMin, state.width - sideMargin);
  const x = xMin + nextRandom(state) * (xMax - xMin);

  // Alt kenarin hemen altindan baslar
  const y = state.height + r;

  // Tepe noktasi ekran yuksekliginin %45-%85'i (alttan olculur) ve ust kenardan tasmaz
  const targetRatio =
    PEAK_HEIGHT_MIN_RATIO + nextRandom(state) * (PEAK_HEIGHT_MAX_RATIO - PEAK_HEIGHT_MIN_RATIO);
  const minApexY = r + TOP_SAFE_MARGIN_PX;
  const maxApexY = Math.max(minApexY, state.height * (1 - PEAK_HEIGHT_MIN_RATIO));
  const apexY = clamp(state.height * (1 - targetRatio), minApexY, maxApexY);

  // vy = -sqrt(2 * g * tirmanis) -> analitik tepe tam apexY olur
  const rise = Math.max(1, y - apexY);
  const vy = -Math.sqrt(2 * GRAVITY_PX_S2 * rise);

  // Toplam ucus suresi boyunca ekranin sag/sol kenarindan cikmayacak yatay hiz
  const flightTimeS = (2 * Math.abs(vy)) / GRAVITY_PX_S2;
  const keepMinX = r + FLIGHT_SIDE_MARGIN_PX;
  const keepMaxX = Math.max(keepMinX, state.width - r - FLIGHT_SIDE_MARGIN_PX);
  const vxLow = Math.max((keepMinX - x) / flightTimeS, -MAX_VX_PX_S);
  const vxHigh = Math.min((keepMaxX - x) / flightTimeS, MAX_VX_PX_S);
  const vx = vxLow <= vxHigh ? vxLow + nextRandom(state) * (vxHigh - vxLow) : 0;

  const rotation = nextRandom(state) * Math.PI * 2;
  const angularVelocity = (nextRandom(state) * 2 - 1) * ANGULAR_VEL_MAX_RAD_S;

  state.fruits.push({
    id: state.nextEntityId++,
    type: spec.type,
    x,
    y,
    vx,
    vy,
    radius: r,
    score: spec.score,
    rotation,
    angularVelocity,
  });
}

function spawnBatch(state, cfg) {
  const span = cfg.maxBatch - cfg.minBatch + 1;
  const count = cfg.minBatch + Math.floor(nextRandom(state) * span);
  for (let i = 0; i < count; i += 1) {
    spawnSingleItem(state, cfg.bombChance);
  }
}

function applyLifeLoss(state) {
  if (state.gameOver) return;
  state.lives = Math.max(0, state.lives - 1);
  if (state.lives <= 0) {
    state.gameOver = true;
  }
}

function pruneBladeByTime(state, nowTMs) {
  let keepFrom = 0;
  while (keepFrom < state.blade.length && nowTMs - state.blade[keepFrom].tMs > BLADE_TRAIL_MS) {
    keepFrom += 1;
  }
  if (keepFrom > 0) {
    state.blade.splice(0, keepFrom);
  }
}

function ageBlade(state, stepMs) {
  for (let i = state.blade.length - 1; i >= 0; i -= 1) {
    state.blade[i].ageMs += stepMs;
    if (state.blade[i].ageMs > BLADE_TRAIL_MS) {
      state.blade.splice(i, 1);
    }
  }
}

function handleSliceSegment(state, prev, curr) {
  const dx = curr.x - prev.x;
  const dy = curr.y - prev.y;
  const segLen = Math.hypot(dx, dy);
  const dtSegMs = curr.tMs - prev.tMs;

  // Duraklama (nişan donmasi) veya buyuk sicrama (Space ile ortalama) kesmez, yeni iz baslatir
  if (dtSegMs < 0 || dtSegMs > BLADE_TRAIL_MS || segLen > SEGMENT_MAX_PX) {
    state.blade = [{ x: curr.x, y: curr.y, tMs: curr.tMs, ageMs: 0 }];
    return;
  }

  state.blade.push({ x: curr.x, y: curr.y, tMs: curr.tMs, ageMs: 0 });
  pruneBladeByTime(state, curr.tMs);

  const effectiveDtS = Math.max(dtSegMs, MIN_SEGMENT_DT_MS) / 1000;
  const speedPxS = segLen / effectiveDtS;
  if (speedPxS < SLICE_SPEED_MIN_PX_S) {
    return;
  }

  const angle = Math.atan2(dy, dx);
  let fruitsCutThisSeg = 0;
  let lastFruitX = curr.x;
  let lastFruitY = curr.y;

  for (let i = state.fruits.length - 1; i >= 0; i -= 1) {
    const item = state.fruits[i];
    const hitRadius = item.radius + SLICE_PADDING_PX;
    if (!segmentIntersectsCircle(prev.x, prev.y, curr.x, curr.y, item.x, item.y, hitRadius)) {
      continue;
    }

    // Bir meyve/bomba yalnizca bir kez kesilir -> listeden cikar
    state.fruits.splice(i, 1);
    state.cutEvents.push({
      x: item.x,
      y: item.y,
      type: item.type,
      angle,
      vx: item.vx,
      vy: item.vy,
    });

    if (item.type === ITEM_TYPES.BOMB) {
      applyLifeLoss(state);
      if (state.gameOver) break;
    } else {
      state.score += item.score;
      fruitsCutThisSeg += 1;
      lastFruitX = item.x;
      lastFruitY = item.y;
    }
  }

  // Kombo hesabi (bomba komboya sayilmaz)
  if (fruitsCutThisSeg > 0) {
    const withinWindow =
      state.lastCutTMs !== null &&
      curr.tMs >= state.lastCutTMs &&
      curr.tMs - state.lastCutTMs <= COMBO_WINDOW_MS;

    if (withinWindow) {
      state.comboCount += fruitsCutThisSeg;
    } else {
      state.comboCount = fruitsCutThisSeg;
      state.comboAwarded = 0;
    }
    state.lastCutTMs = curr.tMs;

    if (state.comboCount >= COMBO_MIN_COUNT) {
      const targetBonus = state.comboCount * COMBO_BONUS_PER_FRUIT;
      const deltaBonus = targetBonus - state.comboAwarded;
      if (deltaBonus > 0) {
        state.score += deltaBonus;
        state.comboAwarded = targetBonus;
        state.comboEvents.push({
          count: state.comboCount,
          bonus: deltaBonus,
          totalBonus: targetBonus,
          x: lastFruitX,
          y: lastFruitY,
        });
      }
    }
  }
}

function processAimEvent(state, ev) {
  if (!Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return;
  const x = clamp(ev.x, 0, state.width);
  const y = clamp(ev.y, 0, state.height);
  const tMs = Number.isFinite(ev.tMs) ? ev.tMs : state.timeMs;

  state.aim.x = x;
  state.aim.y = y;

  if (state.blade.length === 0) {
    state.blade.push({ x, y, tMs, ageMs: 0 });
    return;
  }

  const prev = state.blade[state.blade.length - 1];
  handleSliceSegment(state, prev, { x, y, tMs });
}

function updateFruitsPhysics(state, stepMs) {
  const dtS = stepMs / 1000;
  for (let i = state.fruits.length - 1; i >= 0; i -= 1) {
    const item = state.fruits[i];
    // Sabit ivmeli kinematik: tepe yuksekligi alt-adim boyutundan bagimsiz kalir
    item.x += item.vx * dtS;
    item.y += item.vy * dtS + 0.5 * GRAVITY_PX_S2 * dtS * dtS;
    item.vy += GRAVITY_PX_S2 * dtS;
    item.rotation += item.angularVelocity * dtS;

    // Asagi duserken alt kenarin altina inen meyveler kacirilmis sayilir
    if (item.vy > 0 && item.y > state.height + item.radius) {
      state.fruits.splice(i, 1);
      if (item.type !== ITEM_TYPES.BOMB) {
        state.missEvents.push({
          x: item.x,
          y: state.height,
          type: item.type,
        });
        applyLifeLoss(state);
      }
    }
  }
}

function stepSimulation(state, stepMs) {
  if (state.gameOver) return;

  state.timeMs += stepMs;
  const newLevel = 1 + Math.floor(state.timeMs / LEVEL_DURATION_MS);
  const cfg = getLevelConfig(newLevel);
  state.level = cfg.level;
  state.spawnIntervalMs = cfg.spawnIntervalMs;

  state.spawnTimerMs -= stepMs;
  if (state.spawnTimerMs <= 0) {
    spawnBatch(state, cfg);
    state.spawnTimerMs = cfg.spawnIntervalMs;
  }

  updateFruitsPhysics(state, stepMs);
  ageBlade(state, stepMs);
}

/**
 * Peak Slice oyun durumunu dtMs kadar ilerletir ve gelen olaylari isler.
 * Desteklenen olaylar:
 *   { type: 'aim', x, y, tMs }
 *   { type: 'restart', seed? }
 */
export function updateFruit(state, dtMs, events = []) {
  const safeDtMs = Math.max(0, Number(dtMs) || 0);
  const eventList = Array.isArray(events) ? events : [];

  // Kare olay kayitlarini her adim basinda bosalt
  state.cutEvents = [];
  state.missEvents = [];
  state.comboEvents = [];

  for (const ev of eventList) {
    if (ev && ev.type === 'restart') {
      const nextSeed = ev.seed !== undefined ? ev.seed : state.seed;
      resetStateInPlace(state, nextSeed);
      return state;
    }
  }

  if (state.gameOver) {
    return state;
  }

  for (const ev of eventList) {
    if (!ev || ev.type !== 'aim') continue;
    processAimEvent(state, ev);
    if (state.gameOver) {
      return state;
    }
  }

  if (safeDtMs === 0) {
    return state;
  }

  let remainingMs = safeDtMs;
  while (remainingMs > 0 && !state.gameOver) {
    const stepMs = Math.min(remainingMs, MAX_SUBSTEP_MS);
    remainingMs -= stepMs;
    stepSimulation(state, stepMs);
  }

  return state;
}
