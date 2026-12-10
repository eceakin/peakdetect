import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPLE_RADIUS,
  APPLE_SCORE,
  BATCH_MAX_LIMIT,
  BLADE_TRAIL_MS,
  BOMB_CHANCE_BASE,
  BOMB_CHANCE_MAX,
  BOMB_RADIUS,
  COMBO_BONUS_PER_FRUIT,
  COMBO_WINDOW_MS,
  FRUIT_MAX_LIVES,
  GAME_HEIGHT,
  GAME_WIDTH,
  ITEM_TYPES,
  LEMON_RADIUS,
  LEMON_SCORE,
  LEVEL_DURATION_MS,
  MAX_SUBSTEP_MS,
  ORANGE_RADIUS,
  ORANGE_SCORE,
  PEAK_HEIGHT_MAX_RATIO,
  PEAK_HEIGHT_MIN_RATIO,
  SEGMENT_MAX_PX,
  SLICE_PADDING_PX,
  SLICE_SPEED_MIN_PX_S,
  SPAWN_INTERVAL_BASE_MS,
  SPAWN_INTERVAL_MIN_MS,
  WATERMELON_RADIUS,
  WATERMELON_SCORE,
  createFruitGame,
  getLevelConfig,
  updateFruit,
} from '../fruit_logic.js';

function makeFruit(overrides = {}) {
  return {
    id: overrides.id ?? 1000,
    type: overrides.type ?? ITEM_TYPES.APPLE,
    x: overrides.x ?? 400,
    y: overrides.y ?? 300,
    vx: overrides.vx ?? 0,
    vy: overrides.vy ?? 0,
    radius: overrides.radius ?? APPLE_RADIUS,
    score: overrides.score ?? APPLE_SCORE,
    rotation: 0,
    angularVelocity: 0,
  };
}

function makeBomb(overrides = {}) {
  return makeFruit({
    id: overrides.id ?? 2000,
    type: ITEM_TYPES.BOMB,
    radius: BOMB_RADIUS,
    score: 0,
    ...overrides,
  });
}

test('G3-1: ayni tohum ayni dogum dizisini uretir', () => {
  const a = createFruitGame(12345, { width: GAME_WIDTH, height: GAME_HEIGHT });
  const b = createFruitGame(12345, { width: GAME_WIDTH, height: GAME_HEIGHT });
  const c = createFruitGame(54321, { width: GAME_WIDTH, height: GAME_HEIGHT });

  const spawnedA = [];
  const spawnedB = [];
  const spawnedC = [];

  for (let i = 0; i < 120; i += 1) {
    const prevA = new Set(a.fruits.map((f) => f.id));
    const prevB = new Set(b.fruits.map((f) => f.id));
    const prevC = new Set(c.fruits.map((f) => f.id));

    updateFruit(a, 50, []);
    updateFruit(b, 50, []);
    updateFruit(c, 50, []);

    for (const f of a.fruits) if (!prevA.has(f.id)) spawnedA.push({ ...f });
    for (const f of b.fruits) if (!prevB.has(f.id)) spawnedB.push({ ...f });
    for (const f of c.fruits) if (!prevC.has(f.id)) spawnedC.push({ ...f });
  }

  assert.ok(spawnedA.length >= 3, 'en az 3 meyve/bomba dogmali');
  assert.deepEqual(spawnedA, spawnedB);
  assert.deepEqual(a, b);
  assert.notDeepEqual(spawnedA, spawnedC);
});

