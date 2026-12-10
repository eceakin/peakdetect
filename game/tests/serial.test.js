import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createAimMapper } from '../aim_map.js';
import { createGame, update, ENEMY_TYPES, GOLEM_RADIUS } from '../game_logic.js';
import {
  AIM_PERIOD_MS,
  SERIAL_BAUD_RATE,
  createLineSplitter,
  createSerialProcessor,
  createSerialConnection,
  buildReplaySchedule,
  createReplayPlayer,
  isWebSerialSupported,
  WEB_SERIAL_UNSUPPORTED_MSG,
} from '../serial.js';
import { createInputHub } from '../input.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const encoder = new TextEncoder();

test('satir bolucu: parca parca gelen baytlar, CRLF bolunmesi ve flush', () => {
  const lines = [];
  const splitter = createLineSplitter((line) => lines.push(line));

  // Parca parca gelen baytlar ve CRLF siniri iki parca arasina bolunmus
  splitter.push(encoder.encode('BOOT,0.1.0,'));
  assert.deepEqual(lines, []);

  splitter.push(encoder.encode('POWERON,0x70\r'));
  assert.deepEqual(lines, []);

  splitter.push(encoder.encode('\nCFG,MED\r\nAIM,10,-20\nEVT,WEB'));
  assert.deepEqual(lines, [
    'BOOT,0.1.0,POWERON,0x70',
    'CFG,MED',
    'AIM,10,-20',
  ]);

  // Son satir '\n' olmadan akis biterse flush() ile cikartilir
  splitter.push(encoder.encode(',620,1000,12'));
  assert.equal(lines.length, 3);
  splitter.flush();
  assert.deepEqual(lines, [
    'BOOT,0.1.0,POWERON,0x70',
    'CFG,MED',
    'AIM,10,-20',
    'EVT,WEB,620,1000,12',
  ]);
});

test('BOOT sonrasi nisan bilinmiyor sayilir, ilk AIM ekran ortasina recenter yapar', () => {
  const aimMapper = createAimMapper({ width: 960, height: 600, pxPerDeg: 10 });
  const events = [];
  const proc = createSerialProcessor({
    aimMapper,
    onEvent: (ev) => events.push(ev),
  });

  // Ilk AIM ortalar, ikinci AIM saga kaydirir (+10° = +100 px)
  proc.processLine('AIM,0,0');
  proc.processLine('AIM,100,0');
  assert.equal(proc.isAimKnown(), true);
  assert.deepEqual(events.at(-1), { type: 'aim', x: 580, y: 300 });

  // Oyun ortasinda BOOT gelince nisan bilinmiyor olur; oyun olayi (restart vb.) uretilmez
  const beforeCount = events.length;
  proc.processLine('BOOT,0.1.0,SW,0x70');
  assert.equal(proc.isAimKnown(), false);
  assert.equal(events.length, beforeCount);

  // BOOT sonrasi ilk AIM acisi ne olursa olsun ekran ortasina (480, 300) recenter edilir
  proc.processLine('AIM,-250,120');
  assert.equal(proc.isAimKnown(), true);
  assert.deepEqual(events.at(-1), { type: 'aim', x: 480, y: 300 });

  // Sonraki AIM bu yeni sifir noktasina gore hareket eder (+5° yaw = +50 px)
  proc.processLine('AIM,-200,120');
  assert.deepEqual(events.at(-1), { type: 'aim', x: 530, y: 300 });
});

