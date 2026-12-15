// fruit_scene.js - Peak Slice oyun sahnesi (fruit_logic + fruit_render + oyun bitti secicisi).

import { createFruitGame, updateFruit } from './fruit_logic.js';
import {
  createFruitEffects,
  ingestFruitEvents,
  loadBestScore,
  renderFruitScene,
  saveBestScore,
  stepFruitEffects,
} from './fruit_render.js';
import { createChooser, chooserHandle, createGameOverLayout } from './menu_logic.js';

export const FRUIT_HINT =
  'Fareyi meyvelerin üzerinden hızla geçir · bombaya dokunma · Space: ortala · Esc: menü';

export function createFruitScene() {
  let shared = null;
  let state = null;
  let fx = createFruitEffects(1);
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
    state = createFruitGame(seed, {
      width: shared.width,
      height: shared.height,
    });
    const recentered = shared.aimMapper.recenter();
    latestAim = recentered
      ? { x: recentered.x, y: recentered.y }
      : { x: state.aim.x, y: state.aim.y };

    pendingEvents.length = 0;
    fx = createFruitEffects(seed);
    syncBestFromStorage();
    runStartBest = bestScore;
    isNewBest = false;
    wasGameOver = false;
    resetGameOverChooser();

    shared.ui.setHint(FRUIT_HINT);
    shared.ui.setLastEvent('Meyve Kılıcı başladı');
    if (typeof shared.setAimMode === 'function') {
      shared.setAimMode('FREE');
    }
  }

  function exit() {
    if (shared && typeof shared.setAimMode === 'function') {
      shared.setAimMode('HOLD');
    }
    pendingEvents.length = 0;
    fx = createFruitEffects(1);
  }

  function triggerRestart() {
    const nextSeed = Date.now() >>> 0;
    pendingEvents.length = 0;
    pendingEvents.push({ type: 'restart', seed: nextSeed });
    fx = createFruitEffects(nextSeed);
    runStartBest = bestScore;
    isNewBest = false;
    wasGameOver = false;
    resetGameOverChooser();
    shared.ui.setLastEvent('Meyve Kılıcı yeniden başlatıldı');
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

    // Oyun sirasinda yalnizca aim islenir; spell ve Enter yok sayilir
    if (ev.type === 'aim') {
      latestAim = { x: ev.x, y: ev.y };
      const tMs = Number.isFinite(ev.tMs) ? ev.tMs : performance.now();
      pendingEvents.push({ type: 'aim', x: ev.x, y: ev.y, tMs });
      shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
    }
  }

  function clampCoord(v, max) {
    if (!Number.isFinite(v)) return max / 2;
    if (v < 0) return 0;
    if (v > max) return max;
    return v;
  }

  function update(dtMs) {
    if (!state) return;
    const events = pendingEvents.splice(0, pendingEvents.length);
    let chunk = [];

    for (const ev of events) {
      if (ev.type === 'recenter') {
        if (chunk.length > 0) {
          updateFruit(state, 0, chunk);
          ingestFruitEvents(fx, state);
          chunk = [];
        }
        state.blade.length = 0;
        state.aim.x = clampCoord(ev.x, state.width);
        state.aim.y = clampCoord(ev.y, state.height);
      } else {
        chunk.push(ev);
      }
    }

    updateFruit(state, dtMs, chunk);
    ingestFruitEvents(fx, state);
    stepFruitEffects(fx, dtMs);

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
    renderFruitScene(ctx, state, fx, {
      bestScore,
      isNewBest,
      chooser: gameOverChooser,
      aim: latestAim,
    });
  }

  return {
    name: 'fruit',
    enter,
    exit,
    onEvent,
    update,
    render,
  };
}
