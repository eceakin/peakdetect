// scene_transitions.test.js - Gercek sahnelerle (menu, shooter, fruit) gecis,
// olay sizintisi, recenter ve yeniden giris temizligi entegrasyon testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createSceneManager } from '../scene_manager.js';
import { createMenuScene } from '../menu_scene.js';
import { createShooterScene } from '../shooter_scene.js';
import { createFruitScene } from '../fruit_scene.js';
import { createSerpentScene } from '../serpent_scene.js';
import { createTowerScene } from '../tower_scene.js';
import { createBrickScene } from '../brick_scene.js';
import { createFrenzyScene } from '../frenzy_scene.js';
import { createMenuLayout } from '../menu_logic.js';
import { getLandedWebs, resetEffects, resetWallCache } from '../effects.js';

const W = 960;
const H = 600;

function makeMockCtx() {
  const texts = [];
  const noop = () => {};
  return {
    texts,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    globalAlpha: 1,
    save: noop,
    restore: noop,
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
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillText(text) {
      texts.push(String(text));
    },
  };
}

function renderWithMockDom(mgr) {
  const ctx = makeMockCtx();
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => makeMockCtx(),
    }),
  };
  try {
    mgr.render(ctx);
  } finally {
    if (prevDoc === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = prevDoc;
    }
    resetWallCache();
  }
  return ctx;
}

function setupScenes() {
  const lastEvents = [];
  const hints = [];
  const aimModes = [];
  let recenterCount = 0;

  const aimMapper = {
    recenter() {
      recenterCount += 1;
      return { x: W / 2, y: H / 2 };
    },
  };

  const mgr = createSceneManager({
    aimMapper,
    width: W,
    height: H,
    setAimMode: (mode) => aimModes.push(mode),
    ui: {
      setLastEvent: (text) => lastEvents.push(text),
      setHint: (text) => hints.push(text),
    },
  });

  mgr.register(createMenuScene());
  mgr.register(createShooterScene());
  mgr.register(createFruitScene());
  mgr.register(createSerpentScene());
  mgr.register(createTowerScene());
  mgr.register(createBrickScene());
  mgr.register(createFrenzyScene());
  mgr.switchTo('menu');
  mgr.update(16);

  return {
    mgr,
    lastEvents,
    hints,
    aimModes,
    getRecenterCount: () => recenterCount,
  };
}

test('menude 1 tusuna basinca Web Shooter acilir, recenter cagrilir ve WEB buyusu sizmaz', () => {
  const { mgr, lastEvents, getRecenterCount } = setupScenes();
  assert.equal(mgr.getActiveName(), 'menu');
  assert.equal(getRecenterCount(), 0);

  lastEvents.length = 0;
  mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
  // Gecis sonraki update basinda uygulanir
  assert.equal(mgr.getActiveName(), 'menu');

  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'shooter');
  assert.equal(getRecenterCount(), 1, 'oyuna giriste aimMapper.recenter() cagrilmali');
  assert.equal(
    lastEvents.some((msg) => msg.startsWith('SPELL')),
    false,
    'menudeki 1 tusu Web Shooter sahnesine SPELL olarak sizmamali',
  );

  const ctx = renderWithMockDom(mgr);
  assert.ok(ctx.texts.includes('BÜYÜ HAZIR'), 'ilk karede bekleme (cooldown) baslamamis olmali');
});

test('menude kart hareketi ile Web Shooter acilinca buyu olayi oyuna sizmaz', () => {
  const { mgr, lastEvents, getRecenterCount } = setupScenes();
  const shooterCard = createMenuLayout(W, H)[0].rect;
  const cx = shooterCard.x + shooterCard.w / 2;
  const cy = shooterCard.y + shooterCard.h / 2;

  mgr.handleEvent({ type: 'aim', x: cx, y: cy });
  lastEvents.length = 0;
  mgr.handleEvent({ type: 'spell', gesture: 'FIRE', via: 'card', x: cx, y: cy });
  mgr.update(16);

  assert.equal(mgr.getActiveName(), 'shooter');
  assert.equal(getRecenterCount(), 1);
  assert.equal(
    lastEvents.some((msg) => msg.startsWith('SPELL')),
    false,
    'kart hareketi Web Shooter sahnesine sizmamali',
  );

  const ctx = renderWithMockDom(mgr);
  assert.ok(ctx.texts.includes('BÜYÜ HAZIR'));
});

