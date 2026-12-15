// frenzy_logic.js - Neon Frenzy (Buyuk Balik Kucuk Baligi Yer / Feeding Frenzy) saf oyun mantigi.
// createFrenzyGame(seed, { width, height }) ve updateFrenzy(state, dtMs, events)
// ile deterministik olarak calisir; DOM/Canvas bagimliligi yoktur.

export const GAME_WIDTH = 960;               // oyun alani genisligi (px)
export const GAME_HEIGHT = 600;              // oyun alani yuksekligi (px)
export const DEFAULT_SEED = 1;               // varsayilan PRNG tohumu

export const ARENA_MARGIN_PX = 16;           // yan ve alt sinir boslugu (px)
export const ARENA_TOP_PX = 66;              // ust HUD alani boslugu (px)

export const FRENZY_INITIAL_LIVES = 4;       // baslangic cani (adet)
export const FRENZY_MAX_LIVES = 5;           // en fazla can (adet)
export const INVULN_DURATION_MS = 2100;      // hasar sonrasi dokunulmazlik suresi (ms)
export const GROWTH_INVULN_MS = 1200;        // buyume aninda kisa koruma suresi (ms)

export const PLAYER_BASE_SPEED_PX_S = 220;   // yumusak su alti yuzme en ust hizi (px/s)
export const PLAYER_FOLLOW_GAIN = 3.5;       // imlece dogru yumusak hizlanma katsayisi (1/s)
export const PLAYER_DEADZONE_PX = 8;         // imlec cok yakinsa titremeyi onle (px)
export const PLAYER_TURN_RATE = 7.4;         // 3D donus gecis hizi (1/s, +1 <-> -1)
export const NPC_TURN_RATE = 5.6;            // NPC balik 3D donus gecis hizi (1/s)
export const MAX_PITCH_RAD = 0.34;           // yukari/asagi yuzme egim siniri (~19 deg)
export const DASH_DURATION_MS = 320;         // atilma (dash) suresi (ms)
export const DASH_COOLDOWN_MS = 1400;        // atilma bekleme suresi (ms)
export const DASH_SPEED_MULT = 1.72;         // yumusak atilma hiz carpani

export const EAT_PADDING_PX = 8;             // kucuk balik yeme affedici payi (px)
export const BITE_SHRINK_PX = 8;             // buyuk balik isirma affedici daraltma payi (px)

export const PREDATOR_DETECT_BASE_PX = 165;  // dusman baligin oyuncuyu fark etme mesafesi (px)
export const PREDATOR_GIVEUP_PX = 295;       // dusman baligin takibi birakma mesafesi (px)
export const PREDATOR_CHASE_MS = 1600;       // dusman saldiri/takip suresi (ms)
export const PREDATOR_COOLDOWN_MS = 2800;    // saldiri sonrasi sakinlesme suresi (ms)
export const PREDATOR_CHASE_MULT = 1.28;     // saldiri sirasinda en ust hiz carpani
export const PREY_FLEE_DIST_PX = 76;         // kucuk baligin kacmaya baslama mesafesi (px)
export const PREY_FLEE_MULT = 1.1;           // kucuk balik kacis hiz carpani

export const WARNING_DURATION_MS = 1100;     // kenardan gelecek buyuk avci uyari suresi (ms)
export const FISH_SPAWN_INTERVAL_MS = 860;   // yeni balik dogum araligi (ms)
export const MAX_FISH_COUNT = 16;            // ayni anda en fazla NPC balik (adet)
export const MIN_PREY_COUNT = 7;             // ekranda her zaman en az yenilebilir balik (adet)
export const DIFFICULTY_RAMP_MS = 75000;     // zorlugun baslangictan tepeye ulasma suresi (ms)

export const FRENZY_HOLD_MS = 1200;          // son yemeden sonra frenzy cubugu sabit kalma suresi (ms)
export const FRENZY_DECAY_PER_S = 26;        // frenzy cubugu bosalma hizi (birim/s)
export const FRENZY_GAIN_PER_EAT = 24;       // her yemede frenzy cubugu artisi
export const FRENZY_LVL1_STREAK = 4;         // FRENZY x2 icin ardisik yeme sayisi
export const FRENZY_LVL2_STREAK = 8;         // DOUBLE FRENZY x3 icin ardisik yeme sayisi

