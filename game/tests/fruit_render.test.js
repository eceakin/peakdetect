// fruit_render.test.js - Peak Slice cizim saf yardimcilari ve sahne davranis testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BEST_SCORE_KEY,
  BLADE_MAX_WIDTH_PX,
  BLADE_MIN_WIDTH_PX,
  COMBO_POPUP_LIFE_MS,
  DROPLET_COUNT,
  DROPLET_LIFE_MS,
  EXPLOSION_LIFE_MS,
  HALF_LIFE_MS,
  MAX_DROPLETS,
  MAX_HALVES,
  MISS_MARK_LIFE_MS,
  SHAKE_DURATION_MS,
  STAIN_LIFE_MS,
  addWithLimit,
  bladeSegmentStyle,
  createFruitEffects,
  drawFruitBackground,
  ingestFruitEvents,
  lifeAlpha,
  loadBestScore,
  renderFruitScene,
  resetBgCache,
  saveBestScore,
  spawnDroplets,
  spawnFruitHalves,
  stepFruitEffects,
  stepHalf,
} from '../fruit_render.js';
import { BLADE_TRAIL_MS, ITEM_TYPES, createFruitGame } from '../fruit_logic.js';
import { createFruitScene, FRUIT_HINT } from '../fruit_scene.js';
import { createGameOverLayout } from '../menu_logic.js';
import { createSceneManager } from '../scene_manager.js';

function makeMockCtx() {
  const texts = [];
  let saveDepth = 0;
  const noop = () => {};
  return {
    texts,
    getSaveDepth: () => saveDepth,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: '',
    lineJoin: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    globalAlpha: 1,
    save() { saveDepth += 1; },
    restore() { saveDepth -= 1; },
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
    drawImage: noop,
    strokeText: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillText(text) {
      texts.push(String(text));
    },
  };
}

