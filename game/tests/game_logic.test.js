import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AIM_ASSIST_RADIUS,
  ENEMY_TYPES,
  GOLEM_RADIUS,
  GOLEM_SCORE,
  MAGE_FIRST_SHOT_DELAY_MS,
  MAGE_RADIUS,
  MAGE_SCORE,
  PLAYER_MAX_LIVES,
  PROJECTILE_RADIUS,
  PROJECTILE_SPEED_PX_S,
  SHIELD_DURATION_MS,
  SHIELD_RADIUS_PADDING,
  SPELL_COOLDOWN_MS,
  SPELL_TYPES,
  SPIDER_RADIUS,
  SPIDER_SCORE,
  WAVE_CLEAR_DELAY_MS,
  createGame,
  getWaveConfig,
  update,
} from '../game_logic.js';

function makeSpider(id, x, y) {
  return {
    id,
    type: ENEMY_TYPES.SPIDER,
    x,
    y,
    radius: SPIDER_RADIUS,
    speed: 100,
    score: SPIDER_SCORE,
    zigzagPhase: 0,
  };
}

function makeGolem(id, x, y) {
  return {
    id,
    type: ENEMY_TYPES.GOLEM,
    x,
    y,
    radius: GOLEM_RADIUS,
    speed: 45,
    score: GOLEM_SCORE,
  };
}

function makeMage(id, x, y) {
  return {
    id,
    type: ENEMY_TYPES.MAGE,
    x,
    y,
    radius: MAGE_RADIUS,
    speed: 65,
    score: MAGE_SCORE,
    stopX: x,
    stopY: y,
    positioned: true,
    fireCooldownMs: 5000,
  };
}

test('orumcek WEB ile, golem FIRE ile olur; yanlis buyu hicbir sey yapmaz', () => {
  const state = createGame(42);
  state.spawnTimerMs = 999999; // test sirasinda fazladan dogum olmasin
  state.enemies.push(makeSpider(1, 300, 200));
  state.enemies.push(makeGolem(2, 600, 200));
  state.enemies.push(makeMage(3, 480, 140));

  // Orumcege FIRE (yanlis) -> etkisiz
  update(state, 0, [
    { type: 'aim', x: 300, y: 200 },
    { type: 'spell', gesture: SPELL_TYPES.FIRE },
  ]);
  assert.equal(state.enemies.length, 3);
  assert.equal(state.score, 0);

  // Bekleme suresi dolsun, orumcege WEB (dogru) -> olur
  update(state, SPELL_COOLDOWN_MS, [
    { type: 'aim', x: 300, y: 200 },
    { type: 'spell', gesture: SPELL_TYPES.WEB },
  ]);
  assert.equal(state.enemies.some((e) => e.id === 1), false);
  assert.equal(state.enemies.length, 2);
  assert.equal(state.score, SPIDER_SCORE);

  // Goleme WEB (yanlis) -> etkisiz
  update(state, SPELL_COOLDOWN_MS, [
    { type: 'aim', x: 600, y: 200 },
    { type: 'spell', gesture: SPELL_TYPES.WEB },
  ]);
  assert.equal(state.enemies.some((e) => e.id === 2), true);
  assert.equal(state.score, SPIDER_SCORE);

  // Goleme FIRE (dogru) -> olur
  update(state, SPELL_COOLDOWN_MS, [
    { type: 'aim', x: 600, y: 200 },
    { type: 'spell', gesture: SPELL_TYPES.FIRE },
  ]);
  assert.equal(state.enemies.some((e) => e.id === 2), false);
  assert.equal(state.score, SPIDER_SCORE + GOLEM_SCORE);

  // Buyucuye WEB ve FIRE (yanlis) -> etkisiz
  update(state, SPELL_COOLDOWN_MS, [
    { type: 'aim', x: 480, y: 140 },
    { type: 'spell', gesture: SPELL_TYPES.WEB },
  ]);
  update(state, SPELL_COOLDOWN_MS, [
    { type: 'aim', x: 480, y: 140 },
    { type: 'spell', gesture: SPELL_TYPES.FIRE },
  ]);
  assert.equal(state.enemies.length, 1);
  assert.equal(state.enemies[0].id, 3);
});

