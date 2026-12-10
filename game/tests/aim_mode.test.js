import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ACK_RETRIES,
  ACK_TIMEOUT_MS,
  createAimModeController,
} from '../aim_mode.js';

test('bagli degilken setDesired, onBoot ve tick hicbir sey gondermez', () => {
  const sent = [];
  const states = [];
  const ctrl = createAimModeController({
    send: (line) => sent.push(line),
    onState: (s) => states.push(s),
  });

  assert.deepEqual(ctrl.getState(), {
    desired: 'HOLD',
    confirmed: null,
    pending: false,
    failed: false,
  });

  ctrl.setDesired('FREE');
  ctrl.onBoot();
  ctrl.onAck(true);
  ctrl.tick(0);
  ctrl.tick(ACK_TIMEOUT_MS * 10);

  assert.deepEqual(sent, []);
  assert.deepEqual(ctrl.getState(), {
    desired: 'FREE',
    confirmed: null,
    pending: false,
    failed: false,
  });
  assert.equal(states.length, 1);
  assert.equal(states[0].desired, 'FREE');
});

test('baglaninca mevcut istenen modu gonderir; mod degisince yeni komutu gonderir', () => {
  const sent = [];
  const ctrl = createAimModeController({
    send: (line) => sent.push(line),
  });

  // Baglanmadan once FREE istendiyse baglaninca FREE gider
  ctrl.setDesired('FREE');
  assert.deepEqual(sent, []);

  ctrl.onConnected();
  assert.deepEqual(sent, ['AIMMODE,FREE']);
  assert.deepEqual(ctrl.getState(), {
    desired: 'FREE',
    confirmed: null,
    pending: true,
    failed: false,
  });

  // Ayni mod tekrar istenirse yeniden gondermez
  ctrl.setDesired('FREE');
  assert.deepEqual(sent, ['AIMMODE,FREE']);

  // HOLD'a gecince hemen gonderir
  ctrl.setDesired('HOLD');
  assert.deepEqual(sent, ['AIMMODE,FREE', 'AIMMODE,HOLD']);
  assert.deepEqual(ctrl.getState(), {
    desired: 'HOLD',
    confirmed: null,
    pending: true,
    failed: false,
  });
});

test('her BOOT satirindan sonra istenen modu yeniden gonderir', () => {
  const sent = [];
  const ctrl = createAimModeController({
    send: (line) => sent.push(line),
  });

  ctrl.onConnected();
  ctrl.setDesired('FREE');
  ctrl.onAck(true);
  assert.deepEqual(ctrl.getState(), {
    desired: 'FREE',
    confirmed: 'FREE',
    pending: false,
    failed: false,
  });

  sent.length = 0;
  ctrl.onBoot();
  assert.deepEqual(sent, ['AIMMODE,FREE']);
  assert.deepEqual(ctrl.getState(), {
    desired: 'FREE',
    confirmed: null,
    pending: true,
    failed: false,
  });

  // Ikinci BOOT da yeniden gonderir
  ctrl.onAck(true);
  ctrl.onBoot();
  assert.deepEqual(sent, ['AIMMODE,FREE', 'AIMMODE,FREE']);
});

test('onay gelmezse ACK_TIMEOUT_MS sonra en fazla ACK_RETRIES kez tekrar gonderir, sonra failed olur', () => {
  const sent = [];
  const states = [];
  const ctrl = createAimModeController({
    send: (line) => sent.push(line),
    onState: (s) => states.push(s),
  });

  ctrl.tick(100);
  ctrl.onConnected();
  assert.deepEqual(sent, ['AIMMODE,HOLD']);
  assert.equal(ctrl.getState().pending, true);
  assert.equal(ctrl.getState().failed, false);

  // Zaman asimindan 1 ms once tekrar gondermez
  ctrl.tick(100 + ACK_TIMEOUT_MS - 1);
  assert.equal(sent.length, 1);

  // 1..ACK_RETRIES kadar tekrar gonderim
  for (let i = 1; i <= ACK_RETRIES; i += 1) {
    ctrl.tick(100 + ACK_TIMEOUT_MS * i);
    assert.equal(sent.length, 1 + i, `${i}. tekrar gonderim bekleniyordu`);
    assert.equal(ctrl.getState().pending, true);
    assert.equal(ctrl.getState().failed, false);
  }

  // Son tekrar da zaman asimina ugrayinca onaysiz (failed) olur, artik gondermez
  ctrl.tick(100 + ACK_TIMEOUT_MS * (ACK_RETRIES + 1));
  assert.equal(sent.length, 1 + ACK_RETRIES);
  assert.deepEqual(ctrl.getState(), {
    desired: 'HOLD',
    confirmed: null,
    pending: false,
    failed: true,
  });
  assert.equal(states.at(-1).failed, true);

  // Sonraki tick'lerde ek gonderim yok
  ctrl.tick(100 + ACK_TIMEOUT_MS * (ACK_RETRIES + 5));
  assert.equal(sent.length, 1 + ACK_RETRIES);
});

