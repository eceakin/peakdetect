// menu_scene.js - Neon Arcade oyun secim menusu sahnesi (6 oyun).

import { createChooser, chooserHandle, createMenuLayout } from './menu_logic.js';
import { loadBestScore as loadFruitBestScore } from './fruit_render.js';
import { loadBestScore as loadSerpentBestScore } from './serpent_render.js';
import { loadBestScore as loadTowerBestScore } from './tower_render.js';
import { loadBestScore as loadBrickBestScore } from './brick_render.js';
import { loadBestScore as loadFrenzyBestScore } from './frenzy_render.js';

const MENU_HINT = '1 2 3 4 5 6 oyun seç · ← → Enter başla · Space ortala · fare / kart';
const SHOOTER_BEST_KEY = 'peakdetect.webshooter.best';

function formatBestScore(score) {
  return String(Math.max(0, Math.floor(score))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function loadShooterBestScore() {
  try {
    const storage = typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
    if (!storage || typeof storage.getItem !== 'function') return 0;
    const val = Number.parseInt(storage.getItem(SHOOTER_BEST_KEY), 10);
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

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

function drawSpacedText(ctx, text, cx, y, spacing) {
  if (!spacing || typeof ctx.measureText !== 'function') {
    ctx.fillText(text, cx, y);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW = widths.reduce((sum, w) => sum + w, 0) + spacing * Math.max(0, chars.length - 1);
  let x = cx - totalW / 2;
  ctx.save();
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i += 1) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + spacing;
  }
  ctx.restore();
}

function drawNeonBackdrop(ctx, width, height) {
  // Radyal zemin gecisi (neon-arcade.md §2)
  if (typeof ctx.createRadialGradient === 'function') {
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.3,
      20,
      width * 0.5,
      height * 0.3,
      Math.max(width, height) * 0.78,
    );
    bg.addColorStop(0, '#2a0b5e');
    bg.addColorStop(0.55, '#0b0326');
    bg.addColorStop(1, '#05010f');
    ctx.fillStyle = bg;
  } else {
    ctx.fillStyle = '#0b0326';
  }
  ctx.fillRect(0, 0, width, height);

  // Kartlarin arkasinda yumusak retro gunes
  if (typeof ctx.createLinearGradient === 'function') {
    ctx.save();
    const sunR = 112;
    const sunCx = width * 0.5;
    const sunCy = height * 0.49;
    const sunGrad = ctx.createLinearGradient(sunCx, sunCy - sunR, sunCx, sunCy + sunR);
    sunGrad.addColorStop(0, 'rgba(255, 210, 63, 0.22)');
    sunGrad.addColorStop(0.7, 'rgba(255, 43, 214, 0.20)');
    sunGrad.addColorStop(1, 'rgba(255, 43, 214, 0.04)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunCx, sunCy, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Altta pembe/camgobegi perspektif izgara
  const horizonY = height - 118;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizonY, width, height - horizonY);
  ctx.clip();

  // Yatay pembe cizgiler (ufka yaklastikca siklasir ve solar)
  const hLines = 8;
  for (let i = 1; i <= hLines; i += 1) {
    const t = i / hLines;
    const y = horizonY + t * t * (height - horizonY);
    ctx.strokeStyle = `rgba(255, 43, 214, ${(0.08 + 0.34 * t).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Dikey camgobegi perspektif cizgileri
  const vanishX = width * 0.5;
  const vanishY = horizonY - 26;
  const cols = 14;
  for (let i = -cols; i <= cols; i += 1) {
    const bottomX = vanishX + i * 74;
    const alpha = Math.max(0.06, 0.32 - Math.abs(i) * 0.016);
    ctx.strokeStyle = `rgba(34, 230, 255, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(vanishX + i * 16, horizonY);
    ctx.lineTo(bottomX, height);
    ctx.stroke();
  }

  // Ufuk yumusatma ortusu
  if (typeof ctx.createLinearGradient === 'function') {
    const fade = ctx.createLinearGradient(0, horizonY, 0, horizonY + 52);
    fade.addColorStop(0, 'rgba(11, 3, 38, 0.95)');
    fade.addColorStop(1, 'rgba(11, 3, 38, 0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, horizonY, width, 52);
  }
  ctx.restore();
}

function drawWebShooterIcon(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#39ff88';
  ctx.lineWidth = 2;
  ctx.shadowColor = '#39ff88';
  ctx.shadowBlur = 10;

  // 3 ic ice halka + merkez
  for (const r of [9, 24, 41]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 8 isin kolu
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 45, Math.sin(a) * 45);
  }
  ctx.stroke();

  // Sol alt buz kuresi (camgobegi), sag alt ates kuresi (kirmizi)
  ctx.shadowBlur = 8;
  ctx.shadowColor = '#22e6ff';
  ctx.fillStyle = '#22e6ff';
  ctx.beginPath();
  ctx.arc(-32, 30, 6.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = '#ff4d6d';
  ctx.fillStyle = '#ff4d6d';
  ctx.beginPath();
  ctx.arc(34, 21, 6.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawPeakSliceIcon(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);

  // Kirmizi/pembe ve altin iki meyve
  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ff3b6b';
  ctx.beginPath();
  ctx.arc(-14, 8, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = '#ff9f1c';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(17, -6, 19, 0, Math.PI * 2);
  ctx.fill();

  // Capraz parlayan bicak kesigi
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-44, 38);
  ctx.lineTo(44, -40);
  ctx.stroke();

  ctx.restore();
}

function drawNeonSerpentIcon(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);

  // S-kivrimli neon isik yilani govdesi (camgobeginden pembeye)
  const pts = [
    [-34, 24],
    [-22, 30],
    [-8, 22],
    [-2, 8],
    [4, -8],
    [16, -20],
    [28, -16],
  ];
  for (let i = 0; i < pts.length; i += 1) {
    const t = i / (pts.length - 1);
    const [px, py] = pts[i];
    const r = 4.2 + t * 5.2;
    const red = Math.round(255 - (255 - 34) * t);
    const grn = Math.round(43 + (230 - 43) * t);
    const blu = Math.round(214 + (255 - 214) * t);
    ctx.shadowColor = `rgb(${red}, ${grn}, ${blu})`;
    ctx.shadowBlur = 10;
    ctx.fillStyle = `rgb(${red}, ${grn}, ${blu})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Yilan basi gozleri
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#090220';
  ctx.beginPath();
  ctx.arc(31, -19, 1.9, 0, Math.PI * 2);
  ctx.arc(31, -13, 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Onunde parlayan altin enerji kuresi
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(36, 12, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(36, 12, 3.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawNeonTowerIcon(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);

  // Uc kademeli neon basamak
  const steps = [
    { x: -34, y: 26, w: 36, color: '#22e6ff' },
    { x: 2, y: 6, w: 36, color: '#39ff88' },
    { x: -24, y: -16, w: 36, color: '#ff2bd6' },
  ];
  for (const st of steps) {
    ctx.shadowColor = st.color;
    ctx.shadowBlur = 10;
    ctx.fillStyle = st.color;
    drawRoundedRect(ctx, st.x, st.y, st.w, 7, 3.5);
    ctx.fill();
  }

  // Ziplama yapan neon karakter (en ust basamagin uzerinde)
  ctx.shadowColor = '#ff2bd6';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ff2bd6';
  ctx.beginPath();
  ctx.arc(16, -24, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd6f7';
  ctx.beginPath();
  ctx.arc(17, -25, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#090220';
  ctx.beginPath();
  ctx.arc(14, -26, 1.8, 0, Math.PI * 2);
  ctx.arc(20, -26, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Altin yildiz
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(-22, -32, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawNeonBrickIcon(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);

  // 2 satir neon tugla
  const rows = [
    { y: -32, colors: ['#ff2bd6', '#ffd23f', '#22e6ff'] },
    { y: -16, colors: ['#39ff88', '#ff9f1c', '#a855f7'] },
  ];
  for (const row of rows) {
    for (let i = 0; i < 3; i += 1) {
      const bx = -44 + i * 31;
      ctx.fillStyle = row.colors[i];
      drawRoundedRect(ctx, bx, row.y, 26, 11, 3);
      ctx.fill();
    }
  }

  // Parlayan top
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#22e6ff';
  ctx.beginPath();
  ctx.arc(8, 6, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(6.5, 4.5, 3, 0, Math.PI * 2);
  ctx.fill();

  // Altin neon raket
  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffd23f';
  drawRoundedRect(ctx, -32, 24, 64, 10, 5);
  ctx.fill();

  ctx.restore();
}

function drawNeonFrenzyIcon(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);

  // Buyuk neon mercan balik (sol/orta)
  ctx.shadowColor = '#ff5e7e';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ff5e7e';
  // Kuyruk
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.lineTo(-42, -16);
  ctx.lineTo(-34, 0);
  ctx.lineTo(-42, 16);
  ctx.closePath();
  ctx.fill();
  // Govde
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(-6, 0, 24, 16, 0, 0, Math.PI * 2);
  } else {
    ctx.arc(-6, 0, 18, 0, Math.PI * 2);
  }
  ctx.fill();

  // Goz
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(6, -4, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#090220';
  ctx.beginPath();
  ctx.arc(7.4, -4, 2, 0, Math.PI * 2);
  ctx.fill();

  // Kucuk camgobegi av balik (sagda)
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#22e6ff';
  ctx.beginPath();
  ctx.arc(34, -4, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(26, -4);
  ctx.lineTo(20, -10);
  ctx.lineTo(20, 2);
  ctx.closePath();
  ctx.fill();

  // Kabarciklar
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(16, -24, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(26, -30, 2.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawCrosshair(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);

  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 8;
  ctx.strokeStyle = '#e9e4ff';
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

  ctx.shadowColor = '#ffd23f';
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCard(ctx, item, isFocused, isHovered, bestScore) {
  const { x, w, h } = item.rect;
  const y = isFocused ? item.rect.y - 8 : item.rect.y;

  ctx.save();

  // Secili kartta dis parlama (neon-arcade.md §4.4)
  if (isFocused) {
    ctx.save();
    ctx.shadowColor = item.accent;
    ctx.shadowBlur = 28;
    drawRoundedRect(ctx, x, y, w, h, 16);
    ctx.fillStyle = 'rgba(18, 6, 55, 0.88)';
    ctx.fill();
    ctx.restore();
  }

  // Kart zemini
  drawRoundedRect(ctx, x, y, w, h, 16);
  ctx.fillStyle = 'rgba(18, 6, 55, 0.85)';
  ctx.fill();

  // Secili kartta hafif ic vurgu parlamasi
  if (isFocused && typeof ctx.createRadialGradient === 'function') {
    ctx.save();
    ctx.clip();
    const inner = ctx.createRadialGradient(x + w / 2, y + h * 0.42, 10, x + w / 2, y + h * 0.42, w * 0.65);
    const innerColor =
      item.id === 'shooter'
        ? 'rgba(57, 255, 136, 0.14)'
        : item.id === 'serpent'
          ? 'rgba(34, 230, 255, 0.14)'
          : item.id === 'tower'
            ? 'rgba(255, 43, 214, 0.14)'
            : item.id === 'brick'
              ? 'rgba(255, 210, 63, 0.14)'
              : item.id === 'frenzy'
                ? 'rgba(255, 94, 126, 0.14)'
                : 'rgba(255, 159, 28, 0.14)';
    inner.addColorStop(0, innerColor);
    inner.addColorStop(1, 'rgba(18, 6, 55, 0)');
    ctx.fillStyle = inner;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  // Kenar cizgisi
  drawRoundedRect(ctx, x, y, w, h, 16);
  ctx.lineWidth = isFocused ? 2.2 : 1.8;
  ctx.strokeStyle = isFocused ? item.accent : '#3b2a7a';
  ctx.stroke();

  // Sol ust tus numarasi kutusu (1..5)
  const badgeSize = 26;
  const badgeX = x + 14;
  const badgeY = y + 12;
  drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, 6);
  ctx.fillStyle = 'rgba(11, 3, 38, 0.7)';
  ctx.fill();
  ctx.strokeStyle = item.accent;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.font = '400 13px Audiowide, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = item.accent;
  ctx.fillText(item.keyLabel, badgeX + badgeSize / 2, badgeY + badgeSize / 2 + 1);

  // Nisanda rozeti (sag ust)
  if (isHovered) {
    ctx.font = '700 11px Rajdhani, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('NİŞANDA', x + w - 14, badgeY + badgeSize / 2);
  }

  // Ortadaki oyun simgesi (iki satirli yerlesime uyumlu olcek)
  const iconCx = x + w / 2;
  const iconCy = y + 60;
  ctx.save();
  ctx.translate(iconCx, iconCy);
  if (typeof ctx.scale === 'function') {
    ctx.scale(0.66, 0.66);
  }
  if (item.id === 'shooter') {
    drawWebShooterIcon(ctx, 0, 0);
  } else if (item.id === 'serpent') {
    drawNeonSerpentIcon(ctx, 0, 0);
  } else if (item.id === 'tower') {
    drawNeonTowerIcon(ctx, 0, 0);
  } else if (item.id === 'brick') {
    drawNeonBrickIcon(ctx, 0, 0);
  } else if (item.id === 'frenzy') {
    drawNeonFrenzyIcon(ctx, 0, 0);
  } else {
    drawPeakSliceIcon(ctx, 0, 0);
  }
  ctx.restore();

  // Oyun adi (Audiowide, buyuk harf - Ingilizce ozel ad oldugu icin toUpperCase)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '400 15px Audiowide, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(item.title.toUpperCase(), x + w / 2, y + 116);

  // Aciklama (Rajdhani, text-2)
  ctx.font = '500 13px Rajdhani, sans-serif';
  ctx.fillStyle = '#b9b0e6';
  ctx.fillText(item.subtitle, x + w / 2, y + 137);

  // En yuksek skor (gold, Audiowide)
  if (bestScore > 0) {
    ctx.font = '400 11px Audiowide, sans-serif';
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(`EN YÜKSEK · ${formatBestScore(bestScore)}`, x + w / 2, y + 159);
  }

  ctx.restore();
}

export function createMenuScene() {
  let shared = null;
  let chooser = null;
  let aim = { x: 0, y: 0 };
  let peakSliceBest = 0;
  let webShooterBest = 0;
  let neonSerpentBest = 0;
  let neonTowerBest = 0;
  let neonBrickBest = 0;
  let neonFrenzyBest = 0;

  function enter(sharedCtx) {
    shared = sharedCtx;
    const items = createMenuLayout(shared.width, shared.height);
    chooser = createChooser(items, { allowKeyShortcuts: true });
    aim = { x: shared.width / 2, y: shared.height / 2 };
    peakSliceBest = loadFruitBestScore();
    webShooterBest = loadShooterBestScore();
    neonSerpentBest = loadSerpentBestScore();
    neonTowerBest = loadTowerBestScore();
    neonBrickBest = loadBrickBestScore();
    neonFrenzyBest = loadFrenzyBestScore();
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

    drawNeonBackdrop(ctx, width, height);

    // Sol ust kucuk etiket
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '400 11px Audiowide, sans-serif';
    ctx.fillStyle = '#ff2bd6';
    ctx.fillText('PEAKDETECT · NEON ARCADE · MENÜ', 22, 26);

    // Ana baslik (pembe parlamali Audiowide)
    ctx.textAlign = 'center';
    ctx.font = '400 60px Audiowide, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 26;
    ctx.fillText('PEAKDETECT', width / 2, 92);
    ctx.shadowBlur = 10;
    ctx.fillText('PEAKDETECT', width / 2, 92);

    // Alt baslik (camgobegi parlamali Audiowide)
    ctx.font = '400 13px Audiowide, sans-serif';
    ctx.fillStyle = '#22e6ff';
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 10;
    drawSpacedText(ctx, 'BİLEĞİNLE OYNA', width / 2, 122, 6);
    ctx.restore();

    // Oyun kartlari
    for (let i = 0; i < chooser.items.length; i += 1) {
      const item = chooser.items[i];
      const best =
        item.id === 'fruit'
          ? peakSliceBest
          : item.id === 'serpent'
            ? neonSerpentBest
            : item.id === 'tower'
              ? neonTowerBest
              : item.id === 'brick'
                ? neonBrickBest
                : item.id === 'frenzy'
                  ? neonFrenzyBest
                  : webShooterBest;
      drawCard(
        ctx,
        item,
        i === chooser.focusedIndex,
        i === chooser.hoveredIndex,
        best,
      );
    }

    // Alt cagri satiri
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '400 16px Audiowide, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 12;
    drawSpacedText(ctx, 'NİŞANLA VE HAREKET ET', width / 2, height - 54, 4);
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