export const BONUS_SPAWN_INTERVAL_MS = 6500; // inci / yildiz dogum araligi (ms)
export const MINE_SPAWN_INTERVAL_MS = 7200;  // deniz mayini dogum araligi (ms)
export const MAX_MINES = 3;                  // ayni anda en fazla deniz mayini (adet)
export const MINE_RADIUS_PX = 17;            // mayin yaricapi (px)
export const PEARL_RADIUS_PX = 12;           // inci yaricapi (px)
export const PEARL_SCORE = 80;               // inci puani
export const PEARL_GROWTH = 24;              // inci buyume katkisi
export const STAR_OVERFLOW_SCORE = 120;      // can doluyken yildiz bonusu

export const MAX_SUBSTEP_MS = 20;            // fizik alt-adim tavani (ms)

// Oyuncu buyume kademeleri (1..5): her kademede daha buyuk baliklari yiyebilir!
export const PLAYER_GROWTH_TIERS = Object.freeze([
  { tier: 1, name: 'PALYAÇO', minGrowth: 0, radius: 15, color: '#ff7a3c' },
  { tier: 2, name: 'MELEK', minGrowth: 90, radius: 22, color: '#ffd23f' },
  { tier: 3, name: 'DORADO', minGrowth: 240, radius: 29, color: '#39e5b6' },
  { tier: 4, name: 'KÖPEKBALIĞI', minGrowth: 460, radius: 37, color: '#4da6ff' },
  { tier: 5, name: 'ORKA', minGrowth: 760, radius: 46, color: '#22e6ff' },
]);

// NPC balik turleri (tier 0..5): npc.tier < player.tier -> yenebilir; >= -> dusman avci!
export const FISH_SPECIES = Object.freeze([
  { tier: 0, kind: 'sardine', name: 'Sardalya', radius: 10, score: 10, growth: 14, speed: 70, color: '#7dd3fc' },
  { tier: 1, kind: 'angelfish', name: 'Melek Balığı', radius: 16, score: 22, growth: 22, speed: 84, color: '#fbbf24' },
  { tier: 2, kind: 'reef_shark', name: 'Resif Köpekbalığı', radius: 25, score: 40, growth: 34, speed: 98, color: '#64748b' },
  { tier: 3, kind: 'tiger_shark', name: 'Kaplan Köpekbalığı', radius: 33, score: 65, growth: 46, speed: 112, color: '#475569' },
  { tier: 4, kind: 'great_white', name: 'Büyük Beyaz', radius: 42, score: 110, growth: 64, speed: 124, color: '#52657a' },
  { tier: 5, kind: 'megalodon', name: 'Megalodon', radius: 54, score: 190, growth: 82, speed: 134, color: '#3b4252' },
]);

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