test('onay gelince bekleme biter ve sonraki tick tekrar gondermez', () => {
  const sent = [];
  const ctrl = createAimModeController({
    send: (line) => sent.push(line),
  });

  ctrl.onConnected();
  ctrl.tick(0); // ilk tick zaman damgasini sabitler
  ctrl.setDesired('FREE');
  assert.deepEqual(sent, ['AIMMODE,HOLD', 'AIMMODE,FREE']);

  ctrl.onAck(true);
  assert.deepEqual(ctrl.getState(), {
    desired: 'FREE',
    confirmed: 'FREE',
    pending: false,
    failed: false,
  });

  // Zaman gecse de artik tekrar gondermez
  ctrl.tick(ACK_TIMEOUT_MS * 5);
  assert.deepEqual(sent, ['AIMMODE,HOLD', 'AIMMODE,FREE']);
});

test('yanlis onay (HOLD beklerken FREE) beklemeyi bitirmez, dogru onay gelince biter', () => {
  const sent = [];
  const ctrl = createAimModeController({
    send: (line) => sent.push(line),
  });

  ctrl.tick(0);
  ctrl.onConnected(); // desired = HOLD
  assert.deepEqual(sent, ['AIMMODE,HOLD']);

  // Yanlis onay: FREE geldi, ama HOLD bekleniyor
  ctrl.onAck(true);
  assert.deepEqual(ctrl.getState(), {
    desired: 'HOLD',
    confirmed: 'FREE',
    pending: true,
    failed: false,
  });

  // Bekleme surdugu icin zaman asiminda tekrar gonderir
  ctrl.tick(ACK_TIMEOUT_MS);
  assert.deepEqual(sent, ['AIMMODE,HOLD', 'AIMMODE,HOLD']);
  assert.equal(ctrl.getState().pending, true);

  // Dogru onay (HOLD) gelince bekleme biter
  ctrl.onAck(false);
  assert.deepEqual(ctrl.getState(), {
    desired: 'HOLD',
    confirmed: 'HOLD',
    pending: false,
    failed: false,
  });

  ctrl.tick(ACK_TIMEOUT_MS * 3);
  assert.deepEqual(sent, ['AIMMODE,HOLD', 'AIMMODE,HOLD']);
});

test('onDisconnected bekleyen gonderimi durdurur ve tekrar baglanana kadar gondermez', () => {
  const sent = [];
  const ctrl = createAimModeController({
    send: (line) => sent.push(line),
  });

  ctrl.tick(0);
  ctrl.onConnected();
  ctrl.setDesired('FREE');
  assert.deepEqual(sent, ['AIMMODE,HOLD', 'AIMMODE,FREE']);

  ctrl.onDisconnected();
  assert.deepEqual(ctrl.getState(), {
    desired: 'FREE',
    confirmed: null,
    pending: false,
    failed: false,
  });

  ctrl.tick(ACK_TIMEOUT_MS * 5);
  ctrl.onBoot();
  ctrl.setDesired('HOLD');
  assert.deepEqual(sent, ['AIMMODE,HOLD', 'AIMMODE,FREE']);
});

test('gecersiz mod degeri hata firlatir', () => {
  const ctrl = createAimModeController();
  assert.throws(() => ctrl.setDesired('INVALID'), RangeError);
});
