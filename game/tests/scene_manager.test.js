import test from 'node:test';
import assert from 'node:assert/strict';
import { createSceneManager } from '../scene_manager.js';

function makeMockScene(name, log) {
  let receivedShared = null;
  return {
    name,
    getShared: () => receivedShared,
    enter(shared) {
      receivedShared = shared;
      log.push(`${name}:enter`);
    },
    exit() {
      log.push(`${name}:exit`);
    },
    onEvent(ev) {
      log.push(`${name}:event:${ev.type}`);
    },
    update(dtMs) {
      log.push(`${name}:update:${dtMs}`);
    },
    render(ctx) {
      log.push(`${name}:render:${ctx}`);
    },
  };
}

test('register + switchTo sahneyi sonraki update basinda etkinlestirir ve shared.switchTo ekler', () => {
  const log = [];
  const baseShared = { width: 960, height: 600 };
  const mgr = createSceneManager(baseShared);
  const s1 = makeMockScene('menu', log);

  mgr.register(s1);
  assert.equal(mgr.getActiveName(), null);

  mgr.switchTo('menu');
  // Degisim bir sonraki update() basinda uygulanir
  assert.equal(mgr.getActiveName(), null);
  assert.deepEqual(log, []);

  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'menu');
  assert.deepEqual(log, ['menu:enter', 'menu:update:16']);

  // shared icinde hem temel alanlar hem switchTo vardir
  const shared = s1.getShared();
  assert.equal(shared.width, 960);
  assert.equal(shared.height, 600);
  assert.equal(typeof shared.switchTo, 'function');
});

test('sahne gecisi once eski exit(), sonra yeni enter(shared) sirasiyla olur', () => {
  const log = [];
  const mgr = createSceneManager({ tag: 'ok' });
  const a = makeMockScene('a', log);
  const b = makeMockScene('b', log);

  mgr.register(a);
  mgr.register(b);

  mgr.switchTo('a');
  mgr.update(10);
  log.length = 0;

  // Sahne icinden shared.switchTo ile gecis isteme
  a.getShared().switchTo('b');

  // update() cagrilsina kadar eski sahne aktif kalir
  assert.equal(mgr.getActiveName(), 'a');
  mgr.handleEvent({ type: 'aim' });
  mgr.render('ctx1');
  assert.deepEqual(log, ['a:event:aim', 'a:render:ctx1']);

  log.length = 0;
  mgr.update(20);
  assert.equal(mgr.getActiveName(), 'b');
  assert.deepEqual(log, ['a:exit', 'b:enter', 'b:update:20']);
});

test('olaylar yalnizca aktif sahneye gider', () => {
  const log = [];
  const mgr = createSceneManager();
  mgr.register(makeMockScene('s1', log));
  mgr.register(makeMockScene('s2', log));

  mgr.switchTo('s1');
  mgr.update(16);
  log.length = 0;

  mgr.handleEvent({ type: 'spell' });
  assert.deepEqual(log, ['s1:event:spell']);

  mgr.switchTo('s2');
  mgr.update(16);
  log.length = 0;

  mgr.handleEvent({ type: 'recenter' });
  assert.deepEqual(log, ['s2:event:recenter']);
});

test('bilinmeyen adla switchTo hata firlatir', () => {
  const mgr = createSceneManager();
  assert.throws(() => mgr.switchTo('yok'), /Bilinmeyen sahne/);
});

test('aktif sahnenin adina switchTo yok sayilir (exit/enter tekrar cagrilmaz)', () => {
  const log = [];
  const mgr = createSceneManager();
  mgr.register(makeMockScene('shooter', log));

  mgr.switchTo('shooter');
  mgr.update(16);
  log.length = 0;

  mgr.switchTo('shooter');
  mgr.update(16);
  assert.equal(mgr.getActiveName(), 'shooter');
  assert.deepEqual(log, ['shooter:update:16']);
});

test('aktif sahne yokken handleEvent, update ve render hata vermez', () => {
  const mgr = createSceneManager();
  assert.equal(mgr.getActiveName(), null);
  assert.doesNotThrow(() => {
    mgr.handleEvent({ type: 'aim' });
    mgr.update(16);
    mgr.render('ctx');
  });
  assert.equal(mgr.getActiveName(), null);
});