test('CAL,OK hemen ortalar ve sonraki ilk AIM yeni sifir noktasi olur; CAL,FAIL de sifirlar', () => {
  const aimMapper = createAimMapper({ width: 960, height: 600, pxPerDeg: 10 });
  const events = [];
  const proc = createSerialProcessor({
    aimMapper,
    onEvent: (ev) => events.push(ev),
  });

  proc.processLine('AIM,0,0');
  proc.processLine('AIM,150,-50');
  assert.deepEqual(events.at(-1), { type: 'aim', x: 630, y: 350 });

  // CAL,OK gelince hemen ortala ve onceki AIM'i gecersiz kil
  proc.processLine('CAL,OK,-34,12,7');
  assert.equal(proc.isAimKnown(), false);
  assert.deepEqual(events.at(-1), { type: 'aim', x: 480, y: 300 });

  // Sonraki ilk AIM yeni sifir noktasini kurar (sicrama yok)
  proc.processLine('AIM,300,100');
  assert.equal(proc.isAimKnown(), true);
  assert.deepEqual(events.at(-1), { type: 'aim', x: 480, y: 300 });

  // CAL,FAIL de onceki AIM'i gecersiz kilar (protocol.md)
  proc.processLine('AIM,350,100');
  assert.deepEqual(events.at(-1), { type: 'aim', x: 530, y: 300 });
  proc.processLine('CAL,FAIL,0,0,0');
  assert.equal(proc.isAimKnown(), false);
  proc.processLine('AIM,-100,0');
  assert.deepEqual(events.at(-1), { type: 'aim', x: 480, y: 300 });
});

test('EVT ondan onceki son AIM konumunu kullanir (ayni karede gelen sonraki AIM etkilemez)', () => {
  const aimMapper = createAimMapper({ width: 960, height: 600, pxPerDeg: 10 });
  const events = [];
  const proc = createSerialProcessor({
    aimMapper,
    onEvent: (ev) => events.push(ev),
  });

  // 1) AIM1: (480, 300) -> AIM2: (680, 200) -> EVT -> AIM3: (280, 400)
  proc.processLine('AIM,0,0');
  proc.processLine('AIM,200,100');
  proc.processLine('EVT,FIRE,2310,48215,54');
  proc.processLine('AIM,-200,-100');

  const spellEv = events.find((e) => e.type === 'spell');
  assert.deepEqual(spellEv, {
    type: 'spell',
    gesture: 'FIRE',
    via: 'card',
    x: 680,
    y: 200,
  });

  // 2) game_logic ile uctan uca dogrulama: ayni karede AIM2, EVT, AIM3 geldiginde
  //    FIRE buyusu AIM2 (680, 200) konumundaki golemi vurur (AIM3'te degil)
  const game = createGame(42, { width: 960, height: 600 });
  game.enemies.push({
    id: 99,
    type: ENEMY_TYPES.GOLEM,
    x: 680,
    y: 200,
    radius: GOLEM_RADIUS,
    speed: 0,
    score: 150,
    ageMs: 0,
    phase: 0,
  });

  update(game, 16, events);
  assert.equal(game.enemies.length, 0, 'EVT oncesindeki son AIM konumundaki golem vurulmali');
  assert.equal(game.score, 150);
  // Nisangah ise kare sonundaki en guncel AIM3 konumunda kalmali
  assert.equal(game.aim.x, 280);
  assert.equal(game.aim.y, 400);
});

test('BOOT sonrasi AIM gelmeden gelen EVT eski (pre-BOOT) konumu tasimaz', () => {
  const aimMapper = createAimMapper({ width: 960, height: 600, pxPerDeg: 10 });
  const events = [];
  const proc = createSerialProcessor({
    aimMapper,
    onEvent: (ev) => events.push(ev),
  });

  proc.processLine('AIM,0,0');
  proc.processLine('AIM,200,0');
  proc.processLine('BOOT,0.1.0,POWERON,0x70');
  proc.processLine('EVT,ICE,1450,500,20');

  assert.deepEqual(events.at(-1), { type: 'spell', gesture: 'ICE', via: 'card' });
});

