// game_logic.js - Saf ekran oyunu mantigi (DOM/Canvas yok).
// createGame(seed) ve update(state, dt_ms, events) ile deterministik calisir.

export const GAME_WIDTH = 960;               // oyun alani genisligi (px)
export const GAME_HEIGHT = 600;              // oyun alani yuksekligi (px)

export const PLAYER_BOTTOM_OFFSET = 46;      // oyuncunun alt kenardan uzakligi (px)
export const PLAYER_RADIUS = 18;             // oyuncu carpismasi yaricapi (px)
export const PLAYER_MAX_LIVES = 3;           // baslangic cani

export const SPELL_COOLDOWN_MS = 500;        // iki buyu arasi bekleme suresi (ms)
export const AIM_ASSIST_RADIUS = 95;         // affedici nisan halkasi yaricapi (px)

export const SHIELD_DURATION_MS = 1200;      // ICE kalkaninin acik kalma suresi (ms)
export const SHIELD_RADIUS_PADDING = 28;     // kalkan yaricapi = PLAYER_RADIUS + bu deger (px)

export const DAMAGE_FLASH_MS = 320;          // hasar alinca kisa uyari suresi (ms)
export const WAVE_BANNER_MS = 1500;          // yeni dalga basligi gosterim suresi (ms)
export const SPELL_FLIGHT_MS = 180;          // buyu gorsel ucus suresi (ms)
export const SPELL_BURST_MS = 260;           // buyu hedef parlama suresi (ms)
export const REFLECT_EFFECT_MS = 240;        // mermi sekme parlamasi suresi (ms)

export const ENEMY_TYPES = Object.freeze({
  SPIDER: 'spider',
  GOLEM: 'golem',
  MAGE: 'mage',
});

export const SPELL_TYPES = Object.freeze({
  WEB: 'WEB',
  ICE: 'ICE',
  FIRE: 'FIRE',
});

// Dusman ozellikleri (hiz: px/s, yaricap: px, puan)
export const SPIDER_RADIUS = 13;
export const SPIDER_SPEED_PX_S = 115;
export const SPIDER_ZIGZAG_AMPLITUDE_PX_S = 75; // yana zikzak hiz genligi (px/s)
export const SPIDER_ZIGZAG_FREQ_RAD_S = 7.5;    // zikzak salinim frekansi (rad/s)
export const SPIDER_SCORE = 100;

export const GOLEM_RADIUS = 26;
export const GOLEM_SPEED_PX_S = 48;
export const GOLEM_SCORE = 150;

export const MAGE_RADIUS = 18;
export const MAGE_SPEED_PX_S = 68;
export const MAGE_SCORE = 200;
export const MAGE_STOP_Y_MIN = 90;              // buyucunun duracagi ust sinir (px)
export const MAGE_STOP_Y_MAX = 210;             // buyucunun duracagi alt sinir (px)
export const MAGE_SIDE_MARGIN = 76;             // yan kenarlardan iceride durma payi (px)
export const MAGE_FIRST_SHOT_DELAY_MS = 900;    // durduktan sonra ilk atis gecikmesi (ms)
export const MAGE_FIRE_INTERVAL_MS = 2400;      // atis araligi (ms)
export const MAGE_FIRE_INTERVAL_MIN_MS = 1100;  // yuksek dalgalarda en kisa atis araligi (ms)

export const PROJECTILE_RADIUS = 7;
export const PROJECTILE_SPEED_PX_S = 195;       // buyucu mermisi hizi (px/s)
export const PROJECTILE_REFLECT_SPEED_MULT = 1.7; // geri seken mermi hiz carpani
export const PROJECTILE_OUT_OF_BOUNDS_MARGIN = 80; // ekran disi temizleme payi (px)

// Dusman ve kenar dogum olasiliklari
export const SPAWN_PROB_SPIDER = 0.42;          // orumcek dogum olasiligi
export const SPAWN_PROB_GOLEM_CUM = 0.74;       // orumcek + golem birikimli olasilik (kalani buyucu)
export const SPAWN_EDGE_TOP_PROB = 0.55;        // ust kenardan dogum olasiligi
export const SPAWN_EDGE_LEFT_CUM = 0.775;       // ust + sol kenar birikimli olasilik (kalani sag)
export const SIDE_SPAWN_MIN_Y = 40;             // yan kenardan dogumun en ust siniri (px)
export const SIDE_SPAWN_MIN_SPAN = 20;          // yan kenar dogum araligi alt siniri (px)

