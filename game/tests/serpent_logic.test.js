// serpent_logic.test.js - Neon Serpent saf oyun mantigi testleri.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BASE_SPEED_PX_S,
  COMBO_MAX_MULT,
  COMBO_WINDOW_MS,
  HAZARD_ACTIVE_LIFE_MS,
  HAZARD_ARMING_MS,
  HAZARD_MAX_COUNT,
  INITIAL_HAZARD_DELAY_MS,
  INITIAL_SEGMENTS,
  INVULN_DURATION_MS,
  LEVEL_DURATION_MS,
  MAX_SEGMENTS,
  MAX_SPEED_PX_S,
  ORB_NORMAL_GROW,
  ORB_NORMAL_SCORE,
  ORB_SUPER_LIFE_MS,
  ORB_SUPER_SCORE,
  ORB_TYPES,
  SEGMENT_SPACING_PX,
  SERPENT_MAX_LIVES,
  createSerpentGame,
  getLevelConfig,
  updateSerpent,
  wrapAngle,
} from '../serpent_logic.js';

test('NS-1: ayni tohum ayni baslangic ve kure konumlarini uretir', () => {
  const a = createSerpentGame(42);
  const b = createSerpentGame(42);
  const c = createSerpentGame(99);

  assert.deepEqual(a.orbs, b.orbs);
  assert.notDeepEqual(a.orbs, c.orbs);
  assert.equal(a.segments.length, INITIAL_SEGMENTS);
  assert.equal(a.lives, SERPENT_MAX_LIVES);
});

test('NS-2: yilan imlece dogru yumusakca doner ve segment araligini korur', () => {
  const s = createSerpentGame(7);
  const headStart = { ...s.segments[0] };

  // Imleci tam asagi (90 derece) koy; tek 16 ms adimda aninda 90 derece donmemeli
  updateSerpent(s, 16, [{ type: 'aim', x: headStart.x, y: headStart.y + 200 }]);
  assert.ok(s.angle > 0 && s.angle < Math.PI / 2, 'donus yumusak olmali');

  // Bircok adim sonra asagi yone hizalanmis olmali
  for (let i = 0; i < 30; i += 1) {
    updateSerpent(s, 16, [{ type: 'aim', x: s.segments[0].x, y: s.segments[0].y + 200 }]);
  }
  assert.ok(Math.abs(s.angle - Math.PI / 2) < 0.2, 'asagi yone donmus olmali');

  // Segment arasi mesafeler SEGMENT_SPACING_PX civarinda olmali
  for (let i = 1; i < s.segments.length; i += 1) {
    const dx = s.segments[i - 1].x - s.segments[i].x;
    const dy = s.segments[i - 1].y - s.segments[i].y;
    const d = Math.hypot(dx, dy);
    assert.ok(d <= SEGMENT_SPACING_PX + 0.01, `segment ${i} mesafesi tasmamali`);
  }
});

test('NS-3: kure yeme puan, buyume, kombo carpani ve eatEvents uretir', () => {
  const s = createSerpentGame(10);
  const head = s.segments[0];

  // Dogrudan basinin onune bir normal, sonra bir super kure yerlestir
  s.orbs = [
    {
      id: 100,
      type: ORB_TYPES.NORMAL,
      x: head.x + 16,
      y: head.y,
      radius: 11,
      points: ORB_NORMAL_SCORE,
      grow: ORB_NORMAL_GROW,
      ageMs: 0,
      lifeMs: 0,
      phase: 0,
    },
    {
      id: 101,
      type: ORB_TYPES.SUPER,
      x: head.x + 48,
      y: head.y,
      radius: 15,
      points: ORB_SUPER_SCORE,
      grow: 5,
      ageMs: 0,
      lifeMs: ORB_SUPER_LIFE_MS,
      phase: 0,
    },
  ];

  // Ilk kureyi ye (x1)
  updateSerpent(s, 20, [{ type: 'aim', x: head.x + 300, y: head.y }]);
  assert.equal(s.eatEvents.length, 1);
  assert.equal(s.eatEvents[0].combo, 1);
  assert.equal(s.score, ORB_NORMAL_SCORE);
  assert.equal(s.targetSegments, INITIAL_SEGMENTS + ORB_NORMAL_GROW);

  // Kombo suresi dolmadan ikinci (super) kureye ulas (x2)
  let ateSecond = false;
  for (let i = 0; i < 15; i += 1) {
    updateSerpent(s, 20, [{ type: 'aim', x: head.x + 300, y: head.y }]);
    if (s.eatEvents.some((e) => e.type === ORB_TYPES.SUPER)) {
      ateSecond = true;
      assert.equal(s.eatEvents[0].combo, 2);
      assert.equal(s.eatEvents[0].points, ORB_SUPER_SCORE * 2);
      break;
    }
  }
  assert.equal(ateSecond, true, 'super kure komboyla yenmeli');

  // Kombo penceresi gecince kombo sifirlanir
  s.comboCount = COMBO_MAX_MULT;
  s.comboTimerMs = 100;
  s.orbs = [];
  updateSerpent(s, COMBO_WINDOW_MS + 50, [{ type: 'aim', x: s.segments[0].x + 20, y: s.segments[0].y }]);
  assert.equal(s.comboCount, 0);
});

