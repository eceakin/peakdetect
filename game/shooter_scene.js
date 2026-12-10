// shooter_scene.js - Mevcut Web Shooter oyunu sahne sarmalayicisi.

import { createGame, update } from './game_logic.js';
import { resetEffects, tickEffects } from './effects.js';
import { renderScene } from './render.js';

export function createShooterScene() {
  let shared = null;
  let state = null;
  let latestAim = { x: 0, y: 0 };
  const pendingEvents = [];

  function enter(sharedCtx) {
    shared = sharedCtx;
    state = createGame(Date.now() >>> 0, {
      width: shared.width,
      height: shared.height,
    });
    pendingEvents.length = 0;
    latestAim = { x: state.aim.x, y: state.aim.y };
    resetEffects();
  }

  function exit() {
    pendingEvents.length = 0;
    resetEffects();
  }

  function onEvent(ev) {
    if (!state || !shared) return;

    if (ev.type === 'aim') {
      latestAim = { x: ev.x, y: ev.y };
      pendingEvents.push({ type: 'aim', x: ev.x, y: ev.y });
      shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
    } else if (ev.type === 'spell') {
      const hasCoords = Number.isFinite(ev.x) && Number.isFinite(ev.y);
      if (hasCoords) {
        pendingEvents.push({ type: 'spell', gesture: ev.gesture, x: ev.x, y: ev.y });
      } else {
        pendingEvents.push({ type: 'spell', gesture: ev.gesture });
      }
      const displayX = hasCoords ? ev.x : latestAim.x;
      const displayY = hasCoords ? ev.y : latestAim.y;
      shared.ui.setLastEvent(
        `SPELL ${ev.gesture} → (${Math.round(displayX)}, ${Math.round(displayY)})`,
      );
    } else if (ev.type === 'recenter') {
      const pos = shared.aimMapper.recenter();
      latestAim = { x: pos.x, y: pos.y };
      pendingEvents.push({ type: 'aim', x: pos.x, y: pos.y });
      shared.ui.setLastEvent('Ortalandı (Space)');
    } else if (ev.type === 'restart') {
      if (state.gameOver) {
        latestAim = { x: state.width / 2, y: state.height / 2 };
        pendingEvents.push({ type: 'restart', seed: Date.now() >>> 0 });
        resetEffects();
        shared.ui.setLastEvent('Oyun yeniden başlatıldı (Enter)');
      }
    }
  }

  function updateScene(dtMs) {
    if (!state) return;
    const events = pendingEvents.splice(0, pendingEvents.length);
    update(state, dtMs, events);
    tickEffects(dtMs);
  }

  function render(ctx) {
    if (!state) return;
    renderScene(ctx, state);
  }

  return {
    name: 'shooter',
    enter,
    exit,
    onEvent,
    update: updateScene,
    render,
  };
}