test('G3-2: meyve parabolu tepe yuksekligi %45-%85 araliginda ve ust/yan kenarlardan tasmaz', () => {
  const state = createFruitGame(77, { width: GAME_WIDTH, height: GAME_HEIGHT });
  const peaks = new Map(); // id -> { minY, minX, maxX, radius, reachedApex }

  for (let step = 0; step < 1500; step += 1) {
    // Can bitmesin ki cok sayida dogum gozlemleyelim
    state.lives = FRUIT_MAX_LIVES;
    updateFruit(state, 10, []);

    for (const f of state.fruits) {
      const rec = peaks.get(f.id);
      if (!rec) {
        peaks.set(f.id, {
          minY: f.y,
          minX: f.x,
          maxX: f.x,
          radius: f.radius,
          reachedApex: f.vy >= 0,
        });
      } else {
        if (f.y < rec.minY) rec.minY = f.y;
        if (f.x < rec.minX) rec.minX = f.x;
        if (f.x > rec.maxX) rec.maxX = f.x;
        if (f.vy >= 0) rec.reachedApex = true;
      }
    }
  }

  const completed = [...peaks.values()].filter((rec) => rec.reachedApex);
  assert.ok(completed.length >= 6, 'yeterli sayida parabol olculmeli');
  const maxAllowedApexY = GAME_HEIGHT * (1 - PEAK_HEIGHT_MIN_RATIO) + 2; // 10 ms ornekleme payi
  const minAllowedApexY = GAME_HEIGHT * (1 - PEAK_HEIGHT_MAX_RATIO) - 1;

  for (const rec of completed) {
    assert.ok(
      rec.minY >= minAllowedApexY && rec.minY <= maxAllowedApexY,
      `tepe y=${rec.minY} beklenen [${minAllowedApexY}, ${maxAllowedApexY}] disinda`,
    );
    assert.ok(rec.minY - rec.radius > 0, 'meyve ust kenardan tasmamali');
    assert.ok(rec.minX - rec.radius >= 0, 'meyve sol kenardan tasmamali');
    assert.ok(rec.maxX + rec.radius <= GAME_WIDTH, 'meyve sag kenardan tasmamali');
  }
});

test('G3-3: yavas parca (< esik) meyveyi kesmez; hizli parca (>= esik) keser', () => {
  const state = createFruitGame(10);
  state.spawnTimerMs = 999999;
  state.fruits.push(makeFruit({ id: 1, x: 300, y: 300, type: ITEM_TYPES.APPLE, score: APPLE_SCORE }));

  // 100 ms icinde 40 px -> 400 px/s (< 600 px/s) -> kesmez
  updateFruit(state, 0, [
    { type: 'aim', x: 280, y: 300, tMs: 100 },
    { type: 'aim', x: 320, y: 300, tMs: 200 },
  ]);
  assert.equal(state.fruits.length, 1);
  assert.equal(state.cutEvents.length, 0);
  assert.equal(state.score, 0);

  // 50 ms icinde 60 px -> 1200 px/s (>= 600 px/s) -> keser
  assert.ok(60 / 0.05 >= SLICE_SPEED_MIN_PX_S);
  updateFruit(state, 0, [
    { type: 'aim', x: 260, y: 300, tMs: 250 },
  ]);
  assert.equal(state.fruits.length, 0);
  assert.equal(state.cutEvents.length, 1);
  assert.equal(state.cutEvents[0].type, ITEM_TYPES.APPLE);
  assert.equal(state.score, APPLE_SCORE);
});

test('G3-4: noktalar meyvenin iki yaninda olsa bile cizgi parcasi meyveden geciyorsa keser ve affedici pay calisir', () => {
  const state = createFruitGame(11);
  state.spawnTimerMs = 999999;

  // Meyve (400, 300), yaricap 24 (limon). Noktalar x=300 ve x=500 -> her ikisi de meyvenin cok disinda
  state.fruits.push(makeFruit({
    id: 1,
    type: ITEM_TYPES.LEMON,
    x: 400,
    y: 300,
    radius: LEMON_RADIUS,
    score: LEMON_SCORE,
  }));

  // Affedici pay (+10 px) icinde gecen yatay cizgi: y = 300 + 24 + 9 = 333 (<= r + 10)
  updateFruit(state, 0, [
    { type: 'aim', x: 300, y: 300 + LEMON_RADIUS + SLICE_PADDING_PX - 1, tMs: 0 },
    { type: 'aim', x: 500, y: 300 + LEMON_RADIUS + SLICE_PADDING_PX - 1, tMs: 50 },
  ]);

  assert.equal(state.fruits.length, 0);
  assert.equal(state.cutEvents.length, 1);
  assert.equal(state.score, LEMON_SCORE);

  // Payin 2 px disindan gecen hizli cizgi kesmemeli
  state.fruits.push(makeFruit({
    id: 2,
    type: ITEM_TYPES.LEMON,
    x: 400,
    y: 300,
    radius: LEMON_RADIUS,
    score: LEMON_SCORE,
  }));
  updateFruit(state, 0, [
    { type: 'aim', x: 300, y: 300 + LEMON_RADIUS + SLICE_PADDING_PX + 2, tMs: 100 },
    { type: 'aim', x: 500, y: 300 + LEMON_RADIUS + SLICE_PADDING_PX + 2, tMs: 150 },
  ]);
  assert.equal(state.fruits.length, 1);
  assert.equal(state.cutEvents.length, 0);
});

