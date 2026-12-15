// connection_badge.test.js - Baglanti rozeti durum secimi, gelistirici paneli saklama ve menu ipucu testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEV_PANEL_STORAGE_KEY,
  getConnectionBadgeState,
  loadDevPanelOpen,
  saveDevPanelOpen,
} from '../main.js';
import { createMenuScene } from '../menu_scene.js';
import { WEB_SERIAL_UNSUPPORTED_MSG } from '../serial.js';

test('getConnectionBadgeState: neon-arcade.md 6 durumun tamamini dogru doner', () => {
  // 1. Bagli degil
  const disconnected = getConnectionBadgeState({
    connected: false,
    aimMode: { desired: 'HOLD', confirmed: null, pending: false, failed: false },
    replaying: false,
    webSerialSupported: true,
  });
  assert.equal(disconnected.state, 'disconnected');
  assert.equal(disconnected.text, 'KARTI BAĞLA');
  assert.equal(disconnected.clickable, true);

  // 2. Bagli, nisan modu onayli (HOLD ve FREE)
  const connectedHold = getConnectionBadgeState({
    connected: true,
    aimMode: { desired: 'HOLD', confirmed: 'HOLD', pending: false, failed: false },
    replaying: false,
    webSerialSupported: true,
  });
  assert.equal(connectedHold.state, 'connected');
  assert.equal(connectedHold.text, 'KART BAĞLI');
  assert.equal(connectedHold.clickable, false);

  const connectedFree = getConnectionBadgeState({
    connected: true,
    aimMode: { desired: 'FREE', confirmed: 'FREE', pending: false, failed: false },
    replaying: false,
    webSerialSupported: true,
  });
  assert.equal(connectedFree.state, 'connected');
  assert.equal(connectedFree.text, 'KART BAĞLI');
  assert.equal(connectedFree.clickable, false);

  // 3. Bagli, nisan modu bekleniyor
  const connecting = getConnectionBadgeState({
    connected: true,
    aimMode: { desired: 'HOLD', confirmed: null, pending: true, failed: false },
    replaying: false,
    webSerialSupported: true,
  });
  assert.equal(connecting.state, 'connecting');
  assert.equal(connecting.text, 'KART BAĞLANIYOR…');
  assert.equal(connecting.clickable, false);

  // 4. Bagli, nisan modu onaysiz
  const aimFailed = getConnectionBadgeState({
    connected: true,
    aimMode: { desired: 'FREE', confirmed: null, pending: false, failed: true },
    replaying: false,
    webSerialSupported: true,
  });
  assert.equal(aimFailed.state, 'aim-failed');
  assert.equal(aimFailed.text, 'KART BAĞLI · NİŞAN ONAYSIZ');
  assert.equal(aimFailed.clickable, false);

  // 5. Kayit oynatiliyor
  const replaying = getConnectionBadgeState({
    connected: false,
    aimMode: null,
    replaying: true,
    webSerialSupported: true,
  });
  assert.equal(replaying.state, 'replaying');
  assert.equal(replaying.text, 'KAYIT OYNATILIYOR');
  assert.equal(replaying.clickable, false);

  // 6. Web Serial yok
  const unsupported = getConnectionBadgeState({
    connected: false,
    aimMode: null,
    replaying: false,
    webSerialSupported: false,
  });
  assert.equal(unsupported.state, 'unsupported');
  assert.equal(unsupported.text, 'KART DESTEKLENMİYOR');
  assert.equal(unsupported.clickable, false);
  assert.equal(unsupported.title, WEB_SERIAL_UNSUPPORTED_MSG);
});

test('getConnectionBadgeState: oncelik kurallari (replaying > unsupported, failed > pending)', () => {
  // Web Serial desteksiz tarayicida bile kayit oynatilirken KAYIT OYNATILIYOR gosterilir
  const replayNoSerial = getConnectionBadgeState({
    connected: false,
    replaying: true,
    webSerialSupported: false,
  });
  assert.equal(replayNoSerial.state, 'replaying');
  assert.equal(replayNoSerial.text, 'KAYIT OYNATILIYOR');

  // failed ve pending birlikte gelirse onaysiz durumu baskindir
  const failedOverPending = getConnectionBadgeState({
    connected: true,
    aimMode: { pending: true, failed: true },
    replaying: false,
    webSerialSupported: true,
  });
  assert.equal(failedOverPending.state, 'aim-failed');
});

test('gelistirici paneli localStorage okuma/yazma: varsayilan kapali, pd.devPanel ve try/catch guvenli', () => {
  assert.equal(DEV_PANEL_STORAGE_KEY, 'pd.devPanel');

  const map = new Map();
  const mockStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };

  assert.equal(loadDevPanelOpen(mockStorage), false);
  assert.equal(saveDevPanelOpen(true, mockStorage), true);
  assert.equal(map.get('pd.devPanel'), '1');
  assert.equal(loadDevPanelOpen(mockStorage), true);

  assert.equal(saveDevPanelOpen(false, mockStorage), true);
  assert.equal(map.get('pd.devPanel'), '0');
  assert.equal(loadDevPanelOpen(mockStorage), false);

  // Hata firlatan veya olmayan storage -> istisna atmaz, varsayilan kapali
  const brokenStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); },
  };
  assert.equal(loadDevPanelOpen(brokenStorage), false);
  assert.equal(saveDevPanelOpen(true, brokenStorage), false);
  assert.equal(loadDevPanelOpen(null), false);
  assert.equal(saveDevPanelOpen(true, null), false);
});

test('menu_scene: ipucu satiri HTML ui.setHint ile verilir, canvas icine tekrar yazilmaz', () => {
  const hints = [];
  const texts = [];
  let saveDepth = 0;
  const noop = () => {};
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    shadowColor: '',
    shadowBlur: 0,
    save() { saveDepth += 1; },
    restore() { saveDepth -= 1; },
    translate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    measureText: (t) => ({ width: String(t).length * 10 }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    fillText(t) {
      texts.push(String(t));
    },
  };

  const menu = createMenuScene();
  menu.enter({
    width: 960,
    height: 600,
    aimMapper: { recenter: () => ({ x: 480, y: 300 }) },
    switchTo: noop,
    ui: {
      setHint: (t) => hints.push(t),
      setLastEvent: noop,
    },
  });
  menu.render(ctx);

  assert.equal(saveDepth, 0, 'menu_scene render save/restore dengeli olmali');
  assert.equal(hints.length, 1);
  assert.ok(hints[0].length > 0, 'HTML ipucu bos olmamali');
  assert.equal(
    texts.includes(hints[0]),
    false,
    'MENU_HINT canvas icine fillText ile tekrar yazilmamali',
  );
  assert.ok(texts.includes('MENÜ'));
  assert.equal(texts.includes('BİLEĞİNLE OYNA'), false, 'alt baslik kaldirilmis olmali');
  assert.ok(texts.includes('PEAKDETECT'));
  assert.ok(texts.includes('WEB SHOOTER'));
  assert.ok(texts.includes('MEYVE KILICI'));
  assert.ok(texts.includes('IŞIK YILANI'));
  assert.ok(texts.includes('KULE TIRMANIŞI'));
  assert.ok(texts.includes('TUĞLA FIRTINASI'));
  assert.ok(texts.includes('BÜYÜK LOKMA'));
});
