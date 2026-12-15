// brick_logic.test.js - Neon Brick saf oyun mantigi birim testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BRICK_INITIAL_LIVES,
  BRICK_MAX_LIVES,
  BRICK_TYPES,
  LAUNCH_AUTO_MS,
  PADDLE_BASE_WIDTH_PX,
  PADDLE_WIDE_WIDTH_PX,
  POWERUP_TYPES,
  buildLevelBricks,
  createBrickGame,
  getArenaBounds,
  getLevelBallSpeed,
  updateBrick,
} from '../brick_logic.js';

test('NB-1: ayni tohum ayni baslangic ve firlatma dizisini uretir', () => {
  const a = createBrickGame(42);
  const b = createBrickGame(42);
  assert.equal(a.bricks.length, b.bricks.length);
  assert.ok(a.bricks.length > 20);
  assert.equal(a.balls.length, 1);
  assert.equal(a.balls[0].stuck, true);

  updateBrick(a, 16, [{ type: 'launch' }]);
  updateBrick(b, 16, [{ type: 'launch' }]);
  assert.equal(a.balls[0].stuck, false);
  assert.equal(a.balls[0].vx, b.balls[0].vx);
  assert.equal(a.balls[0].vy, b.balls[0].vy);
});

test('NB-2: raket imleci arena sinirlari icinde takip eder ve bekleyen top sure dolunca otomatik firlar', () => {
  const state = createBrickGame(7);
  const bounds = getArenaBounds(state.width, state.height);

  for (let i = 0; i < 20; i += 1) {
    updateBrick(state, 20, [{ type: 'aim', x: 950, y: 300 }]);
  }
  assert.ok(state.paddle.x > state.width * 0.75, 'raket saga kaymali');
  assert.ok(state.paddle.x + state.paddle.w / 2 <= bounds.maxX + 0.1, 'raket duvardan tasmamali');

  // Otomatik firlatma suresi dolunca top serbest kalir
  updateBrick(state, LAUNCH_AUTO_MS, []);
  assert.equal(state.balls[0].stuck, false);
  assert.ok(state.balls[0].vy < 0, 'top yukari firlamali');
});

test('NB-3: top tuglaya carparak kirar, zirhli tugla 2 vurusta kirilir, kombo puani artar', () => {
  const state = createBrickGame(10);
  state.balls[0].stuck = false;
  const normalBrick = state.bricks.filter((br) => br.type === BRICK_TYPES.NORMAL).at(-1);
  assert.ok(normalBrick);

  // Topu dogrudan en alt satirdaki normal tuglanin altindan yukari gonder
  state.balls[0].x = normalBrick.x + normalBrick.w / 2;
  state.balls[0].y = normalBrick.y + normalBrick.h + state.balls[0].r + 2;
  state.balls[0].vx = 0;
  state.balls[0].vy = -400;

  const beforeCount = state.bricks.length;
  updateBrick(state, 30, []);
  assert.equal(state.bricks.length, beforeCount - 1, 'normal tugla tek vurusta kirilmali');
  assert.equal(state.bricksBroken, 1);
  assert.ok(state.score > 0);
  assert.equal(state.hitEvents.length, 1);
  assert.equal(state.hitEvents[0].destroyed, true);

  // Zirhli tugla ilk vurusta hasar alir ama kirilmaz (altinda baska tugla olmadan test et)
  const armored = state.bricks.find((br) => br.type === BRICK_TYPES.ARMORED);
  assert.ok(armored);
  assert.equal(armored.hp, 2);
  state.bricks = [armored];
  state.balls[0].x = armored.x + armored.w / 2;
  state.balls[0].y = armored.y + armored.h + state.balls[0].r + 2;
  state.balls[0].vx = 0;
  state.balls[0].vy = -400;

  updateBrick(state, 30, []);
  assert.equal(armored.hp, 1, 'zirhli tugla ilk vurusta 1 HP kalmali');
  assert.equal(state.hitEvents[0].destroyed, false);
});

test('NB-4: raket carpismasi topu yukari yansitir ve komboyu sifirlar', () => {
  const state = createBrickGame(5);
  state.combo = 5;
  const ball = state.balls[0];
  ball.stuck = false;
  ball.x = state.paddle.x + state.paddle.w * 0.35;
  ball.y = state.paddle.y - state.paddle.h / 2 - ball.r - 1;
  ball.vx = 0;
  ball.vy = 380;

  updateBrick(state, 20, []);
  assert.ok(ball.vy < 0, 'top raketten yukari sekmeli');
  assert.ok(ball.vx > 0, 'sag tarafa carpan top saga yonelmeli');
  assert.equal(state.combo, 0, 'raket temasi komboyu sifirlamali');
  assert.ok(state.bounceEvents.some((e) => e.type === 'paddle'));
});

