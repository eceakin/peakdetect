// main.js - Ekran oyunu dongusu: giris merkezi, Web Serial, kayit oynatma ve sahne yoneticisi.

import { createAimMapper } from './aim_map.js';
import { createAimModeController } from './aim_mode.js';
import { createInputHub, attachMouseKeyboard } from './input.js';
import { createSceneManager } from './scene_manager.js';
import { createMenuScene } from './menu_scene.js';
import { createShooterScene } from './shooter_scene.js';
import { createFruitScene } from './fruit_scene.js';
import { createSerpentScene } from './serpent_scene.js';
import { createTowerScene } from './tower_scene.js';
import { createBrickScene } from './brick_scene.js';
import { createFrenzyScene } from './frenzy_scene.js';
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

export const DEV_PANEL_STORAGE_KEY = 'pd.devPanel';

/**
 * Baglanti rozetinin (neon-arcade.md §4.1) durumunu, metnini ve tiklanabilirligini secer.
 * Saf fonksiyondur; DOM'a dokunmaz ve Node testlerinde dogrudan test edilir.
 */
export function getConnectionBadgeState({
  connected = false,
  aimMode = null,
  replaying = false,
  webSerialSupported = true,
} = {}) {
  if (replaying) {
    return {
      state: 'replaying',
      text: 'KAYIT OYNATILIYOR',
      clickable: false,
      title: '',
    };
  }
  if (!webSerialSupported) {
    return {
      state: 'unsupported',
      text: 'KART DESTEKLENMİYOR',
      clickable: false,
      title: WEB_SERIAL_UNSUPPORTED_MSG,
    };
  }
  if (!connected) {
    return {
      state: 'disconnected',
      text: 'KARTI BAĞLA',
      clickable: true,
      title: 'Web Serial ile kartı bağla',
    };
  }
  if (aimMode?.failed) {
    return {
      state: 'aim-failed',
      text: 'KART BAĞLI · NİŞAN ONAYSIZ',
      clickable: false,
      title: '',
    };
  }
  if (aimMode?.pending) {
    return {
      state: 'connecting',
      text: 'KART BAĞLANIYOR…',
      clickable: false,
      title: '',
    };
  }
  return {
    state: 'connected',
    text: 'KART BAĞLI',
    clickable: false,
    title: '',
  };
}

function getDefaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Gelistirici panelinin acik/kapali durumunu localStorage'dan guvenle okur.
 * Varsayilan kapali (false).
 */
export function loadDevPanelOpen(storage = getDefaultStorage()) {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    return storage.getItem(DEV_PANEL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Gelistirici panelinin acik/kapali durumunu localStorage'a guvenle yazar.
 */
export function saveDevPanelOpen(open, storage = getDefaultStorage()) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    storage.setItem(DEV_PANEL_STORAGE_KEY, open ? '1' : '0');
    return true;
  } catch {
    return false;
  }
}

