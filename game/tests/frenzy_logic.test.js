// frenzy_logic.test.js - Neon Frenzy (Buyuk Balik Kucuk Baligi Yer) saf oyun mantigi testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DASH_COOLDOWN_MS,
  DASH_DURATION_MS,
  FISH_SPECIES,
  FRENZY_INITIAL_LIVES,
  FRENZY_LVL1_STREAK,
  FRENZY_LVL2_STREAK,
  PLAYER_GROWTH_TIERS,
  createFrenzyGame,
  getDifficultyProfile,
  getFrenzyMultiplier,
  getOceanBounds,
  getPlayerTierInfo,
  updateFrenzy,
} from '../frenzy_logic.js';

function makeNpc(overrides = {}) {
  const spec = FISH_SPECIES[overrides.tier ?? 0];
  return {
    id: 500,
    tier: spec.tier,
    name: spec.name,
    x: 480,
    y: 300,
    vx: spec.speed,
    vy: 0,
    baseSpeed: spec.speed,
    r: spec.radius,
    score: spec.score,
    growth: spec.growth,
    color: spec.color,
    facing: 1,
    swimPhase: 0,
    wobbleAmp: 0,
    wobbleFreq: 1,
    behavior: 'cruise',
    chaseTimerMs: 0,
    chaseCooldownMs: 0,
    ...overrides,
  };
}

test('NF-1: ayni tohum ayni baslangic surusunu ve hareketi uretir', () => {
  const a = createFrenzyGame(77);
  const b = createFrenzyGame(77);
  assert.equal(a.fishes.length, b.fishes.length);
  assert.ok(a.fishes.length >= 7);
  assert.equal(a.player.tier, 1);

  updateFrenzy(a, 100, [{ type: 'aim', x: 700, y: 200 }]);
  updateFrenzy(b, 100, [{ type: 'aim', x: 700, y: 200 }]);
  assert.equal(a.player.x, b.player.x);
  assert.equal(a.player.y, b.player.y);
});

test('NF-2: oyuncu baligi imlece dogru yuzer, yonu doner ve sinirlardan tasmaz', () => {
  const state = createFrenzyGame(3);
  const bounds = getOceanBounds(state.width, state.height);

  for (let i = 0; i < 30; i += 1) {
    updateFrenzy(state, 30, [{ type: 'aim', x: 960, y: 0 }]);
  }
  assert.equal(state.player.facing, 1);
  assert.ok(state.player.x <= bounds.maxX - state.player.r + 0.1);
  assert.ok(state.player.y >= bounds.minY + state.player.r - 0.1);

  // Sola donus -> 3D donus olcegi (turnScale) aninda degil yumusakca -1'e gecmeli
  updateFrenzy(state, 40, [{ type: 'aim', x: 50, y: 300 }]);
  assert.equal(state.player.facing, -1);
  assert.ok(state.player.turnScale < 1 && state.player.turnScale > -1, '3D turnScale ara degerden gecmeli');
  for (let i = 0; i < 15; i += 1) {
    updateFrenzy(state, 30, [{ type: 'aim', x: 50, y: 300 }]);
  }
  assert.equal(state.player.turnScale, -1, 'donus tamamlaninca turnScale -1 olmali');
});

test('NF-3: kucuk baligi yiyince skor ve buyume artar, esik asilinca buyur ve daha buyuk baliklari yiyebilir', () => {
  const state = createFrenzyGame(12);
  state.fishes = [];
  state.player.invulnMs = 0;

  // Tier 1 oyuncu Tier 0 hamsiyi yer
  const prey = makeNpc({ id: 101, tier: 0, x: state.player.x + 8, y: state.player.y });
  state.fishes.push(prey);

  updateFrenzy(state, 20, []);
  assert.equal(state.fishes.length, 0, 'kucuk balik yenmis olmali');
  assert.equal(state.eatenCount, 1);
  assert.ok(state.score > 0);
  assert.ok(state.growth > 0);
  assert.equal(state.eatEvents.length, 1);

  // Buyume esigini asinca Tier 2 olur ve artik Tier 1 baligi yiyebilir!
  const tier2Need = PLAYER_GROWTH_TIERS[1].minGrowth;
  state.growth = tier2Need - 5;
  const prey2 = makeNpc({ id: 102, tier: 0, x: state.player.x + 5, y: state.player.y });
  state.fishes.push(prey2);
  updateFrenzy(state, 20, []);
  assert.equal(state.player.tier, 2, 'oyuncu 2. kademeye buyumeli');
  assert.equal(state.growthEvents.length, 1);
  assert.ok(state.player.r > PLAYER_GROWTH_TIERS[0].radius);

  // Onceden avci olan Tier 1 melek baligi artik yenebilir!
  const formerPredator = makeNpc({ id: 103, tier: 1, x: state.player.x + 8, y: state.player.y });
  state.fishes.push(formerPredator);
  updateFrenzy(state, 20, []);
  assert.equal(state.fishes.length, 0, 'buyudukten sonra Tier 1 balik yenebilmeli');
  assert.equal(state.lives, FRENZY_INITIAL_LIVES, 'can gitmemeli');
});