test('satir sayaclari (gecerli/atlanan/bozuk) ve son sistem satiri dogru izlenir', () => {
  const aimMapper = createAimMapper();
  const sysLines = [];
  const proc = createSerialProcessor({
    aimMapper,
    onSystemLine: (line) => sysLines.push(line),
  });

  proc.processLine('');                                         // bos -> sayilmaz
  proc.processLine('ets Jul 29 2019 12:21:46');                 // ROM -> atlanan
  proc.processLine('# bring-up notu');                          // "# " -> atlanan
  proc.processLine('BOOT,0.1.0,POWERON,0x70');                  // gecerli + sistem
  proc.processLine('CFG,MED');                                  // gecerli + sistem
  proc.processLine('AIM,0,0');                                  // gecerli (sistem degil)
  proc.processLine('STAT,612,0,0');                             // gecerli (sistem degil)
  proc.processLine('BOZUK,SATIR,123');                          // bozuk
  proc.processLine('AIM,9999,0');                               // aralik disi -> bozuk
  proc.processLine('ERR,I2C');                                  // gecerli + sistem

  assert.deepEqual(proc.getStats(), {
    valid: 5,
    skipped: 2,
    corrupt: 2,
  });
  assert.equal(proc.getLastSystemLine(), 'ERR,I2C');
  assert.deepEqual(sysLines, [
    'BOOT,0.1.0,POWERON,0x70',
    'CFG,MED',
    'ERR,I2C',
  ]);
});

test('oynatma zamanlamasi: her AIM 20 ms ilerler, EVT onceki AIM ile ayni anda oynatilir', () => {
  const sample = [
    'BOOT,0.1.0,POWERON,0x70',
    'CFG,MED',
    '# yorum',
    'AIM,0,0',
    'AIM,10,0',
    'EVT,WEB,620,1000,12',
    'BOZUK',
    'AIM,20,0',
    'AIM,30,0',
  ].join('\r\n');

  const schedule = buildReplaySchedule(sample, AIM_PERIOD_MS);
  assert.equal(schedule.aimCount, 4);
  assert.equal(schedule.totalDurationMs, 60);
  assert.deepEqual(schedule.items, [
    { line: 'BOOT,0.1.0,POWERON,0x70', timeMs: 0 },
    { line: 'CFG,MED', timeMs: 0 },
    { line: '# yorum', timeMs: 0 },
    { line: 'AIM,0,0', timeMs: 0 },
    { line: 'AIM,10,0', timeMs: 20 },
    { line: 'EVT,WEB,620,1000,12', timeMs: 20 },
    { line: 'BOZUK', timeMs: 20 },
    { line: 'AIM,20,0', timeMs: 40 },
    { line: 'AIM,30,0', timeMs: 60 },
  ]);

  // Sahte saat ve zamanlayici ile deterministik oynatma testi
  let fakeNow = 1000;
  let nextId = 1;
  const timers = new Map();
  const delivered = [];
  let doneCalled = false;

  const player = createReplayPlayer(schedule, {
    now: () => fakeNow,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, fireAt: fakeNow + ms });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id);
    },
    onLine: (line, timeMs) => {
      delivered.push({ line, timeMs, actualElapsed: fakeNow - 1000 });
    },
    onDone: () => {
      doneCalled = true;
    },
  });

  player.start();
  assert.equal(player.isRunning(), true);
  assert.equal(delivered.length, 4); // t = 0 satirlarinin hepsi hemen geldi
  assert.equal(doneCalled, false);

  // 20 ms ilerle -> AIM,10,0 + EVT + BOZUK
  fakeNow += 20;
  for (const [id, t] of [...timers.entries()]) {
    if (t.fireAt <= fakeNow) {
      timers.delete(id);
      t.fn();
    }
  }
  assert.equal(delivered.length, 7);
  assert.equal(delivered[5].line, 'EVT,WEB,620,1000,12');
  assert.equal(delivered[5].actualElapsed, 20);

  // 40 ms daha ilerle -> t = 40 ve t = 60 satirlari, ardindan onDone
  fakeNow += 20;
  for (const [id, t] of [...timers.entries()]) {
    if (t.fireAt <= fakeNow) {
      timers.delete(id);
      t.fn();
    }
  }
  assert.equal(delivered.length, 8);
  assert.equal(doneCalled, false);

  fakeNow += 20;
  for (const [id, t] of [...timers.entries()]) {
    if (t.fireAt <= fakeNow) {
      timers.delete(id);
      t.fn();
    }
  }
  assert.equal(delivered.length, 9);
  assert.equal(doneCalled, true);
  assert.equal(player.isRunning(), false);
});