test('NB-5: power-up kapsulleri WIDE, MULTI, FIRE ve LIFE dogru calisir', () => {
  const state = createBrickGame(15);
  state.balls[0].stuck = false;
  state.balls[0].vx = 180;
  state.balls[0].vy = -340;

  // WIDE kapsulu yakala
  state.powerups.push({
    id: 1,
    x: state.paddle.x,
    y: state.paddle.y - 4,
    r: 14,
    vy: 150,
    kind: POWERUP_TYPES.WIDE,
  });
  updateBrick(state, 16, []);
  assert.ok(state.wideTimerMs > 0);
  assert.equal(state.paddle.w, PADDLE_WIDE_WIDTH_PX);

  // MULTI kapsulu -> 3 top
  state.powerups.push({
    id: 2,
    x: state.paddle.x,
    y: state.paddle.y - 4,
    r: 14,
    vy: 150,
    kind: POWERUP_TYPES.MULTI,
  });
  updateBrick(state, 16, []);
  assert.equal(state.balls.length, 3, 'MULTI 2 yeni top eklemeli');

  // FIRE kapsulu -> delici ates topu
  state.powerups.push({
    id: 3,
    x: state.paddle.x,
    y: state.paddle.y - 4,
    r: 14,
    vy: 150,
    kind: POWERUP_TYPES.FIRE,
  });
  updateBrick(state, 16, []);
  assert.ok(state.fireTimerMs > 0);

  // LIFE kapsulu -> +1 can (sinir BRICK_MAX_LIVES)
  const livesBefore = state.lives;
  state.powerups.push({
    id: 4,
    x: state.paddle.x,
    y: state.paddle.y - 4,
    r: 14,
    vy: 150,
    kind: POWERUP_TYPES.LIFE,
  });
  updateBrick(state, 16, []);
  assert.equal(state.lives, Math.min(BRICK_MAX_LIVES, livesBefore + 1));
});

test('NB-6: ates topu (FIRE) zirhli tuglayi tek vurusta deler ve yon degistirmez', () => {
  const state = createBrickGame(20);
  state.fireTimerMs = 5000;
  const armored = state.bricks.find((br) => br.type === BRICK_TYPES.ARMORED);
  assert.ok(armored);
  const ball = state.balls[0];
  ball.stuck = false;
  ball.x = armored.x + armored.w / 2;
  ball.y = armored.y + armored.h + ball.r + 2;
  ball.vx = 0;
  ball.vy = -400;

  updateBrick(state, 20, []);
  assert.ok(!state.bricks.includes(armored), 'FIRE zirhli tuglayi tek vurusta yok etmeli');
  assert.ok(ball.vy < 0, 'FIRE topu sekmeden devam etmeli');
});

test('NB-7: tum tuglalar kirilinca sonraki seviyeye gecilir ve bonus eklenir', () => {
  const state = createBrickGame(30);
  const lastBrick = state.bricks[0];
  lastBrick.hp = 1;
  state.bricks = [lastBrick];

  const ball = state.balls[0];
  ball.stuck = false;
  ball.x = lastBrick.x + lastBrick.w / 2;
  ball.y = lastBrick.y + lastBrick.h + ball.r + 2;
  ball.vx = 0;
  ball.vy = -400;

  updateBrick(state, 30, []);
  assert.equal(state.level, 2, '2. seviyeye gecilmeli');
  assert.equal(state.levelEvents.length, 1);
  assert.ok(state.bricks.length > 10, 'yeni seviye tuglalari olusmali');
  assert.equal(state.balls.length, 1);
  assert.equal(state.balls[0].stuck, true);
  assert.ok(getLevelBallSpeed(2) > getLevelBallSpeed(1));
  assert.ok(buildLevelBricks(3).length > 10);
});

test('NB-8: tum toplar asagi dusunce can gider, 0 canda gameOver olur ve restart sifirlar', () => {
  const state = createBrickGame(99);
  assert.equal(state.lives, BRICK_INITIAL_LIVES);

  for (let i = 0; i < BRICK_INITIAL_LIVES; i += 1) {
    state.balls[0].stuck = false;
    state.balls[0].y = state.height + 50;
    state.balls[0].vy = 200;
    updateBrick(state, 20, []);
  }

  assert.equal(state.lives, 0);
  assert.equal(state.gameOver, true);
  assert.equal(state.paddle.w, PADDLE_BASE_WIDTH_PX);

  updateBrick(state, 16, [{ type: 'restart', seed: 101 }]);
  assert.equal(state.gameOver, false);
  assert.equal(state.lives, BRICK_INITIAL_LIVES);
  assert.equal(state.score, 0);
  assert.equal(state.level, 1);
});