test('G3-5: bir meyve yalnizca bir kez kesilir; cutEvents her updateFruit basinda bosaltilir', () => {
  const state = createFruitGame(12);
  state.spawnTimerMs = 999999;
  state.fruits.push(makeFruit({
    id: 1,
    type: ITEM_TYPES.WATERMELON,
    x: 400,
    y: 300,
    vx: 40,
    vy: -120,
    radius: WATERMELON_RADIUS,
    score: WATERMELON_SCORE,
  }));

  // Ayni updateFruit icinde meyve uzerinden ileri-geri iki hizli gecis
  updateFruit(state, 0, [
    { type: 'aim', x: 320, y: 300, tMs: 0 },
    { type: 'aim', x: 480, y: 300, tMs: 30 },
    { type: 'aim', x: 320, y: 300, tMs: 60 },
  ]);

  assert.equal(state.fruits.length, 0);
  assert.equal(state.cutEvents.length, 1);
  assert.equal(state.score, WATERMELON_SCORE);
  assert.deepEqual(state.cutEvents[0], {
    x: 400,
    y: 300,
    type: ITEM_TYPES.WATERMELON,
    angle: 0,
    vx: 40,
    vy: -120,
  });

  // Sonraki updateFruit basinda cutEvents bosaltilir
  updateFruit(state, 16, []);
  assert.equal(state.cutEvents.length, 0);
});

test('G3-6: baslangic 5 can; bomba kesme -1, meyve kacirma -1; can 0 -> gameOver ve yalniz restart islenir', () => {
  const state = createFruitGame(13);
  state.spawnTimerMs = 999999;
  assert.equal(state.lives, FRUIT_MAX_LIVES);
  assert.equal(state.lives, 5);
  assert.equal(state.gameOver, false);

  // 1) Bomba kes -> can 4, cutEvents'te bomb kaydi
  state.fruits.push(makeBomb({ id: 1, x: 400, y: 300 }));
  updateFruit(state, 0, [
    { type: 'aim', x: 320, y: 300, tMs: 0 },
    { type: 'aim', x: 480, y: 300, tMs: 30 },
  ]);
  assert.equal(state.lives, 4);
  assert.equal(state.cutEvents.length, 1);
  assert.equal(state.cutEvents[0].type, ITEM_TYPES.BOMB);
  assert.equal(state.gameOver, false);

  // 2) Meyve alttan kacsin -> can 3, missEvents'te kayit
  state.fruits.push(makeFruit({ id: 2, x: 300, y: GAME_HEIGHT + APPLE_RADIUS - 2, vy: 200 }));
  updateFruit(state, 50, []);
  assert.equal(state.lives, 3);
  assert.equal(state.missEvents.length, 1);
  assert.equal(state.missEvents[0].type, ITEM_TYPES.APPLE);

  // 3) 3 meyve daha kacsin -> can 0, gameOver = true
  state.fruits.push(makeFruit({ id: 3, x: 200, y: GAME_HEIGHT + APPLE_RADIUS - 1, vy: 200 }));
  state.fruits.push(makeFruit({ id: 4, x: 400, y: GAME_HEIGHT + APPLE_RADIUS - 1, vy: 200 }));
  state.fruits.push(makeFruit({ id: 5, x: 600, y: GAME_HEIGHT + APPLE_RADIUS - 1, vy: 200 }));
  updateFruit(state, 50, []);
  assert.equal(state.lives, 0);
  assert.equal(state.gameOver, true);

  // gameOver'da zaman ve aim islenmez
  const timeAtOver = state.timeMs;
  const scoreAtOver = state.score;
  state.fruits.push(makeFruit({ id: 6, x: 400, y: 300 }));
  updateFruit(state, 500, [
    { type: 'aim', x: 300, y: 300, tMs: 1000 },
    { type: 'aim', x: 500, y: 300, tMs: 1020 },
  ]);
  assert.equal(state.timeMs, timeAtOver);
  assert.equal(state.score, scoreAtOver);
  assert.equal(state.fruits.length, 1);
});