test('Esc hem Web Shooter hem Peak Slice sahnesinden menuye dondurur; fruit girisinde recenter cagrilir', () => {
  const { mgr, getRecenterCount } = setupScenes();

  // 2 -> Peak Slice
  mgr.handleEvent({ type: 'spell', gesture: 'ICE', via: 'key' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'fruit');
  assert.equal(getRecenterCount(), 1);

  // Esc -> menu
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');

  // 1 -> Web Shooter
  mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'shooter');
  assert.equal(getRecenterCount(), 2);

  // Esc -> menu
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
});

test('Web Shooter sahnesine tekrar girince eski cooldown, bekleyen olay ve efektler sifirlanir', () => {
  resetEffects();
  const { mgr } = setupScenes();

  // Web Shooter'a gir ve bir buyu at (cooldown baslasin)
  mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
  mgr.update(16);
  mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
  mgr.update(16);

  const ctxBusy = renderWithMockDom(mgr);
  assert.ok(
    ctxBusy.texts.some((t) => t.startsWith('BEKLEME')),
    'buyu sonrasi bekleme baslamis olmali',
  );

  // WEB agi inene kadar ilerletip cizerek efekt biriktir, ardindan bekleyen buyu + Esc ile cik
  mgr.update(300);
  renderWithMockDom(mgr);
  assert.ok(getLandedWebs().length >= 1, 'inen WEB agi efekt listesine eklenmis olmali');
  mgr.handleEvent({ type: 'spell', gesture: 'FIRE', via: 'key' });
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
  assert.equal(getLandedWebs().length, 0, 'exit() efektleri temizlemeli');

  // Tekrar Web Shooter'a gir -> yeni oyun, bekleme yok, efekt yok
  mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'shooter');
  assert.equal(getLandedWebs().length, 0);

  const ctxFresh = renderWithMockDom(mgr);
  assert.ok(ctxFresh.texts.includes('BÜYÜ HAZIR'), 'tekrar giriste yeni oyun temiz baslamali');
});

test('Web Shooter oyun bitti ekraninda via:key yok sayilir, Enter yeniden baslatir, Esc menuye doner', () => {
  const { mgr } = setupScenes();

  mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'shooter');

  // Hic buyu atmadan zaman ilerlet -> dusmanlar ulasip 3 cani bitirir (gameOver = true)
  let isGameOver = false;
  for (let i = 0; i < 600; i += 1) {
    mgr.update(100);
    const ctx = renderWithMockDom(mgr);
    if (ctx.texts.includes('OYUN BİTTİ')) {
      isGameOver = true;
      break;
    }
  }
  assert.equal(isGameOver, true, 'oyun bitmeli');

  // Klavye 1/2/3 (via:key) oyun bitti ekraninda yok sayilir
  for (const gesture of ['WEB', 'ICE', 'FIRE']) {
    mgr.handleEvent({ type: 'spell', gesture, via: 'key' });
    mgr.update(16);
    assert.equal(mgr.getActiveName(), 'shooter');
    const ctx = renderWithMockDom(mgr);
    assert.ok(ctx.texts.includes('OYUN BİTTİ'), `via:key ${gesture} oyunu yeniden baslatmamali`);
  }

  // Enter -> yeniden baslar
  mgr.handleEvent({ type: 'restart' });
  mgr.update(16);
  const ctxRestarted = renderWithMockDom(mgr);
  assert.equal(ctxRestarted.texts.includes('OYUN BİTTİ'), false, 'Enter ile yeni oyun baslamali');

  // Esc -> menuye doner
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
});