test('affedici nisan halkasi siniri ve en yakin uygun hedef secimi', () => {
  const state = createGame(7);
  state.spawnTimerMs = 999999;

  // Nisangah (400, 300): sinirin 1 px disindaki orumcek yakalanmamali
  state.enemies.push(makeSpider(10, 400 + AIM_ASSIST_RADIUS + 1, 300));
  update(state, 0, [
    { type: 'aim', x: 400, y: 300 },
    { type: 'spell', gesture: SPELL_TYPES.WEB },
  ]);
  assert.equal(state.enemies.length, 1);

  // Tam sinirdaki orumcek (mesafe == AIM_ASSIST_RADIUS) yakalanmali
  update(state, SPELL_COOLDOWN_MS, []);
  state.enemies[0].x = 400 + AIM_ASSIST_RADIUS;
  state.enemies[0].y = 300;
  update(state, 0, [
    { type: 'aim', x: 400, y: 300 },
    { type: 'spell', gesture: SPELL_TYPES.WEB },
  ]);
  assert.equal(state.enemies.length, 0);

  // Halka icinde yanlis tipte daha yakin dusman varken dogru tipteki secilmeli
  update(state, SPELL_COOLDOWN_MS, []);
  state.enemies.push(makeGolem(15, 400 + 5, 300));
  state.enemies.push(makeSpider(16, 400 + 60, 300));
  update(state, 0, [
    { type: 'aim', x: 400, y: 300 },
    { type: 'spell', gesture: SPELL_TYPES.WEB },
  ]);
  assert.equal(state.enemies.length, 1);
  assert.equal(state.enemies[0].id, 15);
  state.enemies.length = 0;

  // Halka icinde iki golem varken nisangaha en yakin olani yok edilmeli
  state.enemies.push(makeGolem(20, 400 + 70, 300));
  state.enemies.push(makeGolem(21, 400 + 25, 300));
  update(state, SPELL_COOLDOWN_MS, [
    { type: 'aim', x: 400, y: 300 },
    { type: 'spell', gesture: SPELL_TYPES.FIRE },
  ]);
  assert.equal(state.enemies.length, 1);
  assert.equal(state.enemies[0].id, 20);
});

test('ICE kalkani acikken mermi geri sekip buyucuye carpar, kapaliyken can gider', () => {
  // 1) Kalkan acikken mermi seker ve buyucuyu oldurur
  const s1 = createGame(11);
  s1.spawnTimerMs = 999999;
  const mage = makeMage(1, s1.player.x, 160);
  s1.enemies.push(mage);
  s1.projectiles.push({
    id: 100,
    sourceEnemyId: mage.id,
    x: s1.player.x,
    y: s1.player.y - (s1.player.radius + SHIELD_RADIUS_PADDING + 20),
    vx: 0,
    vy: PROJECTILE_SPEED_PX_S,
    speed: PROJECTILE_SPEED_PX_S,
    radius: PROJECTILE_RADIUS,
    reflected: false,
  });

  // ICE kalkani ac
  update(s1, 0, [{ type: 'spell', gesture: SPELL_TYPES.ICE }]);
  assert.equal(s1.shieldMs, SHIELD_DURATION_MS);

  // Mermi kalkana ulasana kadar ilerlet
  let reflectedSeen = false;
  for (let i = 0; i < 60; i += 1) {
    update(s1, 30, []);
    if (s1.projectiles.some((p) => p.reflected)) {
      reflectedSeen = true;
    }
    if (s1.enemies.length === 0) break;
  }

  assert.equal(reflectedSeen, true);
  assert.equal(s1.enemies.length, 0);
  assert.equal(s1.lives, PLAYER_MAX_LIVES);
  assert.equal(s1.score, MAGE_SCORE);

  // 2) Kalkan kapaliyken mermi oyuncuya carparsa 1 can gider
  const s2 = createGame(11);
  s2.spawnTimerMs = 999999;
  s2.projectiles.push({
    id: 101,
    sourceEnemyId: 999,
    x: s2.player.x,
    y: s2.player.y - 40,
    vx: 0,
    vy: PROJECTILE_SPEED_PX_S,
    speed: PROJECTILE_SPEED_PX_S,
    radius: PROJECTILE_RADIUS,
    reflected: false,
  });

  for (let i = 0; i < 20; i += 1) {
    update(s2, 25, []);
    if (s2.lives < PLAYER_MAX_LIVES) break;
  }
  assert.equal(s2.lives, PLAYER_MAX_LIVES - 1);
  assert.equal(s2.projectiles.length, 0);
});