function withMockOffscreenDom(fn) {
  let createdCount = 0;
  const prevOffscreen = globalThis.OffscreenCanvas;
  const prevDoc = globalThis.document;
  globalThis.OffscreenCanvas = undefined;
  globalThis.document = {
    createElement: () => {
      createdCount += 1;
      return {
        width: 0,
        height: 0,
        getContext: () => makeMockCtx(),
      };
    },
  };
  try {
    return fn(() => createdCount);
  } finally {
    if (prevOffscreen === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = prevOffscreen;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    resetBgCache();
  }
}

test('yarimlar kesme acisina dik zit yonlerde ayrilir, ters doner ve yercekimiyle duser', () => {
  const halves = spawnFruitHalves({
    x: 400,
    y: 300,
    type: ITEM_TYPES.WATERMELON,
    angle: Math.PI / 4, // 45 derece kesim
    vx: 20,
    vy: -50,
  });

  assert.equal(halves.length, 2);
  const [left, right] = halves;

  // Kesme dogrusuna gore zit taraflar
  assert.equal(left.side, -1);
  assert.equal(right.side, 1);

  // Hiz farki (ayrilma vektoru) zit yonlu ve sifirdan buyuk
  const relVx = right.vx - left.vx;
  const relVy = right.vy - left.vy;
  assert.ok(Math.hypot(relVx, relVy) > 100, 'iki yarim belirgin hizla ayrilmali');

  // Ters yonlerde donme
  assert.ok(left.angularVelocity * right.angularVelocity < 0, 'yarimlar ters yonde donmeli');

  // Adim sonrasi aralarindaki mesafe artar ve yercekimiyle vy artar
  const dist0 = Math.hypot(right.x - left.x, right.y - left.y);
  const vy0 = left.vy;
  assert.equal(stepHalf(left, 200), true);
  assert.equal(stepHalf(right, 200), true);
  const dist1 = Math.hypot(right.x - left.x, right.y - left.y);
  assert.ok(dist1 > dist0, 'yarimlar zamanla birbirinden uzaklasmali');
  assert.ok(left.vy > vy0, 'yercekimi dikey hizi artirmali');
});

test('damlacik uretimi tohumludur: ayni tohum ayni damlaciklari, farkli tohum farkli uretir', () => {
  const a = spawnDroplets(300, 250, ITEM_TYPES.APPLE, 4242, DROPLET_COUNT);
  const b = spawnDroplets(300, 250, ITEM_TYPES.APPLE, 4242, DROPLET_COUNT);
  const c = spawnDroplets(300, 250, ITEM_TYPES.APPLE, 9999, DROPLET_COUNT);

  assert.equal(a.length, DROPLET_COUNT);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('damlacik ve yarim sayisi ust siniri asmaz', () => {
  const fx = createFruitEffects(7);
  const fakeState = {
    width: 960,
    height: 600,
    cutEvents: [],
    missEvents: [],
    comboEvents: [],
  };

  // Cok sayida meyve kesimi enjekte et
  for (let i = 0; i < 40; i += 1) {
    fakeState.cutEvents.push({
      x: 200 + i * 10,
      y: 250,
      type: ITEM_TYPES.ORANGE,
      angle: 0.2,
      vx: 0,
      vy: -100,
    });
  }

  ingestFruitEvents(fx, fakeState);
  assert.ok(fx.droplets.length <= MAX_DROPLETS, `damlacik ${fx.droplets.length} > ${MAX_DROPLETS}`);
  assert.equal(fx.droplets.length, MAX_DROPLETS);
  assert.ok(fx.halves.length <= MAX_HALVES, `yarim ${fx.halves.length} > ${MAX_HALVES}`);
  assert.equal(fx.halves.length, MAX_HALVES);

  // addWithLimit dogrudan kontrolu: en eskiler atilir
  const arr = [1, 2, 3];
  addWithLimit(arr, [4, 5], 3);
  assert.deepEqual(arr, [3, 4, 5]);
});

test('bicak izi kuyruktan uca kalinlasir (kuyruk incelir) ve yaslandikca solar', () => {
  const tail = bladeSegmentStyle(0, 6, 0, BLADE_TRAIL_MS);
  const mid = bladeSegmentStyle(3, 6, 0, BLADE_TRAIL_MS);
  const tip = bladeSegmentStyle(5, 6, 0, BLADE_TRAIL_MS);

  assert.equal(tail.width, BLADE_MIN_WIDTH_PX);
  assert.equal(tip.width, BLADE_MAX_WIDTH_PX);
  assert.ok(tail.width < mid.width && mid.width < tip.width, 'kuyruk uctan daha ince olmali');
  assert.ok(tail.alpha < mid.alpha && mid.alpha < tip.alpha, 'kuyruk uctan daha saydam olmali');

  const freshTip = bladeSegmentStyle(5, 6, 0, BLADE_TRAIL_MS);
  const oldTip = bladeSegmentStyle(5, 6, BLADE_TRAIL_MS * 0.7, BLADE_TRAIL_MS);
  const expiredTip = bladeSegmentStyle(5, 6, BLADE_TRAIL_MS + 10, BLADE_TRAIL_MS);

  assert.ok(oldTip.alpha < freshTip.alpha, 'yaslandikca saydamlik azalmali');
  assert.equal(expiredTip.alpha, 0, 'omru dolan iz gorunmez olmali');
});

test('omru biten tum parcaciklar ve efektler temizlenir', () => {
  assert.equal(lifeAlpha(0, 1000, 0.5), 1);
  assert.ok(lifeAlpha(750, 1000, 0.5) > 0 && lifeAlpha(750, 1000, 0.5) < 1);
  assert.equal(lifeAlpha(1000, 1000, 0.5), 0);
  assert.equal(lifeAlpha(1200, 1000, 0.5), 0);

  const fx = createFruitEffects(15);
  ingestFruitEvents(fx, {
    width: 960,
    height: 600,
    cutEvents: [
      { x: 300, y: 260, type: ITEM_TYPES.APPLE, angle: 0, vx: 0, vy: 0 },
      { x: 500, y: 260, type: ITEM_TYPES.BOMB, angle: 0, vx: 0, vy: 0 },
    ],
    missEvents: [{ x: 400, y: 600, type: ITEM_TYPES.LEMON }],
    comboEvents: [{ count: 3, bonus: 30, totalBonus: 30, x: 300, y: 240 }],
  });

  assert.equal(fx.halves.length, 2);
  assert.equal(fx.droplets.length, DROPLET_COUNT);
  assert.equal(fx.stains.length, 1);
  assert.equal(fx.explosions.length, 1);
  assert.equal(fx.missMarks.length, 1);
  assert.equal(fx.comboPopups.length, 1);
  assert.equal(fx.shakeMs, SHAKE_DURATION_MS);

  // En uzun omurden fazla sure ilerlet -> hepsi temizlenmeli
  const maxLife = Math.max(
    HALF_LIFE_MS,
    DROPLET_LIFE_MS * 1.3,
    STAIN_LIFE_MS,
    EXPLOSION_LIFE_MS,
    MISS_MARK_LIFE_MS,
    COMBO_POPUP_LIFE_MS,
    SHAKE_DURATION_MS,
  );
  stepFruitEffects(fx, maxLife + 50);

  assert.equal(fx.halves.length, 0);
  assert.equal(fx.droplets.length, 0);
  assert.equal(fx.stains.length, 0);
  assert.equal(fx.explosions.length, 0);
  assert.equal(fx.missMarks.length, 0);
  assert.equal(fx.comboPopups.length, 0);
  assert.equal(fx.shakeMs, 0);
});

test('localStorage okuma/yazma try/catch ile guvenlidir ve BEST_SCORE_KEY kullanir', () => {
  const map = new Map();
  const mockStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };

  assert.equal(loadBestScore(mockStorage), 0);
  assert.equal(saveBestScore(180, mockStorage), true);
  assert.equal(map.get(BEST_SCORE_KEY), '180');
  assert.equal(loadBestScore(mockStorage), 180);

  // Hata firlatan storage -> istisna atmaz
  const brokenStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); },
  };
  assert.equal(loadBestScore(brokenStorage), 0);
  assert.equal(saveBestScore(250, brokenStorage), false);
});

