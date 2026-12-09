import test from 'node:test';
import assert from 'node:assert/strict';
import { createAimMapper, wrapYawDelta } from '../aim_map.js';

test('ilk AIM ornegi ekrani ortalar, sonraki hareketler kazanc ve yonlere uyar', () => {
  const mapper = createAimMapper({ width: 800, height: 600, pxPerDeg: 10 });

  // Ilk AIM (0, 0) olmasa bile o anki bakis merkez kabul edilir
  assert.deepEqual(mapper.update(50, -30), { x: 400, y: 300 });

  // yaw +10° (+100 ddeg) -> saga +100 px; pitch +5° (+50 ddeg) -> yukari -50 px
  assert.deepEqual(mapper.update(150, 20), { x: 500, y: 250 });

  // Kazanc degistirme: 20 px/° -> yaw -5° (-50 ddeg) -> sola -100 px
  mapper.setGain(20);
  assert.deepEqual(mapper.update(100, 20), { x: 400, y: 250 });
});

test('kenar yontemi: nisangah kenarda durur, kenari asan hareket merkezi kaydirir', () => {
  // Genislik 800 (orta 400), kazanc 10 px/° -> kenar ±40° (400 ddeg)
  const mapper = createAimMapper({ width: 800, height: 600, pxPerDeg: 10 });
  mapper.update(0, 0); // (400, 300)

  // +50° saga don -> kenarda (800) durur, 10° asim merkezi +10°'ye kaydirir
  assert.deepEqual(mapper.update(500, 0), { x: 800, y: 300 });

  // 10° sola don (+40°'ye gel) -> eski merkez kalsaydi hala 800'de takili kalirdi;
  // kenar yontemiyle hemen kenardan ayrilip 700'e gelir
  assert.deepEqual(mapper.update(400, 0), { x: 700, y: 300 });

  // Sol kenar denemesi: -100°'ye git -> 0'da durur
  assert.deepEqual(mapper.update(-1000, 0), { x: 0, y: 300 });
  // +5° saga don -> hemen 50'ye gelir
  assert.deepEqual(mapper.update(-950, 0), { x: 50, y: 300 });

  // Ust/alt kenar (pitch): +40° yukari -> y=0'da durur, 5° asagi in -> y=50
  assert.deepEqual(mapper.update(-950, 400), { x: 50, y: 0 });
  assert.deepEqual(mapper.update(-950, 350), { x: 50, y: 50 });

  // Alt kenar: -80° asagi -> y=600'de durur, 5° yukari cik -> y=550
  assert.deepEqual(mapper.update(-950, -800), { x: 50, y: 600 });
  assert.deepEqual(mapper.update(-950, -750), { x: 50, y: 550 });
});

test('recenter() su anki bakisi ekran ortasi yapar', () => {
  const mapper = createAimMapper({ width: 800, height: 600, pxPerDeg: 10 });
  mapper.update(0, 0);
  assert.deepEqual(mapper.update(200, 100), { x: 600, y: 200 });

  // Space: su anki (200, 100) acisi ekran ortasi olsun
  assert.deepEqual(mapper.recenter(), { x: 400, y: 300 });

  // Ayni aci tekrar gelirse ortada kalir
  assert.deepEqual(mapper.update(200, 100), { x: 400, y: 300 });

  // +5° saga donerse ortadan +50 px gider
  assert.deepEqual(mapper.update(250, 100), { x: 450, y: 300 });
});

test('wrapYawDelta ve yaw sarmasi (-1800 <-> 1799) dogru calisir', () => {
  // docs/protocol.md ornegi: 1790 -> -1790 farki +20 (saga 2°)
  assert.equal(wrapYawDelta(-1790 - 1790), 20);
  // Tersi: -1790 -> 1790 farki -20 (sola 2°)
  assert.equal(wrapYawDelta(1790 - (-1790)), -20);
  // 1799 -> -1800 farki +1
  assert.equal(wrapYawDelta(-1800 - 1799), 1);
  // -1800 -> 1799 farki -1
  assert.equal(wrapYawDelta(1799 - (-1800)), -1);
  // Tam 180° fark -> -1800
  assert.equal(wrapYawDelta(1800), -1800);
  assert.equal(wrapYawDelta(-1800), -1800);

  // Mapper uzerinde sarma gecisi
  const mapper = createAimMapper({ width: 800, height: 600, pxPerDeg: 10 });
  mapper.update(1790, 0); // (400, 300)
  // Saga 2° (+20 ddeg -> +20 px)
  assert.deepEqual(mapper.update(-1790, 0), { x: 420, y: 300 });
  // Sola 2° (-20 ddeg -> -20 px)
  assert.deepEqual(mapper.update(1790, 0), { x: 400, y: 300 });
  // 1799 -> -1800 -> -1799 (toplam +2 ddeg -> +2 px)
  mapper.update(1799, 0); // +9 ddeg -> 409
  assert.deepEqual(mapper.update(-1800, 0), { x: 410, y: 300 });
  assert.deepEqual(mapper.update(-1799, 0), { x: 411, y: 300 });
});

test('reset() BOOT/CAL sonrasi referansi sifirlar ve setViewport konumu sinirlar', () => {
  const mapper = createAimMapper({ width: 800, height: 600, pxPerDeg: 10 });
  mapper.update(0, 0);
  mapper.update(300, 0); // x = 700

  mapper.setViewport(500, 400);
  assert.equal(mapper.getState().x, 500);

  mapper.reset();
  assert.equal(mapper.getState().hasAim, false);
  assert.deepEqual(mapper.update(-500, 200), { x: 250, y: 200 });
});
