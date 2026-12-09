// main.js - Ekran oyunu dongusu: giris merkezi, Web Serial, kayit oynatma, game_logic ve Canvas cizimi.

import { createAimMapper } from './aim_map.js';
import { createGame, update } from './game_logic.js';
import { createInputHub, attachMouseKeyboard } from './input.js';
import { resetEffects, tickEffects } from './effects.js';
import { renderScene } from './render.js';
import {
  buildReplaySchedule,
  createReplayPlayer,
  createSerialConnection,
  createSerialProcessor,
  isWebSerialSupported,
  WEB_SERIAL_UNSUPPORTED_MSG,
} from './serial.js';

const MAX_DT_MS = 100; // sekme arka planda kalirsa sicramayi onle

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const sourceEl = document.getElementById('status-source');
const lastEventEl = document.getElementById('status-event');
const systemLineEl = document.getElementById('status-system');
const cntValidEl = document.getElementById('cnt-valid');
const cntSkippedEl = document.getElementById('cnt-skipped');
const cntCorruptEl = document.getElementById('cnt-corrupt');
const warningEl = document.getElementById('warning-banner');
const connectBtn = document.getElementById('btn-connect');
const replayBtn = document.getElementById('btn-replay');
const replayStopBtn = document.getElementById('btn-replay-stop');
const replayFileInput = document.getElementById('file-replay');

let state = createGame(Date.now() >>> 0, {
  width: canvas.width,
  height: canvas.height,
});

const aimMapper = createAimMapper({ width: state.width, height: state.height });
const inputHub = createInputHub('Fare/klavye');
attachMouseKeyboard(canvas, inputHub);

const pendingEvents = [];

function updateSourceUI(source) {
  inputHub.setSource(source);
  sourceEl.textContent = source;
  sourceEl.dataset.source = source;
}

function updateLastEventText(text) {
  lastEventEl.textContent = text;
}

function updateSystemLineUI(line) {
  systemLineEl.textContent = line || '—';
}

function updateStatsUI(stats) {
  cntValidEl.textContent = String(stats.valid);
  cntSkippedEl.textContent = String(stats.skipped);
  cntCorruptEl.textContent = String(stats.corrupt);
}

function showWarning(message) {
  if (message) {
    warningEl.textContent = message;
    warningEl.classList.add('visible');
  } else {
    warningEl.textContent = '';
    warningEl.classList.remove('visible');
  }
}

updateSourceUI('Fare/klavye');

// --- Web Serial baglantisi ---

const serialConnection = createSerialConnection({
  aimMapper,
  hub: inputHub,
  onStateChange: ({ connected }) => {
    connectBtn.textContent = connected ? 'Bağlantıyı kes' : 'Karta bağlan';
    connectBtn.classList.toggle('danger', connected);
    connectBtn.classList.toggle('primary', !connected);
    if (connected) {
      updateSourceUI('Kart');
    } else if (!activeReplayPlayer || !activeReplayPlayer.isRunning()) {
      updateSourceUI('Fare/klavye');
    }
  },
  onSystemLine: (line) => {
    updateSystemLineUI(line);
  },
  onStats: (stats) => {
    updateStatsUI(stats);
  },
  onWarning: (msg) => {
    showWarning(msg);
  },
});

if (!isWebSerialSupported()) {
  connectBtn.disabled = true;
  connectBtn.title = 'Web Serial bu tarayıcıda desteklenmiyor';
  showWarning(WEB_SERIAL_UNSUPPORTED_MSG);
}

// --- Kayit oynatma ---

const replayProcessor = createSerialProcessor({
  aimMapper,
  onEvent: (ev) => inputHub.emit(ev),
  onSystemLine: (line) => updateSystemLineUI(line),
  onStats: (stats) => updateStatsUI(stats),
});

let activeReplayPlayer = null;

function stopReplay(message = '') {
  if (activeReplayPlayer) {
    activeReplayPlayer.stop();
    activeReplayPlayer = null;
  }
  replayStopBtn.hidden = true;
  if (!serialConnection.isConnected()) {
    updateSourceUI('Fare/klavye');
  }
  if (message) {
    updateLastEventText(message);
  }
}