test('drawFruitBackground onbellegi ayni boyutta yeniden olusturmaz; renderFruitScene save/restore dengeli', () => {
  withMockOffscreenDom((getCreatedCount) => {
    const ctx = makeMockCtx();
    drawFruitBackground(ctx, 960, 600);
    drawFruitBackground(ctx, 960, 600);
    assert.equal(getCreatedCount(), 1, 'ayni boyutta offscreen onbellek tekrar olusmamali');

    drawFruitBackground(ctx, 800, 500);
    assert.equal(getCreatedCount(), 2, 'boyut degisince yeni onbellek olusmali');

    const state = createFruitGame(5);
    state.fruits.push(
      { id: 1, type: ITEM_TYPES.APPLE, x: 200, y: 200, vx: 0, vy: 0, radius: 28, score: 20, rotation: 0.3, angularVelocity: 1 },
      { id: 2, type: ITEM_TYPES.ORANGE, x: 300, y: 200, vx: 0, vy: 0, radius: 32, score: 15, rotation: 0.4, angularVelocity: 1 },
      { id: 3, type: ITEM_TYPES.WATERMELON, x: 400, y: 200, vx: 0, vy: 0, radius: 40, score: 10, rotation: 0.5, angularVelocity: 1 },
      { id: 4, type: ITEM_TYPES.LEMON, x: 500, y: 200, vx: 0, vy: 0, radius: 24, score: 30, rotation: 0.6, angularVelocity: 1 },
      { id: 5, type: ITEM_TYPES.BOMB, x: 600, y: 200, vx: 0, vy: 0, radius: 28, score: 0, rotation: 0.1, angularVelocity: 1 },
    );
    state.blade = [
      { x: 100, y: 200, tMs: 0, ageMs: 40 },
      { x: 220, y: 200, tMs: 20, ageMs: 20 },
      { x: 340, y: 200, tMs: 40, ageMs: 0 },
    ];
    const fx = createFruitEffects(5);
    ingestFruitEvents(fx, {
      width: 960,
      height: 600,
      cutEvents: [
        { x: 300, y: 250, type: ITEM_TYPES.WATERMELON, angle: 0.5, vx: 0, vy: 0 },
        { x: 420, y: 250, type: ITEM_TYPES.BOMB, angle: 0, vx: 0, vy: 0 },
      ],
      missEvents: [{ x: 350, y: 600, type: ITEM_TYPES.APPLE }],
      comboEvents: [{ count: 3, bonus: 30, totalBonus: 30, x: 300, y: 250 }],
    });

    const renderCtx = makeMockCtx();
    renderFruitScene(renderCtx, state, fx, { bestScore: 120, isNewBest: true });
    assert.equal(renderCtx.getSaveDepth(), 0, 'save/restore sayisi dengeli olmali');
    assert.ok(renderCtx.texts.includes('+3 KOMBO'));
    assert.ok(renderCtx.texts.includes('EN YÜKSEK: 120'));
  });
});

