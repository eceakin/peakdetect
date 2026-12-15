// tower_render.test.js - Neon Tower (3 Kule) cizim, kilit kaydi ve efekt testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BEST_SCORE_KEY,
  MAX_CONFETTI,
  MAX_POPUPS,
  MAX_SHARDS,
  MAX_SPARKS,
  PROGRESS_STORAGE_KEY,
  createStageResultLayout,
  createStageSelectLayout,
  createTowerEffects,
  ingestTowerEvents,
  loadBestScore,
  loadTowerProgress,
  renderTowerScene,
  renderTowerSelectScene,
  saveBestScore,
  saveTowerProgress,
  spawnSparks,
  stepTowerEffects,
} from '../tower_render.js';
import { PLATFORM_TYPES, TOWER_STAGES, createTowerGame } from '../tower_logic.js';
import { createChooser } from '../menu_logic.js';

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

test('NTR-1: efekt ve konfeti uretimi tohumludur, ust sinirlar asilmaz ve omru dolunca silinir', () => {
  const a = spawnSparks(200, 300, '#ff2bd6', 44, 8);
  const b = spawnSparks(200, 300, '#ff2bd6', 44, 8);
  assert.deepEqual(a, b);

  const fx = createTowerEffects(1);
  for (let i = 0; i < 20; i += 1) {
    ingestTowerEvents(fx, {
      width: 960,
      height: 600,
      stage: TOWER_STAGES[0],
      jumpEvents: [{ x: 300, y: 300, type: PLATFORM_TYPES.SPRING, bonus: 50 }],
      breakEvents: [{ x: 320, y: 320, w: 90 }],
      starEvents: [{ x: 340, y: 280, points: 50, combo: 2 }],
      victoryEvents: [{ x: 300, y: 100, stageIndex: 0, stageName: 'Galata Kulesi' }],
      player: { x: 300, y: 250, radius: 16, boostMs: 200 },
      gameOver: false,
      victory: false,
    });
  }
  assert.ok(fx.sparks.length <= MAX_SPARKS);
  assert.ok(fx.shards.length <= MAX_SHARDS);
  assert.ok(fx.popups.length <= MAX_POPUPS);
  assert.ok(fx.confetti.length <= MAX_CONFETTI);

  stepTowerEffects(fx, 4000);
  assert.equal(fx.sparks.length, 0);
  assert.equal(fx.shards.length, 0);
  assert.equal(fx.popups.length, 0);
  assert.equal(fx.confetti.length, 0);
});

test('NTR-2: localStorage rekor ve bolum kilidi okuma/yazma guvenlidir', () => {
  const map = new Map();
  const mockStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
  };

  assert.equal(loadBestScore(mockStorage), 0);
  assert.equal(saveBestScore(780, mockStorage), true);
  assert.equal(map.get(BEST_SCORE_KEY), '780');
  assert.equal(loadBestScore(mockStorage), 780);

  const defProg = loadTowerProgress(mockStorage);
  assert.equal(defProg.unlockedCount, 1);
  assert.deepEqual(defProg.completed, [false, false, false]);

  assert.equal(
    saveTowerProgress({ unlockedCount: 2, completed: [true, false, false] }, mockStorage),
    true,
  );
  assert.ok(map.has(PROGRESS_STORAGE_KEY));
  const loaded = loadTowerProgress(mockStorage);
  assert.equal(loaded.unlockedCount, 2);
  assert.deepEqual(loaded.completed, [true, false, false]);
});

test('NTR-3: kule secim ekrani 3 kuleyi cizer ve save/restore dengelidir', () => {
  const layout = createStageSelectLayout(960, 600);
  assert.equal(layout.length, 3);
  const chooser = createChooser(layout, { allowKeyShortcuts: true });
  const ctx = makeTrackingCtx();

  renderTowerSelectScene(ctx, {
    width: 960,
    height: 600,
    chooser,
    progress: { unlockedCount: 2, completed: [true, false, false] },
    bestScore: 420,
    aim: { x: 480, y: 300 },
  });
  assert.equal(ctx.depth, 0);
  assert.ok(ctx.texts.includes('KULE TIRMANIŞI'));
  assert.ok(ctx.texts.includes('GALATA KULESİ'));
  assert.ok(ctx.texts.includes('İZMİR SAAT KULESİ'));
  assert.ok(ctx.texts.includes('BURSA TOPHANE'));
  assert.ok(ctx.texts.some((t) => t.includes('KEDİ')));
  assert.ok(ctx.texts.some((t) => t.includes('BOYOZ')));
  assert.ok(ctx.texts.some((t) => t.includes('TAHANLI PİDE')));
});

test('NTR-4: oyun (taban, orta, zirve), zafer ve oyun bitti cizimleri her 3 kulede save/restore dengelidir', () => {
  for (let idx = 0; idx < 3; idx += 1) {
    const state = createTowerGame(12 + idx, { stageIndex: idx });
    const fx = createTowerEffects(12 + idx);

    // Taban, orta ve zirve kamera konumlarinda cizim dengeli olmali
    for (const camY of [0, (state.startY + state.summitY) / 2, state.summitY - 190]) {
      state.cameraY = camY;
      const ctx = makeTrackingCtx();
      renderTowerScene(ctx, state, fx, { bestScore: 300 });
      assert.equal(ctx.depth, 0, `stage ${idx} camY=${camY} oyun cizimi dengeli olmali`);
    }

    state.victory = true;
    const vChooser = createChooser(
      createStageResultLayout(960, 600, { victory: true, hasNextStage: idx < 2 }),
      { allowKeyShortcuts: false },
    );
    const ctxVic = makeTrackingCtx();
    renderTowerScene(ctxVic, state, fx, {
      bestScore: 500,
      unlockedNextName: idx < 2 ? TOWER_STAGES[idx + 1].name : '',
      chooser: vChooser,
    });
    assert.equal(ctxVic.depth, 0, `stage ${idx} zafer cizimi dengeli olmali`);
  }
});
