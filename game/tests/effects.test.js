// effects.test.js - effects.js saf fonksiyonlari (Canvas cagrilmaz).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRICK_W,
  MAX_LANDED_WEBS,
  WEB_LIFE_MS,
  WEB_RINGS,
  WEB_SPOKES,
  addLandedWeb,
  brickColor,
  brickLayout,
  easeOutCubic,
  fireSparks,
  getLandedWebs,
  pruneLandedWebs,
  resetEffects,
  resetWallCache,
  drawEffects,
  drawWall,
  ropePoints,
  tickEffects,
  trackLandedWeb,
  webAlpha,
  webGeometry,
} from '../effects.js';

const W = 960;
const H = 600;

test('tugla yerlesimi ekrani kapliyor', () => {
  const bricks = brickLayout(W, H);
  const rows = new Map();
  for (const b of bricks) {
    if (!rows.has(b.row)) rows.set(b.row, []);
    rows.get(b.row).push(b);
  }
  assert.ok(rows.size * bricks[0].h >= H);
  for (const list of rows.values()) {
    list.sort((a, b) => a.x - b.x);
    assert.ok(list[0].x <= 0);
    const last = list[list.length - 1];
    assert.ok(last.x + last.w >= W);
    for (let i = 1; i < list.length; i += 1) assert.equal(list[i].x, list[i - 1].x + list[i - 1].w);
  }
});

test('tek sayili siralar yarim tugla kaydirilmis', () => {
  const bricks = brickLayout(W, H);
  const firstX = (row) => Math.min(...bricks.filter((b) => b.row === row).map((b) => b.x));
  assert.equal(firstX(0), 0);
  assert.equal(firstX(1), -BRICK_W / 2);
  assert.equal(firstX(2), 0);
  assert.equal(firstX(3), -BRICK_W / 2);
});

test('tugla rengi deterministik ve kirmizi baskin', () => {
  assert.deepEqual(brickColor(3, 5), brickColor(3, 5));
  const tones = new Set();
  for (const b of brickLayout(W, H)) {
    const c = brickColor(b.col, b.row);
    assert.ok(c.r > c.g && c.r > c.b, `kirmizi baskin degil: ${JSON.stringify(c)}`);
    for (const v of [c.r, c.g, c.b]) assert.ok(Number.isInteger(v) && v >= 0 && v <= 255);
    tones.add(c.r);
  }
  assert.ok(tones.size > 5, 'tonlar cesitli olmali');
});

test('yumusatma: 0->0, 1->1, monoton', () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  let prev = -1;
  for (let i = 0; i <= 100; i += 1) {
    const v = easeOutCubic(i / 100);
    assert.ok(v >= prev);
    prev = v;
  }
  assert.equal(easeOutCubic(-1), 0);
  assert.equal(easeOutCubic(2), 1);
});

test('ip: t=0 baslangicta, t=1 hedefte, dalga hedefte sifir', () => {
  const p0 = ropePoints(480, 554, 200, 100, 0);
  for (const p of p0) {
    assert.ok(Math.abs(p.x - 480) < 1e-9 && Math.abs(p.y - 554) < 1e-9);
  }
  for (const t of [0.3, 0.7, 1]) {
    const pts = ropePoints(480, 554, 200, 100, t);
    assert.ok(Math.abs(pts[0].x - 480) < 1e-9 && Math.abs(pts[0].y - 554) < 1e-9);
  }
  const p1 = ropePoints(480, 554, 200, 100, 1);
  const tip = p1[p1.length - 1];
  assert.ok(Math.abs(tip.x - 200) < 1e-9 && Math.abs(tip.y - 100) < 1e-9);
  // t=1'de orta noktalar dalgali olmali (dogrudan cizgide degil)
  const mid = p1[Math.floor(p1.length / 2)];
  const onLine = Math.abs((200 - 480) * (mid.y - 554) - (100 - 554) * (mid.x - 480)) < 1e-6;
  assert.equal(onLine, false);
});

test('ip ucu orta ucusta ease-out ile hedefe daha yakin', () => {
  const pts = ropePoints(0, 0, 100, 0, 0.5);
  const tip = pts[pts.length - 1];
  assert.ok(Math.abs(tip.x - 87.5) < 1e-9); // 1 - 0.5^3
});

test('ag geometrisi: kol/halka sayisi ve yaricap siniri', () => {
  const r = 46;
  const geo = webGeometry(r, 12345);
  assert.equal(geo.spokes.length, WEB_SPOKES);
  assert.equal(geo.rings.length, WEB_RINGS);
  for (const s of geo.spokes) assert.ok(Math.hypot(s.x, s.y) <= r + 1e-9);
  for (const ring of geo.rings) {
    assert.equal(ring.points.length, WEB_SPOKES);
    assert.equal(ring.controls.length, WEB_SPOKES);
    for (const p of [...ring.points, ...ring.controls]) assert.ok(Math.hypot(p.x, p.y) <= r + 1e-9);
  }
  assert.deepEqual(webGeometry(r, 12345), geo, 'ayni tohum ayni ag');
  assert.notDeepEqual(webGeometry(r, 999), geo, 'farkli tohum farkli ag');
});

test('kivilcimlar deterministik ve sayi dogru', () => {
  const a = fireSparks(0, 0, 100, 100, 0.8, 7);
  assert.equal(a.length, 10);
  assert.deepEqual(a, fireSparks(0, 0, 100, 100, 0.8, 7));
  for (const s of a) assert.ok(s.alpha > 0 && s.alpha < 1);
});

