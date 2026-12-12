// serpent_render.test.js - Neon Serpent cizim, efekt ve localStorage testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BEST_SCORE_KEY,
  MAX_POPUPS,
  MAX_RINGS,
  MAX_SPARKS,
  POPUP_LIFE_MS,
  RING_LIFE_MS,
  SHAKE_DURATION_MS,
  SPARK_LIFE_MS,
  WALL_FLASH_DURATION_MS,
  createSerpentEffects,
  ingestSerpentEvents,
  loadBestScore,
  renderSerpentScene,
  saveBestScore,
  spawnSparks,
  stepSerpentEffects,
} from '../serpent_render.js';
import { createSerpentGame, ORB_TYPES } from '../serpent_logic.js';
import { createChooser, createGameOverLayout } from '../menu_logic.js';

function makeTrackingCtx() {
  let depth = 0;
  const texts = [];
  const noop = () => {};
  return {
    get depth() {
      return depth;
    },
    texts,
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
    ellipse: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    setLineDash: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillText(t) {
      texts.push(String(t));
    },
    strokeText: noop,
  };
}

test('NSR-1: spawnSparks tohumludur ve ust sinirlar asilmaz', () => {
  const a = spawnSparks(100, 200, '#22e6ff', 77, 10);
  const b = spawnSparks(100, 200, '#22e6ff', 77, 10);
  const c = spawnSparks(100, 200, '#22e6ff', 88, 10);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);

  const fx = createSerpentEffects(1);
  for (let i = 0; i < 30; i += 1) {
    ingestSerpentEvents(fx, {
      eatEvents: [{ x: 100, y: 100, type: ORB_TYPES.SUPER, points: 35, combo: 2 }],
      damageEvents: [{ x: 120, y: 120, reason: 'wall', livesLeft: 2 }],
    });
  }
  assert.ok(fx.sparks.length <= MAX_SPARKS);
  assert.ok(fx.rings.length <= MAX_RINGS);
  assert.ok(fx.popups.length <= MAX_POPUPS);
  assert.equal(fx.shakeMs, SHAKE_DURATION_MS);
  assert.equal(fx.wallFlashMs, WALL_FLASH_DURATION_MS);
});

test('NSR-2: omru dolan efektler stepSerpentEffects ile temizlenir', () => {
  const fx = createSerpentEffects(5);
  ingestSerpentEvents(fx, {
    eatEvents: [{ x: 200, y: 200, type: ORB_TYPES.NORMAL, points: 10, combo: 1 }],
    damageEvents: [{ x: 210, y: 210, reason: 'hazard', livesLeft: 2 }],
  });
  assert.ok(fx.sparks.length > 0);
  assert.ok(fx.rings.length > 0);
  assert.ok(fx.popups.length > 0);

  const maxLife = Math.max(SPARK_LIFE_MS * 1.5, RING_LIFE_MS, POPUP_LIFE_MS, SHAKE_DURATION_MS) + 100;
  stepSerpentEffects(fx, maxLife);
  assert.equal(fx.sparks.length, 0);
  assert.equal(fx.rings.length, 0);
  assert.equal(fx.popups.length, 0);
  assert.equal(fx.shakeMs, 0);
  assert.equal(fx.wallFlashMs, 0);
});

test('NSR-3: localStorage okuma/yazma BEST_SCORE_KEY kullanir ve hatalarda guvenlidir', () => {
  const map = new Map();
  const mockStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
  };

  assert.equal(loadBestScore(mockStorage), 0);
  assert.equal(saveBestScore(420, mockStorage), true);
  assert.equal(map.get(BEST_SCORE_KEY), '420');
  assert.equal(loadBestScore(mockStorage), 420);

  const brokenStorage = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('quota');
    },
  };
  assert.equal(loadBestScore(brokenStorage), 0);
  assert.equal(saveBestScore(100, brokenStorage), false);
});

test('NSR-4: renderSerpentScene save/restore dengelidir ve HUD + oyun bitti metinlerini cizer', () => {
  const state = createSerpentGame(9);
  const fx = createSerpentEffects(9);
  const ctx = makeTrackingCtx();

  renderSerpentScene(ctx, state, fx, { bestScore: 150 });
  assert.equal(ctx.depth, 0, 'save/restore dengeli olmali');
  assert.ok(ctx.texts.includes('NEON SERPENT'));

  state.gameOver = true;
  const chooser = createChooser(createGameOverLayout(state.width, state.height), {
    allowKeyShortcuts: false,
  });
  const ctxOver = makeTrackingCtx();
  renderSerpentScene(ctxOver, state, fx, { bestScore: 150, isNewBest: true, chooser });
  assert.equal(ctxOver.depth, 0, 'gameOver ciziminde save/restore dengeli olmali');
  assert.ok(ctxOver.texts.includes('OYUN BİTTİ'));
  assert.ok(ctxOver.texts.includes('Yeni rekor!'));
});