test('G3-7: ayni supurmede >=3 meyve kombo puani verir; bomba komboya sayilmaz', () => {
  const state = createFruitGame(14);
  state.spawnTimerMs = 999999;

  // 3 meyve tek supurmede (<= 250 ms aralikla)
  state.fruits.push(makeFruit({ id: 1, type: ITEM_TYPES.APPLE, x: 250, y: 300, radius: APPLE_RADIUS, score: APPLE_SCORE }));
  state.fruits.push(makeFruit({ id: 2, type: ITEM_TYPES.ORANGE, x: 400, y: 300, radius: ORANGE_RADIUS, score: ORANGE_SCORE }));
  state.fruits.push(makeFruit({ id: 3, type: ITEM_TYPES.LEMON, x: 550, y: 300, radius: LEMON_RADIUS, score: LEMON_SCORE }));

  updateFruit(state, 0, [
    { type: 'aim', x: 200, y: 300, tMs: 0 },
    { type: 'aim', x: 320, y: 300, tMs: 50 },  // elma kesildi (1)
    { type: 'aim', x: 460, y: 300, tMs: 120 }, // portakal kesildi (2)
    { type: 'aim', x: 600, y: 300, tMs: 200 }, // limon kesildi (3 -> kombo +30)
  ]);

  const baseScore = APPLE_SCORE + ORANGE_SCORE + LEMON_SCORE;
  assert.equal(state.comboEvents.length, 1);
  assert.equal(state.comboEvents[0].count, 3);
  assert.equal(state.comboEvents[0].bonus, 3 * COMBO_BONUS_PER_FRUIT);
  assert.equal(state.score, baseScore + 3 * COMBO_BONUS_PER_FRUIT);

  // Bomba komboya sayilmamali: yeni pencerede 2 meyve + 1 bomba -> kombo yok
  const tStart = 200 + COMBO_WINDOW_MS + 100;
  state.fruits.push(makeFruit({ id: 4, x: 250, y: 300, score: APPLE_SCORE }));
  state.fruits.push(makeBomb({ id: 5, x: 350, y: 300 }));
  state.fruits.push(makeFruit({ id: 6, x: 450, y: 300, score: APPLE_SCORE }));

  updateFruit(state, 0, [
    { type: 'aim', x: 200, y: 300, tMs: tStart },
    { type: 'aim', x: 490, y: 300, tMs: tStart + 50 },
  ]);

  assert.equal(state.comboEvents.length, 0);
  assert.equal(state.score, baseScore + 3 * COMBO_BONUS_PER_FRUIT + 2 * APPLE_SCORE);
  assert.equal(state.lives, FRUIT_MAX_LIVES - 1);
});

test('G3-8: uzun dt alt adimlara bolunur ve coklu kucuk adimlarla ayni sonucu verir', () => {
  const big = createFruitGame(99);
  const small = createFruitGame(99);

  // 20 * 25 = 500 ms: tek buyuk dt ile 25 ayri alt-adim birebir ayni olmali
  updateFruit(big, MAX_SUBSTEP_MS * 25, []);
  for (let i = 0; i < 25; i += 1) {
    updateFruit(small, MAX_SUBSTEP_MS, []);
  }
  assert.deepEqual(big, small);

  // Hizli dusen meyve buyuk dt=2000 ms ile alttan kacirmayi atlamaz
  const s = createFruitGame(100);
  s.spawnTimerMs = 999999;
  s.fruits.push(makeFruit({ id: 1, x: 400, y: 200, vy: 800 }));
  updateFruit(s, 2000, []);
  assert.equal(s.fruits.length, 0);
  assert.equal(s.lives, FRUIT_MAX_LIVES - 1);
  assert.equal(s.missEvents.length, 1);
});

test('G3-9: restart her seyi yeni tohumla sifirlar', () => {
  const state = createFruitGame(21);
  updateFruit(state, 5000, [
    { type: 'aim', x: 200, y: 200, tMs: 10 },
    { type: 'aim', x: 350, y: 200, tMs: 40 },
  ]);
  state.score = 250;
  state.lives = 0;
  state.gameOver = true;

  updateFruit(state, 0, [{ type: 'restart', seed: 777 }]);

  assert.equal(state.seed, 777);
  assert.equal(state.rngState, 777);
  assert.equal(state.gameOver, false);
  assert.equal(state.lives, FRUIT_MAX_LIVES);
  assert.equal(state.score, 0);
  assert.equal(state.level, 1);
  assert.equal(state.timeMs, 0);
  assert.equal(state.fruits.length, 0);
  assert.equal(state.blade.length, 0);
  assert.equal(state.cutEvents.length, 0);
  assert.equal(state.missEvents.length, 0);
  assert.equal(state.comboEvents.length, 0);
});