test('Peak Slice girisinde setAimMode(FREE), cikisinda setAimMode(HOLD) cagrilir; diger sahneler dokunmaz', () => {
  const { mgr, aimModes } = setupScenes();
  assert.deepEqual(aimModes, []);

  // Web Shooter'a girip cikmak setAimMode cagirmaz
  mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'shooter');
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
  assert.deepEqual(aimModes, []);

  // Peak Slice'a gir -> FREE
  mgr.handleEvent({ type: 'spell', gesture: 'ICE', via: 'key' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'fruit');
  assert.deepEqual(aimModes, ['FREE']);

  // Peak Slice'tan cik (Esc -> menu) -> HOLD
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
  assert.deepEqual(aimModes, ['FREE', 'HOLD']);

  // Neon Serpent'e gir (3 / FIRE) -> FREE, cik (Esc) -> HOLD
  mgr.handleEvent({ type: 'spell', gesture: 'FIRE', via: 'key' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'serpent');
  assert.deepEqual(aimModes, ['FREE', 'HOLD', 'FREE']);

  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
  assert.deepEqual(aimModes, ['FREE', 'HOLD', 'FREE', 'HOLD']);

  // Neon Tower'a gir (4 / shortcut) -> FREE, cik (Esc) -> HOLD
  mgr.handleEvent({ type: 'shortcut', index: 3 });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'tower');
  assert.deepEqual(aimModes, ['FREE', 'HOLD', 'FREE', 'HOLD', 'FREE']);

  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
  assert.deepEqual(aimModes, ['FREE', 'HOLD', 'FREE', 'HOLD', 'FREE', 'HOLD']);
});

test('Neon Serpent magazasi ve oyun akisi: kostum secilir, Enter ile baslar, Esc magaza -> menu', () => {
  const { mgr, getRecenterCount } = setupScenes();

  // 3 -> Neon Serpent (Solucan Magazasi acilir)
  mgr.handleEvent({ type: 'spell', gesture: 'FIRE', via: 'key' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'serpent');
  assert.equal(getRecenterCount(), 1);

  const ctxShop = renderWithMockDom(mgr);
  assert.ok(ctxShop.texts.includes('SOLUCAN MAĞAZASI'));
  assert.ok(ctxShop.texts.includes('Kuzey Işıkları'));
  assert.ok(ctxShop.texts.includes('Anadolu Ateşi'));

  // Saga kaydirip yeni kostum sec (Anadolu Atesi), tekrar Enter ile oyuna basla
  mgr.handleEvent({ type: 'nav', dir: 1 });
  mgr.handleEvent({ type: 'restart' });
  mgr.update(16);
  // Ikinci Enter secili kostumle oyunu baslatir
  mgr.handleEvent({ type: 'restart' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'serpent');

  // Oyun sirasinda spell ve Enter yok sayilir
  mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
  mgr.handleEvent({ type: 'restart' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'serpent');

  // Sag duvara dogru surup 3 cani bitir (dokunulmazlik sureleri dahil ilerlet)
  let isGameOver = false;
  for (let i = 0; i < 400; i += 1) {
    mgr.handleEvent({ type: 'aim', x: W, y: H / 2 });
    mgr.update(40);
    const ctx = renderWithMockDom(mgr);
    if (ctx.texts.includes('OYUN BİTTİ')) {
      isGameOver = true;
      break;
    }
  }
  assert.equal(isGameOver, true, 'duvara carpmalarla oyun bitmeli');

  // Enter -> yeniden baslar
  mgr.handleEvent({ type: 'restart' });
  mgr.update(16);
  const ctxRestarted = renderWithMockDom(mgr);
  assert.equal(ctxRestarted.texts.includes('OYUN BİTTİ'), false, 'Enter ile yeni oyun baslamali');

  // Oyun sirasinda Esc -> magazaya doner
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'serpent');
  const ctxBackShop = renderWithMockDom(mgr);
  assert.ok(ctxBackShop.texts.includes('SOLUCAN MAĞAZASI'));

  // Magazada tekrar Esc -> ana menuye doner
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
});

test('Neon Tower 3 kule secimi: kilitli kule acilmaz, Galata baslar, Esc kule secimine ve ana menuye doner', () => {
  const { mgr, getRecenterCount } = setupScenes();

  // 4 -> Neon Tower (kule secim ekrani acilir)
  mgr.handleEvent({ type: 'shortcut', index: 3 });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'tower');
  assert.equal(getRecenterCount(), 1);

  const ctxSelect = renderWithMockDom(mgr);
  assert.ok(ctxSelect.texts.includes('KULE TIRMANIŞI'));
  assert.ok(ctxSelect.texts.includes('GALATA KULESİ'));

  // Kilitli 2. kuleye (ICE / 2) basinca oyun baslamaz, secim ekraninda kalir
  mgr.handleEvent({ type: 'spell', gesture: 'ICE', via: 'key' });
  mgr.update(16);
  const ctxLocked = renderWithMockDom(mgr);
  assert.ok(ctxLocked.texts.some((t) => t.includes('kilitli')), 'kilitli uyarisi gorunmeli');

  // Acik 1. kule (WEB / 1 -> Galata Kulesi) baslar
  mgr.handleEvent({ type: 'spell', gesture: 'WEB', via: 'key' });
  mgr.update(32);
  const ctxPlay = renderWithMockDom(mgr);
  assert.ok(
    ctxPlay.texts.some((t) => t.includes('GALATA KULESİ')),
    'Galata Kulesi baslamis olmali',
  );

  // Oyun sirasinda Esc -> kule secimine doner
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'tower');
  const ctxBackSelect = renderWithMockDom(mgr);
  assert.ok(ctxBackSelect.texts.includes('İZMİR SAAT KULESİ'));

  // Kule seciminde tekrar Esc -> ana menuye doner
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
});

