// render.js - Canvas cizim modulu: oyuncu, nisangah ve buyu efektleri.

export const SPELL_COLORS = Object.freeze({
  WEB: '#22c55e',  // yesil
  ICE: '#38bdf8',  // mavi
  FIRE: '#ef4444', // kirmizi
});

function drawGrid(ctx, width, height) {
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  const step = 60;

  ctx.beginPath();
  for (let x = step; x < width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = step; y < height; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // Ekran merkezi referans isareti
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 8, height / 2);
  ctx.lineTo(width / 2 + 8, height / 2);
  ctx.moveTo(width / 2, height / 2 - 8);
  ctx.lineTo(width / 2, height / 2 + 8);
  ctx.stroke();
  ctx.restore();
}

function drawPlayer(ctx, player, aim) {
  const angle = Math.atan2(aim.y - player.y, aim.x - player.x);

  ctx.save();
  ctx.translate(player.x, player.y);

  // Govde
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Nisangaha bakan yon gostergesi
  ctx.rotate(angle);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(player.radius + 10, 0);
  ctx.lineTo(player.radius - 3, -6);
  ctx.lineTo(player.radius - 3, 6);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawEffects(ctx, effects) {
  for (const fx of effects) {
    const color = SPELL_COLORS[fx.gesture] ?? '#f8fafc';

    ctx.save();
    if (fx.age < fx.flightDuration) {
      const t = fx.age / fx.flightDuration;
      const curX = fx.startX + (fx.targetX - fx.startX) * t;
      const curY = fx.startY + (fx.targetY - fx.startY) * t;
      const tailT = Math.max(0, t - 0.22);
      const tailX = fx.startX + (fx.targetX - fx.startX) * tailT;
      const tailY = fx.startY + (fx.targetY - fx.startY) * tailT;

      // Kuyruk
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      // Mermi cekirdegi
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(curX, curY, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(curX, curY, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Hedefte kisa parlama halkasi
      const burstT = Math.min(1, (fx.age - fx.flightDuration) / fx.burstDuration);
      const radius = 10 + burstT * 28;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3 * (1 - burstT * 0.7);
      ctx.globalAlpha = 1 - burstT;
      ctx.beginPath();
      ctx.arc(fx.targetX, fx.targetY, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(fx.gesture, fx.targetX, fx.targetY - radius - 4);
    }
    ctx.restore();
  }
}

function drawCrosshair(ctx, aim) {
  ctx.save();
  ctx.translate(aim.x, aim.y);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.8;

  // Dis halka
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.stroke();

  // Arti cizgileri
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

  // Merkez noktasi
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function renderScene(ctx, state) {
  const { width, height, player, aim, effects } = state;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  drawGrid(ctx, width, height);
  drawEffects(ctx, effects);
  drawPlayer(ctx, player, aim);
  drawCrosshair(ctx, aim);
}