function initApp() {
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
  const warningTextEl = document.getElementById('warning-text');
  const warningCloseBtn = document.getElementById('warning-close');
  const connectBtn = document.getElementById('btn-connect');
  const connBadgeEl = document.getElementById('conn-badge');
  const connBadgeTextEl = document.getElementById('conn-badge-text');
  const devPanelEl = document.getElementById('dev-panel');
  const replayBtn = document.getElementById('btn-replay');
  const replayStopBtn = document.getElementById('btn-replay-stop');
  const replayFileInput = document.getElementById('file-replay');
  const hintEl = document.getElementById('game-hint');

  const webSerialSupported = isWebSerialSupported();
  const aimMapper = createAimMapper({ width: canvas.width, height: canvas.height });
  const inputHub = createInputHub('Fare/klavye');
  attachMouseKeyboard(canvas, inputHub);

  let activeReplayPlayer = null;
  let currentWarningMessage = '';

  function updateSourceUI(source) {
    inputHub.setSource(source);
    sourceEl.textContent = source;
    sourceEl.dataset.source = source;
  }

  function updateLastEventText(text) {
    lastEventEl.textContent = text;
  }

  const HINT_KEY_RE = /\b(Enter|Space|Esc|[123456])\b|(←|→)/g;

  function updateHintText(text) {
    if (!hintEl) return;
    const raw = String(text || '');
    hintEl.textContent = '';
    let lastIndex = 0;
    for (const match of raw.matchAll(HINT_KEY_RE)) {
      const idx = match.index ?? 0;
      if (idx > lastIndex) {
        hintEl.appendChild(document.createTextNode(raw.slice(lastIndex, idx)));
      }
      const kbd = document.createElement('kbd');
      kbd.textContent = match[0];
      hintEl.appendChild(kbd);
      lastIndex = idx + match[0].length;
    }
    if (lastIndex < raw.length) {
      hintEl.appendChild(document.createTextNode(raw.slice(lastIndex)));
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
    currentWarningMessage = message || '';
    if (currentWarningMessage) {
      if (warningTextEl) {
        warningTextEl.textContent = currentWarningMessage;
      } else {
        warningEl.textContent = currentWarningMessage;
      }
      warningEl.classList.add('visible');
    } else {
      if (warningTextEl) {
        warningTextEl.textContent = '';
      } else {
        warningEl.textContent = '';
      }
      warningEl.classList.remove('visible');
    }
  }

  if (warningCloseBtn) {
    warningCloseBtn.addEventListener('click', () => {
      warningCloseBtn.blur();
      showWarning('');
    });
  }

  // --- Gelistirici paneli (D tusu ile ac/kapa, varsayilan kapali) ---

  let devPanelOpen = loadDevPanelOpen();

  function setDevPanelOpen(nextOpen, persist = true) {
    devPanelOpen = Boolean(nextOpen);
    if (devPanelEl) {
      devPanelEl.hidden = !devPanelOpen;
    }
    if (persist) {
      saveDevPanelOpen(devPanelOpen);
    }
  }

  setDevPanelOpen(devPanelOpen, false);

  window.addEventListener('keydown', (ev) => {
    if (ev.code !== 'KeyD') return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const tag = ev.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.repeat) return;
    setDevPanelOpen(!devPanelOpen);
  }, true);

  updateSourceUI('Fare/klavye');

  // --- Nisan modu denetleyicisi ve Web Serial baglantisi ---

  function getCurrentBadgeState() {
    return getConnectionBadgeState({
      connected: serialConnection.isConnected(),
      aimMode: aimModeController.getState(),
      replaying: Boolean(activeReplayPlayer && activeReplayPlayer.isRunning()),
      webSerialSupported,
    });
  }

  function updateConnectionBadgeUI() {
    if (!connBadgeEl) return;
    const badge = getCurrentBadgeState();
    connBadgeEl.dataset.state = badge.state;
    connBadgeEl.dataset.clickable = String(badge.clickable);
    connBadgeEl.setAttribute('aria-disabled', String(!badge.clickable));
    connBadgeEl.title = badge.title;
    if (connBadgeTextEl) {
      connBadgeTextEl.textContent = badge.text;
    }
  }

  function updateAimModeUI(state) {
    if (aimModeEl) {
      if (!serialConnection.isConnected()) {
        aimModeEl.textContent = '—';
        aimModeEl.dataset.aimmode = 'none';
        if (currentWarningMessage === AIMMODE_FAIL_WARNING) {
          showWarning('');
        }
      } else if (state.failed) {
        aimModeEl.textContent = 'Nişan: onaysız';
        aimModeEl.dataset.aimmode = 'failed';
        showWarning(AIMMODE_FAIL_WARNING);
      } else {
        if (currentWarningMessage === AIMMODE_FAIL_WARNING) {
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
    }
    updateConnectionBadgeUI();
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

  if (!webSerialSupported) {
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
    updateConnectionBadgeUI();
  }

  async function startSerialConnect() {
    stopReplay();
    updateSystemLineUI('—');
    await serialConnection.connect();
  }

  connectBtn.addEventListener('click', async () => {
    connectBtn.blur();
    if (serialConnection.isConnected()) {
      await serialConnection.disconnect();
      showWarning('');
      return;
    }
    await startSerialConnect();
  });

  if (connBadgeEl) {
    connBadgeEl.addEventListener('click', async () => {
      connBadgeEl.blur();
      if (!getCurrentBadgeState().clickable) return;
      await startSerialConnect();
    });
  }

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
        updateConnectionBadgeUI();
      },
    });

    activeReplayPlayer.start();
    updateConnectionBadgeUI();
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
  sceneManager.register(createSerpentScene());
  sceneManager.register(createTowerScene());
  sceneManager.register(createBrickScene());
  sceneManager.register(createFrenzyScene());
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
}

if (typeof document !== 'undefined') {
  initApp();
}