export const MAX_SUBSTEP_MS = 20;               // fizik ve carpismada tek alt-adim tavan suresi (ms)

// Dalga ilerleme sabitleri
export const WAVE_BASE_ENEMIES = 5;             // 1. dalgadaki dusman sayisi
export const WAVE_ENEMIES_INCREMENT = 2;        // her dalgada eklenen dusman sayisi
export const WAVE_SPEED_STEP = 0.12;            // her dalgada hiz artisi (+%12)
export const SPAWN_INTERVAL_BASE_MS = 1650;     // 1. dalgada dogum araligi (ms)
export const SPAWN_INTERVAL_STEP_MS = 130;      // her dalgada dogum araligi azalmasi (ms)
export const SPAWN_INTERVAL_MIN_MS = 650;       // en kisa dogum araligi (ms)
export const WAVE_INITIAL_SPAWN_DELAY_MS = 500; // ilk dusman gecikmesi (ms)
export const WAVE_CLEAR_DELAY_MS = 1200;        // dalga temizlenince sonraki dalga beklemesi (ms)
export const SPAWN_EDGE_OFFSET = 24;            // ekran disindan giris payi (px)
export const SIDE_SPAWN_MAX_Y_RATIO = 0.55;     // yan kenarlardan dogumun en alt orani

export const DEFAULT_SEED = 1;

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

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/**
 * Verilen dalga numarasi icin hedef dusman sayisi, hiz carpani ve dogum araligi.
 */
export function getWaveConfig(wave) {
  const w = Math.max(1, Math.floor(wave));
  const enemyCount = WAVE_BASE_ENEMIES + (w - 1) * WAVE_ENEMIES_INCREMENT;
  const speedMultiplier = 1 + (w - 1) * WAVE_SPEED_STEP;
  const spawnIntervalMs = Math.max(
    SPAWN_INTERVAL_MIN_MS,
    SPAWN_INTERVAL_BASE_MS - (w - 1) * SPAWN_INTERVAL_STEP_MS,
  );
  return { wave: w, enemyCount, speedMultiplier, spawnIntervalMs };
}

/**
 * Yeni oyun durumu olusturur. Ayni tohum (seed) ayni dusman dizisini uretir.
 */
export function createGame(seed = DEFAULT_SEED, options = {}) {
  const width = options.width ?? GAME_WIDTH;
  const height = options.height ?? GAME_HEIGHT;
  const normalizedSeed = (Number(seed) >>> 0) || DEFAULT_SEED;
  const waveCfg = getWaveConfig(1);

  return {
    seed: normalizedSeed,
    rngState: normalizedSeed,
    width,
    height,
    elapsedMs: 0,
    nextEntityId: 1,
    gameOver: false,
    lives: PLAYER_MAX_LIVES,
    maxLives: PLAYER_MAX_LIVES,
    score: 0,
    wave: 1,
    waveTarget: waveCfg.enemyCount,
    waveSpawned: 0,
    waveSpeedMultiplier: waveCfg.speedMultiplier,
    spawnIntervalMs: waveCfg.spawnIntervalMs,
    spawnTimerMs: WAVE_INITIAL_SPAWN_DELAY_MS,
    waveDelayMs: 0,
    waveBannerMs: WAVE_BANNER_MS,
    cooldownMs: 0,
    cooldownDurationMs: SPELL_COOLDOWN_MS,
    shieldMs: 0,
    shieldDurationMs: SHIELD_DURATION_MS,
    damageFlashMs: 0,
    player: {
      x: width / 2,
      y: height - PLAYER_BOTTOM_OFFSET,
      radius: PLAYER_RADIUS,
    },
    aim: {
      x: width / 2,
      y: height / 2,
    },
    enemies: [],
    projectiles: [],
    effects: [],
  };
}

function resetStateInPlace(state, nextSeed) {
  const fresh = createGame(nextSeed, { width: state.width, height: state.height });
  Object.assign(state, fresh);
}

function pickEnemyType(state) {
  const r = nextRandom(state);
  if (r < SPAWN_PROB_SPIDER) return ENEMY_TYPES.SPIDER;
  if (r < SPAWN_PROB_GOLEM_CUM) return ENEMY_TYPES.GOLEM;
  return ENEMY_TYPES.MAGE;
}

