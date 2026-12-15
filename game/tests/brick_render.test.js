// brick_render.test.js - Neon Brick gorsel efektler, localStorage ve Canvas cizim testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createBrickGame, updateBrick } from '../brick_logic.js';
import {
  BEST_SCORE_KEY,
  MAX_SPARKS,
  createBrickEffects,
  ingestBrickEvents,
  loadBestScore,
  renderBrickScene,
  saveBestScore,
  spawnSparks,
  stepBrickEffects,
} from '../brick_render.js';
import { createChooser, createGameOverLayout } from '../menu_logic.js';

function makeTrackingCtx() {
  let depth = 0;
  let maxDepth = 0;
  const texts = [];
  const noop = () => {};
  return {
    texts,
    getDepth: () => depth,
    getMaxDepth: () => maxDepth,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    save() {
      depth += 1;
      if (depth > maxDepth) maxDepth = depth;
    },
    restore() {
      depth -= 1;
    },
    translate: noop,
    rotate: noop,
    scale: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillText(t) {
      texts.push(String(t));
    },
  };
}

test('NBR-1: spawnSparks tohumludur ve ust sinirlar asilmaz', () => {
  const a = spawnSparks(100, 120, '#ffd23f', 77, 10);
  const b = spawnSparks(100, 120, '#ffd23f', 77, 10);
  assert.deepEqual(a, b);

  const fx = createBrickEffects(11);
  const state = createBrickGame(11);
  for (let i = 0; i < 30; i += 1) {
    state.hitEvents = [{ x: 200, y: 200, color: '#22e6ff', destroyed: true, points: 20, mult: 1 }];
    ingestBrickEvents(fx, state);
  }
  assert.ok(fx.sparks.length <= MAX_SPARKS);
});

test('NBR-2: omru dolan efektler stepBrickEffects ile temizlenir', () => {
  const fx = createBrickEffects(3);
  const state = createBrickGame(3);
  state.hitEvents = [{ x: 300, y: 200, color: '#ff2bd6', destroyed: true, points: 30, mult: 2 }];
  ingestBrickEvents(fx, state);
  assert.ok(fx.sparks.length > 0);
  assert.ok(fx.rings.length > 0);
  assert.ok(fx.popups.length > 0);

  stepBrickEffects(fx, 2000);
  assert.equal(fx.sparks.length, 0);
  assert.equal(fx.rings.length, 0);
  assert.equal(fx.popups.length, 0);
});

test('NBR-3: localStorage okuma/yazma BEST_SCORE_KEY kullanir ve hatalarda guvenlidir', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
  assert.equal(loadBestScore(storage), 0);
  assert.equal(saveBestScore(640, storage), true);
  assert.equal(map.get(BEST_SCORE_KEY), '640');
  assert.equal(loadBestScore(storage), 640);

  const broken = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('quota');
    },
  };
  assert.equal(loadBestScore(broken), 0);
  assert.equal(saveBestScore(100, broken), false);
});

test('NBR-4: renderBrickScene save/restore dengelidir ve HUD + oyun bitti metinlerini cizer', () => {
  const state = createBrickGame(5);
  const fx = createBrickEffects(5);
  updateBrick(state, 16, [{ type: 'launch' }]);
  ingestBrickEvents(fx, state);

  const ctx = makeTrackingCtx();
  renderBrickScene(ctx, state, fx, { bestScore: 300, isNewBest: false });
  assert.equal(ctx.getDepth(), 0, 'save/restore dengeli olmali');
  assert.ok(ctx.texts.includes('TUĞLA FIRTINASI'));
  assert.ok(ctx.texts.includes('SEVİYE 1'));

  state.gameOver = true;
  const chooser = createChooser(createGameOverLayout(960, 600), { allowKeyShortcuts: false });
  const ctxOver = makeTrackingCtx();
  renderBrickScene(ctxOver, state, fx, { bestScore: 300, isNewBest: true, chooser, aim: { x: 400, y: 300 } });
  assert.equal(ctxOver.getDepth(), 0, 'oyun bitti ciziminde de save/restore dengeli olmali');
  assert.ok(ctxOver.texts.includes('OYUN BİTTİ'));
  assert.ok(ctxOver.texts.includes('Tekrar (Enter)'), 'Tekrar dugmesi etiketi gorunmeli');
  assert.ok(ctxOver.texts.includes('Menü (Esc)'), 'Menu dugmesi etiketi gorunmeli');
  assert.equal(ctxOver.texts.includes('undefined'), false, 'undefined yazilmamali');
});