test('createReplayPlayer stop() kalan satirlari iptal eder', () => {
  const schedule = buildReplaySchedule('AIM,0,0\nAIM,10,0\nAIM,20,0\n');
  let cleared = 0;
  const received = [];
  let done = false;

  const player = createReplayPlayer(schedule, {
    now: () => 0,
    setTimer: () => 77,
    clearTimer: () => {
      cleared += 1;
    },
    onLine: (line) => received.push(line),
    onDone: () => {
      done = true;
    },
  });

  player.start();
  assert.deepEqual(received, ['AIM,0,0']);
  player.stop();
  assert.equal(player.isRunning(), false);
  assert.equal(cleared, 1);
  assert.equal(done, false);
});

test('game/samples/ornek_kayit.txt gecerli, atlanan ve bozuk satirlari icerir ve oynatilabilir', () => {
  const samplePath = join(__dirname, '..', 'samples', 'ornek_kayit.txt');
  const text = readFileSync(samplePath, 'utf8');
  const schedule = buildReplaySchedule(text);

  assert.equal(schedule.aimCount, 200);
  assert.equal(schedule.totalDurationMs, 199 * AIM_PERIOD_MS);

  const aimMapper = createAimMapper();
  const events = [];
  const proc = createSerialProcessor({
    aimMapper,
    onEvent: (ev) => events.push(ev),
  });

  for (const item of schedule.items) {
    proc.processLine(item.line);
  }

  const stats = proc.getStats();
  assert.equal(stats.skipped, 1);
  assert.equal(stats.corrupt, 1);
  assert.equal(stats.valid, 207); // BOOT + CFG + CAL + 4 EVT + 200 AIM
  assert.equal(proc.getLastSystemLine(), 'CAL,OK,-34,12,7');

  const spells = events.filter((e) => e.type === 'spell');
  assert.equal(spells.length, 4);
  assert.deepEqual(
    spells.map((s) => s.gesture),
    ['WEB', 'ICE', 'FIRE', 'WEB'],
  );
  // Her EVT gecerli bir son AIM konumu tasir
  for (const s of spells) {
    assert.equal(Number.isFinite(s.x), true);
    assert.equal(Number.isFinite(s.y), true);
  }
});

test('isWebSerialSupported tarayici destegini guvenle kontrol eder', () => {
  assert.equal(isWebSerialSupported({}), false);
  assert.equal(isWebSerialSupported({ serial: {} }), false);
  assert.equal(isWebSerialSupported({ serial: { requestPort() {} } }), true);
});