test('500 ms bekleme suresinde ikinci buyu yok sayilir, sure dolunca kabul edilir', () => {
  const state = createGame(19);
  state.spawnTimerMs = 999999;
  state.enemies.push(makeSpider(1, 300, 300));
  state.enemies.push(makeGolem(2, 500, 300));

  // Ilk buyu kabul edilir, bekleme 500 ms olur
  update(state, 0, [
    { type: 'aim', x: 300, y: 300 },
    { type: 'spell', gesture: SPELL_TYPES.WEB },
  ]);
  assert.equal(state.enemies.length, 1);
  assert.equal(state.cooldownMs, SPELL_COOLDOWN_MS);

  // 499 ms sonra hala beklemede -> ikinci buyu yok sayilir
  update(state, SPELL_COOLDOWN_MS - 1, [
    { type: 'aim', x: 500, y: 300 },
    { type: 'spell', gesture: SPELL_TYPES.FIRE },
  ]);
  assert.equal(state.enemies.length, 1);
  assert.equal(state.cooldownMs, 1);

  // 1 ms daha gecince toplam 500 ms dolar -> yeni buyu kabul edilir
  update(state, 1, [
    { type: 'aim', x: 500, y: 300 },
    { type: 'spell', gesture: SPELL_TYPES.FIRE },
  ]);
  assert.equal(state.enemies.length, 0);
  assert.equal(state.cooldownMs, SPELL_COOLDOWN_MS);
});

test('can bitince oyun biter ve restart olayiyla sifirlanir', () => {
  const state = createGame(33);
  state.spawnTimerMs = 999999;

  // 3 dusmani oyuncunun tam ustune koy
  for (let i = 0; i < PLAYER_MAX_LIVES; i += 1) {
    state.enemies.push(makeGolem(i + 1, state.player.x, state.player.y - 5));
  }

  update(state, 16, []);
  assert.equal(state.lives, 0);
  assert.equal(state.gameOver, true);

  // Oyun bittikten sonra yeni buyu islenmez
  const elapsedAtEnd = state.elapsedMs;
  update(state, 500, [{ type: 'spell', gesture: SPELL_TYPES.ICE }]);
  assert.equal(state.elapsedMs, elapsedAtEnd);
  assert.equal(state.shieldMs, 0);

  // Yeniden baslatma
  update(state, 0, [{ type: 'restart', seed: 99 }]);
  assert.equal(state.gameOver, false);
  assert.equal(state.lives, PLAYER_MAX_LIVES);
  assert.equal(state.score, 0);
  assert.equal(state.wave, 1);
  assert.equal(state.seed, 99);
});

test('dalga ilerledikce dusman sayisi ve hiz carpani artar', () => {
  const w1 = getWaveConfig(1);
  const w2 = getWaveConfig(2);
  const w3 = getWaveConfig(3);

  assert.ok(w2.enemyCount > w1.enemyCount);
  assert.ok(w3.enemyCount > w2.enemyCount);
  assert.ok(w2.speedMultiplier > w1.speedMultiplier);
  assert.ok(w3.speedMultiplier > w2.speedMultiplier);
  assert.ok(w2.spawnIntervalMs <= w1.spawnIntervalMs);

  // Gercek oyun akisinda 1. dalga temizlenince 2. dalgaya gecis
  const state = createGame(5);
  state.waveSpawned = state.waveTarget;
  state.enemies.length = 0;

  // Ilk adim dalga bekleme sayacini baslatir, WAVE_CLEAR_DELAY_MS sonra 2. dalga acilir
  update(state, 16, []);
  assert.equal(state.wave, 1);
  update(state, WAVE_CLEAR_DELAY_MS, []);
  assert.equal(state.wave, 2);
  assert.equal(state.waveTarget, w2.enemyCount);
  assert.equal(state.waveSpeedMultiplier, w2.speedMultiplier);
  assert.equal(state.waveSpawned, 0);
});

