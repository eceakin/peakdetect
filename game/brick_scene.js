// brick_scene.js - Neon Brick oyun sahnesi (brick_logic + brick_render + oyun bitti secicisi).

import { createBrickGame, updateBrick } from './brick_logic.js';
import {
  createBrickEffects,
  ingestBrickEvents,
  loadBestScore,
  renderBrickScene,
  saveBestScore,
  stepBrickEffects,
} from './brick_render.js';
import { createChooser, chooserHandle, createGameOverLayout } from './menu_logic.js';

export const BRICK_HINT =
  'Sağa-sola kaydırarak raketi yönlendir · tıkla veya bekle: topu fırlat · Space: ortala · Esc: menü';

export function createBrickScene() {
  let shared = null;
  let state = null;
  let fx = createBrickEffects(1);
  let gameOverChooser = null;
  let wasGameOver = false;
  let latestAim = { x: 0, y: 0 };
  let bestScore = 0;
  let runStartBest = 0;
  let isNewBest = false;
  const pendingEvents = [];

  function resetGameOverChooser() {
    if (!shared) return;
    gameOverChooser = createChooser(
      createGameOverLayout(shared.width, shared.height),
      { allowKeyShortcuts: false },
    );
  }

  function syncBestFromStorage() {
    const stored = loadBestScore();
    if (stored > bestScore) {
      bestScore = stored;
    }
  }

  function enter(sharedCtx) {
    shared = sharedCtx;
    const seed = Date.now() >>> 0;
    state = createBrickGame(seed, {
      width: shared.width,
      height: shared.height,
    });
    const recentered = shared.aimMapper.recenter();
    latestAim = recentered
      ? { x: recentered.x, y: recentered.y }
      : { x: state.aim.x, y: state.aim.y };

    pendingEvents.length = 0;
    fx = createBrickEffects(seed);
    syncBestFromStorage();
    runStartBest = bestScore;
    isNewBest = false;
    wasGameOver = false;
    resetGameOverChooser();

    shared.ui.setHint(BRICK_HINT);
    shared.ui.setLastEvent('Tuğla Fırtınası başladı');
    if (typeof shared.setAimMode === 'function') {
      shared.setAimMode('FREE');
    }
  }

  function exit() {
    if (shared && typeof shared.setAimMode === 'function') {
      shared.setAimMode('HOLD');
    }
    pendingEvents.length = 0;
    fx = createBrickEffects(1);
  }

  function triggerRestart() {
    const nextSeed = Date.now() >>> 0;
    pendingEvents.length = 0;
    pendingEvents.push({ type: 'restart', seed: nextSeed });
    fx = createBrickEffects(nextSeed);
    runStartBest = bestScore;
    isNewBest = false;
    wasGameOver = false;
    resetGameOverChooser();
    shared.ui.setLastEvent('Tuğla Fırtınası yeniden başlatıldı');
  }

  function onEvent(ev) {
    if (!state || !shared || !ev) return;

    if (ev.type === 'menu') {
      shared.switchTo('menu');
      return;
    }

    if (ev.type === 'recenter') {
      const pos = shared.aimMapper.recenter() || { x: state.width / 2, y: state.height / 2 };
      latestAim = { x: pos.x, y: pos.y };
      pendingEvents.push({ type: 'recenter', x: pos.x, y: pos.y });
      if (state.gameOver) {
        chooserHandle(gameOverChooser, { type: 'aim', x: pos.x, y: pos.y });
      }
      shared.ui.setLastEvent('Ortalandı (Space)');
      return;
    }

    if (state.gameOver) {
      if (ev.type === 'aim') {
        latestAim = { x: ev.x, y: ev.y };
        chooserHandle(gameOverChooser, ev);
        shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
        return;
      }

      const chosen = chooserHandle(gameOverChooser, ev);
      if (chosen === 'restart') {
        triggerRestart();
      } else if (chosen === 'menu') {
        shared.switchTo('menu');
      }
      return;
    }

    if (ev.type === 'aim') {
      latestAim = { x: ev.x, y: ev.y };
      pendingEvents.push({ type: 'aim', x: ev.x, y: ev.y });
      shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
      return;
    }

    if (ev.type === 'click' || ev.type === 'spell') {
      pendingEvents.push({ type: 'launch' });
    }
  }

  function update(dtMs) {
    if (!state) return;
    const events = pendingEvents.splice(0, pendingEvents.length);

    updateBrick(state, dtMs, events);
    ingestBrickEvents(fx, state);
    stepBrickEffects(fx, dtMs);

    if (state.score > bestScore) {
      bestScore = state.score;
      saveBestScore(bestScore);
    }
    if (state.score > runStartBest && state.score > 0) {
      isNewBest = true;
    }

    if (!wasGameOver && state.gameOver) {
      wasGameOver = true;
      resetGameOverChooser();
      chooserHandle(gameOverChooser, { type: 'aim', x: latestAim.x, y: latestAim.y });
      shared.ui.setLastEvent(`Oyun bitti · Skor: ${state.score}`);
    }
  }

  function render(ctx) {
    if (!state) return;
    renderBrickScene(ctx, state, fx, {
      bestScore,
      isNewBest,
      chooser: gameOverChooser,
      aim: latestAim,
    });
  }

  return {
    name: 'brick',
    enter,
    exit,
    onEvent,
    update,
    render,
  };
}