function pickSpawnPosition(state, type) {
  // Ust, sol veya sag kenar
  const edgeRoll = nextRandom(state);
  let x;
  let y;

  if (edgeRoll < SPAWN_EDGE_TOP_PROB) {
    // Ust kenar
    x = MAGE_SIDE_MARGIN + nextRandom(state) * (state.width - 2 * MAGE_SIDE_MARGIN);
    y = -SPAWN_EDGE_OFFSET;
  } else if (edgeRoll < SPAWN_EDGE_LEFT_CUM) {
    // Sol kenar
    const maxY = type === ENEMY_TYPES.MAGE
      ? MAGE_STOP_Y_MAX
      : state.height * SIDE_SPAWN_MAX_Y_RATIO;
    x = -SPAWN_EDGE_OFFSET;
    y = SIDE_SPAWN_MIN_Y + nextRandom(state) * Math.max(SIDE_SPAWN_MIN_SPAN, maxY - SIDE_SPAWN_MIN_Y);
  } else {
    // Sag kenar
    const maxY = type === ENEMY_TYPES.MAGE
      ? MAGE_STOP_Y_MAX
      : state.height * SIDE_SPAWN_MAX_Y_RATIO;
    x = state.width + SPAWN_EDGE_OFFSET;
    y = SIDE_SPAWN_MIN_Y + nextRandom(state) * Math.max(SIDE_SPAWN_MIN_SPAN, maxY - SIDE_SPAWN_MIN_Y);
  }

  return { x, y };
}

function spawnEnemy(state, forcedType = null) {
  const type = forcedType ?? pickEnemyType(state);
  const pos = pickSpawnPosition(state, type);
  const speedMult = state.waveSpeedMultiplier;
  const id = state.nextEntityId++;

  if (type === ENEMY_TYPES.SPIDER) {
    state.enemies.push({
      id,
      type,
      x: pos.x,
      y: pos.y,
      radius: SPIDER_RADIUS,
      speed: SPIDER_SPEED_PX_S * speedMult,
      score: SPIDER_SCORE,
      zigzagPhase: nextRandom(state) * Math.PI * 2,
    });
    return;
  }

  if (type === ENEMY_TYPES.GOLEM) {
    state.enemies.push({
      id,
      type,
      x: pos.x,
      y: pos.y,
      radius: GOLEM_RADIUS,
      speed: GOLEM_SPEED_PX_S * speedMult,
      score: GOLEM_SCORE,
    });
    return;
  }

  // Okcu buyucu: ust-orta bolgede bir noktada durur ve mermi atar
  const stopX = MAGE_SIDE_MARGIN + nextRandom(state) * (state.width - 2 * MAGE_SIDE_MARGIN);
  const stopY = MAGE_STOP_Y_MIN + nextRandom(state) * (MAGE_STOP_Y_MAX - MAGE_STOP_Y_MIN);

  state.enemies.push({
    id,
    type: ENEMY_TYPES.MAGE,
    x: pos.x,
    y: pos.y,
    radius: MAGE_RADIUS,
    speed: MAGE_SPEED_PX_S * speedMult,
    score: MAGE_SCORE,
    stopX,
    stopY,
    positioned: false,
    fireCooldownMs: MAGE_FIRST_SHOT_DELAY_MS,
  });
}

function findClosestTarget(state, targetType, aimX, aimY) {
  let bestIndex = -1;
  let bestDist = Infinity;

  for (let i = 0; i < state.enemies.length; i += 1) {
    const enemy = state.enemies[i];
    if (enemy.type !== targetType) continue;
    const d = dist(aimX, aimY, enemy.x, enemy.y);
    if (d <= AIM_ASSIST_RADIUS && d < bestDist) {
      bestDist = d;
      bestIndex = i;
    }
  }

  return bestIndex;
}

