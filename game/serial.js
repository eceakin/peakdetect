// serial.js - Web Serial baglantisi, satir bolucu, protokol -> oyun olayi koprusu ve kayit oynatma.
// Tarayiciya bagli olmayan kisimlar (createLineSplitter, createSerialProcessor,
// buildReplaySchedule, createReplayPlayer) saf JS'tir ve Node ile test edilir.

import { parseLine, isBringupLine, isRomBootLine } from './protocol.js';

export const SERIAL_BAUD_RATE = 115200; // docs/protocol.md: 115200 baud, 8N1
export const AIM_PERIOD_MS = 20;        // RUN modunda AIM 50 Hz = 20 ms

const SYSTEM_LINE_TYPES = new Set(['BOOT', 'CFG', 'CAL', 'ERR']);

function stripTrailingCr(line) {
  return line.endsWith('\r') ? line.slice(0, -1) : line;
}

/**
 * Parca parca gelen bayt (Uint8Array) veya metin parcalarini '\n' sinirindan satirlara boler.
 * '\r\n' sonundaki '\r' temizlenir; '\r' ve '\n' farkli parcalara bolunse de dogru calisir.
 */
export function createLineSplitter(onLine) {
  let decoder = new TextDecoder('utf-8');
  let buffer = '';

  function emitCompleteLines() {
    let idx = buffer.indexOf('\n');
    while (idx !== -1) {
      const line = stripTrailingCr(buffer.slice(0, idx));
      buffer = buffer.slice(idx + 1);
      onLine(line);
      idx = buffer.indexOf('\n');
    }
  }

  function push(chunk) {
    if (chunk == null) return;
    if (typeof chunk === 'string') {
      buffer += chunk;
    } else if (chunk instanceof Uint8Array || ArrayBuffer.isView(chunk)) {
      buffer += decoder.decode(chunk, { stream: true });
    } else {
      return;
    }
    emitCompleteLines();
  }

  function flush() {
    buffer += decoder.decode();
    emitCompleteLines();
    if (buffer.length > 0) {
      const rest = stripTrailingCr(buffer);
      buffer = '';
      if (rest.length > 0) {
        onLine(rest);
      }
    }
  }

  function reset() {
    buffer = '';
    decoder = new TextDecoder('utf-8');
  }

  return { push, flush, reset };
}

/**
 * Tek tek gelen UART metin satirlarini protocol.js ile ayristirir,
 * sayaclari ve son sistem satirini gunceller, aim_map uzerinden oyun olaylari uretir.
 *
 * Kurallar (docs/protocol.md):
 *  - BOOT veya CAL sonrasi onceki AIM gecersizdir; nisan "bilinmiyor" sayilir,
 *    ilk AIM geldiginde ekran ortasina recenter yapilir.
 *  - CAL,OK gelince nisangah hemen ortalanir ve sonraki ilk AIM yeni sifir noktasi olur.
 *  - EVT geldiginde ondan onceki son AIM konumu kullanilir.
 */