test('dt > BLADE_TRAIL_MS olan parca ve SEGMENT_MAX_PX ten uzun parca kesmez ama yeni iz baslatir', () => {
  // 1) Duraklama (dt > BLADE_TRAIL_MS): kesmez, yeni iz baslatir
  const s1 = createFruitGame(31);
  s1.spawnTimerMs = 999999;
  s1.fruits.push(makeFruit({ id: 1, x: 400, y: 300 }));

  updateFruit(s1, 0, [
    { type: 'aim', x: 300, y: 300, tMs: 0 },
    { type: 'aim', x: 500, y: 300, tMs: BLADE_TRAIL_MS + 10 }, // hiz yuksek ama dt > 150 ms
  ]);
  assert.equal(s1.fruits.length, 1, 'duraklama sonrasi parca kesmemeli');
  assert.equal(s1.blade.length, 1, 'yeni izin baslangic noktasi olmali');
  assert.equal(s1.blade[0].x, 500);

  // Yeni izden gelen hizli parca keser
  updateFruit(s1, 0, [
    { type: 'aim', x: 320, y: 300, tMs: BLADE_TRAIL_MS + 40 },
  ]);
  assert.equal(s1.fruits.length, 0, 'yeni izden devam eden hizli parca kesmeli');

  // 2) Buyuk sicrama (uzunluk > SEGMENT_MAX_PX, or. Space ortalama): kesmez, yeni iz baslatir
  const s2 = createFruitGame(32);
  s2.spawnTimerMs = 999999;
  s2.fruits.push(makeFruit({ id: 2, x: 300, y: 300 }));

  updateFruit(s2, 0, [
    { type: 'aim', x: 50, y: 300, tMs: 0 },
    { type: 'aim', x: 50 + SEGMENT_MAX_PX + 50, y: 300, tMs: 20 },
  ]);
  assert.equal(s2.fruits.length, 1, 'SEGMENT_MAX_PX ten uzun sicrama kesmemeli');
  assert.equal(s2.blade.length, 1, 'sicrama yeni izin baslangic noktasi olmali');
  assert.equal(s2.blade[0].x, 50 + SEGMENT_MAX_PX + 50);

  // Yeni izden gelen normal hizli parca keser
  updateFruit(s2, 0, [
    { type: 'aim', x: 220, y: 300, tMs: 50 },
  ]);
  assert.equal(s2.fruits.length, 0);
});

test('bomba alttan dusunce can degismez ve missEvents bos kalir', () => {
  const state = createFruitGame(41);
  state.spawnTimerMs = 999999;
  state.fruits.push(makeBomb({ id: 1, x: 400, y: GAME_HEIGHT + BOMB_RADIUS - 2, vy: 250 }));

  updateFruit(state, 100, []);

  assert.equal(state.fruits.length, 0);
  assert.equal(state.lives, FRUIT_MAX_LIVES);
  assert.equal(state.missEvents.length, 0);
  assert.equal(state.gameOver, false);
});

test('getLevelConfig sinirlari asmaz ve state.timeMs ile her 20 s de seviye artar', () => {
  const l1 = getLevelConfig(1);
  assert.equal(l1.level, 1);
  assert.equal(l1.spawnIntervalMs, SPAWN_INTERVAL_BASE_MS);
  assert.equal(l1.minBatch, 1);
  assert.equal(l1.maxBatch, 1);
  assert.equal(l1.bombChance, BOMB_CHANCE_BASE);

  const l3 = getLevelConfig(3);
  assert.ok(l3.spawnIntervalMs < l1.spawnIntervalMs);
  assert.ok(l3.maxBatch > l1.maxBatch);
  assert.ok(l3.bombChance > l1.bombChance);

  // Cok yuksek seviyede sinirlar asilmaz
  const lHigh = getLevelConfig(100);
  assert.equal(lHigh.spawnIntervalMs, SPAWN_INTERVAL_MIN_MS);
  assert.ok(lHigh.minBatch >= 1 && lHigh.minBatch <= lHigh.maxBatch);
  assert.equal(lHigh.maxBatch, BATCH_MAX_LIMIT);
  assert.equal(lHigh.bombChance, BOMB_CHANCE_MAX);

  // Oyun zamanina gore her 20 s'de seviye +1
  const state = createFruitGame(50);
  state.spawnTimerMs = 999999; // test boyunca meyve kacip gameOver olmasin
  assert.equal(state.level, 1);

  updateFruit(state, LEVEL_DURATION_MS - 10, []);
  assert.equal(state.level, 1);

  updateFruit(state, 10, []);
  assert.equal(state.level, 2);

  updateFruit(state, LEVEL_DURATION_MS, []);
  assert.equal(state.level, 3);
});
