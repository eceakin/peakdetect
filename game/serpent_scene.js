// serpent_scene.js - Neon Serpent oyun sahnesi (serpent_logic + serpent_render + oyun bitti secicisi).

import { createSerpentGame, updateSerpent } from './serpent_logic.js';
import {
  createSerpentEffects,
  ingestSerpentEvents,
  loadBestScore,
  renderSerpentScene,
  saveBestScore,
  stepSerpentEffects,
} from './serpent_render.js';
import { createChooser, chooserHandle, createGameOverLayout } from './menu_logic.js';

export const SERPENT_HINT =
  'İmleci yönlendirerek enerji kürelerini topla · duvar, tuzak ve kuyruğundan kaç · Space: ortala · Esc: menü';

export function createSerpentScene() {
  let shared = null;
  let state = null;
  let fx = createSerpentEffects(1);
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
    state = createSerpentGame(seed, {
      width: shared.width,
      height: shared.height,
    });
    const recentered = shared.aimMapper.recenter();
    latestAim = recentered
      ? { x: recentered.x, y: recentered.y }
      : { x: state.aim.x, y: state.aim.y };

    pendingEvents.length = 0;
    fx = createSerpentEffects(seed);
    syncBestFromStorage();
    runStartBest = bestScore;
    isNewBest = false;
    wasGameOver = false;
    resetGameOverChooser();

    shared.ui.setHint(SERPENT_HINT);
    shared.ui.setLastEvent('Neon Serpent başladı');
    if (typeof shared.setAimMode === 'function') {
      shared.setAimMode('FREE');
    }
  }

  function exit() {
    if (shared && typeof shared.setAimMode === 'function') {
      shared.setAimMode('HOLD');
    }
    pendingEvents.length = 0;
    fx = createSerpentEffects(1);
  }

  function triggerRestart() {
    const nextSeed = Date.now() >>> 0;
    pendingEvents.length = 0;
    pendingEvents.push({ type: 'restart', seed: nextSeed });
    fx = createSerpentEffects(nextSeed);
    runStartBest = bestScore;
    isNewBest = false;
    wasGameOver = false;
    resetGameOverChooser();
    shared.ui.setLastEvent('Neon Serpent yeniden başlatıldı');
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
      pendingEvents.push({ type: 'aim', x: ev.x, y: ev.y });
      shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
    }
  }

  function update(dtMs) {
    if (!state) return;
    const events = pendingEvents.splice(0, pendingEvents.length);

    updateSerpent(state, dtMs, events);
    ingestSerpentEvents(fx, state);
    stepSerpentEffects(fx, dtMs);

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
    renderSerpentScene(ctx, state, fx, {
      bestScore,
      isNewBest,
      chooser: gameOverChooser,
      aim: latestAim,
    });
  }

  return {
    name: 'serpent',
    enter,
    exit,
    onEvent,
    update,
    render,
  };
}
