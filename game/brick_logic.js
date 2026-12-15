// brick_logic.js - Neon Brick (Breakout / DX-Ball) saf oyun mantigi (DOM/Canvas yok).
// createBrickGame(seed, { width, height }) ve updateBrick(state, dtMs, events)
// ile deterministik olarak calisir; Node.js testleriyle dogrudan dogrulanir.

export const GAME_WIDTH = 960;               // oyun alani genisligi (px)
export const GAME_HEIGHT = 600;              // oyun alani yuksekligi (px)
export const DEFAULT_SEED = 1;               // varsayilan PRNG tohumu

export const ARENA_MARGIN_PX = 20;           // sol ve sag duvar boslugu (px)
export const ARENA_TOP_PX = 64;              // ust HUD alani boslugu (px)

export const BRICK_INITIAL_LIVES = 3;        // baslangic cani (adet)
export const BRICK_MAX_LIVES = 5;            // en fazla can (adet)

export const PADDLE_BASE_WIDTH_PX = 128;     // normal raket genisligi (px)
export const PADDLE_WIDE_WIDTH_PX = 186;     // genis raket power-up genisligi (px)
export const PADDLE_HEIGHT_PX = 14;          // raket kalinligi (px)
export const PADDLE_Y_PX = 550;              // raket merkez y konumu (px)
export const PADDLE_FOLLOW_RATE = 24;        // raketin imleci takip hizi (1/s)

export const BALL_RADIUS_PX = 8;             // top yaricapi (px)
export const BALL_BASE_SPEED_PX_S = 385;     // 1. seviye top hizi (px/s)
export const BALL_SPEED_STEP_PX_S = 26;      // her seviyede top hizi artisi (px/s)
export const BALL_MAX_SPEED_PX_S = 560;      // en yuksek top hizi (px/s)
export const BALL_MAX_BOUNCE_RAD = 1.08;     // raket kenarindan en dik sekme acisi (~62 deg)
export const BALL_MIN_VY_RATIO = 0.24;       // yatay sikismayi onleyen en dusuk dikey hiz orani
export const MAX_BALLS = 6;                  // ayni anda en fazla top (adet)
export const LAUNCH_AUTO_MS = 1400;          // rakette bekleyen topun otomatik firlatilma suresi (ms)

export const BRICK_COLS = 10;                // tugla sutun sayisi
export const BRICK_ROWS = 6;                 // tugla satir sayisi
export const BRICK_GAP_PX = 7;               // tuglalar arasi bosluk (px)
export const BRICK_TOP_OFFSET_PX = 96;       // ilk tugla satiri ust konumu (px)
export const BRICK_HEIGHT_PX = 24;           // tugla yuksekligi (px)
export const BRICK_SIDE_PAD_PX = 38;         // tugla blogunun yan duvarlardan boslugu (px)

export const BRICK_TYPES = Object.freeze({
  NORMAL: 'normal',
  ARMORED: 'armored',
  GOLD: 'gold',
});

export const POWERUP_TYPES = Object.freeze({
  WIDE: 'wide',
  MULTI: 'multi',
  FIRE: 'fire',
  LIFE: 'life',
});

export const POWERUP_RADIUS_PX = 14;         // dusen kapsul yaricapi (px)
export const POWERUP_FALL_SPEED_PX_S = 165;  // kapsul dusus hizi (px/s)
export const POWERUP_CHANCE_NORMAL = 0.14;   // normal tugladan power-up olasiligi
export const POWERUP_CHANCE_ARMORED = 0.26;  // zirhli tugladan power-up olasiligi
export const POWERUP_CHANCE_GOLD = 0.42;     // altin tugladan power-up olasiligi
export const WIDE_DURATION_MS = 11000;       // genis raket suresi (ms)
export const FIRE_DURATION_MS = 7500;        // ates topu (delici) suresi (ms)

export const ARMOR_CHIP_SCORE = 10;          // zirhli tuglaya ilk vurus puani
export const GOLD_BRICK_SCORE = 60;          // altin tugla puani
export const ARMORED_BRICK_SCORE = 40;       // zirhli tugla kirilma puani
export const LIFE_OVERFLOW_BONUS = 100;      // can doluyken +can kapsulu bonusu
export const LEVEL_CLEAR_BONUS = 150;        // bolum temizleme temel bonusu (x seviye)
export const COMBO_MAX_MULT = 5;             // en yuksek kombo carpani