test('fruit_scene: oyun sirasinda spell/Enter yok sayilir; oyun bitince Enter tekrar, Esc menu', () => {
  withMockOffscreenDom(() => {
    const hints = [];
    const lastEvents = [];
    let recenterCount = 0;

    const mgr = createSceneManager({
      width: 960,
      height: 600,
      aimMapper: {
        recenter() {
          recenterCount += 1;
          return { x: 480, y: 300 };
        },
      },
      ui: {
        setHint: (t) => hints.push(t),
        setLastEvent: (t) => lastEvents.push(t),
      },
    });

    mgr.register({
      name: 'menu',
      enter() {},
      exit() {},
      onEvent() {},
      update() {},
      render() {},
    });
    mgr.register(createFruitScene());

    mgr.switchTo('fruit');
    mgr.update(16);
    assert.equal(mgr.getActiveName(), 'fruit');
    assert.equal(recenterCount, 1);
    assert.equal(hints[hints.length - 1], FRUIT_HINT);

    // Oyun sirasinda spell ve Enter yok sayilir
    lastEvents.length = 0;
    mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
    mgr.handleEvent({ type: 'restart' });
    mgr.update(16);
    assert.equal(lastEvents.length, 0, 'oyun sirasinda spell ve Enter islenmemeli');

    // Hic kesmeden zaman ilerlet -> 5 meyve kacinca oyun biter
    let isGameOver = false;
    for (let i = 0; i < 400; i += 1) {
      mgr.update(100);
      const ctx = makeMockCtx();
      mgr.render(ctx);
      if (ctx.texts.includes('OYUN BİTTİ')) {
        isGameOver = true;
        break;
      }
    }
    assert.equal(isGameOver, true, '5 can bitince OYUN BİTTİ gorunmeli');

    // Oyun bitince Enter -> yeniden baslar
    mgr.handleEvent({ type: 'restart' });
    mgr.update(16);
    const ctxAfterRestart = makeMockCtx();
    mgr.render(ctxAfterRestart);
    assert.equal(ctxAfterRestart.texts.includes('OYUN BİTTİ'), false, 'Enter oyunu yeniden baslatmali');

    // Esc -> menuye doner
    mgr.handleEvent({ type: 'menu' });
    mgr.update(16);
    assert.equal(mgr.getActiveName(), 'menu');
  });
});

test('fruit_scene: Space (recenter) sicramasi ve sonraki ilk aim meyve/bomba kesmez', () => {
  withMockOffscreenDom(() => {
    let recenterTarget = { x: 480, y: 300 };
    const mgr = createSceneManager({
      width: 960,
      height: 600,
      aimMapper: {
        recenter: () => ({ ...recenterTarget }),
      },
      ui: {
        setHint() {},
        setLastEvent() {},
      },
    });

    mgr.register(createFruitScene());
    mgr.switchTo('fruit');
    mgr.update(16);

    // Meyve dogana kadar ilerlet ve translate+rotate ile canli meyve konumunu bul
    let fruitPos = null;
    for (let step = 0; step < 60 && !fruitPos; step += 1) {
      mgr.update(20);
      const ctx = makeMockCtx();
      let lastTx = null;
      let lastTy = null;
      ctx.translate = (x, y) => { lastTx = x; lastTy = y; };
      ctx.rotate = () => {
        if (!fruitPos && lastTx !== null && lastTy !== null && lastTy > 40 && lastTy < 560) {
          fruitPos = { x: lastTx, y: lastTy };
        }
      };
      mgr.render(ctx);
    }
    assert.ok(fruitPos, 'ekranda en az bir meyve/bomba gorunmeli');

    // Once meyvenin soluna nisan al, sonra Space ile tam meyvenin ustunden sagina sicra (120 px < 300 px)
    const startX = Math.max(10, fruitPos.x - 60);
    const endX = Math.min(950, fruitPos.x + 60);
    recenterTarget = { x: endX, y: fruitPos.y };

    mgr.handleEvent({ type: 'aim', x: startX, y: fruitPos.y, tMs: 1000 });
    mgr.handleEvent({ type: 'recenter', tMs: 1010 });
    // Recenter sonrasi ilk aim de eski izle birlesip kesmemeli
    mgr.handleEvent({ type: 'aim', x: startX, y: fruitPos.y, tMs: 1020 });
    mgr.update(16);

    const ctxAfterRecenter = makeMockCtx();
    let rotatedCountAfterRecenter = 0;
    ctxAfterRecenter.rotate = () => { rotatedCountAfterRecenter += 1; };
    mgr.render(ctxAfterRecenter);

    assert.ok(ctxAfterRecenter.texts.includes('00000'), 'Space sicramasi puan kazandirmamali (meyve kesmemeli)');
    assert.ok(rotatedCountAfterRecenter >= 1, 'meyve Space sicramasindan sonra hala ekranda olmali');
  });
});