function castSpell(state, spell) {
  const gesture = typeof spell === 'string' ? spell : spell?.gesture;
  const aimX = typeof spell === 'object' && Number.isFinite(spell.x) ? spell.x : state.aim.x;
  const aimY = typeof spell === 'object' && Number.isFinite(spell.y) ? spell.y : state.aim.y;

  if (state.cooldownMs > 0) return false;
  if (
    gesture !== SPELL_TYPES.WEB &&
    gesture !== SPELL_TYPES.ICE &&
    gesture !== SPELL_TYPES.FIRE
  ) {
    return false;
  }

  state.cooldownMs = SPELL_COOLDOWN_MS;

  if (gesture === SPELL_TYPES.ICE) {
    state.shieldMs = SHIELD_DURATION_MS;
    state.effects.push({
      kind: 'shield',
      gesture: SPELL_TYPES.ICE,
      startX: state.player.x,
      startY: state.player.y,
      targetX: state.player.x,
      targetY: state.player.y,
      ageMs: 0,
      flightMs: 0,
      burstMs: SPELL_BURST_MS,
      hit: true,
    });
    return true;
  }

  const expectedType = gesture === SPELL_TYPES.WEB ? ENEMY_TYPES.SPIDER : ENEMY_TYPES.GOLEM;
  const targetIdx = findClosestTarget(state, expectedType, aimX, aimY);

  if (targetIdx >= 0) {
    const target = state.enemies[targetIdx];
    state.score += target.score;
    state.enemies.splice(targetIdx, 1);
    state.effects.push({
      kind: 'spell',
      gesture,
      startX: state.player.x,
      startY: state.player.y,
      targetX: target.x,
      targetY: target.y,
      ageMs: 0,
      flightMs: SPELL_FLIGHT_MS,
      burstMs: SPELL_BURST_MS,
      hit: true,
    });
  } else {
    // Yanlis buyu veya halkada uygun hedef yok -> hasar vermez, yalnizca gorsel efekt
    state.effects.push({
      kind: 'spell',
      gesture,
      startX: state.player.x,
      startY: state.player.y,
      targetX: aimX,
      targetY: aimY,
      ageMs: 0,
      flightMs: SPELL_FLIGHT_MS,
      burstMs: SPELL_BURST_MS,
      hit: false,
    });
  }

  return true;
}

function applyPlayerDamage(state) {
  if (state.gameOver) return;
  state.lives = Math.max(0, state.lives - 1);
  state.damageFlashMs = DAMAGE_FLASH_MS;
  if (state.lives <= 0) {
    state.gameOver = true;
  }
}

function updateEnemies(state, dtMs) {
  const dtS = dtMs / 1000;
  const { player } = state;

  for (let i = state.enemies.length - 1; i >= 0; i -= 1) {
    const enemy = state.enemies[i];

    if (enemy.type === ENEMY_TYPES.MAGE) {
      if (!enemy.positioned) {
        const dx = enemy.stopX - enemy.x;
        const dy = enemy.stopY - enemy.y;
        const d = Math.hypot(dx, dy);
        const step = enemy.speed * dtS;
        if (d <= step || d === 0) {
          enemy.x = enemy.stopX;
          enemy.y = enemy.stopY;
          enemy.positioned = true;
        } else {
          enemy.x += (dx / d) * step;
          enemy.y += (dy / d) * step;
        }
      } else {
        enemy.fireCooldownMs -= dtMs;
        if (enemy.fireCooldownMs <= 0) {
          const dx = player.x - enemy.x;
          const dy = player.y - enemy.y;
          const d = Math.hypot(dx, dy) || 1;
          const projSpeed = PROJECTILE_SPEED_PX_S * state.waveSpeedMultiplier;
          state.projectiles.push({
            id: state.nextEntityId++,
            sourceEnemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            vx: (dx / d) * projSpeed,
            vy: (dy / d) * projSpeed,
            speed: projSpeed,
            radius: PROJECTILE_RADIUS,
            reflected: false,
          });
          enemy.fireCooldownMs = Math.max(
            MAGE_FIRE_INTERVAL_MIN_MS,
            MAGE_FIRE_INTERVAL_MS / state.waveSpeedMultiplier,
          );
        }
      }
      continue;
    }

    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;

    if (enemy.type === ENEMY_TYPES.SPIDER) {
      enemy.zigzagPhase += SPIDER_ZIGZAG_FREQ_RAD_S * dtS;
      const lateral = Math.sin(enemy.zigzagPhase) * SPIDER_ZIGZAG_AMPLITUDE_PX_S;
      const perpX = -uy;
      const perpY = ux;
      enemy.x += (ux * enemy.speed + perpX * lateral) * dtS;
      enemy.y += (uy * enemy.speed + perpY * lateral) * dtS;
      enemy.x = clamp(enemy.x, enemy.radius, state.width - enemy.radius);
    } else {
      enemy.x += ux * enemy.speed * dtS;
      enemy.y += uy * enemy.speed * dtS;
    }

    if (dist(enemy.x, enemy.y, player.x, player.y) <= player.radius + enemy.radius) {
      state.enemies.splice(i, 1);
      applyPlayerDamage(state);
    }
  }
}

