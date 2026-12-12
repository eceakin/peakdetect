// tower_logic.test.js - Neon Tower (3 Kule: Galata, Izmir Saat Kulesi, Bursa Tophane) saf mantik testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FALL_OUT_MARGIN_PX,
  GAP_Y_MAX_LIMIT_PX,
  JUMP_VY_PX_S,
  PLATFORM_MIN_WIDTH_PX,
  PLATFORM_TYPES,
  SPRING_BONUS_SCORE,
  SPRING_VY_PX_S,
  STAR_BASE_SCORE,
  SUMMIT_CLEAR_BONUS,
  TOWER_STAGES,
  createTowerGame,
  getStageSpec,
  getStageStepConfig,
  updateTower,
} from '../tower_logic.js';

test('NT-1: 3 kule sirasiyla Galata, Izmir Saat Kulesi ve Bursa Tophane olup hedef katlari artar', () => {
  assert.equal(TOWER_STAGES.length, 3);
  assert.equal(TOWER_STAGES[0].id, 'galata');
  assert.equal(TOWER_STAGES[1].id, 'izmir');
  assert.equal(TOWER_STAGES[2].id, 'tophane');
  assert.ok(TOWER_STAGES[0].targetFloors < TOWER_STAGES[1].targetFloors);
  assert.ok(TOWER_STAGES[1].targetFloors < TOWER_STAGES[2].targetFloors);

  const a = createTowerGame(42, { stageIndex: 0 });
  const b = createTowerGame(42, { stageIndex: 0 });
  const c = createTowerGame(99, { stageIndex: 0 });
  assert.deepEqual(a.platforms, b.platforms);
  assert.notDeepEqual(a.platforms, c.platforms);

  for (let i = 1; i < a.platforms.length; i += 1) {
    const dy = a.platforms[i - 1].y - a.platforms[i].y;
    assert.ok(dy > 0 && dy <= GAP_Y_MAX_LIMIT_PX + 0.01);
  }
});

test('NT-2: yatay imlec takibi oyuncuyu kule sinirlari icinde hareket ettirir', () => {
  const s = createTowerGame(7, { stageIndex: 1 });
  const startX = s.player.x;

  updateTower(s, 120, [{ type: 'aim', x: s.bounds.maxX + 100, y: 300 }]);
  assert.ok(s.player.x > startX);
  assert.ok(s.player.x <= s.bounds.maxX - s.player.radius + 0.01);

  updateTower(s, 600, [{ type: 'aim', x: 0, y: 300 }]);
  assert.ok(s.player.x >= s.bounds.minX + s.player.radius - 0.01);
});

test('NT-3: asagi duserken basamaga basinca ziplar, yukari cikarken icinden gecer', () => {
  const s = createTowerGame(11, { stageIndex: 0 });
  s.platforms = [
    {
      id: 200,
      type: PLATFORM_TYPES.NORMAL,
      x: s.player.x - 50,
      y: s.player.y - 10,
      w: 100,
      h: 14,
      vx: 0,
      broken: false,
      springPulseMs: 0,
    },
  ];
  s.player.vy = -400;
  updateTower(s, 32, [{ type: 'aim', x: s.player.x, y: 300 }]);
  assert.equal(s.jumpEvents.length, 0);

  s.player.y = s.platforms[0].y - s.player.radius - 4;
  s.player.vy = 260;
  updateTower(s, 32, [{ type: 'aim', x: s.player.x, y: 300 }]);
  assert.equal(s.jumpEvents.length, 1);
  assert.ok(s.player.vy < 0 && s.player.vy >= JUMP_VY_PX_S);
});

test('NT-4: yayli basamak super ziplama + bonus verir; kirilan basamak 1 kullanimda silinir', () => {
  const s = createTowerGame(15, { stageIndex: 1 });
  s.platforms = [
    {
      id: 300,
      type: PLATFORM_TYPES.SPRING,
      x: s.player.x - 50,
      y: 350,
      w: 100,
      h: 14,
      vx: 0,
      broken: false,
      springPulseMs: 0,
    },
  ];
  s.player.y = 350 - s.player.radius - 3;
  s.player.vy = 220;

  updateTower(s, 16, [{ type: 'aim', x: s.player.x, y: 300 }]);
  assert.equal(s.jumpEvents.length, 1);
  assert.equal(s.jumpEvents[0].type, PLATFORM_TYPES.SPRING);
  assert.ok(s.player.vy < JUMP_VY_PX_S && s.player.vy >= SPRING_VY_PX_S - 1);
  assert.equal(s.bonusScore, SPRING_BONUS_SCORE);

  const f = createTowerGame(16, { stageIndex: 2 });
  f.platforms = [
    {
      id: 301,
      type: PLATFORM_TYPES.FRAGILE,
      x: f.player.x - 50,
      y: 360,
      w: 100,
      h: 14,
      vx: 0,
      broken: false,
      springPulseMs: 0,
    },
  ];
  f.player.y = 360 - f.player.radius - 3;
  f.player.vy = 220;
  updateTower(f, 16, [{ type: 'aim', x: f.player.x, y: 300 }]);
  assert.equal(f.breakEvents.length, 1);
  assert.equal(f.platforms.some((pl) => pl.id === 301), false);
});