export function getOceanBounds(width = GAME_WIDTH, height = GAME_HEIGHT) {
  const minX = ARENA_MARGIN_PX;
  const maxX = Math.max(minX + 100, width - ARENA_MARGIN_PX);
  const minY = ARENA_TOP_PX;
  const maxY = Math.max(minY + 100, height - ARENA_MARGIN_PX);
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Verilen buyume puanina gore oyuncunun kademesini, yaricapini ve sonraki kademeye oranini doner.
 */
export function getPlayerTierInfo(growth) {
  const g = Math.max(0, Number(growth) || 0);
  let idx = 0;
  for (let i = PLAYER_GROWTH_TIERS.length - 1; i >= 0; i -= 1) {
    if (g >= PLAYER_GROWTH_TIERS[i].minGrowth) {
      idx = i;
      break;
    }
  }
  const current = PLAYER_GROWTH_TIERS[idx];
  const next = PLAYER_GROWTH_TIERS[idx + 1] || null;
  let progress = 1;
  let visualRadius = current.radius;
  if (next) {
    const span = Math.max(1, next.minGrowth - current.minGrowth);
    progress = clamp((g - current.minGrowth) / span, 0, 1);
    visualRadius = current.radius + (next.radius - current.radius) * progress * 0.45;
  }
  return {
    tier: current.tier,
    name: current.name,
    color: current.color,
    radius: visualRadius,
    baseRadius: current.radius,
    progress,
    nextMinGrowth: next ? next.minGrowth : null,
    isMaxTier: !next,
  };
}

export function getFrenzyMultiplier(streak) {
  if (streak >= FRENZY_LVL2_STREAK) return 3;
  if (streak >= FRENZY_LVL1_STREAK) return 2;
  return 1;
}

function createFishFromSpec(state, spec, side, y) {
  const bounds = getOceanBounds(state.width, state.height);
  const dir = side === 'left' ? 1 : -1;
  const x = side === 'left' ? -spec.radius - 12 : state.width + spec.radius + 12;
  const clampedY = clamp(y, bounds.minY + spec.radius + 8, bounds.maxY - spec.radius - 8);
  const speedJitter = 0.88 + nextRandom(state) * 0.28;
  const baseSpeed = spec.speed * speedJitter;

  const fish = {
    id: state.nextEntityId,
    tier: spec.tier,
    kind: spec.kind,
    name: spec.name,
    x,
    y: clampedY,
    vx: dir * baseSpeed,
    vy: 0,
    baseSpeed,
    r: spec.radius,
    score: spec.score,
    growth: spec.growth,
    color: spec.color,
    facing: dir,
    turnScale: dir,
    pitchAngle: 0,
    swimPhase: nextRandom(state) * Math.PI * 2,
    wobbleAmp: 10 + nextRandom(state) * 14,
    wobbleFreq: 1.4 + nextRandom(state) * 1.2,
    behavior: 'cruise', // 'cruise' | 'chase' | 'cooldown' | 'flee'
    chaseTimerMs: 0,
    chaseCooldownMs: 0,
  };
  state.nextEntityId += 1;
  return fish;
}

/**
 * Zaman ve oyuncu buyumesine gore kademeli zorluk profilini doner (basta sakin, zamanla artar).
 */
export function getDifficultyProfile(timeMs = 0, playerTier = 1) {
  const timeProgress = clamp((Number(timeMs) || 0) / DIFFICULTY_RAMP_MS, 0, 1);
  const tierBonus = clamp(((Number(playerTier) || 1) - 1) * 0.12, 0, 0.48);
  const level = clamp(timeProgress * 0.72 + tierBonus, 0, 1);
  const maxPredators = level < 0.2 ? 2 : level < 0.5 ? 3 : level < 0.8 ? 4 : 5;
  const predatorChance = 0.14 + level * 0.22; // %14 -> %36
  const detectScale = 0.62 + level * 0.38;    // basta daha kisa fark etme menzili
  const chaseSpeedScale = 0.88 + level * 0.12;
  const allowSharksEarly = (Number(timeMs) || 0) >= 12000 || (Number(playerTier) || 1) >= 2;
  return {
    level,
    maxPredators,
    predatorChance,
    detectScale,
    chaseSpeedScale,
    allowSharksEarly,
  };
}

function chooseFishTier(state, forcePrey = false) {
  const pTier = state.player.tier;

  if (forcePrey) {
    // Oyuncunun yiyebilecegi en guncel baliklari agirlikli sec
    const maxPrey = Math.max(0, pTier - 1);
    if (maxPrey === 0) return 0;
    const r = nextRandom(state);
    if (r < 0.62) return maxPrey;
    if (r < 0.88) return Math.max(0, maxPrey - 1);
    return Math.floor(nextRandom(state) * (maxPrey + 1));
  }

  const diff = getDifficultyProfile(state.timeMs, pTier);
  const activePredators = state.fishes.filter((f) => f.tier >= pTier).length + state.warnings.length;

  // Avci ust siniri dolduysa veya zar avdan yana dustuyse yenilebilir balik uret
  if (activePredators >= diff.maxPredators || nextRandom(state) >= diff.predatorChance) {
    return chooseFishTier(state, true);
  }

  // Dusman avci sec: ilk 12 saniyede (ve Tier 1'de) yalnizca Melek Baligi; sonra kopekbaliklari gelir!
  const minPred = Math.min(5, pTier);
  if (!diff.allowSharksEarly && pTier === 1) {
    return 1;
  }
  const maxPred = Math.min(5, pTier + 1);
  if (minPred === maxPred) return minPred;
  return nextRandom(state) < 0.72 ? minPred : maxPred;
}

function spawnWaveFish(state, forcePrey = false) {
  if (state.fishes.length >= MAX_FISH_COUNT) return;
  const bounds = getOceanBounds(state.width, state.height);
  const tier = chooseFishTier(state, forcePrey);
  const spec = FISH_SPECIES[tier];
  const side = nextRandom(state) < 0.5 ? 'left' : 'right';
  const y = bounds.minY + spec.radius + 14 + nextRandom(state) * Math.max(40, bounds.height - spec.radius * 2 - 28);

  // Tehlikeli buyuk avciysa once kenarda uyari goster (Feeding Frenzy klasigi!)
  if (tier >= Math.max(2, state.player.tier) && !forcePrey) {
    state.warnings.push({
      id: state.nextEntityId,
      tier,
      side,
      y,
      remainingMs: WARNING_DURATION_MS,
      totalMs: WARNING_DURATION_MS,
    });
    state.nextEntityId += 1;
    return;
  }

  state.fishes.push(createFishFromSpec(state, spec, side, y));
}

function spawnInitialSchool(state) {
  const bounds = getOceanBounds(state.width, state.height);
  // Basta sakin ve rahat: 8 yenilebilir sardalya + kenardan gelen tek 1 melek baligi
  for (let i = 0; i < 8; i += 1) {
    const spec = FISH_SPECIES[0];
    const side = i % 2 === 0 ? 'left' : 'right';
    const y = bounds.minY + 35 + nextRandom(state) * (bounds.height - 70);
    const fish = createFishFromSpec(state, spec, side, y);
    const leftSide = nextRandom(state) < 0.5;
    fish.x = leftSide
      ? bounds.minX + 40 + nextRandom(state) * (bounds.width * 0.3)
      : bounds.maxX - 40 - nextRandom(state) * (bounds.width * 0.3);
    state.fishes.push(fish);
  }
  state.fishes.push(
    createFishFromSpec(state, FISH_SPECIES[1], 'right', bounds.minY + 95 + nextRandom(state) * 140),
  );
}

function spawnBonusItem(state) {
  const bounds = getOceanBounds(state.width, state.height);
  const isStar = nextRandom(state) < 0.25;
  const x = bounds.minX + 60 + nextRandom(state) * (bounds.width - 120);
  state.bonuses.push({
    id: state.nextEntityId,
    kind: isStar ? 'star' : 'pearl',
    x,
    y: bounds.maxY + 14,
    vy: -(52 + nextRandom(state) * 26),
    r: PEARL_RADIUS_PX,
    phase: nextRandom(state) * Math.PI * 2,
  });
  state.nextEntityId += 1;
}

function spawnMine(state) {
  if (state.mines.length >= MAX_MINES) return;
  if (state.player.tier < 2 || state.timeMs < 28000) return;
  const bounds = getOceanBounds(state.width, state.height);
  const side = nextRandom(state) < 0.5 ? 'left' : 'right';
  const dir = side === 'left' ? 1 : -1;
  const x = side === 'left' ? -MINE_RADIUS_PX - 8 : state.width + MINE_RADIUS_PX + 8;
  const y = bounds.minY + 60 + nextRandom(state) * (bounds.height - 120);
  state.mines.push({
    id: state.nextEntityId,
    x,
    y,
    vx: dir * (44 + nextRandom(state) * 24),
    r: MINE_RADIUS_PX,
    phase: nextRandom(state) * Math.PI * 2,
  });
  state.nextEntityId += 1;
}

function resetState(state, seed) {
  const normalizedSeed = (Number(seed) >>> 0) || DEFAULT_SEED;
  const bounds = getOceanBounds(state.width, state.height);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const tierInfo = getPlayerTierInfo(0);

  state.seed = normalizedSeed;
  state.rngState = normalizedSeed;
  state.timeMs = 0;
  state.score = 0;
  state.lives = FRENZY_INITIAL_LIVES;
  state.growth = 0;
  state.eatenCount = 0;
  state.frenzyStreak = 0;
  state.frenzyMeter = 0;
  state.frenzyHoldMs = 0;
  state.frenzyMult = 1;
  state.gameOver = false;
  state.nextEntityId = 1;

  state.aim = { x: cx, y: cy };
  state.player = {
    x: cx,
    y: cy,
    vx: 0,
    vy: 0,
    r: tierInfo.radius,
    tier: tierInfo.tier,
    tierName: tierInfo.name,
    color: tierInfo.color,
    facing: 1,
    turnScale: 1,
    pitchAngle: 0,
    swimPhase: 0,
    invulnMs: 900,
    dashMs: 0,
    dashCooldownMs: 0,
    chompMs: 0,
  };

  state.fishes = [];
  state.warnings = [];
  state.bonuses = [];
  state.mines = [];

  state.fishSpawnTimerMs = 500;
  state.bonusSpawnTimerMs = 4200;
  state.mineSpawnTimerMs = 6000;

  state.eatEvents = [];
  state.growthEvents = [];
  state.damageEvents = [];
  state.aggroEvents = [];
  state.bonusEvents = [];

  spawnInitialSchool(state);
}

/**
 * Yeni Neon Frenzy oyun durumu olusturur.
 */
export function createFrenzyGame(seed = DEFAULT_SEED, options = {}) {
  const width = Number.isFinite(options.width) && options.width > 0 ? options.width : GAME_WIDTH;
  const height = Number.isFinite(options.height) && options.height > 0 ? options.height : GAME_HEIGHT;
  const state = { width, height };
  resetState(state, seed);
  return state;
}

function triggerDash(state) {
  const p = state.player;
  if (p.dashCooldownMs > 0 || p.dashMs > 0) return false;
  p.dashMs = DASH_DURATION_MS;
  p.dashCooldownMs = DASH_COOLDOWN_MS;
  return true;
}

function addGrowthAndCheckTier(state, amount) {
  const prevTier = state.player.tier;
  state.growth += amount;
  const info = getPlayerTierInfo(state.growth);
  state.player.r = info.radius;
  state.player.tier = info.tier;
  state.player.tierName = info.name;
  state.player.color = info.color;

  if (info.tier > prevTier) {
    state.player.invulnMs = Math.max(state.player.invulnMs, GROWTH_INVULN_MS);
    state.growthEvents.push({
      tier: info.tier,
      name: info.name,
      color: info.color,
      x: state.player.x,
      y: state.player.y,
    });
  }
}

function applyPlayerDamage(state, sourceX, sourceY, cause) {
  const p = state.player;
  if (p.invulnMs > 0 || state.gameOver) return;

  state.lives = Math.max(0, state.lives - 1);
  p.invulnMs = INVULN_DURATION_MS;
  state.frenzyStreak = 0;
  state.frenzyMeter = 0;
  state.frenzyHoldMs = 0;
  state.frenzyMult = 1;

  // Tehlikeden uzağa itme
  const dx = p.x - sourceX;
  const dy = p.y - sourceY;
  const dist = Math.hypot(dx, dy) || 1;
  p.vx = (dx / dist) * 260;
  p.vy = (dy / dist) * 260;

  state.damageEvents.push({
    x: p.x,
    y: p.y,
    cause,
    livesLeft: state.lives,
  });

  if (state.lives <= 0) {
    state.gameOver = true;
  }
}

function stepOcean(state, stepMs) {
  const dtS = stepMs / 1000;
  const bounds = getOceanBounds(state.width, state.height);
  const p = state.player;

  state.timeMs += stepMs;
  p.invulnMs = Math.max(0, p.invulnMs - stepMs);
  p.dashMs = Math.max(0, p.dashMs - stepMs);
  p.dashCooldownMs = Math.max(0, p.dashCooldownMs - stepMs);
  p.chompMs = Math.max(0, p.chompMs - stepMs);

  // Frenzy cubugu zamanla azalir
  if (state.frenzyHoldMs > 0) {
    state.frenzyHoldMs = Math.max(0, state.frenzyHoldMs - stepMs);
  } else if (state.frenzyMeter > 0) {
    state.frenzyMeter = Math.max(0, state.frenzyMeter - FRENZY_DECAY_PER_S * dtS);
    if (state.frenzyMeter === 0) {
      state.frenzyStreak = 0;
      state.frenzyMult = 1;
    }
  }

  // Oyuncu baligini imlece dogru yumusak su alti ivmesiyle yuzdur
  const dxAim = state.aim.x - p.x;
  const dyAim = state.aim.y - p.y;
  const distAim = Math.hypot(dxAim, dyAim);
  const maxSpeed = PLAYER_BASE_SPEED_PX_S * (p.dashMs > 0 ? DASH_SPEED_MULT : 1);

  if (distAim > PLAYER_DEADZONE_PX) {
    const desiredSpeed = Math.min(maxSpeed, distAim * PLAYER_FOLLOW_GAIN * (p.dashMs > 0 ? 1.45 : 1));
    const targetVx = (dxAim / distAim) * desiredSpeed;
    const targetVy = (dyAim / distAim) * desiredSpeed;
    const accel = 1 - Math.exp(-(p.dashMs > 0 ? 11.5 : 5.6) * dtS);
    p.vx += (targetVx - p.vx) * accel;
    p.vy += (targetVy - p.vy) * accel;
    if (Math.abs(dxAim) > 14) {
      p.facing = dxAim >= 0 ? 1 : -1;
    }
  } else {
    const damp = Math.exp(-4.2 * dtS);
    p.vx *= damp;
    p.vy *= damp;
  }

  // 3D donus (turnScale: +1 <-> -1 arasi akici gecis) ve dikey egim (pitchAngle)
  const turnStep = PLAYER_TURN_RATE * dtS;
  if (p.turnScale < p.facing) {
    p.turnScale = Math.min(p.facing, p.turnScale + turnStep);
  } else if (p.turnScale > p.facing) {
    p.turnScale = Math.max(p.facing, p.turnScale - turnStep);
  }
  const targetPitch = clamp((p.vy / Math.max(1, PLAYER_BASE_SPEED_PX_S)) * MAX_PITCH_RAD, -MAX_PITCH_RAD, MAX_PITCH_RAD);
  p.pitchAngle += (targetPitch - p.pitchAngle) * (1 - Math.exp(-7 * dtS));

  p.x = clamp(p.x + p.vx * dtS, bounds.minX + p.r, bounds.maxX - p.r);
  p.y = clamp(p.y + p.vy * dtS, bounds.minY + p.r, bounds.maxY - p.r);
  p.swimPhase += dtS * (4.0 + Math.hypot(p.vx, p.vy) * 0.022);

  // Kenar uyarilari -> sure bitince buyuk avci girer
  for (let i = state.warnings.length - 1; i >= 0; i -= 1) {
    const w = state.warnings[i];
    w.remainingMs -= stepMs;
    if (w.remainingMs <= 0) {
      state.warnings.splice(i, 1);
      const spec = FISH_SPECIES[w.tier];
      if (spec && state.fishes.length < MAX_FISH_COUNT + 2) {
        state.fishes.push(createFishFromSpec(state, spec, w.side, w.y));
      }
    }
  }

  // Balik, bonus ve mayin dogum zamanlayicilari
  state.fishSpawnTimerMs -= stepMs;
  if (state.fishSpawnTimerMs <= 0) {
    const preyCount = state.fishes.filter((f) => f.tier < p.tier).length;
    spawnWaveFish(state, preyCount < MIN_PREY_COUNT);
    state.fishSpawnTimerMs = Math.max(460, FISH_SPAWN_INTERVAL_MS - (p.tier - 1) * 55);
  }

  state.bonusSpawnTimerMs -= stepMs;
  if (state.bonusSpawnTimerMs <= 0) {
    spawnBonusItem(state);
    state.bonusSpawnTimerMs = BONUS_SPAWN_INTERVAL_MS;
  }

  state.mineSpawnTimerMs -= stepMs;
  if (state.mineSpawnTimerMs <= 0) {
    spawnMine(state);
    state.mineSpawnTimerMs = Math.max(4800, MINE_SPAWN_INTERVAL_MS - (p.tier - 1) * 450);
  }

  // NPC balik yapay zekasi, hareketi ve carpismasi
  const diff = getDifficultyProfile(state.timeMs, p.tier);
  for (let i = state.fishes.length - 1; i >= 0; i -= 1) {
    const fish = state.fishes[i];
    const isPredator = fish.tier >= p.tier;
    const dx = p.x - fish.x;
    const dy = p.y - fish.y;
    const dist = Math.hypot(dx, dy);

    fish.chaseCooldownMs = Math.max(0, fish.chaseCooldownMs - stepMs);
    fish.swimPhase += dtS * (4.2 + fish.baseSpeed * 0.02);

    if (isPredator) {
      const detectDist = (PREDATOR_DETECT_BASE_PX + fish.r * 1.2) * diff.detectScale;
      if (fish.behavior === 'chase') {
        fish.chaseTimerMs -= stepMs;
        if (fish.chaseTimerMs <= 0 || dist > PREDATOR_GIVEUP_PX || p.invulnMs > 0) {
          fish.behavior = 'cooldown';
          fish.chaseCooldownMs = PREDATOR_COOLDOWN_MS;
          fish.vx = fish.facing * fish.baseSpeed;
          fish.vy = 0;
        } else if (dist > 1) {
          const chaseSpeed = fish.baseSpeed * PREDATOR_CHASE_MULT * diff.chaseSpeedScale;
          const tx = (dx / dist) * chaseSpeed;
          const ty = (dy / dist) * chaseSpeed;
          const turn = 1 - Math.exp(-3.4 * dtS);
          fish.vx += (tx - fish.vx) * turn;
          fish.vy += (ty - fish.vy) * turn;
          if (Math.abs(fish.vx) > 14) {
            fish.facing = fish.vx >= 0 ? 1 : -1;
          }
        }
      } else if (
        fish.chaseCooldownMs <= 0 &&
        p.invulnMs <= 0 &&
        dist < detectDist &&
        fish.x > bounds.minX + 10 &&
        fish.x < bounds.maxX - 10
      ) {
        // Dusman balik oyuncuyu gordu ve saldiriya gecti!
        fish.behavior = 'chase';
        fish.chaseTimerMs = PREDATOR_CHASE_MS;
        state.aggroEvents.push({
          fishId: fish.id,
          x: fish.x,
          y: fish.y - fish.r - 8,
        });
      } else {
        fish.behavior = fish.chaseCooldownMs > 0 ? 'cooldown' : 'cruise';
        const targetVx = fish.facing * fish.baseSpeed;
        fish.vx += (targetVx - fish.vx) * Math.min(1, dtS * 4);
        fish.vy = Math.sin(fish.swimPhase * 0.65) * fish.wobbleAmp;
      }
    } else {
      // Kucuk (yenebilir) balik: oyuncu cok yaklasirsa hafifce kacar
      const fleeDist = PREY_FLEE_DIST_PX + p.r;
      if (dist < fleeDist && dist > 1) {
        fish.behavior = 'flee';
        const fleeSpeed = fish.baseSpeed * PREY_FLEE_MULT;
        const tx = (-dx / dist) * fleeSpeed;
        const ty = (-dy / dist) * fleeSpeed;
        const turn = 1 - Math.exp(-4.5 * dtS);
        fish.vx += (tx - fish.vx) * turn;
        fish.vy += (ty - fish.vy) * turn;
        if (Math.abs(fish.vx) > 8) {
          fish.facing = fish.vx >= 0 ? 1 : -1;
        }
      } else {
        fish.behavior = 'cruise';
        const targetVx = fish.facing * fish.baseSpeed;
        fish.vx += (targetVx - fish.vx) * Math.min(1, dtS * 3);
        fish.vy = Math.sin(fish.swimPhase * 0.7) * fish.wobbleAmp;
      }
    }

    fish.x += fish.vx * dtS;
    fish.y = clamp(fish.y + fish.vy * dtS, bounds.minY + fish.r + 4, bounds.maxY - fish.r - 4);

    // NPC balik 3D donus ve dikey egim yumusatmasi
    const npcTurnStep = NPC_TURN_RATE * dtS;
    if (fish.turnScale < fish.facing) {
      fish.turnScale = Math.min(fish.facing, fish.turnScale + npcTurnStep);
    } else if (fish.turnScale > fish.facing) {
      fish.turnScale = Math.max(fish.facing, fish.turnScale - npcTurnStep);
    }
    const npcTargetPitch = clamp(
      (fish.vy / Math.max(40, fish.baseSpeed * 1.4)) * MAX_PITCH_RAD,
      -MAX_PITCH_RAD,
      MAX_PITCH_RAD,
    );
    fish.pitchAngle += (npcTargetPitch - fish.pitchAngle) * (1 - Math.exp(-6 * dtS));

    // Ekrandan cok uzaklastiysa sil
    if (fish.x < -fish.r - 90 || fish.x > state.width + fish.r + 90) {
      state.fishes.splice(i, 1);
      continue;
    }

    // Oyuncu ile carpisma testi
    const cdx = p.x - fish.x;
    const cdy = p.y - fish.y;
    const cdist = Math.hypot(cdx, cdy);

    if (!isPredator) {
      // Oyuncu kucuk baligi YER!
      if (cdist <= p.r + fish.r + EAT_PADDING_PX) {
        state.fishes.splice(i, 1);
        state.eatenCount += 1;
        p.chompMs = 190;

        state.frenzyStreak += 1;
        state.frenzyMeter = Math.min(100, state.frenzyMeter + FRENZY_GAIN_PER_EAT);
        state.frenzyHoldMs = FRENZY_HOLD_MS;
        state.frenzyMult = getFrenzyMultiplier(state.frenzyStreak);

        const earned = fish.score * state.frenzyMult;
        state.score += earned;
        state.eatEvents.push({
          x: fish.x,
          y: fish.y,
          color: fish.color,
          points: earned,
          mult: state.frenzyMult,
          streak: state.frenzyStreak,
          tier: fish.tier,
        });
        addGrowthAndCheckTier(state, fish.growth);
      }
    } else if (p.invulnMs <= 0) {
      // Dusman buyuk balik oyuncuyu ISIRIR!
      const biteRange = Math.max(8, p.r + fish.r - BITE_SHRINK_PX);
      if (cdist <= biteRange) {
        fish.behavior = 'cooldown';
        fish.chaseCooldownMs = PREDATOR_COOLDOWN_MS * 1.2;
        fish.vx = fish.facing * fish.baseSpeed;
        applyPlayerDamage(state, fish.x, fish.y, 'predator');
      }
    }
  }

  // Bonus nesneler (inci / yildiz)
  for (let i = state.bonuses.length - 1; i >= 0; i -= 1) {
    const b = state.bonuses[i];
    b.phase += dtS * 3.4;
    b.y += b.vy * dtS;
    b.x += Math.sin(b.phase) * 20 * dtS;

    if (b.y < bounds.minY - 24) {
      state.bonuses.splice(i, 1);
      continue;
    }

    if (Math.hypot(p.x - b.x, p.y - b.y) <= p.r + b.r + 6) {
      state.bonuses.splice(i, 1);
      if (b.kind === 'star') {
        if (state.lives < FRENZY_MAX_LIVES) {
          state.lives += 1;
          state.bonusEvents.push({ kind: 'star', x: b.x, y: b.y, label: '+1 CAN!' });
        } else {
          state.score += STAR_OVERFLOW_SCORE;
          state.bonusEvents.push({ kind: 'star', x: b.x, y: b.y, label: `+${STAR_OVERFLOW_SCORE}` });
        }
      } else {
        const earned = PEARL_SCORE * state.frenzyMult;
        state.score += earned;
        addGrowthAndCheckTier(state, PEARL_GROWTH);
        state.bonusEvents.push({ kind: 'pearl', x: b.x, y: b.y, label: `İNCİ +${earned}` });
      }
    }
  }

  // Deniz mayinlari (her kademeye zarar verir)
  for (let i = state.mines.length - 1; i >= 0; i -= 1) {
    const m = state.mines[i];
    m.phase += dtS * 2.2;
    m.x += m.vx * dtS;
    m.y = clamp(m.y + Math.sin(m.phase) * 18 * dtS, bounds.minY + m.r + 8, bounds.maxY - m.r - 8);

    if (m.x < -m.r - 60 || m.x > state.width + m.r + 60) {
      state.mines.splice(i, 1);
      continue;
    }

    if (p.invulnMs <= 0 && Math.hypot(p.x - m.x, p.y - m.y) <= p.r + m.r - 4) {
      state.mines.splice(i, 1);
      applyPlayerDamage(state, m.x, m.y, 'mine');
    }
  }
}

/**
 * Neon Frenzy oyun durumunu dtMs (ms) kadar ilerletir ve olaylari isler.
 * Desteklenen olaylar:
 *   { type: 'aim', x, y }
 *   { type: 'recenter', x, y }
 *   { type: 'dash' }
 *   { type: 'restart', seed? }
 */
export function updateFrenzy(state, dtMs, events = []) {
  if (!state) return state;

  state.eatEvents = [];
  state.growthEvents = [];
  state.damageEvents = [];
  state.aggroEvents = [];
  state.bonusEvents = [];

  if (Array.isArray(events)) {
    for (const ev of events) {
      if (!ev) continue;
      if (ev.type === 'restart') {
        const nextSeed = ev.seed !== undefined ? ev.seed : (state.seed + 1) >>> 0;
        resetState(state, nextSeed);
        continue;
      }
      if (state.gameOver) continue;

      if (ev.type === 'aim' || ev.type === 'recenter') {
        if (Number.isFinite(ev.x)) {
          state.aim.x = clamp(ev.x, 0, state.width);
        }
        if (Number.isFinite(ev.y)) {
          state.aim.y = clamp(ev.y, 0, state.height);
        }
      } else if (ev.type === 'dash') {
        triggerDash(state);
      }
    }
  }

  if (state.gameOver) return state;

  const safeDt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  if (safeDt === 0) return state;

  let remaining = safeDt;
  while (remaining > 0 && !state.gameOver) {
    const step = Math.min(MAX_SUBSTEP_MS, remaining);
    stepOcean(state, step);
    remaining -= step;
  }

  return state;
}
