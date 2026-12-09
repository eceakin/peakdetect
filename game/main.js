// main.js - Ekran oyunu iskeleti: giris merkezi, durum ve requestAnimationFrame dongusu.

import { createAimMapper } from './aim_map.js';
import { createInputHub, attachMouseKeyboard } from './input.js';
import { renderScene } from './render.js';

const SPELL_FLIGHT_S = 0.22; // buyunun nisangaha ulasma suresi (s)
const SPELL_BURST_S = 0.28;  // hedefte parlama suresi (s)
const MAX_DT_S = 0.1;        // sekme arka planda kalirsa sicramayi onle

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const sourceEl = document.getElementById('status-source');
const lastEventEl = document.getElementById('status-event');

const state = {
  width: canvas.width,
  height: canvas.height,
  player: {
    x: canvas.width / 2,
    y: canvas.height - 46,
    radius: 18,
  },
  aim: {
    x: canvas.width / 2,
    y: canvas.height / 2,
  },
  effects: [],
};

const aimMapper = createAimMapper({ width: state.width, height: state.height });
const inputHub = createInputHub('Fare/klavye');
attachMouseKeyboard(canvas, inputHub);

sourceEl.textContent = inputHub.getSource();

function updateLastEventText(text) {
  lastEventEl.textContent = text;
}

inputHub.subscribe((ev) => {
  if (ev.type === 'aim') {
    state.aim.x = ev.x;
    state.aim.y = ev.y;
    updateLastEventText(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
  } else if (ev.type === 'spell') {
    state.effects.push({
      gesture: ev.gesture,
      startX: state.player.x,
      startY: state.player.y,
      targetX: state.aim.x,
      targetY: state.aim.y,
      age: 0,
      flightDuration: SPELL_FLIGHT_S,
      burstDuration: SPELL_BURST_S,
    });
    updateLastEventText(
      `SPELL ${ev.gesture} → (${Math.round(state.aim.x)}, ${Math.round(state.aim.y)})`,
    );
  } else if (ev.type === 'recenter') {
    const pos = aimMapper.recenter();
    state.aim.x = pos.x;
    state.aim.y = pos.y;
    updateLastEventText('Ortalandı (Space)');
  }
});

let lastFrameMs = performance.now();

function step(nowMs) {
  const dt = Math.min(Math.max((nowMs - lastFrameMs) / 1000, 0), MAX_DT_S);
  lastFrameMs = nowMs;

  for (let i = state.effects.length - 1; i >= 0; i -= 1) {
    const fx = state.effects[i];
    fx.age += dt;
    if (fx.age >= fx.flightDuration + fx.burstDuration) {
      state.effects.splice(i, 1);
    }
  }

  renderScene(ctx, state);
  requestAnimationFrame(step);
}

requestAnimationFrame(step);