test('createSerialConnection: 115200 baud, DTR/RTS kapali ve baglanti kopmasinda uyari + geri donus', async () => {
  const calls = [];
  const chunks = [
    encoder.encode('BOOT,0.1.0,POWERON,0x70\nAIM,0,0\n'),
  ];
  let readIdx = 0;

  const mockPort = {
    async open(opts) {
      calls.push(['open', opts]);
    },
    async setSignals(sig) {
      calls.push(['setSignals', sig]);
    },
    async close() {
      calls.push(['close']);
    },
    readable: {
      getReader() {
        return {
          async read() {
            if (readIdx < chunks.length) {
              return { value: chunks[readIdx++], done: false };
            }
            // Baglanti kopmasi benzetimi
            throw new Error('Device disconnected');
          },
          async cancel() {},
          releaseLock() {},
        };
      },
    },
  };

  const mockSerial = {
    async requestPort() {
      return mockPort;
    },
    addEventListener() {},
    removeEventListener() {},
  };

  const aimMapper = createAimMapper();
  const hub = createInputHub('Fare/klavye');
  const events = [];
  const warnings = [];
  const sysLines = [];
  hub.subscribe((ev) => events.push(ev));

  const conn = createSerialConnection({
    aimMapper,
    hub,
    serialApi: mockSerial,
    onSystemLine: (line) => sysLines.push(line),
    onWarning: (msg) => {
      if (msg) warnings.push(msg);
    },
  });

  const ok = await conn.connect();
  assert.equal(ok, true);
  // Okuma dongusunun kopmayi yakalamasi icin mikro-gorevleri bekle
  await new Promise((r) => setTimeout(r, 10));

  assert.deepEqual(calls[0], ['open', { baudRate: SERIAL_BAUD_RATE }]);
  assert.deepEqual(calls[1], [
    'setSignals',
    { dataTerminalReady: false, requestToSend: false },
  ]);
  assert.deepEqual(sysLines, ['BOOT,0.1.0,POWERON,0x70']);
  assert.deepEqual(events, [{ type: 'aim', x: 480, y: 300 }]);
  assert.equal(conn.isConnected(), false);
  assert.equal(hub.getSource(), 'Fare/klavye');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /koptu/i);
});

test('satir bolucu reset() yarim kalmis cok-baytli UTF-8 durumunu da temizler', () => {
  const lines = [];
  const splitter = createLineSplitter((line) => lines.push(line));

  // Yarim kalmis 2-baytli UTF-8 dizisi (0xC3 tek basina)
  splitter.push(new Uint8Array([0xC3]));
  splitter.reset();

  // Yeni baglantidan gelen ilk satir temiz baslamali (\uFFFD sizmamali)
  splitter.push(encoder.encode('BOOT,0.1.0,POWERON,0x70\n'));
  assert.deepEqual(lines, ['BOOT,0.1.0,POWERON,0x70']);
});

test('createSerialConnection: cift kopma (disconnect olayi + okuma hatasi) tek uyari uretir ve kasitli kesmede uyari vermez', async () => {
  const listeners = new Map();
  let rejectRead = null;

  const mockPort = {
    async open() {},
    async setSignals() {},
    async close() {},
    readable: {
      getReader() {
        return {
          read() {
            return new Promise((_, reject) => {
              rejectRead = reject;
            });
          },
          async cancel() {
            // Iptal sirasinda mikro-gorev gecikmesi benzetimi
            await Promise.resolve();
          },
          releaseLock() {},
        };
      },
    },
  };

  const mockSerial = {
    async requestPort() {
      return mockPort;
    },
    addEventListener(name, fn) {
      listeners.set(name, fn);
    },
    removeEventListener(name) {
      listeners.delete(name);
    },
  };

  const aimMapper = createAimMapper();
  const hub = createInputHub('Fare/klavye');
  const warnings = [];
  const stateChanges = [];

  const conn = createSerialConnection({
    aimMapper,
    hub,
    serialApi: mockSerial,
    onStateChange: (s) => stateChanges.push(s.connected),
    onWarning: (msg) => {
      if (msg) warnings.push(msg);
    },
  });

  // 1) Ayni anda hem disconnect eventi hem reader.read() hatasi gelirse tek uyari
  assert.equal(await conn.connect(), true);
  listeners.get('disconnect')?.({ target: mockPort });
  rejectRead(new Error('Device lost'));
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(conn.isConnected(), false);
  assert.equal(hub.getSource(), 'Fare/klavye');
  assert.equal(warnings.length, 1);
  assert.deepEqual(stateChanges, [true, false]);

  // 2) Kasitli disconnect() sirasinda kopma uyarisi uretilmez
  warnings.length = 0;
  stateChanges.length = 0;
  assert.equal(await conn.connect(), true);
  const discPromise = conn.disconnect();
  rejectRead(new Error('Cancelled'));
  await discPromise;
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(conn.isConnected(), false);
  assert.equal(hub.getSource(), 'Fare/klavye');
  assert.equal(warnings.length, 0);
  assert.deepEqual(stateChanges, [true, false]);
});

