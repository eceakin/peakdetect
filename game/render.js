// render.js - Canvas cizim modulu: dusmanlar, mermiler, ICE kalkani, HUD, bekleme cubugu ve oyun bitti ekrani.

import {
  AIM_ASSIST_RADIUS,
  DAMAGE_FLASH_MS,
  ENEMY_TYPES,
  SHIELD_RADIUS_PADDING,
  WAVE_BANNER_MS,
} from './game_logic.js';
import { drawEffects, drawWall } from './effects.js';

export const SPELL_COLORS = Object.freeze({
  WEB: '#39ff88',  // neon yesil
  ICE: '#22e6ff',  // neon camgobegi
  FIRE: '#ff4d6d', // neon kirmizi
});

function drawCenterMark(ctx, width, height) {
  // Ekran merkezi neon referans isareti
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 43, 214, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 9, height / 2);
  ctx.lineTo(width / 2 + 9, height / 2);
  ctx.moveTo(width / 2, height / 2 - 9);
  ctx.lineTo(width / 2, height / 2 + 9);
  ctx.stroke();
  ctx.restore();
}

function drawSpider(ctx, enemy) {
  const r = enemy.radius;
  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  // 6 eklemli neon-yesil bacak (WEB zayif)
  ctx.shadowColor = '#39ff88';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = '#39ff88';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  const legAngles = [-0.62, 0, 0.62];
  for (const a of legAngles) {
    const sy = Math.sin(a) * r * 0.72;
    ctx.moveTo(-r * 0.58, sy);
    ctx.lineTo(-r * 1.15, sy - 6);
    ctx.lineTo(-r * 1.5, sy + 2);
    ctx.moveTo(r * 0.58, sy);
    ctx.lineTo(r * 1.15, sy - 6);
    ctx.lineTo(r * 1.5, sy + 2);
  }
  ctx.stroke();

  // Koyu neon-zumrut govde + parlak #39ff88 dis kontur
  ctx.fillStyle = '#09221a';
  ctx.strokeStyle = '#39ff88';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.85, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sirt neon kum saati vurgusu
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(57, 255, 136, 0.35)';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.42);
  ctx.lineTo(r * 0.28, -r * 0.08);
  ctx.lineTo(0, r * 0.14);
  ctx.lineTo(-r * 0.28, -r * 0.08);
  ctx.closePath();
  ctx.fill();

  // Parlak neon gozler
  ctx.fillStyle = '#eafff2';
  ctx.beginPath();
  ctx.arc(-4, r * 0.34, 2.3, 0, Math.PI * 2);
  ctx.arc(4, r * 0.34, 2.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawGolem(ctx, enemy) {
  const r = enemy.radius;
  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  // Koyu lav-obsidyen sekizgen zirh + neon kirmizi/turuncu dis parlama (FIRE zayif)
  ctx.shadowColor = '#ff4d6d';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#1f0c24';
  ctx.strokeStyle = '#ff4d6d';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  const sides = 8;
  for (let i = 0; i < sides; i += 1) {
    const angle = (Math.PI * 2 * i) / sides + Math.PI / 8;
    const rad = i % 2 === 0 ? r : r * 0.88;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ic neon kor catlaklari
  ctx.shadowColor = '#ff9f1c';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = '#ff9f1c';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, -r * 0.22);
  ctx.lineTo(0, 0);
  ctx.lineTo(r * 0.5, r * 0.26);
  ctx.moveTo(0, -r * 0.52);
  ctx.lineTo(0, r * 0.52);
  ctx.stroke();

  // Parlayan altin-turuncu cekirdek
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.11, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMage(ctx, enemy) {
  const r = enemy.radius;
  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  // Kozmik mor pelerin + neon pembe dis parlama (ICE kalkaniyla sekme)
  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#180842';
  ctx.strokeStyle = '#ff2bd6';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.28);
  ctx.lineTo(r * 1.08, r * 0.92);
  ctx.lineTo(-r * 1.08, r * 0.92);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Parlayan camgobegi enerji kuresi + run halkasi
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = 'rgba(34, 230, 255, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, r * 0.16, r * 0.48, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#22e6ff';
  ctx.beginPath();
  ctx.arc(0, r * 0.16, r * 0.32, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, r * 0.16, r * 0.14, 0, Math.PI * 2);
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
    const color = proj.reflected ? '#22e6ff' : '#ff2bd6';
    const core = proj.reflected ? '#ffffff' : '#ffe4f5';

    // Parlayan kuyruk
    const speed = Math.hypot(proj.vx, proj.vy) || 1;
    const tailX = proj.x - (proj.vx / speed) * 22;
    const tailY = proj.y - (proj.vy / speed) * 22;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4.4;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.72;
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

    ctx.shadowBlur = 0;
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, proj.radius * 0.48, 0, Math.PI * 2);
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

  // Yarim saydam neon buz kubbesi
  ctx.fillStyle = `rgba(34, 230, 255, ${0.14 + 0.14 * ratio})`;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Parlak neon dis cember
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = `rgba(34, 230, 255, ${0.55 + 0.45 * ratio})`;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Kalan kalkan suresi yayi
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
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

  // Neon Arcade oyuncu cekirdegi
  ctx.shadowColor = '#39ff88';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#120637';
  ctx.strokeStyle = '#39ff88';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Ic camgobegi enerji halkasi
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(34, 230, 255, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, player.radius * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  // Nisangaha bakan neon yon oku
  ctx.rotate(angle);
  ctx.shadowColor = '#39ff88';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(player.radius + 11, 0);
  ctx.lineTo(player.radius - 2, -6.5);
  ctx.lineTo(player.radius - 2, 6.5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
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

  // Dis halka (neon-green Web Shooter vurgusu)
  ctx.shadowColor = '#39ff88';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = '#e9e4ff';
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
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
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
    ctx.shadowColor = '#ff4d6d';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ff4d6d';
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(185, 176, 230, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 77, 109, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

function drawHud(ctx, state) {
  const { width, height } = state;

  ctx.save();

  // Sol ust: Canlar
  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.textAlign = 'left';
  ctx.fillText('CAN', 20, 22);
  for (let i = 0; i < state.maxLives; i += 1) {
    drawHeart(ctx, 28 + i * 26, 40, 11, i < state.lives);
  }

  // Orta ust: Dalga + oyun adi
  ctx.textAlign = 'center';
  ctx.font = '400 18px Audiowide, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#39ff88';
  ctx.shadowBlur = 10;
  ctx.fillText(`DALGA ${state.wave}`, width / 2, 28);
  ctx.shadowBlur = 0;

  const remaining = Math.max(0, state.waveTarget - state.waveSpawned) + state.enemies.length;
  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.fillText(`WEB SHOOTER · Kalan: ${remaining}`, width / 2, 46);

  // Sag ust: Skor (sag ustteki HTML baglanti rozetinin altinda)
  ctx.textAlign = 'right';
  ctx.font = '700 12px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.fillText('SKOR', width - 20, 62);
  ctx.font = '400 24px Audiowide, sans-serif';
  ctx.fillStyle = '#ffd23f';
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 12;
  ctx.fillText(String(state.score).padStart(5, '0'), width - 20, 88);
  ctx.shadowBlur = 0;

  // Sol alt: 500 ms bekleme cubugu
  const barX = 20;
  const barY = height - 30;
  const barW = 168;
  const barH = 12;
  const readyRatio = 1 - Math.min(1, state.cooldownMs / state.cooldownDurationMs);
  const isReady = state.cooldownMs <= 0;

  ctx.textAlign = 'left';
  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = isReady ? '#39ff88' : '#ffd23f';
  ctx.fillText(isReady ? 'BÜYÜ HAZIR' : `BEKLEME (${Math.ceil(state.cooldownMs)} ms)`, barX, barY - 6);

  ctx.fillStyle = 'rgba(18, 6, 55, 0.85)';
  ctx.strokeStyle = isReady ? '#39ff88' : '#3b2a7a';
  ctx.lineWidth = 1.4;
  ctx.fillRect(barX, barY, barW, barH);
  ctx.strokeRect(barX, barY, barW, barH);

  ctx.fillStyle = isReady ? '#39ff88' : '#ffd23f';
  ctx.fillRect(barX + 1, barY + 1, Math.max(0, (barW - 2) * readyRatio), barH - 2);

  // Sag alt: Kisa dusman-buyu ozeti
  ctx.textAlign = 'right';
  ctx.font = '700 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#a99fdc';
  ctx.fillText('Örümcek → 1:WEB   ·   Büyücü → 2:ICE   ·   Golem → 3:FIRE', width - 20, height - 19);

  // Yeni dalga basligi (kisa sureli)
  if (state.waveBannerMs > 0 && !state.gameOver) {
    const alpha = Math.min(1, state.waveBannerMs / (WAVE_BANNER_MS * 0.4));
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.font = '400 36px Audiowide, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#39ff88';
    ctx.shadowBlur = 18;
    ctx.fillText(`DALGA ${state.wave}`, width / 2, height * 0.34);
  }

  ctx.restore();
}

function drawDamageFlash(ctx, state) {
  if (state.damageFlashMs <= 0) return;
  const alpha = 0.28 * (state.damageFlashMs / DAMAGE_FLASH_MS);
  ctx.save();
  ctx.fillStyle = `rgba(255, 77, 109, ${alpha})`;
  ctx.fillRect(0, 0, state.width, state.height);
  ctx.restore();
}

function drawGameOver(ctx, state) {
  if (!state.gameOver) return;
  const { width, height } = state;

  ctx.save();
  ctx.fillStyle = 'rgba(5, 1, 15, 0.84)';
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 24;
  ctx.font = '400 46px Audiowide, sans-serif';
  ctx.fillText('OYUN BİTTİ', width / 2, height / 2 - 42);
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffd23f';
  ctx.font = '400 20px Audiowide, sans-serif';
  ctx.fillText(`SKOR: ${state.score}   ·   DALGA: ${state.wave}`, width / 2, height / 2 + 8);

  ctx.fillStyle = '#b9b0e6';
  ctx.font = '500 16px Rajdhani, sans-serif';
  ctx.fillText('Tekrar oynamak için Enter · Menü için Esc', width / 2, height / 2 + 44);
  ctx.restore();
}

export function renderScene(ctx, state) {
  ctx.fillStyle = '#05010f';
  ctx.fillRect(0, 0, state.width, state.height);

  drawWall(ctx, state.width, state.height);
  drawCenterMark(ctx, state.width, state.height);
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