connectBtn.addEventListener('click', async () => {
  connectBtn.blur();
  if (serialConnection.isConnected()) {
    await serialConnection.disconnect();
    showWarning('');
    return;
  }
  stopReplay();
  updateSystemLineUI('—');
  await serialConnection.connect();
});

replayBtn.addEventListener('click', () => {
  replayBtn.blur();
  replayFileInput.value = '';
  replayFileInput.click();
});

replayStopBtn.addEventListener('click', () => {
  replayStopBtn.blur();
  stopReplay('Oynatma durduruldu');
});

replayFileInput.addEventListener('change', async () => {
  const file = replayFileInput.files?.[0];
  if (!file) return;

  if (serialConnection.isConnected()) {
    await serialConnection.disconnect();
  }
  stopReplay();

  let text = '';
  try {
    text = await file.text();
  } catch (err) {
    showWarning(`Kayıt dosyası okunamadı: ${err?.message ?? String(err)}`);
    return;
  }

  const schedule = buildReplaySchedule(text);
  if (schedule.items.length === 0) {
    showWarning('Seçilen kayıt dosyası boş.');
    return;
  }

  showWarning('');
  replayProcessor.reset();
  updateSystemLineUI('—');
  updateSourceUI('Oynatma');
  replayStopBtn.hidden = false;

  activeReplayPlayer = createReplayPlayer(schedule, {
    onLine: (line) => {
      replayProcessor.processLine(line);
    },
    onDone: () => {
      activeReplayPlayer = null;
      replayStopBtn.hidden = true;
      if (!serialConnection.isConnected()) {
        updateSourceUI('Fare/klavye');
      }
      updateLastEventText(`Oynatma bitti (${file.name})`);
    },
  });

  activeReplayPlayer.start();
});

// --- Ortak olay dinleyicisi ---

let latestAim = { x: state.aim.x, y: state.aim.y };

inputHub.subscribe((ev) => {
  if (ev.type === 'aim') {
    latestAim = { x: ev.x, y: ev.y };
    pendingEvents.push({ type: 'aim', x: ev.x, y: ev.y });
    updateLastEventText(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
  } else if (ev.type === 'spell') {
    const hasCoords = Number.isFinite(ev.x) && Number.isFinite(ev.y);
    if (hasCoords) {
      pendingEvents.push({ type: 'spell', gesture: ev.gesture, x: ev.x, y: ev.y });
    } else {
      pendingEvents.push({ type: 'spell', gesture: ev.gesture });
    }
    const displayX = hasCoords ? ev.x : latestAim.x;
    const displayY = hasCoords ? ev.y : latestAim.y;
    updateLastEventText(
      `SPELL ${ev.gesture} → (${Math.round(displayX)}, ${Math.round(displayY)})`,
    );
  } else if (ev.type === 'recenter') {
    const pos = aimMapper.recenter();
    latestAim = { x: pos.x, y: pos.y };
    pendingEvents.push({ type: 'aim', x: pos.x, y: pos.y });
    updateLastEventText('Ortalandı (Space)');
  } else if (ev.type === 'restart') {
    if (state.gameOver) {
      latestAim = { x: state.width / 2, y: state.height / 2 };
      pendingEvents.push({ type: 'restart', seed: Date.now() >>> 0 });
      resetEffects();
      updateLastEventText('Oyun yeniden başlatıldı (Enter)');
    }
  }
});

let lastFrameMs = performance.now();

function step(nowMs) {
  const dtMs = Math.min(Math.max(nowMs - lastFrameMs, 0), MAX_DT_MS);
  lastFrameMs = nowMs;

  const events = pendingEvents.splice(0, pendingEvents.length);
  update(state, dtMs, events);
  tickEffects(dtMs);
  renderScene(ctx, state);
  requestAnimationFrame(step);
}

requestAnimationFrame(step);
