// serpent_logic.js - Neon Serpent (Isik Yilani) saf oyun mantigi (DOM/Canvas yok).
// createSerpentGame(seed, { width, height }) ve updateSerpent(state, dtMs, events)
// ile deterministik olarak calisir; Node.js testleriyle dogrudan dogrulanir.

export const GAME_WIDTH = 960;               // oyun alani genisligi (px)
export const GAME_HEIGHT = 600;              // oyun alani yuksekligi (px)
export const DEFAULT_SEED = 1;               // varsayilan PRNG tohumu

export const ARENA_MARGIN_PX = 20;           // sol, sag ve alt duvar boslugu (px)
export const ARENA_TOP_PX = 64;              // ust HUD alani boslugu (px)

export const SERPENT_MAX_LIVES = 3;          // baslangic cani (adet)
export const INVULN_DURATION_MS = 1400;      // hasar sonrasi dokunulmazlik suresi (ms)
export const INITIAL_SEGMENTS = 14;          // baslangic yilan segment sayisi (adet)
export const MAX_SEGMENTS = 120;             // en fazla yilan segment sayisi (adet)
export const MIN_SEGMENTS_AFTER_HIT = 12;    // kendi kuyruguna carpmada kalan en az segment (adet)
export const SEGMENT_SPACING_PX = 10;        // ardisik iki segment arasi mesafe (px)
export const HEAD_RADIUS_PX = 12;            // yilan basi yaricapi (px)
export const BODY_HIT_RADIUS_PX = 8;         // kuyruk carpismasi yaricapi (px)
export const SELF_COLLISION_SKIP = 10;       // boyun bolgesinde atlanan segment sayisi (adet)

export const BASE_SPEED_PX_S = 215;          // 1. seviye yilan ilerleme hizi (px/s)
export const SPEED_STEP_PX_S = 16;           // her seviyede hiz artisi (px/s)
export const MAX_SPEED_PX_S = 335;           // en yuksek yilan hizi (px/s)
export const TURN_RATE_RAD_S = 6.4;          // en yuksek donus hizi (rad/s)
export const AIM_DEADZONE_PX = 10;           // bu mesafeden yakin imlec aciyi degistirmez (px)

export const ORB_TYPES = Object.freeze({
  NORMAL: 'normal',
  SUPER: 'super',
});

export const ORB_NORMAL_RADIUS_PX = 11;      // normal enerji kuresi yaricapi (px)
export const ORB_SUPER_RADIUS_PX = 15;       // altin super kure yaricapi (px)
export const ORB_EAT_PADDING_PX = 6;         // kure toplama affedici payi (px)
export const ORB_NORMAL_SCORE = 10;          // normal kure taban puani
export const ORB_SUPER_SCORE = 35;           // super kure taban puani
export const ORB_NORMAL_GROW = 3;            // normal kurede eklenen segment (adet)
export const ORB_SUPER_GROW = 5;             // super kurede eklenen segment (adet)
export const ORB_SUPER_CHANCE = 0.2;         // yeni kurenin super olma olasiligi (0..1)
export const ORB_SUPER_LIFE_MS = 7500;       // altin super kurenin omru (ms)
export const ORB_SPAWN_MARGIN_PX = 48;       // kurelerin duvarlardan uzakligi (px)
export const ORB_SAFE_HEAD_DIST_PX = 110;    // kurenin yilan basindan en az uzakligi (px)

export const COMBO_WINDOW_MS = 2200;         // kombo zinciri penceresi (ms)
export const COMBO_MAX_MULT = 5;             // en yuksek kombo carpani

export const LEVEL_DURATION_MS = 18000;      // her seviye artisi suresi (ms)
export const INITIAL_HAZARD_DELAY_MS = 2800; // ilk tuzagin cikma gecikmesi (ms)
export const HAZARD_SPAWN_INTERVAL_MS = 2200;// eksik tuzak yenileme suresi (ms)
export const HAZARD_ARMING_MS = 1400;        // tuzak uyari (zararsiz) suresi (ms)
export const HAZARD_ACTIVE_LIFE_MS = 9500;   // tuzagin aktif kalma suresi (ms)
export const HAZARD_RADIUS_PX = 17;          // tuzak carpma yaricapi (px)
export const HAZARD_SAFE_HEAD_DIST_PX = 165; // tuzagin yilan basindan en az uzakligi (px)
export const HAZARD_MIN_SPACING_PX = 85;     // iki tuzak arasi en az mesafe (px)
export const HAZARD_MAX_COUNT = 7;           // ayni anda en fazla tuzak sayisi (adet)

