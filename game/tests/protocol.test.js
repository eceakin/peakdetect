import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLine,
  isRomBootLine,
  isBringupLine,
  LINE_MAX,
  AIM_YAW_MIN,
  AIM_YAW_MAX,
  AIM_PITCH_MIN,
  AIM_PITCH_MAX,
} from '../protocol.js';

test('docs/protocol.md icindeki tum gecerli ornek satirlar ayristirilir', () => {
  assert.deepEqual(parseLine('BOOT,0.1.0,POWERON,0x70'), {
    type: 'BOOT',
    fw: '0.1.0',
    reset: 'POWERON',
    imu_id: '0x70',
  });
  assert.deepEqual(parseLine('BOOT,0.1.0-rc1,TASK_WDT,NONE'), {
    type: 'BOOT',
    fw: '0.1.0-rc1',
    reset: 'TASK_WDT',
    imu_id: 'NONE',
  });

  assert.deepEqual(parseLine('CFG,MED'), { type: 'CFG', level: 'MED' });
  assert.deepEqual(parseLine('CFG,LOW'), { type: 'CFG', level: 'LOW' });
  assert.deepEqual(parseLine('CFG,HIGH'), { type: 'CFG', level: 'HIGH' });

  assert.deepEqual(parseLine('EVT,FIRE,2310,48215,54'), {
    type: 'EVT',
    gesture: 'FIRE',
    peak_mg: 2310,
    t_ms: 48215,
    margin_pct: 54,
  });
  assert.deepEqual(parseLine('EVT,WEB,620,51340,12'), {
    type: 'EVT',
    gesture: 'WEB',
    peak_mg: 620,
    t_ms: 51340,
    margin_pct: 12,
  });
  assert.deepEqual(parseLine('EVT,ICE,1450,0,-3'), {
    type: 'EVT',
    gesture: 'ICE',
    peak_mg: 1450,
    t_ms: 0,
    margin_pct: -3,
  });

  assert.deepEqual(parseLine('CAL,OK,-34,12,7'), {
    type: 'CAL',
    result: 'OK',
    bx: -34,
    by: 12,
    bz: 7,
  });
  assert.deepEqual(parseLine('CAL,FAIL,0,32767,-32768'), {
    type: 'CAL',
    result: 'FAIL',
    bx: 0,
    by: 32767,
    bz: -32768,
  });

  assert.deepEqual(parseLine('ERR,I2C'), { type: 'ERR', fault: 'I2C' });
  assert.deepEqual(parseLine('ERR,NVS'), { type: 'ERR', fault: 'NVS' });

  assert.deepEqual(parseLine('STAT,612,0,0'), {
    type: 'STAT',
    loop_max_us: 612,
    overruns: 0,
    i2c_errors: 0,
  });

  assert.deepEqual(parseLine('AIM,0,0'), { type: 'AIM', yaw: 0, pitch: 0 });
  assert.deepEqual(parseLine('AIM,-125,40'), { type: 'AIM', yaw: -125, pitch: 40 });
  assert.deepEqual(parseLine('AIM,-1800,-900'), { type: 'AIM', yaw: -1800, pitch: -900 });
  assert.deepEqual(parseLine('AIM,1799,900'), { type: 'AIM', yaw: 1799, pitch: 900 });

  assert.deepEqual(parseLine('AIMMODE,FREE'), { type: 'AIMMODE', free: true });
  assert.deepEqual(parseLine('AIMMODE,HOLD'), { type: 'AIMMODE', free: false });
});

test('sondaki LF ve CRLF kabul edilir', () => {
  assert.deepEqual(parseLine('AIM,10,-20\n'), { type: 'AIM', yaw: 10, pitch: -20 });
  assert.deepEqual(parseLine('CFG,HIGH\r\n'), { type: 'CFG', level: 'HIGH' });
  assert.deepEqual(parseLine('AIMMODE,FREE\n'), { type: 'AIMMODE', free: true });
  assert.deepEqual(parseLine('AIMMODE,HOLD\r\n'), { type: 'AIMMODE', free: false });
});

test('AIM sinir degerleri ve aralik disi degerler', () => {
  assert.deepEqual(parseLine(`AIM,${AIM_YAW_MIN},${AIM_PITCH_MIN}`), {
    type: 'AIM',
    yaw: AIM_YAW_MIN,
    pitch: AIM_PITCH_MIN,
  });
  assert.deepEqual(parseLine(`AIM,${AIM_YAW_MAX},${AIM_PITCH_MAX}`), {
    type: 'AIM',
    yaw: AIM_YAW_MAX,
    pitch: AIM_PITCH_MAX,
  });

  assert.deepEqual(parseLine('AIM,-0,0'), { type: 'AIM', yaw: 0, pitch: 0 });
  assert.equal(Object.is(parseLine('AIM,-0,0').yaw, 0), true);
  assert.equal(parseLine('AIM,-1801,0'), null);
  assert.equal(parseLine('AIM,1800,0'), null);
  assert.equal(parseLine('AIM,0,-901'), null);
  assert.equal(parseLine('AIM,0,901'), null);
});