test('ayni tohum ayni oyun akisini ve sonucu uretir', () => {
  const a = createGame(123456);
  const b = createGame(123456);

  for (let tick = 0; tick < 180; tick += 1) {
    const events = [];
    if (tick === 40) {
      events.push({ type: 'aim', x: 480, y: 200 });
      events.push({ type: 'spell', gesture: SPELL_TYPES.WEB });
    } else if (tick === 90) {
      events.push({ type: 'spell', gesture: SPELL_TYPES.ICE });
    } else if (tick === 130) {
      events.push({ type: 'aim', x: 350, y: 250 });
      events.push({ type: 'spell', gesture: SPELL_TYPES.FIRE });
    }
    update(a, 50, events);
    update(b, 50, events);
  }

  assert.deepEqual(a, b);
  assert.ok(a.waveSpawned > 0);
});

test('cok buyuk dt ile dusman ve mermi oyuncudan/kalkandan atlamaz (tunneling yok)', () => {
  // 1) Golem tek buyuk dt=5000 ms ile oyuncunun icinden gecmez, carpip can goturur
  const s1 = createGame(51);
  s1.spawnTimerMs = 999999;
  s1.enemies.push(makeGolem(1, s1.player.x, s1.player.y - 120));
  update(s1, 5000, []);
  assert.equal(s1.enemies.length, 0);
  assert.equal(s1.lives, PLAYER_MAX_LIVES - 1);

  // 2) ICE kalkani acikken buyuk dt=2500 ms ile mermi kalkandan sekip buyucuyu yok eder
  const s2 = createGame(52);
  s2.spawnTimerMs = 999999;
  const mage = makeMage(1, s2.player.x, 160);
  s2.enemies.push(mage);
  s2.projectiles.push({
    id: 200,
    sourceEnemyId: mage.id,
    x: s2.player.x,
    y: s2.player.y - 110,
    vx: 0,
    vy: PROJECTILE_SPEED_PX_S,
    speed: PROJECTILE_SPEED_PX_S,
    radius: PROJECTILE_RADIUS,
    reflected: false,
  });
  update(s2, 0, [{ type: 'spell', gesture: SPELL_TYPES.ICE }]);
  update(s2, 2500, []);
  assert.equal(s2.enemies.length, 0);
  assert.equal(s2.lives, PLAYER_MAX_LIVES);
  assert.equal(s2.score, MAGE_SCORE);

  // 3) Kalkan kapaliyken buyuk dt=2000 ms ile mermi oyuncudan gecmez, can goturur
  const s3 = createGame(53);
  s3.spawnTimerMs = 999999;
  s3.projectiles.push({
    id: 201,
    sourceEnemyId: 999,
    x: s3.player.x,
    y: s3.player.y - 120,
    vx: 0,
    vy: PROJECTILE_SPEED_PX_S,
    speed: PROJECTILE_SPEED_PX_S,
    radius: PROJECTILE_RADIUS,
    reflected: false,
  });
  update(s3, 2000, []);
  assert.equal(s3.lives, PLAYER_MAX_LIVES - 1);
  assert.equal(s3.projectiles.length, 0);
});

test('ICE kalkani orumcek/golemi durdurmaz; buyucu yerlesip mermi atar; gecersiz girdi bozmaz', () => {
  // ICE kalkani acikken golem yine de oyuncuya carpip can goturur
  const s1 = createGame(61);
  s1.spawnTimerMs = 999999;
  s1.enemies.push(makeGolem(1, s1.player.x, s1.player.y - 40));
  update(s1, 0, [{ type: 'spell', gesture: SPELL_TYPES.ICE }]);
  update(s1, 1000, []);
  assert.equal(s1.lives, PLAYER_MAX_LIVES - 1);

  // Buyucu stop noktasına gelip ilk atisini yapar
  const s2 = createGame(62);
  s2.spawnTimerMs = 999999;
  const mage = makeMage(1, 480, 100);
  mage.stopX = 480;
  mage.stopY = 130;
  mage.positioned = false;
  mage.fireCooldownMs = MAGE_FIRST_SHOT_DELAY_MS;
  s2.enemies.push(mage);
  update(s2, 1600, []);
  assert.equal(mage.positioned, true);
  assert.ok(s2.projectiles.length >= 1);

  // Negatif/NaN dt ve gecersiz buyu adi durumu bozmaz, bekleme baslatmaz
  const s3 = createGame(63);
  s3.spawnTimerMs = 999999;
  update(s3, -50, [{ type: 'spell', gesture: 'UNKNOWN' }]);
  update(s3, Number.NaN, [{ type: 'spell', gesture: '' }]);
  assert.equal(s3.elapsedMs, 0);
  assert.equal(s3.cooldownMs, 0);
});