test('NS-4: arena duvarina carpma can goturur, yilani iceri yansitir ve dokunulmazlik verir', () => {
  const s = createSerpentGame(12);
  s.orbs = [];
  // Basi sag duvara cok yakin koy ve saga sur
  s.segments[0].x = s.bounds.maxX - 13;
  s.segments[0].y = (s.bounds.minY + s.bounds.maxY) / 2;
  s.angle = 0;

  updateSerpent(s, 40, [{ type: 'aim', x: s.width, y: s.segments[0].y }]);
  assert.equal(s.lives, SERPENT_MAX_LIVES - 1);
  assert.equal(s.damageEvents.length, 1);
  assert.equal(s.damageEvents[0].reason, 'wall');
  assert.ok(s.invulnMs > 0, 'dokunulmazlik baslamali');
  assert.ok(Math.cos(s.angle) < 0, 'duvardan iceri yansimali');

  // Dokunulmazlik surerken tekrar duvara degse de can gitmemeli
  s.segments[0].x = s.bounds.maxX - 13;
  s.angle = 0;
  updateSerpent(s, 40, [{ type: 'aim', x: s.width, y: s.segments[0].y }]);
  assert.equal(s.lives, SERPENT_MAX_LIVES - 1);
  assert.equal(s.damageEvents.length, 0);
});

test('NS-5: tuzak arming fazinda zarar vermez; aktif olunca carpmada can goturur ve silinir', () => {
  const s = createSerpentGame(21);
  const head = s.segments[0];

  // Tam basinin onune arming fazinda tuzak koy
  s.hazards.push({
    id: 500,
    x: head.x + 12,
    y: head.y,
    radius: 17,
    phase: 'arming',
    ageMs: 0,
    armingMs: HAZARD_ARMING_MS,
    activeLifeMs: HAZARD_ACTIVE_LIFE_MS,
    spin: 0,
  });

  updateSerpent(s, 20, [{ type: 'aim', x: head.x + 200, y: head.y }]);
  assert.equal(s.lives, SERPENT_MAX_LIVES, 'arming fazinda can gitmemeli');
  assert.equal(s.hazards.length, 1);

  // Aktif yap ve basinin onune al
  s.hazards[0].phase = 'active';
  s.hazards[0].x = s.segments[0].x + 10;
  s.hazards[0].y = s.segments[0].y;

  updateSerpent(s, 20, [{ type: 'aim', x: s.segments[0].x + 200, y: s.segments[0].y }]);
  assert.equal(s.lives, SERPENT_MAX_LIVES - 1);
  assert.equal(s.damageEvents[0].reason, 'hazard');
  assert.equal(s.hazards.length, 0, 'carpan tuzak silinmeli');
});