test('inen ag listesi ust siniri ve solma sonrasi silinme', () => {
  const list = [];
  for (let i = 0; i < MAX_LANDED_WEBS + 3; i += 1) addLandedWeb(list, { bornMs: i, id: i });
  assert.equal(list.length, MAX_LANDED_WEBS);
  assert.equal(list[0].id, 3, 'en eskiler atilir');

  const l2 = [{ bornMs: 0 }, { bornMs: 1000 }];
  pruneLandedWebs(l2, WEB_LIFE_MS - 1);
  assert.equal(l2.length, 2);
  pruneLandedWebs(l2, WEB_LIFE_MS);
  assert.equal(l2.length, 1);
  pruneLandedWebs(l2, 1000 + WEB_LIFE_MS);
  assert.equal(l2.length, 0);

  assert.equal(webAlpha(0), 1);
  assert.equal(webAlpha(WEB_LIFE_MS), 0);
  assert.ok(webAlpha(WEB_LIFE_MS - 100) < 1 && webAlpha(WEB_LIFE_MS - 100) > 0);
});

function webFx(over = {}) {
  return {
    kind: 'spell', gesture: 'WEB', startX: 480, startY: 554, targetX: 300, targetY: 200,
    ageMs: 0, flightMs: 180, burstMs: 260, hit: true, ...over,
  };
}

test('trackLandedWeb: ucusta eklemez, inince bir kez ekler, sureyle silinir', () => {
  resetEffects();
  const fx = webFx();
  assert.equal(trackLandedWeb(fx), false);
  fx.ageMs = 200;
  assert.equal(trackLandedWeb(fx), true);
  assert.equal(trackLandedWeb(fx), false, 'ayni fx ikinci kez eklenmez');
  assert.equal(getLandedWebs().length, 1);
  assert.equal(trackLandedWeb({ ...fx, gesture: 'FIRE' }), false);
  tickEffects(WEB_LIFE_MS + 100);
  assert.equal(getLandedWebs().length, 0);
});

test('resetEffects listeyi ve gorulmus kaydini sifirlar', () => {
  resetEffects();
  const fx = webFx({ ageMs: 200 });
  trackLandedWeb(fx);
  assert.equal(getLandedWebs().length, 1);
  resetEffects();
  assert.equal(getLandedWebs().length, 0);
  assert.equal(trackLandedWeb(fx), true, 'reset sonrasi ayni nesne yeniden kaydedilebilir');
});

// --- Canvas tarafi (sahte ctx) ---

function makeCtx() {
  const counts = { save: 0, restore: 0 };
  const grad = () => ({ addColorStop() {} });
  const target = {
    save() { counts.save += 1; },
    restore() { counts.restore += 1; },
    createRadialGradient: grad,
    createLinearGradient: grad,
  };
  const ctx = new Proxy(target, {
    get(t, k) { return k in t ? t[k] : () => {}; },
    set(t, k, v) { t[k] = v; return true; },
  });
  return { ctx, counts };
}

function makeFx(over) {
  return { kind: 'spell', gesture: 'WEB', startX: 480, startY: 580, targetX: 300, targetY: 200,
    hit: true, flightMs: 180, burstMs: 300, ageMs: 0, ...over };
}

test('drawEffects: her tur x yas x hit icin save/restore dengeli', () => {
  const shapes = [
    { kind: 'spell', gesture: 'WEB' },
    { kind: 'spell', gesture: 'FIRE' },
    { kind: 'shield', gesture: 'ICE', flightMs: 0 },
    { kind: 'reflect', gesture: 'ICE', flightMs: 0 },
  ];
  for (const shape of shapes) {
    for (const ageMs of [60, 180 + 100]) {
      for (const hit of [true, false]) {
        resetEffects();
        const { ctx, counts } = makeCtx();
        const fx = makeFx({ ...shape, ageMs, hit });
        assert.doesNotThrow(() => drawEffects(ctx, [fx]));
        assert.equal(counts.save, counts.restore, `${shape.kind}/${shape.gesture} age=${ageMs} hit=${hit}`);
      }
    }
  }
});

test('drawEffects: inen WEB agi listeye bir kez eklenir', () => {
  resetEffects();
  const { ctx } = makeCtx();
  const fx = makeFx({ ageMs: 200 });
  drawEffects(ctx, [fx]);
  assert.equal(getLandedWebs().length, 1);
  fx.ageMs = 216;
  drawEffects(ctx, [fx]);
  assert.equal(getLandedWebs().length, 1);
  resetEffects();
});

test('drawWall: onbellek ayni boyutta yeniden olusturulmaz, boyut degisince olusur', () => {
  const old = globalThis.OffscreenCanvas;
  let created = 0;
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { created += 1; this.width = w; this.height = h; }
    getContext() { return makeCtx().ctx; }
  };
  try {
    resetWallCache();
    const { ctx } = makeCtx();
    drawWall(ctx, 320, 200);
    assert.equal(created, 1);
    drawWall(ctx, 320, 200);
    assert.equal(created, 1);
    drawWall(ctx, 400, 200);
    assert.equal(created, 2);
  } finally {
    if (old === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = old;
    resetWallCache();
  }
});