test('NF-4: dusman buyuk balik yakinlasinca saldiriya (chase) gecer ve isirinca can goturur', () => {
  const state = createFrenzyGame(22);
  state.fishes = [];
  state.player.invulnMs = 0;
  state.aim = { x: state.player.x, y: state.player.y };

  // Tier 2 dusman avci oyuncunun yakin menzilinde
  const predator = makeNpc({
    id: 201,
    tier: 2,
    x: state.player.x + 95,
    y: state.player.y,
    vx: -120,
    facing: -1,
  });
  state.fishes.push(predator);

  updateFrenzy(state, 20, []);
  assert.equal(predator.behavior, 'chase', 'dusman balik oyuncuyu gorup saldiriya gecmeli');
  assert.equal(state.aggroEvents.length, 1, 'saldiri uyarisi (aggroEvents) olusmali');

  // Avciyi ustune getir -> isirma hasari
  predator.x = state.player.x + 10;
  predator.y = state.player.y;
  updateFrenzy(state, 20, []);
  assert.equal(state.lives, FRENZY_INITIAL_LIVES - 1, 'dusman isirinca 1 can gitmeli');
  assert.equal(state.damageEvents.length, 1);
  assert.equal(state.damageEvents[0].cause, 'predator');
  assert.ok(state.player.invulnMs > 0, 'hasar sonrasi dokunulmazlik verilmelidir');
});

test('NF-5: ardisik yeme Feeding Frenzy (x2) ve Double Frenzy (x3) carpanlarini acar', () => {
  assert.equal(getFrenzyMultiplier(0), 1);
  assert.equal(getFrenzyMultiplier(FRENZY_LVL1_STREAK), 2);
  assert.equal(getFrenzyMultiplier(FRENZY_LVL2_STREAK), 3);

  const state = createFrenzyGame(33);
  state.fishes = [];
  for (let i = 0; i < FRENZY_LVL1_STREAK; i += 1) {
    state.fishes.push(makeNpc({ id: 300 + i, tier: 0, x: state.player.x + 4, y: state.player.y }));
    updateFrenzy(state, 20, []);
  }
  assert.equal(state.frenzyMult, 2, '4. baliktan sonra x2 Frenzy aktif olmali');
  assert.ok(state.frenzyMeter > 50);

  // Uzun sure yemeyince Frenzy cubugu bosalir
  updateFrenzy(state, 7000, []);
  assert.equal(state.frenzyMeter, 0);
  assert.equal(state.frenzyMult, 1);
});

test('NF-6: dash (atilma) hizi artirir ve bekleme suresi boyunca tekrar tetiklenmez', () => {
  const state = createFrenzyGame(44);
  state.fishes = [];
  updateFrenzy(state, 20, [{ type: 'dash' }]);
  assert.ok(state.player.dashMs > 0 && state.player.dashMs <= DASH_DURATION_MS);
  assert.ok(state.player.dashCooldownMs > 0 && state.player.dashCooldownMs <= DASH_COOLDOWN_MS);

  // Sure bitmeden tekrar dash acilmaz
  const cdBefore = state.player.dashCooldownMs;
  updateFrenzy(state, 20, [{ type: 'dash' }]);
  assert.ok(state.player.dashCooldownMs < cdBefore);
});

test('NF-7: inci, yildiz bonuslari ve deniz mayini dogru calisir; 0 canda gameOver + restart', () => {
  const state = createFrenzyGame(55);
  state.fishes = [];
  state.player.invulnMs = 0;

  // Inci topla
  state.bonuses.push({ id: 401, kind: 'pearl', x: state.player.x, y: state.player.y, vy: -50, r: 12, phase: 0 });
  updateFrenzy(state, 20, []);
  assert.ok(state.score > 0);
  assert.ok(state.growth > 0);
  assert.equal(state.bonusEvents[0].kind, 'pearl');

  // Deniz mayini hasar verir ve 0 canda gameOver olur
  state.lives = 1;
  state.player.invulnMs = 0;
  state.mines.push({ id: 402, x: state.player.x, y: state.player.y, vx: 40, r: 17, phase: 0 });
  updateFrenzy(state, 20, []);
  assert.equal(state.lives, 0);
  assert.equal(state.gameOver, true);
  assert.equal(state.damageEvents[0].cause, 'mine');

  // Restart her seyi sifirlar
  updateFrenzy(state, 20, [{ type: 'restart', seed: 56 }]);
  assert.equal(state.gameOver, false);
  assert.equal(state.lives, FRENZY_INITIAL_LIVES);
  assert.equal(state.score, 0);
  assert.equal(state.growth, 0);
  assert.equal(getPlayerTierInfo(0).tier, 1);
});

test('NF-8: zorluk basta sakin (az avci, kopekbaligi yok), zaman ve kademe ile kademeli artar', () => {
  const early = getDifficultyProfile(0, 1);
  const mid = getDifficultyProfile(30000, 2);
  const late = getDifficultyProfile(75000, 4);

  assert.equal(early.allowSharksEarly, false, 'ilk 12 saniyede kopekbaligi cikmamali');
  assert.equal(mid.allowSharksEarly, true, 'sonrasinda kopekbaliklari gelmeli');
  assert.ok(early.maxPredators < late.maxPredators);
  assert.ok(early.predatorChance < mid.predatorChance && mid.predatorChance < late.predatorChance);
  assert.ok(early.detectScale < late.detectScale);

  // Baslangicta en fazla 1 avci ve bol yenilebilir balik olmali
  const state = createFrenzyGame(101);
  const predators = state.fishes.filter((f) => f.tier >= state.player.tier);
  const prey = state.fishes.filter((f) => f.tier < state.player.tier);
  assert.equal(predators.length, 1);
  assert.ok(prey.length >= 7);
});