test('createSerialConnection: Web Serial desteksiz tarayicida aciklayici uyari verir', async () => {
  const warnings = [];
  const conn = createSerialConnection({
    aimMapper: createAimMapper(),
    hub: createInputHub('Fare/klavye'),
    serialApi: {},
    onWarning: (msg) => warnings.push(msg),
  });

  const ok = await conn.connect();
  assert.equal(ok, false);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0], WEB_SERIAL_UNSUPPORTED_MSG);
});

test('createSerialProcessor BOOT ve AIMMODE satirlarini ilgili geri cagrimlara iletir', () => {
  const boots = [];
  const acks = [];
  const proc = createSerialProcessor({
    aimMapper: createAimMapper(),
    onBoot: (parsed) => boots.push(parsed),
    onAimMode: (free) => acks.push(free),
  });

  proc.processLine('BOOT,0.1.0,POWERON,0x70');
  proc.processLine('AIMMODE,FREE');
  proc.processLine('AIMMODE,HOLD');
  proc.processLine('AIMMODE,INVALID');

  assert.equal(boots.length, 1);
  assert.equal(boots[0].reset, 'POWERON');
  assert.deepEqual(acks, [true, false]);
  assert.deepEqual(proc.getStats(), { valid: 3, skipped: 0, corrupt: 1 });
});

test('createSerialConnection sendLine: bagliyken \\n ile yazar, bagli degilken yazmaz, hatada onWarning verir', async () => {
  const written = [];
  let failNextWrite = false;
  let releaseCount = 0;
  let resolveRead = null;
  const decoder = new TextDecoder();

  const mockPort = {
    async open() {},
    async setSignals() {},
    async close() {},
    readable: {
      getReader() {
        return {
          read() {
            return new Promise((resolve) => {
              resolveRead = resolve;
            });
          },
          async cancel() {
            if (resolveRead) resolveRead({ value: undefined, done: true });
          },
          releaseLock() {},
        };
      },
    },
    writable: {
      getWriter() {
        return {
          async write(bytes) {
            if (failNextWrite) {
              failNextWrite = false;
              throw new Error('Write failed');
            }
            written.push(decoder.decode(bytes));
          },
          releaseLock() {
            releaseCount += 1;
          },
        };
      },
    },
  };

  const mockSerial = {
    async requestPort() {
      return mockPort;
    },
    addEventListener() {},
    removeEventListener() {},
  };

  const warnings = [];
  const boots = [];
  const acks = [];
  const conn = createSerialConnection({
    aimMapper: createAimMapper(),
    hub: createInputHub('Fare/klavye'),
    serialApi: mockSerial,
    onBoot: (p) => boots.push(p),
    onAimMode: (free) => acks.push(free),
    onWarning: (msg) => {
      if (msg) warnings.push(msg);
    },
  });

  // Bagli degilken gondermez ve uyari vermez
  assert.equal(await conn.sendLine('AIMMODE,FREE'), false);
  assert.deepEqual(written, []);
  assert.deepEqual(warnings, []);

  assert.equal(await conn.connect(), true);
  assert.equal(await conn.sendLine('AIMMODE,FREE'), true);
  assert.equal(await conn.sendLine('AIMMODE,HOLD\n'), true);
  assert.deepEqual(written, ['AIMMODE,FREE\n', 'AIMMODE,HOLD\n']);
  assert.equal(releaseCount, 2);

  // Yazma hatasi yakalanir, onWarning ile bildirilir, oyun durmaz
  failNextWrite = true;
  assert.equal(await conn.sendLine('AIMMODE,FREE'), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Write failed/);
  assert.equal(releaseCount, 3);

  // Gelen BOOT ve AIMMODE satirlari iletilir
  resolveRead({ value: encoder.encode('BOOT,0.1.0,SW,0x70\nAIMMODE,FREE\n'), done: false });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(boots.length, 1);
  assert.deepEqual(acks, [true]);

  await conn.disconnect();
  assert.equal(await conn.sendLine('AIMMODE,HOLD'), false);
});

