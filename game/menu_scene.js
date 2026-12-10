// menu_scene.js - Oyun secim menusu sahnesi (Web Shooter / Peak Slice).

import { createChooser, chooserHandle, createMenuLayout } from './menu_logic.js';
import { loadBestScore } from './fruit_render.js';

const MENU_HINT = '1/2 ya da ←/→ + Enter · fare tıkla · kart: nişanla + herhangi bir hareket';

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

function drawCrosshair(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.lineTo(-8, 0);
  ctx.moveTo(8, 0);
  ctx.lineTo(20, 0);
  ctx.moveTo(0, -20);
  ctx.lineTo(0, -8);
  ctx.moveTo(0, 8);
  ctx.lineTo(0, 20);
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCard(ctx, item, isFocused, isHovered) {
  const { x, y, w, h } = item.rect;

  ctx.save();

  // Kart zemini
  drawRoundedRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = isFocused ? '#1e293b' : '#0f172a';
  ctx.fill();

  // Vurgu cercevesi
  ctx.lineWidth = isFocused ? 3.5 : 1.5;
  ctx.strokeStyle = isFocused ? item.accent : '#334155';
  ctx.stroke();

  // Ust vurgu seridi
  ctx.save();
  ctx.clip();
  ctx.fillStyle = isFocused ? item.accent : '#334155';
  ctx.fillRect(x, y, w, 6);
  ctx.restore();

  // "1" / "2" tus etiketi (sol ust rozet)
  const badgeSize = 34;
  const badgeX = x + 20;
  const badgeY = y + 24;
  drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, 8);
  ctx.fillStyle = isFocused ? item.accent : '#1e293b';
  ctx.fill();
  ctx.strokeStyle = isFocused ? '#f8fafc' : '#475569';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = 'bold 18px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isFocused ? '#020617' : '#cbd5e1';
  ctx.fillText(item.keyLabel, badgeX + badgeSize / 2, badgeY + badgeSize / 2 + 1);

  // Durum etiketi (sag ust)
  if (isHovered) {
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#facc15';
    ctx.fillText('NİŞANDA', x + w - 20, badgeY + badgeSize / 2);
  } else if (isFocused) {
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = item.accent;
    ctx.fillText('SEÇİLİ', x + w - 20, badgeY + badgeSize / 2);
  }

  // Baslik
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(item.title, x + w / 2, y + h / 2 + 4);

  // Kisa aciklama
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(item.subtitle, x + w / 2, y + h / 2 + 38);

  // Alt aksiyon ipucu
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillStyle = isFocused ? item.accent : '#64748b';
  ctx.fillText(
    isHovered ? 'Seçmek için tıkla veya hareket yap' : `${item.keyLabel} veya Enter ile başla`,
    x + w / 2,
    y + h - 24,
  );

  ctx.restore();
}

export function createMenuScene() {
  let shared = null;
  let chooser = null;
  let aim = { x: 0, y: 0 };
  let peakSliceBest = 0;

  function enter(sharedCtx) {
    shared = sharedCtx;
    const items = createMenuLayout(shared.width, shared.height);
    chooser = createChooser(items, { allowKeyShortcuts: true });
    aim = { x: shared.width / 2, y: shared.height / 2 };
    peakSliceBest = loadBestScore();
    shared.ui.setHint(MENU_HINT);
    shared.ui.setLastEvent('Oyun seçim menüsü');
  }

  function exit() {
    // Temizlenecek ek kaynak yok
  }

  function onEvent(ev) {
    if (!shared || !chooser) return;

    if (ev.type === 'recenter') {
      const pos = shared.aimMapper.recenter();
      aim = { x: pos.x, y: pos.y };
      chooserHandle(chooser, { type: 'aim', x: pos.x, y: pos.y });
      shared.ui.setLastEvent('Ortalandı (Space)');
      return;
    }

    if (ev.type === 'aim') {
      aim = { x: ev.x, y: ev.y };
      chooserHandle(chooser, ev);
      shared.ui.setLastEvent(`AIM (${Math.round(ev.x)}, ${Math.round(ev.y)})`);
      return;
    }

    const chosenId = chooserHandle(chooser, ev);
    if (chosenId) {
      shared.ui.setLastEvent(`Seçildi: ${chosenId}`);
      shared.switchTo(chosenId);
    }
  }

  function update() {
    // Menude zamanla degisen animasyon yok
  }

  function render(ctx) {
    if (!shared || !chooser) return;
    const { width, height } = shared;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);

    // Baslik
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 38px system-ui, sans-serif';
    ctx.fillText('PEAKDETECT', width / 2, 76);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('Bir oyun seçin', width / 2, 108);
    ctx.restore();

    // Kartlar
    for (let i = 0; i < chooser.items.length; i += 1) {
      const item = chooser.items[i];
      drawCard(
        ctx,
        item,
        i === chooser.focusedIndex,
        i === chooser.hoveredIndex,
      );
      if (item.id === 'fruit' && peakSliceBest > 0) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = 'bold 14px ui-monospace, monospace';
        ctx.fillStyle = '#facc15';
        ctx.fillText(
          `En yüksek skor: ${peakSliceBest}`,
          item.rect.x + item.rect.w / 2,
          item.rect.y + item.rect.h + 26,
        );
        ctx.restore();
      }
    }

    // Alt kontrol ipucu
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(MENU_HINT, width / 2, height - 34);
    ctx.restore();

    // Nisangah
    drawCrosshair(ctx, aim.x, aim.y);
  }

  return {
    name: 'menu',
    enter,
    exit,
    onEvent,
    update,
    render,
  };
}