export function createSerialProcessor({
  aimMapper,
  onEvent = null,
  onSystemLine = null,
  onStats = null,
  onBoot = null,
  onAimMode = null,
} = {}) {
  if (!aimMapper) {
    throw new Error('aimMapper gerekli');
  }

  let valid = 0;
  let skipped = 0;
  let corrupt = 0;
  let lastSystemLine = null;

  function getStats() {
    return { valid, skipped, corrupt };
  }

  function getLastSystemLine() {
    return lastSystemLine;
  }

  function isAimKnown() {
    return aimMapper.getState().hasAim;
  }

  function resetStats() {
    valid = 0;
    skipped = 0;
    corrupt = 0;
    lastSystemLine = null;
    if (onStats) onStats(getStats());
  }

  function reset() {
    aimMapper.reset();
    resetStats();
  }

  function processLine(rawLine) {
    if (typeof rawLine !== 'string') {
      corrupt += 1;
      if (onStats) onStats(getStats());
      return { status: 'corrupt', parsed: null };
    }

    const line = rawLine.replace(/[\r\n]+$/, '');
    if (line.length === 0) {
      return { status: 'empty', parsed: null };
    }

    const parsed = parseLine(line);
    if (parsed !== null) {
      valid += 1;

      if (SYSTEM_LINE_TYPES.has(parsed.type)) {
        lastSystemLine = line;
        if (onSystemLine) onSystemLine(line, parsed);
      }

      if (parsed.type === 'BOOT') {
        // Oyun bozulmadan devam eder; nisan bilinmiyor sayilir, ilk AIM'de recenter yapilir.
        aimMapper.reset();
        if (onBoot) onBoot(parsed);
      } else if (parsed.type === 'AIMMODE') {
        if (onAimMode) onAimMode(parsed.free, parsed);
      } else if (parsed.type === 'CAL') {
        // BOOT/CAL sonrasi onceki AIM gecersizdir. CAL,OK gelince ekrani hemen ortala.
        const center = aimMapper.reset();
        if (parsed.result === 'OK' && onEvent) {
          onEvent({ type: 'aim', x: center.x, y: center.y });
        }
      } else if (parsed.type === 'AIM') {
        const pos = aimMapper.update(parsed.yaw, parsed.pitch);
        if (onEvent) {
          onEvent({ type: 'aim', x: pos.x, y: pos.y });
        }
      } else if (parsed.type === 'EVT') {
        if (onEvent) {
          const aimState = aimMapper.getState();
          if (aimState.hasAim) {
            onEvent({
              type: 'spell',
              gesture: parsed.gesture,
              via: 'card',
              x: aimState.x,
              y: aimState.y,
            });
          } else {
            onEvent({ type: 'spell', gesture: parsed.gesture, via: 'card' });
          }
        }
      }

      if (onStats) onStats(getStats());
      return { status: 'valid', parsed };
    }

    if (isBringupLine(line) || isRomBootLine(line)) {
      skipped += 1;
      if (onStats) onStats(getStats());
      return { status: 'skipped', parsed: null };
    }

    corrupt += 1;
    if (onStats) onStats(getStats());
    return { status: 'corrupt', parsed: null };
  }

  return {
    processLine,
    getStats,
    getLastSystemLine,
    isAimKnown,
    resetStats,
    reset,
  };
}

/**
 * Seri cikti kaydini (metin) oynatma cizelgesine donusturur.
 * Zamanlama AIM satirlarindan uretilir: her AIM = aimPeriodMs (varsayilan 20 ms, 50 Hz).
 * Ilk AIM'den onceki satirlar t = 0 ms'de, iki AIM arasindaki satirlar (EVT, CAL, bozuk vb.)
 * bir onceki AIM ile ayni zamanda ve dosya sirasiyla oynatilir.
 */
export function buildReplaySchedule(text, aimPeriodMs = AIM_PERIOD_MS) {
  if (!(aimPeriodMs > 0)) {
    throw new RangeError('aimPeriodMs pozitif olmali');
  }

  const rawLines = typeof text === 'string' ? text.split(/\r?\n/) : [];
  const items = [];
  let currentTimeMs = 0;
  let seenFirstAim = false;
  let aimCount = 0;

  for (const raw of rawLines) {
    if (raw.length === 0) continue;
    const parsed = parseLine(raw);
    if (parsed !== null && parsed.type === 'AIM') {
      if (seenFirstAim) {
        currentTimeMs += aimPeriodMs;
      } else {
        seenFirstAim = true;
      }
      aimCount += 1;
    }
    items.push({ line: raw, timeMs: currentTimeMs });
  }

  return {
    items,
    totalDurationMs: currentTimeMs,
    aimCount,
  };
}

/**
 * buildReplaySchedule ciktisini zamanina gore oynatir.
 * Zamanlayici ve saat fonksiyonlari test icin disaridan verilebilir.
 */
