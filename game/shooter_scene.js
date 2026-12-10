// shooter_scene.js - Mevcut Web Shooter oyunu sahne sarmalayicisi.

import { createGame, update } from './game_logic.js';
import { resetEffects, tickEffects } from './effects.js';
import { renderScene } from './render.js';
import { createChooser, chooserHandle, createGameOverLayout } from './menu_logic.js';

const SHOOTER_HINT =
  'Fare/kart: nişan · 1: WEB (Örümcek) · 2: ICE (Büyücü) · 3: FIRE (Golem) · Space: ortala · Esc: menü';

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawGameOverButtons(ctx, chooser, aim) {
  if (!chooser) return;

  ctx.save();
  for (let i = 0; i < chooser.items.length; i += 1) {
    const item = chooser.items[i];
    const { x, y, w, h } = item.rect;
    const isFocused = i === chooser.focusedIndex;
    const isHovered = i === chooser.hoveredIndex;

    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = isHovered ? '#1e3a8a' : isFocused ? '#1e293b' : '#0f172a';
    ctx.fill();

    ctx.lineWidth = isFocused ? 2.5 : 1.5;
    ctx.strokeStyle = isHovered ? '#facc15' : isFocused ? '#38bdf8' : '#475569';
    ctx.stroke();

    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isFocused ? '#f8fafc' : '#cbd5e1';
    ctx.fillText(item.label, x + w / 2, y + h / 2 + 1);
  }

  // Oyun bitti katmani ustunde nisangah (kart/fare ile dugme secimi icin)
  ctx.translate(aim.x, aim.y);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-17, 0);
  ctx.lineTo(-7, 0);
  ctx.moveTo(7, 0);
  ctx.lineTo(17, 0);
  ctx.moveTo(0, -17);
  ctx.lineTo(0, -7);
  ctx.moveTo(0, 7);
  ctx.lineTo(0, 17);
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function createShooterScene() {
  let shared = null;
  let state = null;
  let gameOverChooser = null;
  let wasGameOver = false;
  let latestAim = { x: 0, y: 0 };
  const pendingEvents = [];

  function resetGameOverChooser() {
    if (!shared) return;
    gameOverChooser = createChooser(
      createGameOverLayout(shared.width, shared.height),
      { allowKeyShortcuts: false },
    );
  }

  function enter(sharedCtx) {
    shared = sharedCtx;
    shared.aimMapper.recenter();
    state = createGame(Date.now() >>> 0, {
      width: shared.width,
      height: shared.height,
    });
    pendingEvents.length = 0;
    latestAim = { x: state.aim.x, y: state.aim.y };
    wasGameOver = false;
    resetGameOverChooser();
    resetEffects();
    shared.ui.setHint(SHOOTER_HINT);
  }

  function exit() {
    pendingEvents.length = 0;
    resetEffects();
  }

  function triggerRestart() {
    latestAim = { x: state.width / 2, y: state.height / 2 };
    pendingEvents.push({ type: 'restart', seed: Date.now() >>> 0 });
    wasGameOver = false;
    resetGameOverChooser();
    resetEffects();
    shared.ui.setLastEvent('Oyun yeniden başlatıldı');
  }

  function onEvent(ev) {
    if (!state || !shared) return;

    if (ev.type === 'menu') {
      shared.switchTo('menu');
      return;
    }

    if (ev.type === 'recenter') {
      const pos = shared.aimMapper.recenter();
      latestAim = { x: pos.x, y: pos.y };
      pendingEvents.push({ type: 'aim', x: pos.x, y: pos.y });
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
    }
  }

  function updateScene(dtMs) {
    if (!state) return;
    const events = pendingEvents.splice(0, pendingEvents.length);
    update(state, dtMs, events);
    tickEffects(dtMs);

    if (!wasGameOver && state.gameOver) {
      wasGameOver = true;
      resetGameOverChooser();
      chooserHandle(gameOverChooser, { type: 'aim', x: latestAim.x, y: latestAim.y });
    }
  }

  function render(ctx) {
    if (!state) return;
    renderScene(ctx, state);
    if (state.gameOver) {
      drawGameOverButtons(ctx, gameOverChooser, latestAim);
    }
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
