// main.js - Ekran oyunu dongusu: giris merkezi, game_logic durumu ve Canvas cizimi.

import { createAimMapper } from './aim_map.js';
import { createGame, update } from './game_logic.js';
import { createInputHub, attachMouseKeyboard } from './input.js';
import { renderScene } from './render.js';

const MAX_DT_MS = 100; // sekme arka planda kalirsa sicramayi onle

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const sourceEl = document.getElementById('status-source');
const lastEventEl = document.getElementById('status-event');

let state = createGame(Date.now() >>> 0, {
  width: canvas.width,
  height: canvas.height,
});

const aimMapper = createAimMapper({ width: state.width, height: state.height });
const inputHub = createInputHub('Fare/klavye');
attachMouseKeyboard(canvas, inputHub);

sourceEl.textContent = inputHub.getSource();

const pendingEvents = [];

function updateLastEventText(text) {
  lastEventEl.textContent = text;
}

inputHub.subscribe((ev) => {
  if (ev.type === 'aim') {
    pendingEvents.push({ type: 'aim', x: ev.x, y: ev.y });
    updateLastEventText(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
  } else if (ev.type === 'spell') {
    pendingEvents.push({ type: 'spell', gesture: ev.gesture });
    updateLastEventText(
      `SPELL ${ev.gesture} → (${Math.round(state.aim.x)}, ${Math.round(state.aim.y)})`,
    );
  } else if (ev.type === 'recenter') {
    const pos = aimMapper.recenter();
    pendingEvents.push({ type: 'aim', x: pos.x, y: pos.y });
    updateLastEventText('Ortalandı (Space)');
  } else if (ev.type === 'restart') {
    if (state.gameOver) {
      pendingEvents.push({ type: 'restart', seed: Date.now() >>> 0 });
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
  renderScene(ctx, state);
  requestAnimationFrame(step);
}

requestAnimationFrame(step);