test('Neon Brick sahnesi: 5 ile acilir, FREE/HOLD modu gonderir ve Esc ile menuye doner', () => {
  const { mgr, aimModes, getRecenterCount } = setupScenes();

  mgr.handleEvent({ type: 'shortcut', index: 4 });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'brick');
  assert.equal(getRecenterCount(), 1);
  assert.equal(aimModes[aimModes.length - 1], 'FREE');

  // Tiklama ile top firlatilir ve cizim hatasiz calisir
  mgr.handleEvent({ type: 'click', x: W / 2, y: H / 2 });
  mgr.update(40);
  const ctxPlay = renderWithMockDom(mgr);
  assert.ok(ctxPlay.texts.includes('TUĞLA FIRTINASI'));

  // Esc -> menuye doner ve HOLD gonderir
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
  assert.equal(aimModes[aimModes.length - 1], 'HOLD');
});

test('Neon Frenzy sahnesi: 6 ile acilir, FREE/HOLD modu gonderir ve Esc ile menuye doner', () => {
  const { mgr, aimModes, getRecenterCount } = setupScenes();

  mgr.handleEvent({ type: 'shortcut', index: 5 });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'frenzy');
  assert.equal(getRecenterCount(), 1);
  assert.equal(aimModes[aimModes.length - 1], 'FREE');

  // Imlec + tiklama (dash) ile ilerler ve cizim hatasiz calisir
  mgr.handleEvent({ type: 'aim', x: 640, y: 260 });
  mgr.handleEvent({ type: 'click', x: 640, y: 260 });
  mgr.update(40);
  const ctxPlay = renderWithMockDom(mgr);
  assert.ok(ctxPlay.texts.includes('BÜYÜK LOKMA'));

  // Esc -> menuye doner ve HOLD gonderir
  mgr.handleEvent({ type: 'menu' });
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
  assert.equal(aimModes[aimModes.length - 1], 'HOLD');
});