function updateProjectiles(state, dtMs) {
  const dtS = dtMs / 1000;
  const { player } = state;
  const shieldRadius = player.radius + SHIELD_RADIUS_PADDING;

  for (let i = state.projectiles.length - 1; i >= 0; i -= 1) {
    const proj = state.projectiles[i];

    // Geri sekmis mermi kaynak buyucuyu takip eder (hayattaysa)
    if (proj.reflected && proj.sourceEnemyId != null) {
      const targetMage = state.enemies.find(
        (e) => e.id === proj.sourceEnemyId && e.type === ENEMY_TYPES.MAGE,
      );
      if (targetMage) {
        const dx = targetMage.x - proj.x;
        const dy = targetMage.y - proj.y;
        const d = Math.hypot(dx, dy) || 1;
        proj.vx = (dx / d) * proj.speed;
        proj.vy = (dy / d) * proj.speed;
      }
    }

    proj.x += proj.vx * dtS;
    proj.y += proj.vy * dtS;

    if (!proj.reflected) {
      const dPlayer = dist(proj.x, proj.y, player.x, player.y);

      // ICE kalkani aciksa mermiyi buyucuye geri sektir
      if (state.shieldMs > 0 && dPlayer <= shieldRadius + proj.radius) {
        proj.reflected = true;
        proj.speed *= PROJECTILE_REFLECT_SPEED_MULT;
        const sourceMage = state.enemies.find(
          (e) => e.id === proj.sourceEnemyId && e.type === ENEMY_TYPES.MAGE,
        );
        if (sourceMage) {
          const dx = sourceMage.x - proj.x;
          const dy = sourceMage.y - proj.y;
          const d = Math.hypot(dx, dy) || 1;
          proj.vx = (dx / d) * proj.speed;
          proj.vy = (dy / d) * proj.speed;
        } else {
          proj.vx = -proj.vx * PROJECTILE_REFLECT_SPEED_MULT;
          proj.vy = -proj.vy * PROJECTILE_REFLECT_SPEED_MULT;
        }

        state.effects.push({
          kind: 'reflect',
          gesture: SPELL_TYPES.ICE,
          startX: proj.x,
          startY: proj.y,
          targetX: proj.x,
          targetY: proj.y,
          ageMs: 0,
          flightMs: 0,
          burstMs: REFLECT_EFFECT_MS,
          hit: true,
        });
        continue;
      }

      // Kalkan kapaliyken oyuncuya carparsa can gider
      if (dPlayer <= player.radius + proj.radius) {
        state.projectiles.splice(i, 1);
        applyPlayerDamage(state);
        continue;
      }
    } else {
      // Geri seken mermi okcu buyucuye carparsa onu yok eder
      let hitIdx = -1;
      for (let j = 0; j < state.enemies.length; j += 1) {
        const enemy = state.enemies[j];
        if (enemy.type !== ENEMY_TYPES.MAGE) continue;
        if (dist(proj.x, proj.y, enemy.x, enemy.y) <= enemy.radius + proj.radius) {
          hitIdx = j;
          break;
        }
      }

      if (hitIdx >= 0) {
        const mage = state.enemies[hitIdx];
        state.score += mage.score;
        state.enemies.splice(hitIdx, 1);
        state.projectiles.splice(i, 1);
        state.effects.push({
          kind: 'reflect',
          gesture: SPELL_TYPES.ICE,
          startX: mage.x,
          startY: mage.y,
          targetX: mage.x,
          targetY: mage.y,
          ageMs: 0,
          flightMs: 0,
          burstMs: SPELL_BURST_MS,
          hit: true,
        });
        continue;
      }
    }

    // Ekran disina cikan mermileri temizle
    const margin = PROJECTILE_OUT_OF_BOUNDS_MARGIN;
    if (
      proj.x < -margin ||
      proj.x > state.width + margin ||
      proj.y < -margin ||
      proj.y > state.height + margin
    ) {
      state.projectiles.splice(i, 1);
    }
  }
}

