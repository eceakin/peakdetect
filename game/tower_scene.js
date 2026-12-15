// tower_scene.js - Neon Tower (3 Kule: Galata, Izmir Saat Kulesi, Bursa Tophane) oyun sahnesi.
// Kule secim ekrani -> aktif tirmanis -> zirve zaferi (sonraki kule kilidi acilir) / oyun bitti.

import { TOWER_STAGES, createTowerGame, updateTower } from './tower_logic.js';
import {
  createDefaultProgress,
  createStageResultLayout,
  createStageSelectLayout,
  createTowerEffects,
  ingestTowerEvents,
  loadBestScore,
  loadTowerProgress,
  renderTowerScene,
  renderTowerSelectScene,
  saveBestScore,
  saveTowerProgress,
  stepTowerEffects,
} from './tower_render.js';
import { createChooser, chooserHandle } from './menu_logic.js';

export const TOWER_SELECT_HINT =
  '1 2 3 kule seç · ← → Enter başla · fare tıkla · Space: ortala · Esc: ana menü';
export const TOWER_PLAY_HINT =
  'Sağa-sola kaydırarak zirveye tırman · yayları ve yıldızları yakala · Space: ortala · Esc: kule seçimi';

const LOCKED_NOTICE_MS = 2400;

export function createTowerScene() {
  let shared = null;
  let mode = 'select'; // 'select' | 'play'
  let state = null;
  let fx = createTowerEffects(1);
  let selectChooser = null;
  let resultChooser = null;
  let progress = createDefaultProgress();
  let wasEnded = false;
  let latestAim = { x: 0, y: 0 };
  let bestScore = 0;
  let runStartBest = 0;
  let isNewBest = false;
  let unlockedNextName = '';
  let lockedNotice = '';
  let lockedNoticeTimerMs = 0;
  const pendingEvents = [];

  function syncStorage() {
    const storedBest = loadBestScore();
    if (storedBest > bestScore) {
      bestScore = storedBest;
    }
    progress = loadTowerProgress();
  }

  function enterSelectMode(focusStageIndex = null) {
    mode = 'select';
    state = null;
    pendingEvents.length = 0;
    wasEnded = false;
    unlockedNextName = '';
    lockedNotice = '';
    lockedNoticeTimerMs = 0;

    if (!shared) return;
    const layout = createStageSelectLayout(shared.width, shared.height);
    selectChooser = createChooser(layout, { allowKeyShortcuts: true });
    const targetFocus =
      focusStageIndex !== null
        ? Math.max(0, Math.min(TOWER_STAGES.length - 1, focusStageIndex))
        : Math.max(0, Math.min(TOWER_STAGES.length - 1, progress.unlockedCount - 1));
    selectChooser.focusedIndex = targetFocus;

    shared.ui.setHint(TOWER_SELECT_HINT);
    shared.ui.setLastEvent('Kule Tırmanışı · Kule seçimi');
  }

  function startStage(stageIndex) {
    if (!shared) return;
    const clampedIdx = Math.max(0, Math.min(TOWER_STAGES.length - 1, stageIndex));
    const seed = Date.now() >>> 0;
    mode = 'play';
    state = createTowerGame(seed, {
      width: shared.width,
      height: shared.height,
      stageIndex: clampedIdx,
    });
    const recentered = shared.aimMapper.recenter();
    latestAim = recentered
      ? { x: recentered.x, y: recentered.y }
      : { x: state.aim.x, y: state.aim.y };

    pendingEvents.length = 0;
    fx = createTowerEffects(seed);
    runStartBest = bestScore;
    isNewBest = false;
    wasEnded = false;
    unlockedNextName = '';
    resultChooser = null;

    shared.ui.setHint(TOWER_PLAY_HINT);
    shared.ui.setLastEvent(`Bölüm ${state.stage.number}: ${state.stage.name} başladı`);
  }

  function enter(sharedCtx) {
    shared = sharedCtx;
    syncStorage();
    const recentered = shared.aimMapper.recenter();
    latestAim = recentered
      ? { x: recentered.x, y: recentered.y }
      : { x: shared.width / 2, y: shared.height / 2 };

    enterSelectMode();

    if (typeof shared.setAimMode === 'function') {
      shared.setAimMode('FREE');
    }
  }

  function exit() {
    if (shared && typeof shared.setAimMode === 'function') {
      shared.setAimMode('HOLD');
    }
    pendingEvents.length = 0;
    fx = createTowerEffects(1);
    state = null;
  }

  function handleSelectChoice(chosenId) {
    if (!chosenId || !chosenId.startsWith('stage-')) return;
    const idx = Number.parseInt(chosenId.slice(6), 10);
    if (!Number.isInteger(idx) || idx < 0 || idx >= TOWER_STAGES.length) return;

    if (idx >= progress.unlockedCount) {
      const prevStage = TOWER_STAGES[Math.max(0, idx - 1)];
      lockedNotice = `${TOWER_STAGES[idx].name} kilitli! Önce ${prevStage.name} zirvesine çık.`;
      lockedNoticeTimerMs = LOCKED_NOTICE_MS;
      shared.ui.setLastEvent(lockedNotice);
      return;
    }

    startStage(idx);
  }

  function onEvent(ev) {
    if (!shared || !ev) return;

    if (mode === 'select') {
      if (ev.type === 'menu') {
        shared.switchTo('menu');
        return;
      }

      if (ev.type === 'recenter') {
        const pos = shared.aimMapper.recenter() || { x: shared.width / 2, y: shared.height / 2 };
        latestAim = { x: pos.x, y: pos.y };
        chooserHandle(selectChooser, { type: 'aim', x: pos.x, y: pos.y });
        shared.ui.setLastEvent('Ortalandı (Space)');
        return;
      }

      if (ev.type === 'aim') {
        latestAim = { x: ev.x, y: ev.y };
        chooserHandle(selectChooser, ev);
        shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
        return;
      }

      const chosen = chooserHandle(selectChooser, ev);
      if (chosen) {
        handleSelectChoice(chosen);
      }
      return;
    }

    // --- mode === 'play' ---
    if (!state) return;

    if (ev.type === 'menu') {
      enterSelectMode(state.stageIndex);
      return;
    }

    if (ev.type === 'recenter') {
      const pos = shared.aimMapper.recenter() || { x: state.width / 2, y: state.height / 2 };
      latestAim = { x: pos.x, y: pos.y };
      pendingEvents.push({ type: 'recenter', x: pos.x, y: pos.y });
      if ((state.gameOver || state.victory) && resultChooser) {
        chooserHandle(resultChooser, { type: 'aim', x: pos.x, y: pos.y });
      }
      shared.ui.setLastEvent('Ortalandı (Space)');
      return;
    }

    if (state.gameOver || state.victory) {
      if (ev.type === 'aim') {
        latestAim = { x: ev.x, y: ev.y };
        if (resultChooser) {
          chooserHandle(resultChooser, ev);
        }
        shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
        return;
      }

      const chosen = resultChooser ? chooserHandle(resultChooser, ev) : null;
      if (chosen === 'next') {
        startStage(Math.min(TOWER_STAGES.length - 1, state.stageIndex + 1));
      } else if (chosen === 'restart') {
        startStage(state.stageIndex);
      } else if (chosen === 'select') {
        enterSelectMode(state.victory ? Math.min(TOWER_STAGES.length - 1, state.stageIndex + 1) : state.stageIndex);
      }
      return;
    }

    // Aktif tirmanis sirasinda yalnizca aim islenir
    if (ev.type === 'aim') {
      latestAim = { x: ev.x, y: ev.y };
      pendingEvents.push({ type: 'aim', x: ev.x, y: ev.y });
      shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
    }
  }

  function update(dtMs) {
    if (mode === 'select') {
      if (lockedNoticeTimerMs > 0) {
        lockedNoticeTimerMs = Math.max(0, lockedNoticeTimerMs - (Number.isFinite(dtMs) ? dtMs : 0));
        if (lockedNoticeTimerMs === 0) {
          lockedNotice = '';
        }
      }
      return;
    }

    if (!state) return;
    const events = pendingEvents.splice(0, pendingEvents.length);

    updateTower(state, dtMs, events);
    ingestTowerEvents(fx, state);
    stepTowerEffects(fx, dtMs);

    if (state.score > bestScore) {
      bestScore = state.score;
      saveBestScore(bestScore);
    }
    if (state.score > runStartBest && state.score > 0) {
      isNewBest = true;
    }

    if (!wasEnded && (state.victory || state.gameOver)) {
      wasEnded = true;
      const hasNextStage = state.stageIndex + 1 < TOWER_STAGES.length;

      if (state.victory) {
        progress.completed[state.stageIndex] = true;
        if (hasNextStage && progress.unlockedCount <= state.stageIndex + 1) {
          progress.unlockedCount = state.stageIndex + 2;
          unlockedNextName = TOWER_STAGES[state.stageIndex + 1].name;
        }
        saveTowerProgress(progress);
        shared.ui.setLastEvent(
          unlockedNextName
            ? `${state.stage.name} tamamlandı · ${unlockedNextName} açıldı!`
            : `${state.stage.name} tamamlandı · Skor: ${state.score}`,
        );
      } else {
        shared.ui.setLastEvent(`Oyun bitti · Skor: ${state.score}`);
      }

      resultChooser = createChooser(
        createStageResultLayout(state.width, state.height, {
          victory: state.victory,
          hasNextStage,
        }),
        { allowKeyShortcuts: false },
      );
      chooserHandle(resultChooser, { type: 'aim', x: latestAim.x, y: latestAim.y });
    }
  }

  function render(ctx) {
    if (mode === 'select') {
      renderTowerSelectScene(ctx, {
        width: shared ? shared.width : 960,
        height: shared ? shared.height : 600,
        chooser: selectChooser,
        progress,
        bestScore,
        aim: latestAim,
        lockedNotice,
      });
      return;
    }

    if (!state) return;
    renderTowerScene(ctx, state, fx, {
      bestScore,
      isNewBest,
      unlockedNextName,
      chooser: resultChooser,
      aim: latestAim,
    });
  }

  return {
    name: 'tower',
    enter,
    exit,
    onEvent,
    update,
    render,
  };
}