test('createSerialConnection: yazma surerken disconnect/kopma kilidi birakir, port kapanir ve yeniden baglanilir', async () => {
  const written = [];
  let isOpen = false;
  let writableLocked = false;
  let rejectPendingWrite = null;
  let resolveRead = null;
  let disconnectListener = null;
  const decoder = new TextDecoder();

  const mockPort = {
    async open() {
      if (isOpen) throw new Error('The port is already open');
      isOpen = true;
    },
    async setSignals() {},
    async close() {
      if (writableLocked) {
        throw new TypeError('Cannot close a port with locked streams');
      }
      isOpen = false;
    },
    readable: {
      getReader() {
        return {
          read() {
            return new Promise((resolve) => {
              resolveRead = resolve;
            });
          },
          async cancel() {
            if (resolveRead) {
              const r = resolveRead;
              resolveRead = null;
              r({ value: undefined, done: true });
            }
          },
          releaseLock() {},
        };
      },
    },
    writable: {
      getWriter() {
        if (writableLocked) {
          throw new TypeError('WritableStream is locked');
        }
        writableLocked = true;
        return {
          write(bytes) {
            const text = decoder.decode(bytes);
            if (text === 'AIMMODE,HOLD\n') {
              return new Promise((_, reject) => {
                rejectPendingWrite = reject;
              });
            }
            written.push(text);
            return Promise.resolve();
          },
          async abort() {
            if (rejectPendingWrite) {
              const r = rejectPendingWrite;
              rejectPendingWrite = null;
              r(new Error('Aborted'));
            }
          },
          releaseLock() {
            writableLocked = false;
          },
        };
      },
    },
  };

  const mockSerial = {
    async requestPort() {
      return mockPort;
    },
    addEventListener(name, fn) {
      if (name === 'disconnect') disconnectListener = fn;
    },
    removeEventListener(name, fn) {
      if (name === 'disconnect' && disconnectListener === fn) disconnectListener = null;
    },
  };

  const warnings = [];
  const conn = createSerialConnection({
    aimMapper: createAimMapper(),
    hub: createInputHub('Fare/klavye'),
    serialApi: mockSerial,
    onWarning: (msg) => {
      if (msg) warnings.push(msg);
    },
  });

  // 1) Kasitli disconnect yazma surerken: kilit serbest kalir, port kapanir, uyari cikmaz
  assert.equal(await conn.connect(), true);
  const inFlight1 = conn.sendLine('AIMMODE,HOLD');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(writableLocked, true);

  await conn.disconnect();
  assert.equal(await inFlight1, false);
  assert.equal(writableLocked, false);
  assert.equal(isOpen, false);
  assert.deepEqual(warnings, []);

  // 2) Yeniden baglanip yazma: "already open" veya "locked" hatasi olmaz
  assert.equal(await conn.connect(), true);
  assert.equal(await conn.sendLine('AIMMODE,FREE'), true);
  assert.deepEqual(written, ['AIMMODE,FREE\n']);

  // 3) Beklenmedik kopma yazma surerken: yalnizca kopma uyarisi cikar, oyun cokmez
  const inFlight2 = conn.sendLine('AIMMODE,HOLD');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(writableLocked, true);

  disconnectListener({ target: mockPort });
  assert.equal(await inFlight2, false);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(writableLocked, false);
  assert.equal(isOpen, false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /koptu/i);
});