test('32-bit sinir degerleri, pdproto.py uyumu ve LINE_MAX denetimi', () => {
  assert.deepEqual(parseLine('STAT,4294967295,0,4294967295'), {
    type: 'STAT',
    loop_max_us: 4294967295,
    overruns: 0,
    i2c_errors: 4294967295,
  });
  assert.equal(parseLine('STAT,4294967296,0,0'), null);
  assert.equal(parseLine('STAT,0,4294967296,0'), null);
  assert.equal(parseLine('STAT,0,0,4294967296'), null);
  assert.equal(parseLine('STAT,-1,0,0'), null);

  assert.deepEqual(parseLine('EVT,WEB,0,4294967295,0'), {
    type: 'EVT',
    gesture: 'WEB',
    peak_mg: 0,
    t_ms: 4294967295,
    margin_pct: 0,
  });
  assert.equal(parseLine('EVT,WEB,100,4294967296,10'), null);
  assert.equal(parseLine('EVT,FIRE,2310,-5,54'), null);
  // pdproto.py ile ayni karar: peak_mg ve CAL bx/by/bz _INT olarak kabul edilir
  assert.deepEqual(parseLine('EVT,WEB,-1,100,10'), {
    type: 'EVT',
    gesture: 'WEB',
    peak_mg: -1,
    t_ms: 100,
    margin_pct: 10,
  });
  assert.deepEqual(parseLine('CAL,OK,32768,-32769,0'), {
    type: 'CAL',
    result: 'OK',
    bx: 32768,
    by: -32769,
    bz: 0,
  });

  // LINE_MAX = 64 ('\n' dahil) -> en fazla 63 karakterlik govde
  const fw63 = 'a'.repeat(LINE_MAX - 1 - 'BOOT,,POWERON,0x70'.length);
  const line63 = `BOOT,${fw63},POWERON,0x70`;
  assert.equal(line63.length, LINE_MAX - 1);
  assert.notEqual(parseLine(line63), null);

  const line64 = `BOOT,${fw63}a,POWERON,0x70`;
  assert.equal(line64.length, LINE_MAX);
  assert.equal(parseLine(line64), null);
});

test('"# " bring-up satirlari ve ESP32 ROM acilis satirlari null doner', () => {
  const bringupLines = [
    '# GPIO_ENABLE_REG=0x00000004',
    '# tick_reg ok',
  ];
  for (const s of bringupLines) {
    assert.equal(isBringupLine(s), true);
    assert.equal(parseLine(s), null);
  }

  const romLines = [
    'ets Jul 29 2019 12:21:46',
    'rst:0x1 (POWERON_RESET),boot:0x13 (SPI_FAST_FLASH_BOOT)',
    'configsip: 0, SPIWP:0xee',
    'clk_drv:0x00,q_drv:0x00,d_drv:0x00,cs0_drv:0x00,hd_drv:0x00,wp_drv:0x00',
    'mode:DIO, clock div:2',
    'load:0x3fff0030,len:1184',
    'entry 0x400805e4',
  ];
  for (const s of romLines) {
    assert.equal(isRomBootLine(s), true);
    assert.equal(parseLine(s), null);
  }
});

test('bos, bilinmeyen, bozuk satirlar ve gecersiz tipler null doner, istisna atmaz', () => {
  const badInputs = [
    '',
    '\n',
    '\r\n',
    '   ',
    'UNKNOWN,1,2',
    'BOOT,0.1.0,POWERON',                 // eksik alan
    'BOOT,0.1.0,POWERON,0x70,EXTRA',      // fazla alan
    'BOOT,0.1.0,POWERON,0x70 ',           // sonda bosluk
    'BOOT,0.1.0,POWERON,0x7g',            // kucuk/gecersiz hex
    'BOOT,0.1.0,POWERON,0x7a',            // kucuk harf hex
    'BOOT,0.1.0,POWERON,0x7',             // tek hane hex
    'BOOT,0.1.0,INVALID,0x70',            // bilinmeyen reset
    'EVT,WATER,100,200,10',               // bilinmeyen buyu
    'EVT,WEB,12.5,200,10',                // ondalik
    'EVT,WEB,100,200',                    // eksik alan
    'AIM,10',                             // eksik alan
    'AIM,10,20,30',                       // fazla alan
    'AIM,,0',                             // bos alan
    'AIM,+5,0',                           // + isareti
    'aim,0,0',                            // kucuk harf tur
    'AIM,10, 20',                         // bosluk
    'AIM,10.0,20',                        // ondalik
    'AIM,10abc,20',                       // sayi+harf
    'CFG,ULTRA',                          // gecersiz seviye
    'CAL,MAYBE,1,2,3',                    // gecersiz sonuc
    'ERR,BOOM',                           // gecersiz hata
    'STAT,10,20',                         // eksik alan
    'AIMMODE',                            // eksik alan
    'AIMMODE,',                           // bos mod
    'AIMMODE,FREE,EXTRA',                 // fazla alan
    'AIMMODE,free',                       // kucuk harf mod
    'AIMMODE,hold',                       // kucuk harf mod
    'AIMMODE,ON',                         // bilinmeyen mod
    'AIMMODE, FREE',                      // bosluk
    'aimmode,FREE',                       // kucuk harf tur
    'AIM,10\n20',                         // ortada LF
    'AIM,10,20\u00e7',                    // ASCII disi
    null,
    undefined,
    42,
    {},
  ];

  for (const bad of badInputs) {
    assert.doesNotThrow(() => {
      assert.equal(parseLine(bad), null, `null bekleniyordu: ${String(bad)}`);
    });
  }
});