export function createReplayPlayer(
  schedule,
  {
    onLine,
    onDone = null,
    setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimer = (id) => globalThis.clearTimeout(id),
    now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  } = {},
) {
  const items = Array.isArray(schedule?.items) ? schedule.items : [];
  let running = false;
  let index = 0;
  let startMs = 0;
  let timerId = null;

  function cancelTimer() {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  }

  function finish(completed) {
    cancelTimer();
    running = false;
    if (completed && onDone) {
      onDone();
    }
  }

  function tick() {
    timerId = null;
    if (!running) return;

    const elapsedMs = Math.max(0, now() - startMs);
    while (running && index < items.length && items[index].timeMs <= elapsedMs) {
      const item = items[index];
      index += 1;
      if (onLine) onLine(item.line, item.timeMs);
    }

    if (!running) return;

    if (index >= items.length) {
      finish(true);
      return;
    }

    const delayMs = Math.max(0, items[index].timeMs - elapsedMs);
    timerId = setTimer(tick, delayMs);
  }

  function start() {
    stop();
    running = true;
    index = 0;
    startMs = now();
    if (items.length === 0) {
      finish(true);
      return;
    }
    tick();
  }

  function stop() {
    cancelTimer();
    running = false;
  }

  function isRunning() {
    return running;
  }

  return { start, stop, isRunning };
}

/**
 * Tarayicida Web Serial API kullanilabilir mi?
 */
export function isWebSerialSupported(nav = globalThis.navigator) {
  return Boolean(nav && nav.serial && typeof nav.serial.requestPort === 'function');
}

export const WEB_SERIAL_UNSUPPORTED_MSG =
  'Bu tarayıcı Web Serial desteklemiyor (Chrome veya Edge kullanın; sayfa localhost üzerinden açılmalıdır). Fare/klavye ve kayıt oynatma kullanılabilir.';

/**
 * Tarayici Web Serial baglanti yoneticisi.
 * - 115200 baud ile port acar.
 * - Acilir acilmaz setSignals ile DTR ve RTS'yi kapatir (DevKit reset'lenmesin).
 * - Baglanti koparsa uyari verir, giris kaynagini Fare/klavye'ye dondurur.
 */
