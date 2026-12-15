// frenzy_render.test.js - Neon Frenzy efektler, localStorage ve Canvas cizim testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createFrenzyGame, updateFrenzy } from '../frenzy_logic.js';
import {
  BEST_SCORE_KEY,
  MAX_BUBBLES,
  createFrenzyEffects,
  ingestFrenzyEvents,
  loadBestScore,
  renderFrenzyScene,
  saveBestScore,
  spawnBurstBubbles,
  stepFrenzyEffects,
} from '../frenzy_render.js';
import { createChooser, createGameOverLayout } from '../menu_logic.js';

function makeTrackingCtx() {
  let depth = 0;
  const texts = [];
  const noop = () => {};
  return {
    texts,
    getDepth: () => depth,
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
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillText(t) {
      texts.push(String(t));
    },
  };
}

test('NFR-1: spawnBurstBubbles tohumludur ve ust sinirlar asilmaz', () => {
  const a = spawnBurstBubbles(200, 200, '#22e6ff', 19, 8);
  const b = spawnBurstBubbles(200, 200, '#22e6ff', 19, 8);
  assert.deepEqual(a, b);

  const fx = createFrenzyEffects(19);
  const state = createFrenzyGame(19);
  for (let i = 0; i < 30; i += 1) {
    state.eatEvents = [{ x: 300, y: 300, color: '#39ff88', points: 20, mult: 2 }];
    ingestFrenzyEvents(fx, state);
  }
  assert.ok(fx.bubbles.length <= MAX_BUBBLES);
});

test('NFR-2: omru dolan efektler stepFrenzyEffects ile temizlenir', () => {
  const fx = createFrenzyEffects(7);
  const state = createFrenzyGame(7);
  state.growthEvents = [{ tier: 2, name: 'RESİF', color: '#ff9f1c', x: 400, y: 300 }];
  ingestFrenzyEvents(fx, state);
  assert.ok(fx.bubbles.length > 0);
  assert.ok(fx.rings.length > 0);
  assert.ok(fx.popups.length > 0);

  stepFrenzyEffects(fx, 2500);
  assert.equal(fx.bubbles.length, 0);
  assert.equal(fx.rings.length, 0);
  assert.equal(fx.popups.length, 0);
});

test('NFR-3: localStorage okuma/yazma BEST_SCORE_KEY kullanir ve hatalarda guvenlidir', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
  assert.equal(loadBestScore(storage), 0);
  assert.equal(saveBestScore(920, storage), true);
  assert.equal(map.get(BEST_SCORE_KEY), '920');
  assert.equal(loadBestScore(storage), 920);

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

test('NFR-4: renderFrenzyScene save/restore dengelidir ve HUD + oyun bitti metinlerini cizer', () => {
  const state = createFrenzyGame(8);
  const fx = createFrenzyEffects(8);
  state.warnings.push({ id: 90, tier: 4, side: 'right', y: 240, remainingMs: 500, totalMs: 950 });
  state.mines.push({ id: 91, x: 300, y: 260, vx: 30, r: 17, phase: 0 });
  state.bonuses.push({ id: 92, kind: 'pearl', x: 520, y: 400, vy: -40, r: 12, phase: 0 });
  updateFrenzy(state, 32, [{ type: 'aim', x: 600, y: 250 }]);
  ingestFrenzyEvents(fx, state);
  stepFrenzyEffects(fx, 32);

  const ctx = makeTrackingCtx();
  renderFrenzyScene(ctx, state, fx, { bestScore: 450, isNewBest: false, aim: { x: 600, y: 250 } });
  assert.equal(ctx.getDepth(), 0, 'save/restore dengeli olmali');
  assert.ok(ctx.texts.some((t) => t.includes('BOY 1/5')));
  assert.ok(ctx.texts.includes('NEON FRENZY'));

  state.gameOver = true;
  const chooser = createChooser(createGameOverLayout(960, 600), { allowKeyShortcuts: false });
  const ctxOver = makeTrackingCtx();
  renderFrenzyScene(ctxOver, state, fx, { bestScore: 450, isNewBest: true, chooser, aim: { x: 400, y: 300 } });
  assert.equal(ctxOver.getDepth(), 0, 'oyun bitti ciziminde de save/restore dengeli olmali');
  assert.ok(ctxOver.texts.includes('OYUN BİTTİ'));
  assert.ok(ctxOver.texts.includes('Tekrar (Enter)'), 'Tekrar dugmesi etiketi gorunmeli');
  assert.ok(ctxOver.texts.includes('Menü (Esc)'), 'Menu dugmesi etiketi gorunmeli');
  assert.equal(ctxOver.texts.includes('undefined'), false, 'undefined yazilmamali');
});

test('NFR-5: tum balik/kopekbaligi turleri ve 3D donus orta acilari hatasiz ve save/restore dengeli cizilir', () => {
  const state = createFrenzyGame(14);
  const fx = createFrenzyEffects(14);
  const kinds = ['sardine', 'angelfish', 'reef_shark', 'tiger_shark', 'great_white', 'megalodon'];
  state.fishes = kinds.map((kind, idx) => ({
    id: 700 + idx,
    tier: idx,
    kind,
    name: kind,
    x: 150 + idx * 120,
    y: 260,
    vx: 60,
    vy: -20,
    baseSpeed: 80,
    r: 12 + idx * 8,
    score: 20,
    growth: 20,
    color: '#64748b',
    facing: idx % 2 === 0 ? 1 : -1,
    turnScale: idx % 2 === 0 ? 0.12 : -0.85,
    pitchAngle: 0.18,
    swimPhase: 1.2,
    behavior: idx >= 2 ? 'chase' : 'cruise',
  }));

  for (let tier = 1; tier <= 5; tier += 1) {
    state.player.tier = tier;
    state.player.turnScale = tier % 2 === 0 ? 0.08 : -0.95;
    state.player.pitchAngle = -0.15;
    state.player.chompMs = tier === 3 ? 100 : 0;
    const ctx = makeTrackingCtx();
    renderFrenzyScene(ctx, state, fx, { bestScore: 100, aim: { x: 400, y: 300 } });
    assert.equal(ctx.getDepth(), 0, `tier ${tier} save/restore dengeli olmali`);
  }
});