test('NS-6: can 0 olunca gameOver olur ve restart tum durumu sifirlar', () => {
  const s = createSerpentGame(33);
  s.lives = 1;
  s.score = 250;
  s.segments[0].x = s.bounds.maxX - 13;
  s.angle = 0;

  updateSerpent(s, 40, [{ type: 'aim', x: s.width, y: s.segments[0].y }]);
  assert.equal(s.lives, 0);
  assert.equal(s.gameOver, true);

  const frozenTime = s.timeMs;
  updateSerpent(s, 200, [{ type: 'aim', x: 100, y: 100 }]);
  assert.equal(s.timeMs, frozenTime, 'gameOver sonrasi zaman ilerlememeli');

  updateSerpent(s, 0, [{ type: 'restart', seed: 77 }]);
  assert.equal(s.gameOver, false);
  assert.equal(s.lives, SERPENT_MAX_LIVES);
  assert.equal(s.score, 0);
  assert.equal(s.seed, 77);
  assert.equal(s.segments.length, INITIAL_SEGMENTS);
});

test('NS-7: kendi kuyruguna carpma can goturur ve kuyrugu kisaltir', () => {
  const s = createSerpentGame(55);
  // Gercekci bir kapali halka dizilimi olustur (kuyruk gercek segment araliginda)
  const cx = 480;
  const cy = 320;
  const r = 38;
  const count = 24;
  s.targetSegments = count;
  s.segments = [];
  for (let i = 0; i < count; i += 1) {
    const theta = (i * SEGMENT_SPACING_PX) / r;
    s.segments.push({
      x: cx + Math.cos(theta) * r,
      y: cy + Math.sin(theta) * r,
    });
  }
  // Bas (theta=0) halka uzerindeki ~24. segmente (theta ~ 2*PI) dogru ilerlesin
  s.angle = -Math.PI / 2;

  updateSerpent(s, 20, [{ type: 'aim', x: s.segments[0].x, y: s.segments[0].y - 200 }]);
  assert.equal(s.lives, SERPENT_MAX_LIVES - 1);
  assert.equal(s.damageEvents[0].reason, 'self');
  assert.ok(s.segments.length < count, 'carpmadan sonra kuyruk kisalmali');
});

test('NS-8: seviye artisi hiz ve tuzak hedeflerini sinirlar icinde yukseltir, tuzak zamanla dogar', () => {
  const l1 = getLevelConfig(1);
  const l3 = getLevelConfig(3);
  const l20 = getLevelConfig(20);

  assert.equal(l1.speedPxS, BASE_SPEED_PX_S);
  assert.ok(l3.speedPxS > l1.speedPxS);
  assert.equal(l20.speedPxS, MAX_SPEED_PX_S);
  assert.equal(l20.targetHazards, HAZARD_MAX_COUNT);

  const s = createSerpentGame(88);
  // Dairesel hareketle duvara carpmadan ilk tuzak suresini gecir
  s.invulnMs = 10000;
  updateSerpent(s, INITIAL_HAZARD_DELAY_MS + 100, [{ type: 'aim', x: 480, y: 300 }]);
  assert.ok(s.hazards.length >= 1, 'ilk tuzak dogmali');

  // Seviye 2'ye gecis
  updateSerpent(s, LEVEL_DURATION_MS, [{ type: 'aim', x: 480, y: 300 }]);
  assert.ok(s.level >= 2);
});

test('NS-9: super kure suresi dolunca kaybolur, segment sayisi MAX_SEGMENTS sinirini asmaz ve wrapAngle dogrudur', () => {
  assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-9);
  assert.ok(Math.abs(wrapAngle(-Math.PI * 3) - Math.PI) < 1e-9);

  const s = createSerpentGame(14);
  s.targetSegments = MAX_SEGMENTS + 50;
  s.orbs = [
    {
      id: 900,
      type: ORB_TYPES.SUPER,
      x: 100,
      y: 120,
      radius: 15,
      points: ORB_SUPER_SCORE,
      grow: 5,
      ageMs: ORB_SUPER_LIFE_MS - 10,
      lifeMs: ORB_SUPER_LIFE_MS,
      phase: 0,
    },
  ];
  s.invulnMs = INVULN_DURATION_MS;
  updateSerpent(s, 40, [{ type: 'aim', x: s.segments[0].x + 200, y: s.segments[0].y }]);
  assert.equal(s.orbs.some((o) => o.id === 900), false, 'suresi dolan super kure silinmeli');
  assert.equal(s.segments.length, MAX_SEGMENTS, 'segment sayisi MAX_SEGMENTS ile sinirli olmali');
});