export function createSerialConnection({
  aimMapper,
  hub,
  onStateChange = null,
  onSystemLine = null,
  onStats = null,
  onWarning = null,
  onBoot = null,
  onAimMode = null,
  serialApi = null,
} = {}) {
  const processor = createSerialProcessor({
    aimMapper,
    onEvent: (ev) => hub.emit(ev),
    onSystemLine,
    onStats,
    onBoot,
    onAimMode,
  });

  const splitter = createLineSplitter((line) => {
    processor.processLine(line);
  });

  const lineEncoder = new TextEncoder();
  let port = null;
  let reader = null;
  let activeWriter = null;
  let connected = false;
  let intentionalClose = false;
  let disconnecting = false;
  let writeChain = Promise.resolve();

  function getSerial() {
    if (serialApi) return serialApi;
    if (typeof navigator !== 'undefined' && navigator.serial) {
      return navigator.serial;
    }
    return null;
  }

  function notifyState(nextConnected) {
    connected = nextConnected;
    if (onStateChange) {
      onStateChange({ connected });
    }
  }

  function onPortDisconnect(ev) {
    if (port && (!ev || !ev.target || ev.target === port)) {
      handleUnexpectedDisconnect();
    }
  }

  async function cleanupPort() {
    const serial = getSerial();
    if (serial && typeof serial.removeEventListener === 'function') {
      serial.removeEventListener('disconnect', onPortDisconnect);
    }

    const activeReader = reader;
    reader = null;
    const currentWriter = activeWriter;
    activeWriter = null;
    const activePort = port;
    port = null;

    if (activeReader) {
      try {
        await activeReader.cancel();
      } catch (_) {
        // Port zaten kapanmis olabilir
      }
      try {
        activeReader.releaseLock();
      } catch (_) {
        // Kilit zaten serbest olabilir
      }
    }

    if (currentWriter) {
      try {
        if (typeof currentWriter.abort === 'function') {
          await currentWriter.abort();
        }
      } catch (_) {
        // Port zaten kapanmis olabilir
      }
      try {
        currentWriter.releaseLock();
      } catch (_) {
        // Kilit zaten serbest olabilir
      }
    }

    try {
      await writeChain;
    } catch (_) {
      // yoksay
    }

    if (activePort) {
      try {
        await activePort.close();
      } catch (_) {
        // Port zaten kapanmis olabilir
      }
    }
  }

  async function handleUnexpectedDisconnect() {
    if (disconnecting || (!connected && !port)) return;
    disconnecting = true;
    const wasIntentional = intentionalClose;
    connected = false;
    try {
      await cleanupPort();
      hub.setSource('Fare/klavye');
      notifyState(false);
      if (!wasIntentional && onWarning) {
        onWarning('Kart bağlantısı koptu. Fare/klavye ile oynamaya devam edebilirsiniz.');
      }
    } finally {
      intentionalClose = false;
      disconnecting = false;
    }
  }

  async function readLoop(activePort) {
    try {
      while (connected && activePort.readable) {
        reader = activePort.readable.getReader();
        try {
          while (connected) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) {
              splitter.push(value);
            }
          }
        } finally {
          try {
            reader.releaseLock();
          } catch (_) {
            // yoksay
          }
          reader = null;
        }
        if (!connected) break;
      }
    } catch (_) {
      if (!intentionalClose) {
        await handleUnexpectedDisconnect();
        return;
      }
    }

    if (connected && !intentionalClose) {
      await handleUnexpectedDisconnect();
    }
  }

  async function connect() {
    const serial = getSerial();
    if (!serial || typeof serial.requestPort !== 'function') {
      if (onWarning) onWarning(WEB_SERIAL_UNSUPPORTED_MSG);
      return false;
    }

    if (connected) {
      await disconnect();
    }

    let selectedPort = null;
    try {
      selectedPort = await serial.requestPort();
    } catch (err) {
      // Kullanici port secim penceresini iptal ettiyse uyari gosterme
      if (err && err.name === 'NotFoundError') {
        return false;
      }
      if (onWarning) {
        onWarning(`Port seçilemedi: ${err?.message ?? String(err)}`);
      }
      return false;
    }

    try {
      await selectedPort.open({ baudRate: SERIAL_BAUD_RATE });
    } catch (err) {
      if (onWarning) {
        onWarning(
          `Port açılamadı (başka bir programda açık olabilir): ${err?.message ?? String(err)}`,
        );
      }
      return false;
    }

    // DevKit kendini reset'lemesin diye acilir acilmaz DTR ve RTS'yi kapat
    if (typeof selectedPort.setSignals === 'function') {
      try {
        await selectedPort.setSignals({
          dataTerminalReady: false,
          requestToSend: false,
        });
      } catch (_) {
        // Bazi kopruler setSignals desteklemeyebilir; baglantiyi surdur
      }
    }

    port = selectedPort;
    intentionalClose = false;
    splitter.reset();
    processor.reset();

    if (typeof serial.addEventListener === 'function') {
      serial.addEventListener('disconnect', onPortDisconnect);
    }

    hub.setSource('Kart');
    if (onWarning) onWarning('');
    notifyState(true);

    readLoop(selectedPort);
    return true;
  }

  async function disconnect() {
    if (disconnecting || (!connected && !port)) return;
    disconnecting = true;
    intentionalClose = true;
    connected = false;
    try {
      await cleanupPort();
      hub.setSource('Fare/klavye');
      notifyState(false);
    } finally {
      intentionalClose = false;
      disconnecting = false;
    }
  }

  function sendLine(text) {
    if (!connected || !port || !port.writable) {
      return Promise.resolve(false);
    }
    const activePort = port;
    const clean = String(text).replace(/[\r\n]+$/, '');
    const payload = lineEncoder.encode(`${clean}\n`);

    const task = writeChain.then(async () => {
      if (!connected || port !== activePort || !activePort.writable) {
        return false;
      }
      let writer = null;
      try {
        writer = activePort.writable.getWriter();
        activeWriter = writer;
        await writer.write(payload);
        return true;
      } catch (err) {
        if (!intentionalClose && connected && port === activePort && onWarning) {
          onWarning(`Karta komut gönderilemedi: ${err?.message ?? String(err)}`);
        }
        return false;
      } finally {
        if (activeWriter === writer) {
          activeWriter = null;
        }
        if (writer) {
          try {
            writer.releaseLock();
          } catch (_) {
            // yoksay
          }
        }
      }
    });

    writeChain = task.catch(() => {});
    return task;
  }

  function isConnected() {
    return connected;
  }

  return {
    connect,
    disconnect,
    sendLine,
    isConnected,
    processor,
  };
}
