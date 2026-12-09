// render.js - Canvas cizim modulu: dusmanlar, mermiler, ICE kalkani, HUD, bekleme cubugu ve oyun bitti ekrani.

import {
  AIM_ASSIST_RADIUS,
  DAMAGE_FLASH_MS,
  ENEMY_TYPES,
  SHIELD_RADIUS_PADDING,
  WAVE_BANNER_MS,
} from './game_logic.js';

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
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 8, height / 2);
  ctx.lineTo(width / 2 + 8, height / 2);
  ctx.moveTo(width / 2, height / 2 - 8);
  ctx.lineTo(width / 2, height / 2 + 8);
  ctx.stroke();
  ctx.restore();
}

function drawSpider(ctx, enemy) {
  const r = enemy.radius;
  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  // 6 bacak (hizli zikzak kosucu gorunumu)
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const legAngles = [-0.6, 0, 0.6];
  for (const a of legAngles) {
    const sy = Math.sin(a) * r * 0.75;
    ctx.moveTo(-r * 0.6, sy);
    ctx.lineTo(-r * 1.45, sy - 4);
    ctx.moveTo(r * 0.6, sy);
    ctx.lineTo(r * 1.45, sy - 4);
  }
  ctx.stroke();

  // Kucuk oval govde (yesil = WEB zayif)
  ctx.fillStyle = '#15803d';
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.85, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Parlak gozler
  ctx.fillStyle = '#bbf7d0';
  ctx.beginPath();
  ctx.arc(-3.5, r * 0.3, 2, 0, Math.PI * 2);
  ctx.arc(3.5, r * 0.3, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawGolem(ctx, enemy) {
  const r = enemy.radius;
  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  // Buyuk sekizgen tas govde (kirmizi/turuncu cekirdek = FIRE zayif)
  ctx.fillStyle = '#57534e';
  ctx.strokeStyle = '#a8a29e';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const sides = 8;
  for (let i = 0; i < sides; i += 1) {
    const angle = (Math.PI * 2 * i) / sides + Math.PI / 8;
    const rad = i % 2 === 0 ? r : r * 0.9;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ic kor catlaklari
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 0.45, -r * 0.2);
  ctx.lineTo(0, 0);
  ctx.lineTo(r * 0.45, r * 0.25);
  ctx.moveTo(0, -r * 0.45);
  ctx.lineTo(0, r * 0.45);
  ctx.stroke();

  // Parlayan cekirdek
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMage(ctx, enemy) {
  const r = enemy.radius;
  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  // Sivri baslikli ucgen siluet (mor/mavi = ICE kalkaniyla sekme)
  ctx.fillStyle = '#312e81';
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.25);
  ctx.lineTo(r * 1.05, r * 0.9);
  ctx.lineTo(-r * 1.05, r * 0.9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Asa / enerji kuresi
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(0, r * 0.15, r * 0.34, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(0, r * 0.15, r * 0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawEnemies(ctx, enemies) {
  for (const enemy of enemies) {
    if (enemy.type === ENEMY_TYPES.SPIDER) {
      drawSpider(ctx, enemy);
    } else if (enemy.type === ENEMY_TYPES.GOLEM) {
      drawGolem(ctx, enemy);
    } else if (enemy.type === ENEMY_TYPES.MAGE) {
      drawMage(ctx, enemy);
    }
  }
}

function drawProjectiles(ctx, projectiles) {
  for (const proj of projectiles) {
    ctx.save();
    const color = proj.reflected ? '#38bdf8' : '#f43f5e';
    const core = proj.reflected ? '#e0f2fe' : '#ffe4e6';

    // Kisa kuyruk
    const speed = Math.hypot(proj.vx, proj.vy) || 1;
    const tailX = proj.x - (proj.vx / speed) * 18;
    const tailY = proj.y - (proj.vy / speed) * 18;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(proj.x, proj.y);
    ctx.stroke();

    // Mermi govdesi
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, proj.radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawIceShield(ctx, state) {
  if (state.shieldMs <= 0) return;

  const { player } = state;
  const radius = player.radius + SHIELD_RADIUS_PADDING;
  const ratio = Math.min(1, state.shieldMs / state.shieldDurationMs);

  ctx.save();
  ctx.translate(player.x, player.y);

  // Yarim saydam buz dolgu
  ctx.fillStyle = `rgba(56, 189, 248, ${0.12 + 0.14 * ratio})`;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Parlak dis cember
  ctx.strokeStyle = `rgba(125, 211, 252, ${0.45 + 0.55 * ratio})`;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Kalan kalkan suresi yayi
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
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
    if (fx.flightMs > 0 && fx.ageMs < fx.flightMs) {
      const t = fx.ageMs / fx.flightMs;
      const curX = fx.startX + (fx.targetX - fx.startX) * t;
      const curY = fx.startY + (fx.targetY - fx.startY) * t;
      const tailT = Math.max(0, t - 0.25);
      const tailX = fx.startX + (fx.targetX - fx.startX) * tailT;
      const tailY = fx.startY + (fx.targetY - fx.startY) * tailT;

      ctx.strokeStyle = color;
      ctx.lineWidth = fx.hit ? 5 : 3;
      ctx.lineCap = 'round';
      ctx.globalAlpha = fx.hit ? 0.85 : 0.45;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(curX, curY, fx.hit ? 7 : 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(curX, curY, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const burstT = Math.min(1, (fx.ageMs - fx.flightMs) / Math.max(1, fx.burstMs));
      const baseR = fx.kind === 'shield' ? 24 : 10;
      const expandR = fx.hit ? 34 : 18;
      const radius = baseR + burstT * expandR;

      ctx.strokeStyle = color;
      ctx.lineWidth = (fx.hit ? 3.5 : 2) * (1 - burstT * 0.7);
      ctx.globalAlpha = (fx.hit ? 1 : 0.55) * (1 - burstT);
      ctx.beginPath();
      ctx.arc(fx.targetX, fx.targetY, radius, 0, Math.PI * 2);
      ctx.stroke();

      if (fx.kind === 'spell') {
        ctx.fillStyle = color;
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(fx.gesture, fx.targetX, fx.targetY - radius - 4);
      }
    }
    ctx.restore();
  }
}

function drawCrosshair(ctx, aim) {
  ctx.save();
  ctx.translate(aim.x, aim.y);

  // Affedici nisan halkasi (ince kesikli cember)
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.16)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, AIM_ASSIST_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Dis halka
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.8;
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

function drawHeart(ctx, x, y, size, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.35);
  ctx.bezierCurveTo(-size, -size * 0.35, -size * 0.5, -size, 0, -size * 0.35);
  ctx.bezierCurveTo(size * 0.5, -size, size, -size * 0.35, 0, size * 0.35);
  ctx.closePath();

  if (filled) {
    ctx.fillStyle = '#ef4444';
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

function drawHud(ctx, state) {
  const { width, height } = state;

  ctx.save();

  // Sol ust: Canlar
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.fillText('CAN', 18, 22);
  for (let i = 0; i < state.maxLives; i += 1) {
    drawHeart(ctx, 26 + i * 26, 40, 11, i < state.lives);
  }

  // Orta ust: Dalga
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`DALGA ${state.wave}`, width / 2, 28);

  const remaining = Math.max(0, state.waveTarget - state.waveSpawned) + state.enemies.length;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`Kalan düşman: ${remaining}`, width / 2, 46);

  // Sag ust: Skor
  ctx.textAlign = 'right';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('SKOR', width - 18, 22);
  ctx.font = 'bold 22px ui-monospace, monospace';
  ctx.fillStyle = '#facc15';
  ctx.fillText(String(state.score).padStart(5, '0'), width - 18, 46);

  // Sol alt: 500 ms bekleme cubugu
  const barX = 18;
  const barY = height - 30;
  const barW = 160;
  const barH = 12;
  const readyRatio = 1 - Math.min(1, state.cooldownMs / state.cooldownDurationMs);
  const isReady = state.cooldownMs <= 0;

  ctx.textAlign = 'left';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillStyle = isReady ? '#4ade80' : '#fbbf24';
  ctx.fillText(isReady ? 'BÜYÜ HAZIR' : `BEKLEME (${Math.ceil(state.cooldownMs)} ms)`, barX, barY - 6);

  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  ctx.fillRect(barX, barY, barW, barH);
  ctx.strokeRect(barX, barY, barW, barH);

  ctx.fillStyle = isReady ? '#22c55e' : '#f59e0b';
  ctx.fillRect(barX + 1, barY + 1, Math.max(0, (barW - 2) * readyRatio), barH - 2);

  // Sag alt: Kisa dusman-buyu ozeti
  ctx.textAlign = 'right';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('Örümcek → 1:WEB   ·   Büyücü → 2:ICE   ·   Golem → 3:FIRE', width - 18, height - 19);

  // Yeni dalga basligi (kisa sureli)
  if (state.waveBannerMs > 0 && !state.gameOver) {
    const alpha = Math.min(1, state.waveBannerMs / (WAVE_BANNER_MS * 0.4));
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`DALGA ${state.wave}`, width / 2, height * 0.34);
  }

  ctx.restore();
}

function drawDamageFlash(ctx, state) {
  if (state.damageFlashMs <= 0) return;
  const alpha = 0.28 * (state.damageFlashMs / DAMAGE_FLASH_MS);
  ctx.save();
  ctx.fillStyle = `rgba(239, 68, 68, ${alpha})`;
  ctx.fillRect(0, 0, state.width, state.height);
  ctx.restore();
}

function drawGameOver(ctx, state) {
  if (!state.gameOver) return;
  const { width, height } = state;

  ctx.save();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ef4444';
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText('OYUN BİTTİ', width / 2, height / 2 - 36);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(`Skor: ${state.score}   ·   Dalga: ${state.wave}`, width / 2, height / 2 + 8);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText("Yeniden başlatmak için Enter'a basın", width / 2, height / 2 + 48);
  ctx.restore();
}

export function renderScene(ctx, state) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, state.width, state.height);

  drawGrid(ctx, state.width, state.height);
  drawEnemies(ctx, state.enemies);
  drawProjectiles(ctx, state.projectiles);
  drawEffects(ctx, state.effects);
  drawIceShield(ctx, state);
  drawPlayer(ctx, state.player, state.aim);
  drawCrosshair(ctx, state.aim);
  drawDamageFlash(ctx, state);
  drawHud(ctx, state);
  drawGameOver(ctx, state);
}