export const MAX_SUBSTEP_MS = 10;            // fizik ve carpismada tek alt-adim tavani (ms)

const ROW_COLORS = ['#ff2bd6', '#ff9f1c', '#ffd23f', '#39ff88', '#22e6ff', '#a855f7'];
const ROW_POINTS = [30, 25, 20, 20, 15, 10];

// 5 farkli retro neon bolum duzeni (0: bos, 1: normal, 2: zirhli 2-HP, 3: altin bonus)
const LEVEL_PATTERNS = [
  // 1. Bolum: Klasik Neon Duvar
  [
    [2, 2, 1, 1, 3, 3, 1, 1, 2, 2],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 3, 1, 1, 1, 1, 3, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
  // 2. Bolum: Elmas Cekirdek
  [
    [0, 0, 0, 2, 3, 3, 2, 0, 0, 0],
    [0, 0, 2, 1, 1, 1, 1, 2, 0, 0],
    [0, 2, 1, 1, 3, 3, 1, 1, 2, 0],
    [1, 1, 1, 2, 1, 1, 2, 1, 1, 1],
    [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
    [0, 0, 1, 1, 0, 0, 1, 1, 0, 0],
  ],
  // 3. Bolum: Ikiz Koridorlar
  [
    [2, 3, 2, 0, 2, 2, 0, 2, 3, 2],
    [1, 1, 1, 0, 1, 1, 0, 1, 1, 1],
    [1, 2, 1, 0, 3, 3, 0, 1, 2, 1],
    [1, 1, 1, 0, 1, 1, 0, 1, 1, 1],
    [2, 1, 2, 0, 1, 1, 0, 2, 1, 2],
    [1, 1, 1, 0, 0, 0, 0, 1, 1, 1],
  ],
  // 4. Bolum: Retro Piksel Kalp / Uzayli
  [
    [0, 2, 2, 0, 0, 0, 0, 2, 2, 0],
    [2, 3, 1, 2, 0, 0, 2, 1, 3, 2],
    [1, 1, 1, 1, 2, 2, 1, 1, 1, 1],
    [1, 1, 3, 1, 1, 1, 1, 3, 1, 1],
    [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
    [0, 0, 1, 1, 2, 2, 1, 1, 0, 0],
  ],
  // 5. Bolum: Neon Kale
  [
    [2, 2, 2, 3, 2, 2, 3, 2, 2, 2],
    [2, 1, 1, 1, 3, 3, 1, 1, 1, 2],
    [2, 1, 2, 2, 1, 1, 2, 2, 1, 2],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 3, 1, 2, 1, 1, 2, 1, 3, 1],
    [2, 1, 1, 1, 1, 1, 1, 1, 1, 2],
  ],
];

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

export function getArenaBounds(width = GAME_WIDTH, height = GAME_HEIGHT) {
  const minX = ARENA_MARGIN_PX;
  const maxX = Math.max(minX + 120, width - ARENA_MARGIN_PX);
  const minY = ARENA_TOP_PX;
  const maxY = Math.max(minY + 120, height);
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function getLevelBallSpeed(level) {
  const l = Math.max(1, Math.floor(Number(level) || 1));
  return Math.min(BALL_MAX_SPEED_PX_S, BALL_BASE_SPEED_PX_S + (l - 1) * BALL_SPEED_STEP_PX_S);
}

export function buildLevelBricks(level, width = GAME_WIDTH) {
  const l = Math.max(1, Math.floor(Number(level) || 1));
  const pattern = LEVEL_PATTERNS[(l - 1) % LEVEL_PATTERNS.length];
  const bounds = getArenaBounds(width, GAME_HEIGHT);
  const usableW = bounds.width - BRICK_SIDE_PAD_PX * 2;
  const brickW = (usableW - BRICK_GAP_PX * (BRICK_COLS - 1)) / BRICK_COLS;
  const startX = bounds.minX + BRICK_SIDE_PAD_PX;
  const extraArmor = l >= 6; // 6. seviyeden sonra 1. satirlar ekstra zirhli

  const bricks = [];
  let nextId = 1;
  for (let row = 0; row < pattern.length; row += 1) {
    for (let col = 0; col < BRICK_COLS; col += 1) {
      const cell = pattern[row][col];
      if (!cell) continue;

      let type = BRICK_TYPES.NORMAL;
      let hp = 1;
      let points = ROW_POINTS[row % ROW_POINTS.length];
      let color = ROW_COLORS[row % ROW_COLORS.length];

      if (cell === 2 || (extraArmor && row === 0 && cell === 1)) {
        type = BRICK_TYPES.ARMORED;
        hp = 2;
        points = ARMORED_BRICK_SCORE;
        color = '#e9e4ff';
      } else if (cell === 3) {
        type = BRICK_TYPES.GOLD;
        hp = 1;
        points = GOLD_BRICK_SCORE;
        color = '#ffd23f';
      }

      bricks.push({
        id: nextId,
        row,
        col,
        x: startX + col * (brickW + BRICK_GAP_PX),
        y: BRICK_TOP_OFFSET_PX + row * (BRICK_HEIGHT_PX + BRICK_GAP_PX),
        w: brickW,
        h: BRICK_HEIGHT_PX,
        type,
        hp,
        maxHp: hp,
        points,
        color,
      });
      nextId += 1;
    }
  }
  return bricks;
}

function makeStuckBall(state) {
  const paddleY = state.paddle.y;
  const ballY = paddleY - PADDLE_HEIGHT_PX / 2 - BALL_RADIUS_PX - 1;
  const ball = {
    id: state.nextBallId,
    x: state.paddle.x,
    y: ballY,
    vx: 0,
    vy: 0,
    r: BALL_RADIUS_PX,
    stuck: true,
    launchTimerMs: LAUNCH_AUTO_MS,
  };
  state.nextBallId += 1;
  return ball;
}

function launchStuckBalls(state) {
  const speed = getLevelBallSpeed(state.level);
  for (const ball of state.balls) {
    if (!ball.stuck) continue;
    // Hafif rastgele aciyla ([-0.42, -0.14] veya [0.14, 0.42] rad) yukari firlat
    const sign = nextRandom(state) < 0.5 ? -1 : 1;
    const angle = sign * (0.16 + nextRandom(state) * 0.28);
    ball.vx = Math.sin(angle) * speed;
    ball.vy = -Math.cos(angle) * speed;
    ball.stuck = false;
    ball.launchTimerMs = 0;
  }
}

function normalizeBallVelocity(ball, targetSpeed) {
  const current = Math.hypot(ball.vx, ball.vy);
  if (current < 1e-6) {
    ball.vx = targetSpeed * 0.28;
    ball.vy = -targetSpeed * 0.96;
    return;
  }
  let vx = (ball.vx / current) * targetSpeed;
  let vy = (ball.vy / current) * targetSpeed;

  const minVy = targetSpeed * BALL_MIN_VY_RATIO;
  if (Math.abs(vy) < minVy) {
    const signY = vy === 0 ? -1 : Math.sign(vy);
    const signX = vx === 0 ? 1 : Math.sign(vx);
    vy = signY * minVy;
    vx = signX * Math.sqrt(Math.max(0, targetSpeed * targetSpeed - vy * vy));
  }
  ball.vx = vx;
  ball.vy = vy;
}

function resetState(state, seed) {
  const normalizedSeed = (Number(seed) >>> 0) || DEFAULT_SEED;
  const bounds = getArenaBounds(state.width, state.height);
  const centerX = (bounds.minX + bounds.maxX) / 2;

  state.seed = normalizedSeed;
  state.rngState = normalizedSeed;
  state.timeMs = 0;
  state.score = 0;
  state.lives = BRICK_INITIAL_LIVES;
  state.level = 1;
  state.combo = 0;
  state.maxCombo = 0;
  state.bricksBroken = 0;
  state.gameOver = false;
  state.nextBallId = 1;
  state.nextPowerupId = 1;

  state.wideTimerMs = 0;
  state.fireTimerMs = 0;

  state.aim = { x: centerX, y: PADDLE_Y_PX };
  state.paddle = {
    x: centerX,
    y: Math.min(state.height - 46, PADDLE_Y_PX),
    w: PADDLE_BASE_WIDTH_PX,
    h: PADDLE_HEIGHT_PX,
  };

  state.bricks = buildLevelBricks(1, state.width);
  state.balls = [makeStuckBall(state)];
  state.powerups = [];

  state.hitEvents = [];
  state.bounceEvents = [];
  state.powerupEvents = [];
  state.damageEvents = [];
  state.levelEvents = [];
}

/**
 * Yeni Neon Brick oyun durumu olusturur.
 */
export function createBrickGame(seed = DEFAULT_SEED, options = {}) {
  const width = Number.isFinite(options.width) && options.width > 0 ? options.width : GAME_WIDTH;
  const height = Number.isFinite(options.height) && options.height > 0 ? options.height : GAME_HEIGHT;
  const state = { width, height };
  resetState(state, seed);
  return state;
}

function maybeSpawnPowerup(state, brick) {
  let chance = POWERUP_CHANCE_NORMAL;
  if (brick.type === BRICK_TYPES.GOLD) {
    chance = POWERUP_CHANCE_GOLD;
  } else if (brick.type === BRICK_TYPES.ARMORED) {
    chance = POWERUP_CHANCE_ARMORED;
  }
  if (nextRandom(state) >= chance) return;

  const roll = nextRandom(state);
  let kind = POWERUP_TYPES.WIDE;
  if (roll < 0.34) {
    kind = POWERUP_TYPES.WIDE;
  } else if (roll < 0.66) {
    kind = POWERUP_TYPES.MULTI;
  } else if (roll < 0.88) {
    kind = POWERUP_TYPES.FIRE;
  } else {
    kind = POWERUP_TYPES.LIFE;
  }

  state.powerups.push({
    id: state.nextPowerupId,
    x: brick.x + brick.w / 2,
    y: brick.y + brick.h / 2,
    r: POWERUP_RADIUS_PX,
    vy: POWERUP_FALL_SPEED_PX_S,
    kind,
  });
  state.nextPowerupId += 1;
}

function applyPowerup(state, pu) {
  let label = '';
  let bonusPoints = 0;

  if (pu.kind === POWERUP_TYPES.WIDE) {
    state.wideTimerMs = WIDE_DURATION_MS;
    state.paddle.w = PADDLE_WIDE_WIDTH_PX;
    label = 'GENİŞ RAKET!';
  } else if (pu.kind === POWERUP_TYPES.FIRE) {
    state.fireTimerMs = FIRE_DURATION_MS;
    label = 'ATEŞ TOPU!';
  } else if (pu.kind === POWERUP_TYPES.MULTI) {
    label = '3× TOP!';
    launchStuckBalls(state);
    const source = state.balls[0];
    if (source) {
      const speed = getLevelBallSpeed(state.level);
      const baseAngle = Math.atan2(source.vy, source.vx);
      const offsets = [-0.38, 0.38];
      for (const delta of offsets) {
        if (state.balls.length >= MAX_BALLS) break;
        const a = baseAngle + delta;
        const nb = {
          id: state.nextBallId,
          x: source.x,
          y: source.y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          r: BALL_RADIUS_PX,
          stuck: false,
          launchTimerMs: 0,
        };
        normalizeBallVelocity(nb, speed);
        state.nextBallId += 1;
        state.balls.push(nb);
      }
    }
  } else if (pu.kind === POWERUP_TYPES.LIFE) {
    if (state.lives < BRICK_MAX_LIVES) {
      state.lives += 1;
      label = '+1 CAN!';
    } else {
      bonusPoints = LIFE_OVERFLOW_BONUS;
      state.score += bonusPoints;
      label = `+${bonusPoints}`;
    }
  }

  state.powerupEvents.push({
    kind: pu.kind,
    x: pu.x,
    y: pu.y,
    label,
    bonusPoints,
  });
}

function stepPhysics(state, stepMs) {
  const dtS = stepMs / 1000;
  const bounds = getArenaBounds(state.width, state.height);

  state.timeMs += stepMs;

  // Power-up sureleri
  if (state.wideTimerMs > 0) {
    state.wideTimerMs = Math.max(0, state.wideTimerMs - stepMs);
  }
  if (state.fireTimerMs > 0) {
    state.fireTimerMs = Math.max(0, state.fireTimerMs - stepMs);
  }

  const targetPaddleW = state.wideTimerMs > 0 ? PADDLE_WIDE_WIDTH_PX : PADDLE_BASE_WIDTH_PX;
  state.paddle.w += (targetPaddleW - state.paddle.w) * Math.min(1, dtS * 14);

  // Raketi imlec X konumuna yumusak ama cok seri sekilde takip ettir
  const halfW = state.paddle.w / 2;
  const targetX = clamp(state.aim.x, bounds.minX + halfW, bounds.maxX - halfW);
  const blend = 1 - Math.exp(-PADDLE_FOLLOW_RATE * dtS);
  state.paddle.x = clamp(
    state.paddle.x + (targetX - state.paddle.x) * blend,
    bounds.minX + halfW,
    bounds.maxX - halfW,
  );

  const speed = getLevelBallSpeed(state.level);
  const paddleTop = state.paddle.y - state.paddle.h / 2;
  const paddleBottom = state.paddle.y + state.paddle.h / 2;
  const paddleLeft = state.paddle.x - halfW;
  const paddleRight = state.paddle.x + halfW;

  // Toplari ilerlet
  const survivingBalls = [];
  for (const ball of state.balls) {
    if (ball.stuck) {
      ball.x = state.paddle.x;
      ball.y = paddleTop - ball.r - 1;
      ball.launchTimerMs -= stepMs;
      if (ball.launchTimerMs <= 0) {
        launchStuckBalls(state);
      }
      survivingBalls.push(ball);
      continue;
    }

    ball.x += ball.vx * dtS;
    ball.y += ball.vy * dtS;

    // Yan duvar sekmeleri
    if (ball.x - ball.r < bounds.minX) {
      ball.x = bounds.minX + ball.r;
      ball.vx = Math.abs(ball.vx);
      state.bounceEvents.push({ type: 'wall', x: ball.x, y: ball.y });
    } else if (ball.x + ball.r > bounds.maxX) {
      ball.x = bounds.maxX - ball.r;
      ball.vx = -Math.abs(ball.vx);
      state.bounceEvents.push({ type: 'wall', x: ball.x, y: ball.y });
    }

    // Ust duvar sekmesi
    if (ball.y - ball.r < bounds.minY) {
      ball.y = bounds.minY + ball.r;
      ball.vy = Math.abs(ball.vy);
      state.bounceEvents.push({ type: 'wall', x: ball.x, y: ball.y });
    }

    // Raket carpismasi (asagi inerken)
    if (
      ball.vy > 0 &&
      ball.y + ball.r >= paddleTop &&
      ball.y - ball.r <= paddleBottom &&
      ball.x + ball.r >= paddleLeft &&
      ball.x - ball.r <= paddleRight
    ) {
      const rel = clamp((ball.x - state.paddle.x) / Math.max(1, halfW), -1, 1);
      const bounceAngle = rel * BALL_MAX_BOUNCE_RAD;
      ball.vx = Math.sin(bounceAngle) * speed;
      ball.vy = -Math.cos(bounceAngle) * speed;
      normalizeBallVelocity(ball, speed);
      ball.y = paddleTop - ball.r - 0.5;
      state.combo = 0;
      state.bounceEvents.push({ type: 'paddle', x: ball.x, y: paddleTop });
    }

    // Tugla carpismalari
    const isFire = state.fireTimerMs > 0;
    for (let i = state.bricks.length - 1; i >= 0; i -= 1) {
      const brick = state.bricks[i];
      const closestX = clamp(ball.x, brick.x, brick.x + brick.w);
      const closestY = clamp(ball.y, brick.y, brick.y + brick.h);
      const dx = ball.x - closestX;
      const dy = ball.y - closestY;
      if (dx * dx + dy * dy > ball.r * ball.r) continue;

      if (!isFire) {
        // Baski eksenini bulup yalnizca o eksende yansit
        const overlapLeft = ball.x + ball.r - brick.x;
        const overlapRight = brick.x + brick.w - (ball.x - ball.r);
        const overlapTop = ball.y + ball.r - brick.y;
        const overlapBottom = brick.y + brick.h - (ball.y - ball.r);
        const minOverlapX = Math.min(overlapLeft, overlapRight);
        const minOverlapY = Math.min(overlapTop, overlapBottom);

        if (minOverlapX < minOverlapY) {
          ball.vx = overlapLeft < overlapRight ? -Math.abs(ball.vx) : Math.abs(ball.vx);
          ball.x = overlapLeft < overlapRight ? brick.x - ball.r - 0.5 : brick.x + brick.w + ball.r + 0.5;
        } else {
          ball.vy = overlapTop < overlapBottom ? -Math.abs(ball.vy) : Math.abs(ball.vy);
          ball.y = overlapTop < overlapBottom ? brick.y - ball.r - 0.5 : brick.y + brick.h + ball.r + 0.5;
        }
        normalizeBallVelocity(ball, speed);
      }

      brick.hp = isFire ? 0 : brick.hp - 1;
      const cx = brick.x + brick.w / 2;
      const cy = brick.y + brick.h / 2;

      if (brick.hp <= 0) {
        state.bricks.splice(i, 1);
        state.bricksBroken += 1;
        state.combo += 1;
        if (state.combo > state.maxCombo) {
          state.maxCombo = state.combo;
        }
        const mult = Math.min(COMBO_MAX_MULT, 1 + Math.floor((state.combo - 1) / 3));
        const earned = brick.points * mult;
        state.score += earned;
        state.hitEvents.push({
          x: cx,
          y: cy,
          color: brick.color,
          brickType: brick.type,
          destroyed: true,
          points: earned,
          combo: state.combo,
          mult,
        });
        maybeSpawnPowerup(state, brick);
      } else {
        state.score += ARMOR_CHIP_SCORE;
        state.hitEvents.push({
          x: cx,
          y: cy,
          color: brick.color,
          brickType: brick.type,
          destroyed: false,
          points: ARMOR_CHIP_SCORE,
          combo: state.combo,
          mult: 1,
        });
      }

      if (!isFire) {
        break; // Normal top tek alt-adimda 1 tugladan seker
      }
    }

    // Alt sinirdan dustu mu?
    if (ball.y - ball.r <= bounds.maxY + 12) {
      survivingBalls.push(ball);
    }
  }
  state.balls = survivingBalls;

  // Power-up kapsulleri
  const remainingPowerups = [];
  for (const pu of state.powerups) {
    pu.y += pu.vy * dtS;
    const hitPaddle =
      pu.y + pu.r >= paddleTop &&
      pu.y - pu.r <= paddleBottom &&
      pu.x + pu.r >= paddleLeft &&
      pu.x - pu.r <= paddleRight;

    if (hitPaddle) {
      applyPowerup(state, pu);
      continue;
    }
    if (pu.y - pu.r <= bounds.maxY + 20) {
      remainingPowerups.push(pu);
    }
  }
  state.powerups = remainingPowerups;

  // Tum tuglalar kirildi -> sonraki seviye!
  if (state.bricks.length === 0) {
    const bonus = LEVEL_CLEAR_BONUS * state.level;
    state.score += bonus;
    state.level += 1;
    state.combo = 0;
    state.powerups = [];
    state.bricks = buildLevelBricks(state.level, state.width);
    state.balls = [makeStuckBall(state)];
    state.levelEvents.push({
      level: state.level,
      bonus,
      x: state.width / 2,
      y: state.height / 2 - 40,
    });
    return;
  }

  // Tum toplar dustu -> can kaybi
  if (state.balls.length === 0) {
    state.lives = Math.max(0, state.lives - 1);
    state.combo = 0;
    state.wideTimerMs = 0;
    state.fireTimerMs = 0;
    state.paddle.w = PADDLE_BASE_WIDTH_PX;
    state.damageEvents.push({
      x: state.paddle.x,
      y: state.paddle.y,
      livesLeft: state.lives,
    });
    if (state.lives <= 0) {
      state.gameOver = true;
    } else {
      state.balls = [makeStuckBall(state)];
    }
  }
}

/**
 * Neon Brick oyun durumunu dtMs (ms) kadar ilerletir ve olaylari isler.
 * Desteklenen olaylar:
 *   { type: 'aim', x, y }
 *   { type: 'recenter', x, y }
 *   { type: 'launch' }
 *   { type: 'restart', seed? }
 */
export function updateBrick(state, dtMs, events = []) {
  if (!state) return state;

  state.hitEvents = [];
  state.bounceEvents = [];
  state.powerupEvents = [];
  state.damageEvents = [];
  state.levelEvents = [];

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
      } else if (ev.type === 'launch') {
        launchStuckBalls(state);
      }
    }
  }

  if (state.gameOver) return state;

  const safeDt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  if (safeDt === 0) return state;

  let remaining = safeDt;
  while (remaining > 0 && !state.gameOver) {
    const step = Math.min(MAX_SUBSTEP_MS, remaining);
    stepPhysics(state, step);
    remaining -= step;
  }

  return state;
}
