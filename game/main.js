// main.js - Ekran oyunu dongusu: giris merkezi, Web Serial, kayit oynatma ve sahne yoneticisi.

import { createAimMapper } from './aim_map.js';
import { createAimModeController } from './aim_mode.js';
import { createInputHub, attachMouseKeyboard } from './input.js';
import { createSceneManager } from './scene_manager.js';
import { createMenuScene } from './menu_scene.js';
import { createShooterScene } from './shooter_scene.js';
import { createFruitScene } from './fruit_scene.js';
import {
  buildReplaySchedule,
  createReplayPlayer,
  createSerialConnection,
  createSerialProcessor,
  isWebSerialSupported,
  WEB_SERIAL_UNSUPPORTED_MSG,
} from './serial.js';

const MAX_DT_MS = 100; // sekme arka planda kalirsa sicramayi onle
const AIMMODE_FAIL_WARNING = 'Kart kesme modunu onaylamadı: firmware güncel mi?';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const sourceEl = document.getElementById('status-source');
const aimModeEl = document.getElementById('status-aimmode');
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
const hintEl = document.getElementById('game-hint');

const aimMapper = createAimMapper({ width: canvas.width, height: canvas.height });
const inputHub = createInputHub('Fare/klavye');
attachMouseKeyboard(canvas, inputHub);

function updateSourceUI(source) {
  inputHub.setSource(source);
  sourceEl.textContent = source;
  sourceEl.dataset.source = source;
}

function updateLastEventText(text) {
  lastEventEl.textContent = text;
}

function updateHintText(text) {
  if (hintEl) {
    hintEl.textContent = text;
  }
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

// --- Nisan modu denetleyicisi ve Web Serial baglantisi ---

function updateAimModeUI(state) {
  if (!aimModeEl) return;
  if (!serialConnection.isConnected()) {
    aimModeEl.textContent = '—';
    aimModeEl.dataset.aimmode = 'none';
    if (warningEl.textContent === AIMMODE_FAIL_WARNING) {
      showWarning('');
    }
    return;
  }
  if (state.failed) {
    aimModeEl.textContent = 'Nişan: onaysız';
    aimModeEl.dataset.aimmode = 'failed';
    showWarning(AIMMODE_FAIL_WARNING);
    return;
  }
  if (warningEl.textContent === AIMMODE_FAIL_WARNING) {
    showWarning('');
  }
  if (state.pending) {
    aimModeEl.textContent = 'Nişan: bekleniyor…';
    aimModeEl.dataset.aimmode = 'pending';
  } else if (state.confirmed === 'FREE') {
    aimModeEl.textContent = 'Nişan: Serbest';
    aimModeEl.dataset.aimmode = 'free';
  } else {
    aimModeEl.textContent = 'Nişan: Normal';
    aimModeEl.dataset.aimmode = 'hold';
  }
}

const aimModeController = createAimModeController({
  send: (line) => {
    serialConnection.sendLine(line);
  },
  onState: (state) => {
    updateAimModeUI(state);
  },
});

const serialConnection = createSerialConnection({
  aimMapper,
  hub: inputHub,
  onStateChange: ({ connected }) => {
    connectBtn.textContent = connected ? 'Bağlantıyı kes' : 'Karta bağlan';
    connectBtn.classList.toggle('danger', connected);
    connectBtn.classList.toggle('primary', !connected);
    if (connected) {
      updateSourceUI('Kart');
      aimModeController.onConnected();
    } else {
      aimModeController.onDisconnected();
      if (!activeReplayPlayer || !activeReplayPlayer.isRunning()) {
        updateSourceUI('Fare/klavye');
      }
    }
    updateAimModeUI(aimModeController.getState());
  },
  onBoot: () => {
    aimModeController.onBoot();
  },
  onAimMode: (free) => {
    aimModeController.onAck(free);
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

updateAimModeUI(aimModeController.getState());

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

// --- Sahne yoneticisi ve ortak olay dinleyicisi ---

const sceneManager = createSceneManager({
  inputHub,
  aimMapper,
  width: canvas.width,
  height: canvas.height,
  setAimMode: (mode) => aimModeController.setDesired(mode),
  ui: {
    setLastEvent: updateLastEventText,
    setHint: updateHintText,
  },
});

sceneManager.register(createMenuScene());
sceneManager.register(createShooterScene());
sceneManager.register(createFruitScene());
sceneManager.switchTo('menu');

inputHub.subscribe((ev) => {
  sceneManager.handleEvent(ev);
});

let lastFrameMs = performance.now();

function step(nowMs) {
  const dtMs = Math.min(Math.max(nowMs - lastFrameMs, 0), MAX_DT_MS);
  lastFrameMs = nowMs;

  aimModeController.tick(nowMs);
  sceneManager.update(dtMs);
  sceneManager.render(ctx);
  requestAnimationFrame(step);
}

requestAnimationFrame(step);