export const MAX_SUBSTEP_MS = 20;            // fizik ve carpismada tek alt-adim tavani (ms)

const TWO_PI = Math.PI * 2;
const SPAWN_ATTEMPTS = 24;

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
 * Aciyi (-PI, PI] araligina indirger.
 */
export function wrapAngle(rad) {
  let a = (rad + Math.PI) % TWO_PI;
  if (a <= 0) a += TWO_PI;
  return a - Math.PI;
}

/**
 * Arena ic sinirlarini hesaplar.
 */
export function getArenaBounds(width = GAME_WIDTH, height = GAME_HEIGHT) {
  const minX = ARENA_MARGIN_PX;
  const maxX = Math.max(minX + 60, width - ARENA_MARGIN_PX);
  const minY = ARENA_TOP_PX;
  const maxY = Math.max(minY + 60, height - ARENA_MARGIN_PX);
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
 * Verilen seviye (1'den baslar) icin hiz, hedef kure ve tuzak sayisini doner.
 */
export function getLevelConfig(level) {
  const l = Math.max(1, Math.floor(Number(level) || 1));
  const speedPxS = Math.min(MAX_SPEED_PX_S, BASE_SPEED_PX_S + (l - 1) * SPEED_STEP_PX_S);
  const targetHazards = Math.min(HAZARD_MAX_COUNT, l);
  const targetOrbs = l >= 3 ? 5 : 4;
  return {
    level: l,
    speedPxS,
    targetHazards,
    targetOrbs,
  };
}

function buildInitialSegments(cx, cy, count) {
  const segments = [];
  for (let i = 0; i < count; i += 1) {
    segments.push({
      x: cx - i * SEGMENT_SPACING_PX,
      y: cy,
    });
  }
  return segments;
}

function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function pickSafePoint(state, { minWall, minHeadDist, avoidHazards = true, avoidOrbs = false }) {
  const b = state.bounds;
  const xMin = Math.min(b.maxX - 10, b.minX + minWall);
  const xMax = Math.max(xMin + 1, b.maxX - minWall);
  const yMin = Math.min(b.maxY - 10, b.minY + minWall);
  const yMax = Math.max(yMin + 1, b.maxY - minWall);
  const head = state.segments[0];

  let best = { x: (xMin + xMax) / 2, y: (yMin + yMax) / 2 };
  let bestScore = -1;

  for (let attempt = 0; attempt < SPAWN_ATTEMPTS; attempt += 1) {
    const x = xMin + nextRandom(state) * (xMax - xMin);
    const y = yMin + nextRandom(state) * (yMax - yMin);

    let minDistSq = distSq(x, y, head.x, head.y);
    let ok = minDistSq >= minHeadDist * minHeadDist;

    if (avoidHazards) {
      for (const h of state.hazards) {
        const d2 = distSq(x, y, h.x, h.y);
        if (d2 < minDistSq) minDistSq = d2;
        if (d2 < HAZARD_MIN_SPACING_PX * HAZARD_MIN_SPACING_PX) {
          ok = false;
        }
      }
    }

    if (avoidOrbs) {
      for (const o of state.orbs) {
        const d2 = distSq(x, y, o.x, o.y);
        if (d2 < 52 * 52) {
          ok = false;
        }
      }
    }

    if (ok) {
      return { x, y };
    }
    if (minDistSq > bestScore) {
      bestScore = minDistSq;
      best = { x, y };
    }
  }

  return best;
}

function spawnOrb(state, forceType = null) {
  const hasSuper = state.orbs.some((o) => o.type === ORB_TYPES.SUPER);
  let type = forceType;
  if (!type) {
    type = !hasSuper && nextRandom(state) < ORB_SUPER_CHANCE
      ? ORB_TYPES.SUPER
      : ORB_TYPES.NORMAL;
  }

  const pos = pickSafePoint(state, {
    minWall: ORB_SPAWN_MARGIN_PX,
    minHeadDist: ORB_SAFE_HEAD_DIST_PX,
    avoidHazards: true,
    avoidOrbs: true,
  });

  const isSuper = type === ORB_TYPES.SUPER;
  const orb = {
    id: state.nextEntityId++,
    type,
    x: pos.x,
    y: pos.y,
    radius: isSuper ? ORB_SUPER_RADIUS_PX : ORB_NORMAL_RADIUS_PX,
    points: isSuper ? ORB_SUPER_SCORE : ORB_NORMAL_SCORE,
    grow: isSuper ? ORB_SUPER_GROW : ORB_NORMAL_GROW,
    ageMs: 0,
    lifeMs: isSuper ? ORB_SUPER_LIFE_MS : 0, // 0 = suresiz
    phase: nextRandom(state) * TWO_PI,
  };
  state.orbs.push(orb);
  return orb;
}

function spawnHazard(state) {
  const pos = pickSafePoint(state, {
    minWall: ORB_SPAWN_MARGIN_PX,
    minHeadDist: HAZARD_SAFE_HEAD_DIST_PX,
    avoidHazards: true,
    avoidOrbs: false,
  });

  const hazard = {
    id: state.nextEntityId++,
    x: pos.x,
    y: pos.y,
    radius: HAZARD_RADIUS_PX,
    phase: 'arming',
    ageMs: 0,
    armingMs: HAZARD_ARMING_MS,
    activeLifeMs: HAZARD_ACTIVE_LIFE_MS,
    spin: nextRandom(state) * TWO_PI,
  };
  state.hazards.push(hazard);
  return hazard;
}

function resetStateInPlace(state, seed) {
  const normalizedSeed = (Number(seed) >>> 0) || DEFAULT_SEED;
  const bounds = getArenaBounds(state.width, state.height);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const cfg = getLevelConfig(1);

  state.seed = normalizedSeed;
  state.rngState = normalizedSeed;
  state.bounds = bounds;
  state.timeMs = 0;
  state.nextEntityId = 1;
  state.gameOver = false;
  state.lives = SERPENT_MAX_LIVES;
  state.maxLives = SERPENT_MAX_LIVES;
  state.invulnMs = 0;
  state.score = 0;
  state.orbsCollected = 0;
  state.level = cfg.level;
  state.speedPxS = cfg.speedPxS;
  state.comboCount = 0;
  state.comboTimerMs = 0;
  state.angle = 0;
  state.targetSegments = INITIAL_SEGMENTS;
  state.segments = buildInitialSegments(cx, cy, INITIAL_SEGMENTS);
  state.aim = {
    x: cx + 120,
    y: cy,
  };
  state.orbs = [];
  state.hazards = [];
  state.hazardSpawnTimerMs = INITIAL_HAZARD_DELAY_MS;
  state.eatEvents = [];
  state.damageEvents = [];
  state.hazardExpiredEvents = [];

  for (let i = 0; i < cfg.targetOrbs; i += 1) {
    spawnOrb(state, ORB_TYPES.NORMAL);
  }
}

/**
 * Yeni Neon Serpent oyun durumu olusturur. Ayni tohum ayni dogum dizisini uretir.
 */
export function createSerpentGame(seed = DEFAULT_SEED, options = {}) {
  const width = options.width ?? GAME_WIDTH;
  const height = options.height ?? GAME_HEIGHT;
  const state = { width, height };
  resetStateInPlace(state, seed);
  return state;
}

function applyDamage(state, reason, x, y) {
  if (state.gameOver || state.invulnMs > 0) return false;

  state.lives = Math.max(0, state.lives - 1);
  state.comboCount = 0;
  state.comboTimerMs = 0;
  state.damageEvents.push({
    x,
    y,
    reason,
    livesLeft: state.lives,
  });

  if (state.lives <= 0) {
    state.gameOver = true;
    state.invulnMs = 0;
  } else {
    state.invulnMs = INVULN_DURATION_MS;
  }
  return true;
}

function stepPhysics(state, dtMs) {
  if (state.gameOver || dtMs <= 0) return;

  const dtS = dtMs / 1000;
  state.timeMs += dtMs;

  // Seviye guncelle
  const nextLevel = 1 + Math.floor(state.timeMs / LEVEL_DURATION_MS);
  const cfg = getLevelConfig(nextLevel);
  state.level = cfg.level;
  state.speedPxS = cfg.speedPxS;

  if (state.invulnMs > 0) {
    state.invulnMs = Math.max(0, state.invulnMs - dtMs);
  }

  if (state.comboTimerMs > 0) {
    state.comboTimerMs = Math.max(0, state.comboTimerMs - dtMs);
    if (state.comboTimerMs === 0) {
      state.comboCount = 0;
    }
  }

  // 1) Yilan basini imlece dogru yumusakca cevir ve ilerlet
  const head = state.segments[0];
  const toAimX = state.aim.x - head.x;
  const toAimY = state.aim.y - head.y;
  const toAimDist = Math.hypot(toAimX, toAimY);

  if (toAimDist > AIM_DEADZONE_PX) {
    const targetAngle = Math.atan2(toAimY, toAimX);
    const diff = wrapAngle(targetAngle - state.angle);
    const maxTurn = TURN_RATE_RAD_S * dtS;
    state.angle = wrapAngle(state.angle + clamp(diff, -maxTurn, maxTurn));
  }

  head.x += Math.cos(state.angle) * state.speedPxS * dtS;
  head.y += Math.sin(state.angle) * state.speedPxS * dtS;

  // 2) Arena duvari kontrolu (carpmada iceri yansit + can)
  const b = state.bounds;
  const minX = b.minX + HEAD_RADIUS_PX;
  const maxX = b.maxX - HEAD_RADIUS_PX;
  const minY = b.minY + HEAD_RADIUS_PX;
  const maxY = b.maxY - HEAD_RADIUS_PX;

  let hitWall = false;
  let vx = Math.cos(state.angle);
  let vy = Math.sin(state.angle);

  if (head.x < minX) {
    head.x = minX;
    vx = Math.abs(vx);
    hitWall = true;
  } else if (head.x > maxX) {
    head.x = maxX;
    vx = -Math.abs(vx);
    hitWall = true;
  }

  if (head.y < minY) {
    head.y = minY;
    vy = Math.abs(vy);
    hitWall = true;
  } else if (head.y > maxY) {
    head.y = maxY;
    vy = -Math.abs(vy);
    hitWall = true;
  }

  if (hitWall) {
    state.angle = Math.atan2(vy, vx);
    applyDamage(state, 'wall', head.x, head.y);
  }

  // 3) Kuyruk segmentlerini sabit aralikla takip ettir
  for (let i = 1; i < state.segments.length; i += 1) {
    const prev = state.segments[i - 1];
    const curr = state.segments[i];
    const dx = prev.x - curr.x;
    const dy = prev.y - curr.y;
    const dist = Math.hypot(dx, dy);
    if (dist > SEGMENT_SPACING_PX && dist > 0) {
      const scale = SEGMENT_SPACING_PX / dist;
      curr.x = prev.x - dx * scale;
      curr.y = prev.y - dy * scale;
    }
  }

  // Buyume bekliyorsa kuyruk ucundan segment ekle
  while (state.segments.length < state.targetSegments && state.segments.length < MAX_SEGMENTS) {
    const tail = state.segments[state.segments.length - 1];
    state.segments.push({ x: tail.x, y: tail.y });
  }

  if (state.gameOver) return;

  // 4) Enerji kurelerini guncelle ve yeme kontrolu yap
  for (let i = state.orbs.length - 1; i >= 0; i -= 1) {
    const orb = state.orbs[i];
    orb.ageMs += dtMs;
    if (orb.lifeMs > 0 && orb.ageMs >= orb.lifeMs) {
      state.orbs.splice(i, 1);
      continue;
    }

    const eatR = HEAD_RADIUS_PX + orb.radius + ORB_EAT_PADDING_PX;
    if (distSq(head.x, head.y, orb.x, orb.y) <= eatR * eatR) {
      state.comboCount = state.comboTimerMs > 0
        ? Math.min(COMBO_MAX_MULT, state.comboCount + 1)
        : 1;
      state.comboTimerMs = COMBO_WINDOW_MS;

      const points = orb.points * state.comboCount;
      state.score += points;
      state.orbsCollected += 1;
      state.targetSegments = Math.min(MAX_SEGMENTS, state.targetSegments + orb.grow);

      state.eatEvents.push({
        x: orb.x,
        y: orb.y,
        type: orb.type,
        points,
        combo: state.comboCount,
      });
      state.orbs.splice(i, 1);
    }
  }

  // Eksik kureleri tamamla
  while (state.orbs.length < cfg.targetOrbs) {
    spawnOrb(state);
  }

  // 5) Kirmizi tuzaklari guncelle ve carpma kontrolu yap
  for (let i = state.hazards.length - 1; i >= 0; i -= 1) {
    const h = state.hazards[i];
    h.ageMs += dtMs;
    if (h.phase === 'arming' && h.ageMs >= h.armingMs) {
      h.phase = 'active';
      h.ageMs = 0;
    } else if (h.phase === 'active') {
      if (h.ageMs >= h.activeLifeMs) {
        state.hazardExpiredEvents.push({ x: h.x, y: h.y });
        state.hazards.splice(i, 1);
        continue;
      }

      const hitR = HEAD_RADIUS_PX + h.radius - 2;
      if (state.invulnMs === 0 && distSq(head.x, head.y, h.x, h.y) <= hitR * hitR) {
        const damaged = applyDamage(state, 'hazard', h.x, h.y);
        if (damaged) {
          state.hazards.splice(i, 1);
          if (state.gameOver) return;
        }
      }
    }
  }

  // Eksik tuzaklari zamanlayiciyla dogur
  if (state.hazards.length < cfg.targetHazards) {
    state.hazardSpawnTimerMs -= dtMs;
    if (state.hazardSpawnTimerMs <= 0) {
      spawnHazard(state);
      state.hazardSpawnTimerMs = HAZARD_SPAWN_INTERVAL_MS;
    }
  }

  // 6) Kendi kuyruguna carpma kontrolu
  if (state.invulnMs === 0 && state.segments.length > SELF_COLLISION_SKIP + 2) {
    const selfHitR = HEAD_RADIUS_PX * 0.72 + BODY_HIT_RADIUS_PX;
    const selfHitRSq = selfHitR * selfHitR;
    for (let i = SELF_COLLISION_SKIP; i < state.segments.length; i += 1) {
      const seg = state.segments[i];
      if (distSq(head.x, head.y, seg.x, seg.y) <= selfHitRSq) {
        const damaged = applyDamage(state, 'self', head.x, head.y);
        if (damaged && !state.gameOver) {
          const keepLen = Math.max(
            MIN_SEGMENTS_AFTER_HIT,
            Math.floor(state.segments.length * 0.6),
          );
          state.segments.length = Math.min(state.segments.length, keepLen);
          state.targetSegments = state.segments.length;
        }
        break;
      }
    }
  }
}

/**
 * Neon Serpent oyun durumunu dtMs ve gelen olaylarla ilerletir.
 * events: [{ type: 'aim', x, y } | { type: 'recenter', x, y } | { type: 'restart', seed }]
 */
export function updateSerpent(state, dtMs = 0, events = []) {
  if (!state) return state;

  state.eatEvents = [];
  state.damageEvents = [];
  state.hazardExpiredEvents = [];

  if (Array.isArray(events)) {
    for (const ev of events) {
      if (!ev || typeof ev.type !== 'string') continue;
      if (ev.type === 'restart') {
        resetStateInPlace(state, ev.seed ?? state.seed);
        return state;
      }
      if (state.gameOver) continue;

      if (ev.type === 'aim' || ev.type === 'recenter') {
        if (Number.isFinite(ev.x) && Number.isFinite(ev.y)) {
          state.aim.x = clamp(ev.x, 0, state.width);
          state.aim.y = clamp(ev.y, 0, state.height);
        }
      }
    }
  }

  if (state.gameOver) return state;

  const totalDt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  let remaining = totalDt;
  while (remaining > 0 && !state.gameOver) {
    const step = Math.min(remaining, MAX_SUBSTEP_MS);
    stepPhysics(state, step);
    remaining -= step;
  }

  return state;
}