function updateSpawningAndWaves(state, dtMs) {
  if (state.waveSpawned < state.waveTarget) {
    state.spawnTimerMs -= dtMs;
    if (state.spawnTimerMs <= 0) {
      spawnEnemy(state);
      state.waveSpawned += 1;
      state.spawnTimerMs = state.spawnIntervalMs;
    }
    return;
  }

  // Tum dalga dusmanlari dogduysa ve sahada dusman kalmadiysa sonraki dalgaya gec
  if (state.enemies.length === 0) {
    if (state.waveDelayMs <= 0) {
      state.waveDelayMs = WAVE_CLEAR_DELAY_MS;
    } else {
      state.waveDelayMs -= dtMs;
      if (state.waveDelayMs <= 0) {
        const nextCfg = getWaveConfig(state.wave + 1);
        state.wave = nextCfg.wave;
        state.waveTarget = nextCfg.enemyCount;
        state.waveSpawned = 0;
        state.waveSpeedMultiplier = nextCfg.speedMultiplier;
        state.spawnIntervalMs = nextCfg.spawnIntervalMs;
        state.spawnTimerMs = WAVE_INITIAL_SPAWN_DELAY_MS;
        state.waveDelayMs = 0;
        state.waveBannerMs = WAVE_BANNER_MS;
      }
    }
  }
}

function updateEffects(state, dtMs) {
  for (let i = state.effects.length - 1; i >= 0; i -= 1) {
    const fx = state.effects[i];
    fx.ageMs += dtMs;
    if (fx.ageMs >= fx.flightMs + fx.burstMs) {
      state.effects.splice(i, 1);
    }
  }
}

function stepSimulation(state, stepMs, pendingSpells) {
  // Zamanlayicilari ve gorsel efektleri ilerlet
  state.cooldownMs = Math.max(0, state.cooldownMs - stepMs);
  state.shieldMs = Math.max(0, state.shieldMs - stepMs);
  state.damageFlashMs = Math.max(0, state.damageFlashMs - stepMs);
  state.waveBannerMs = Math.max(0, state.waveBannerMs - stepMs);
  updateEffects(state, stepMs);

  if (state.gameOver) {
    return;
  }

  // Cooldown uygunsa bekleyen buyu olaylarini isle
  if (pendingSpells.length > 0 && state.cooldownMs <= 0) {
    while (pendingSpells.length > 0) {
      castSpell(state, pendingSpells.shift());
    }
  }

  state.elapsedMs += stepMs;
  updateSpawningAndWaves(state, stepMs);
  updateEnemies(state, stepMs);
  updateProjectiles(state, stepMs);
}

/**
 * Oyun durumunu dt_ms kadar ilerletir ve gelen olaylari isler.
 * Buyuk dt_ms degerleri MAX_SUBSTEP_MS alt-adimlarina bolunerek
 * dusman/mermi carpismalarinin atlanmasi (tunneling) onlenir.
 * Desteklenen olaylar:
 *   { type: 'aim', x, y }
 *   { type: 'spell', gesture: 'WEB' | 'ICE' | 'FIRE' }
 *   { type: 'restart', seed? }
 */
export function update(state, dt_ms, events = []) {
  const dtMs = Math.max(0, Number(dt_ms) || 0);
  const eventList = Array.isArray(events) ? events : [];

  for (const ev of eventList) {
    if (ev && ev.type === 'restart') {
      const nextSeed = ev.seed !== undefined ? ev.seed : state.seed;
      resetStateInPlace(state, nextSeed);
      return state;
    }
  }

  const pendingSpells = [];
  for (const ev of eventList) {
    if (!ev) continue;
    if (ev.type === 'aim') {
      state.aim.x = clamp(ev.x, 0, state.width);
      state.aim.y = clamp(ev.y, 0, state.height);
    } else if (ev.type === 'spell') {
      const x = Number.isFinite(ev.x) ? clamp(ev.x, 0, state.width) : state.aim.x;
      const y = Number.isFinite(ev.y) ? clamp(ev.y, 0, state.height) : state.aim.y;
      pendingSpells.push({ gesture: ev.gesture, x, y });
    }
  }

  if (dtMs === 0) {
    if (!state.gameOver) {
      while (pendingSpells.length > 0) {
        castSpell(state, pendingSpells.shift());
      }
    }
    return state;
  }

  let remainingMs = dtMs;
  while (remainingMs > 0) {
    const stepMs = Math.min(remainingMs, MAX_SUBSTEP_MS);
    remainingMs -= stepMs;
    stepSimulation(state, stepMs, pendingSpells);
  }

  return state;
}
