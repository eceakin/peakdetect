// serpent_scene.js - Neon Serpent oyun sahnesi (Renk Magazasi + aktif oyun + oyun bitti secicisi).

import { createSerpentGame, updateSerpent } from './serpent_logic.js';
import {
  createSerpentEffects,
  createSerpentGameOverLayout,
  createSerpentShopLayout,
  getSerpentSkin,
  ingestSerpentEvents,
  loadBestScore,
  loadSelectedSkinId,
  renderSerpentScene,
  renderSerpentShopScene,
  saveBestScore,
  saveSelectedSkinId,
  stepSerpentEffects,
} from './serpent_render.js';
import { createChooser, chooserHandle } from './menu_logic.js';

export const SERPENT_SHOP_HINT =
  'Kostüme tıkla veya ← → ile seç · Enter / OYNA ile başla · Space: ortala · Esc: ana menü';
export const SERPENT_HINT =
  'İmleci yönlendirerek enerji kürelerini topla · duvar, tuzak ve kuyruğundan kaç · Space: ortala · Esc: mağaza';

export function createSerpentScene() {
  let shared = null;
  let mode = 'shop'; // 'shop' | 'play'
  let state = null;
  let fx = createSerpentEffects(1);
  let shopChooser = null;
  let gameOverChooser = null;
  let selectedSkinId = loadSelectedSkinId();
  let shopClockMs = 0;
  let wasGameOver = false;
  let latestAim = { x: 0, y: 0 };
  let bestScore = 0;
  let runStartBest = 0;
  let isNewBest = false;
  const pendingEvents = [];

  function resetGameOverChooser() {
    if (!shared) return;
    gameOverChooser = createChooser(
      createSerpentGameOverLayout(shared.width, shared.height),
      { allowKeyShortcuts: false },
    );
  }

  function syncBestFromStorage() {
    const stored = loadBestScore();
    if (stored > bestScore) {
      bestScore = stored;
    }
    selectedSkinId = loadSelectedSkinId();
  }

  function enterShopMode() {
    mode = 'shop';
    state = null;
    pendingEvents.length = 0;
    wasGameOver = false;
    if (!shared) return;

    const items = createSerpentShopLayout(shared.width, shared.height);
    shopChooser = createChooser(items, { allowKeyShortcuts: false });
    const skinIdx = items.findIndex((it) => it.skinId === selectedSkinId);
    shopChooser.focusedIndex = skinIdx >= 0 ? skinIdx : 0;

    shared.ui.setHint(SERPENT_SHOP_HINT);
    shared.ui.setLastEvent(`Solucan Mağazası · ${getSerpentSkin(selectedSkinId).name}`);
  }

  function startPlay() {
    if (!shared) return;
    const seed = Date.now() >>> 0;
    mode = 'play';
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
    runStartBest = bestScore;
    isNewBest = false;
    wasGameOver = false;
    resetGameOverChooser();

    shared.ui.setHint(SERPENT_HINT);
    shared.ui.setLastEvent(`Neon Serpent başladı · ${getSerpentSkin(selectedSkinId).name}`);
  }

  function enter(sharedCtx) {
    shared = sharedCtx;
    syncBestFromStorage();
    const recentered = shared.aimMapper.recenter();
    latestAim = recentered
      ? { x: recentered.x, y: recentered.y }
      : { x: shared.width / 2, y: shared.height / 2 };

    shopClockMs = 0;
    enterShopMode();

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
    state = null;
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

  function handleShopChoice(chosenId) {
    if (!chosenId) return;
    if (chosenId === 'play') {
      startPlay();
      return;
    }
    if (chosenId.startsWith('skin:')) {
      const skinId = chosenId.slice(5);
      const skin = getSerpentSkin(skinId);
      if (selectedSkinId === skin.id) {
        // Zaten secili kostume tekrar tiklayinca veya Enter'a basinca oyunu baslat
        startPlay();
      } else {
        selectedSkinId = skin.id;
        saveSelectedSkinId(selectedSkinId);
        shared.ui.setLastEvent(`Kostüm seçildi: ${skin.name}`);
      }
    }
  }

  function onEvent(ev) {
    if (!shared || !ev) return;

    if (mode === 'shop') {
      if (ev.type === 'menu') {
        shared.switchTo('menu');
        return;
      }

      if (ev.type === 'recenter') {
        const pos = shared.aimMapper.recenter() || { x: shared.width / 2, y: shared.height / 2 };
        latestAim = { x: pos.x, y: pos.y };
        chooserHandle(shopChooser, { type: 'aim', x: pos.x, y: pos.y });
        shared.ui.setLastEvent('Ortalandı (Space)');
        return;
      }

      if (ev.type === 'aim') {
        latestAim = { x: ev.x, y: ev.y };
        chooserHandle(shopChooser, ev);
        shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
        return;
      }

      const chosen = chooserHandle(shopChooser, ev);
      if (chosen) {
        handleShopChoice(chosen);
      }
      return;
    }

    // --- mode === 'play' ---
    if (!state) return;

    if (ev.type === 'menu') {
      enterShopMode();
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
      } else if (chosen === 'shop') {
        enterShopMode();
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
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    if (mode === 'shop') {
      shopClockMs += dt;
      return;
    }

    if (!state) return;
    const events = pendingEvents.splice(0, pendingEvents.length);

    updateSerpent(state, dt, events);
    ingestSerpentEvents(fx, state);
    stepSerpentEffects(fx, dt);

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
    if (!shared) return;
    if (mode === 'shop') {
      renderSerpentShopScene(ctx, {
        width: shared.width,
        height: shared.height,
        chooser: shopChooser,
        selectedSkinId,
        bestScore,
        clockMs: shopClockMs,
        aim: latestAim,
      });
      return;
    }
    if (!state) return;
    renderSerpentScene(ctx, state, fx, {
      bestScore,
      isNewBest,
      chooser: gameOverChooser,
      aim: latestAim,
      skin: getSerpentSkin(selectedSkinId),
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