test('fruit_scene: oyun bitti dugmeleri kart hareketi, tiklama, ok+Enter ile calisir ve tekrar giris sifirlar', () => {
  withMockOffscreenDom(() => {
    const mgr = createSceneManager({
      width: 960,
      height: 600,
      aimMapper: {
        recenter: () => ({ x: 480, y: 300 }),
      },
      ui: {
        setHint() {},
        setLastEvent() {},
      },
    });

    mgr.register({
      name: 'menu',
      enter() {},
      exit() {},
      onEvent() {},
      update() {},
      render() {},
    });
    mgr.register(createFruitScene());

    function driveToGameOver() {
      for (let i = 0; i < 400; i += 1) {
        mgr.update(100);
        const ctx = makeMockCtx();
        mgr.render(ctx);
        if (ctx.texts.includes('OYUN BİTTİ')) return true;
      }
      return false;
    }

    const [restartBtn, menuBtn] = createGameOverLayout(960, 600);
    const restartCx = restartBtn.rect.x + restartBtn.rect.w / 2;
    const restartCy = restartBtn.rect.y + restartBtn.rect.h / 2;
    const menuCx = menuBtn.rect.x + menuBtn.rect.w / 2;
    const menuCy = menuBtn.rect.y + menuBtn.rect.h / 2;

    // 1. Oyun bitti -> dugme disinda kart hareketi hicbir sey yapmaz; Tekrar ustunde kart hareketi baslatir
    mgr.switchTo('fruit');
    mgr.update(16);
    assert.equal(driveToGameOver(), true);

    mgr.handleEvent({ type: 'aim', x: 10, y: 10 });
    mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'card' });
    mgr.update(16);
    let ctx = makeMockCtx();
    mgr.render(ctx);
    assert.equal(ctx.texts.includes('OYUN BİTTİ'), true, 'dugme disinda kart hareketi baslatmamali');

    mgr.handleEvent({ type: 'aim', x: restartCx, y: restartCy });
    mgr.handleEvent({ type: 'spell', gesture: 'ICE', via: 'card' });
    mgr.update(16);
    ctx = makeMockCtx();
    mgr.render(ctx);
    assert.equal(ctx.texts.includes('OYUN BİTTİ'), false, 'Tekrar ustunde kart hareketi yeniden baslatmali');

    // 2. Oyun bitti -> fare tiklamasi ile Menu dugmesi menuye dondurur
    assert.equal(driveToGameOver(), true);
    mgr.handleEvent({ type: 'click', x: menuCx, y: menuCy });
    mgr.update(16);
    assert.equal(mgr.getActiveName(), 'menu', 'Menu dugmesine tiklama menuye dondurmeli');

    // 3. Sahneye tekrar girince her sey sifirlanir; ok tusu + Enter ile Menu dugmesi calisir
    mgr.switchTo('fruit');
    mgr.update(16);
    ctx = makeMockCtx();
    mgr.render(ctx);
    assert.equal(ctx.texts.includes('OYUN BİTTİ'), false, 'tekrar giriste oyun bitti sifirlanmali');
    assert.ok(ctx.texts.includes('00000'), 'tekrar giriste skor sifir olmali');

    assert.equal(driveToGameOver(), true);
    mgr.handleEvent({ type: 'nav', dir: 1 });
    mgr.handleEvent({ type: 'restart' });
    mgr.update(16);
    assert.equal(mgr.getActiveName(), 'menu', 'sag ok + Enter Menu dugmesini secmeli');
  });
});