test('NT-5: zirve platformuna basinca victory olur, SUMMIT_CLEAR_BONUS eklenir ve oyun durur', () => {
  const s = createTowerGame(25, { stageIndex: 0 });
  const summitPlat = {
    id: 999,
    type: PLATFORM_TYPES.SUMMIT,
    x: s.bounds.minX + 12,
    y: s.summitY,
    w: s.bounds.width - 24,
    h: 20,
    vx: 0,
    broken: false,
    springPulseMs: 0,
  };
  s.platforms = [summitPlat];
  s.summitSpawned = true;
  s.player.y = s.summitY - s.player.radius - 3;
  s.player.vy = 220;

  updateTower(s, 20, [{ type: 'aim', x: s.player.x, y: 300 }]);
  assert.equal(s.victory, true);
  assert.equal(s.gameOver, false);
  assert.equal(s.floor, s.targetFloors);
  assert.equal(s.progress, 1);
  assert.equal(s.bonusScore, SUMMIT_CLEAR_BONUS);
  assert.equal(s.victoryEvents.length, 1);
  assert.equal(s.victoryEvents[0].stageName, 'Galata Kulesi');

  // Victory sonrasi zaman ilerlemez; restart ile sonraki kuleye gecilebilir
  const frozen = s.timeMs;
  updateTower(s, 200, []);
  assert.equal(s.timeMs, frozen);

  updateTower(s, 0, [{ type: 'restart', seed: 55, stageIndex: 1 }]);
  assert.equal(s.victory, false);
  assert.equal(s.stageIndex, 1);
  assert.equal(s.stage.id, 'izmir');
});

test('NT-6: yildiz toplama kombo verir, asagi dusunce gameOver olur ve restart sifirlar', () => {
  const s = createTowerGame(31, { stageIndex: 0 });
  s.stars = [
    { id: 401, x: s.player.x, y: s.player.y - 10, radius: 12, phase: 0, collected: false },
    { id: 402, x: s.player.x, y: s.player.y - 40, radius: 12, phase: 0, collected: false },
  ];
  s.player.vy = -300;
  updateTower(s, 120, [{ type: 'aim', x: s.player.x, y: 300 }]);
  assert.equal(s.starsCollected, 2);
  assert.equal(s.bonusScore, STAR_BASE_SCORE * 1 + STAR_BASE_SCORE * 2);

  s.platforms = [];
  s.player.y = s.cameraY + s.height + FALL_OUT_MARGIN_PX + 20;
  s.player.vy = 300;
  updateTower(s, 32, []);
  assert.equal(s.gameOver, true);

  updateTower(s, 0, [{ type: 'restart', seed: 99 }]);
  assert.equal(s.gameOver, false);
  assert.equal(s.score, 0);
  assert.equal(s.seed, 99);
});

test('NT-7: bolum zorluklari artar, ilk %15 isinmada hareketli/kirilan cikmaz ve zirveye kadar basamak uretilir', () => {
  const g = getStageSpec(0);
  const b = getStageSpec(2);
  assert.ok(b.platformWidth < g.platformWidth);
  assert.ok(b.movingSpeedPxS > g.movingSpeedPxS);

  const warm = getStageStepConfig(b, 0.05);
  const late = getStageStepConfig(b, 0.8);
  assert.equal(warm.movingChance, 0);
  assert.equal(warm.fragileChance, 0);
  assert.ok(late.movingChance > 0 && late.fragileChance > 0);
  assert.ok(late.platformWidth >= PLATFORM_MIN_WIDTH_PX);

  // Galata boyunca kamerayi zirveye cek -> SUMMIT platformu uretilmeli
  const s = createTowerGame(123, { stageIndex: 0 });
  s.cameraY = s.summitY;
  updateTower(s, 16, []);
  assert.equal(s.summitSpawned, true);
  assert.ok(s.platforms.some((pl) => pl.type === PLATFORM_TYPES.SUMMIT));
});
