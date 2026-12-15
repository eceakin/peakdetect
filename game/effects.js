// effects.js - Gorsel efektler: kirmizi tuglali duvar, WEB ipi ve agi, FIRE topu, ICE parilti.
// Hesaplar saf fonksiyonlardir (testlenir); Canvas yalnizca draw* fonksiyonlarinda kullanilir.
// Oyun kurallari game_logic.js'te kalir; burasi yalnizca ekrana cizilen kismi yonetir.

// --- Tugla duvar sabitleri ---
export const BRICK_W = 64;            // tugla genisligi (px)
export const BRICK_H = 28;            // tugla yuksekligi (px)
export const MORTAR_PX = 3;           // tuglalar arasi harc kalinligi (px)
export const WALL_DIM_ALPHA = 0.46;   // duvarin ustundeki karartma katmani (0..1)
export const WALL_MORTAR_COLOR = '#18051f';   // koyu neon-mor harc rengi
export const BRICK_NOISE_FREQ_X = 0.6;        // tugla tonu gurultusu yatay frekansi (tugla basina)
export const BRICK_NOISE_FREQ_Y = 0.9;        // tugla tonu gurultusu dikey frekansi (tugla basina)
export const BRICK_NOISE_SMOOTH_W = 0.65;     // yumusak gurultu agirligi (kalani tugla basina rastgele)
export const BRICK_R_MIN = 116;               // en acik/koyu kirmizi kanal alt siniri (0..255)
export const BRICK_R_RANGE = 66;              // kirmizi kanal degisim araligi
export const BRICK_G_MIN = 14;                // yesil kanal alt siniri
export const BRICK_G_RANGE = 18;              // yesil kanal degisim araligi
export const BRICK_B_MIN = 36;                // mavi kanal alt siniri (neon yakut tonu)
export const BRICK_B_RANGE = 28;              // mavi kanal degisim araligi

// --- WEB sabitleri ---
export const ROPE_SEGMENTS = 28;              // ip nokta sayisi (parca)
export const ROPE_WAVE_AMPLITUDE_PX = 14;     // ip dalga genligi (px)
export const ROPE_WAVE_COUNT = 3;             // ip boyunca dalga sayisi
export const ROPE_WAVE_PHASE_RAD = 9;         // ucus boyunca faz kaymasi (rad)
export const ROPE_START_RAMP = 0.2;           // ipin oyuncu ucunda dalganin acildigi kesir (0..1)
export const ROPE_LAUNCH_RAMP = 6;            // atis basinda dalganin acilma hizi (ilerleme carpani)
export const WEB_SPOKES = 12;                 // ag kol sayisi
export const WEB_RINGS = 5;                   // ag halka sayisi
export const WEB_RADIUS_HIT_PX = 46;          // isabetli agin yaricapi (px)
export const WEB_RADIUS_MISS_PX = 28;         // iskada agin yaricapi (px)
export const WEB_MISS_ALPHA = 0.45;           // iska agi saydamligi (0..1)
export const WEB_RING_JITTER = 0.08;          // halka noktasi yaricap sapmasi (halka araligina oran)
export const WEB_RING_SAG = 0.86;             // halka egriligi: kontrol noktasinin kirisa gore ici (0..1)
export const WEB_GROW_MS = 160;               // agin buyuyerek acilma suresi (ms)
export const WEB_LIFE_MS = 2200;              // inen agin ekranda kalma suresi (ms)
export const WEB_FADE_MS = 700;               // omrun son kisminda solma suresi (ms)
export const MAX_LANDED_WEBS = 6;             // ayni anda tutulan inen ag sayisi ust siniri

// --- FIRE / ICE sabitleri ---
export const FIRE_SPARK_COUNT = 10;           // ates topu kuyruk kivilcimi sayisi
export const FIRE_SPARK_TRAIL = 0.35;         // kivilcimlarin yol uzerindeki kuyruk uzunlugu (ucus kesri)
export const FIRE_SPARK_SPREAD_PX = 10;       // kivilcimlarin yana sacilma genligi (px)
export const FIRE_BALL_RADIUS_PX = 11;        // ates topu yaricapi (px)
export const FIRE_BURST_RADIUS_PX = 52;       // isabetli patlamanin en buyuk yaricapi (px)
export const FIRE_BURST_MISS_RADIUS_PX = 26;  // iskada patlama yaricapi (px)
export const ICE_GLINT_RADIUS_PX = 62;        // kalkan acilis parilti yaricapi (px)
export const ICE_GLINT_RAYS = 6;              // kristal isin sayisi
export const ICE_REFLECT_SPARKS = 8;          // yansima kivilcim sayisi
export const ICE_REFLECT_RADIUS_PX = 34;      // yansima kivilcim yaricapi (px)

const TWO_PI = Math.PI * 2;

// --- Saf yardimcilar ---

export function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Kubik ease-out: 0 -> 0, 1 -> 1, monoton artan, sona dogru yavaslar.
export function easeOutCubic(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function smoothstep01(t) {
  return t * t * (3 - 2 * t);
}

// Iki tamsayidan 32 bit karma (deterministik; Math.random yok).
export function hash2(ix, iy) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return (h ^ (h >>> 15)) >>> 0;
}

export function hash01(ix, iy) {
  return hash2(ix, iy) / 4294967296;
}

// Tohumdan 0..1 uretici (mulberry32).
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Konumdan turetilen yumusak (bilineer) deger gurultusu, 0..1.
export function valueNoise(x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smoothstep01(x - x0);
  const fy = smoothstep01(y - y0);
  const a = hash01(x0, y0);
  const b = hash01(x0 + 1, y0);
  const c = hash01(x0, y0 + 1);
  const d = hash01(x0 + 1, y0 + 1);
  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fy;
}

// --- Tugla duvar ---

// Ekrani kaplayan tugla listesi. Tek sayili siralar yarim tugla kaydirilir.
// Her eleman: { x, y, w, h, col, row } (px)
export function brickLayout(width, height) {
  const bricks = [];
  const rows = Math.ceil(height / BRICK_H);
  for (let row = 0; row < rows; row += 1) {
    const offset = row % 2 === 1 ? -BRICK_W / 2 : 0;
    const cols = Math.ceil((width - offset) / BRICK_W);
    for (let col = 0; col < cols; col += 1) {
      bricks.push({ x: offset + col * BRICK_W, y: row * BRICK_H, w: BRICK_W, h: BRICK_H, col, row });
    }
  }
  return bricks;
}

// Tugla rengi: konumdan turetilen, kirmizi baskin { r, g, b } (0..255 tamsayi).
export function brickColor(col, row) {
  const smooth = valueNoise(col * BRICK_NOISE_FREQ_X + (row % 2) * 0.3, row * BRICK_NOISE_FREQ_Y);
  const tone = BRICK_NOISE_SMOOTH_W * smooth + (1 - BRICK_NOISE_SMOOTH_W) * hash01(col, row);
  return {
    r: Math.round(BRICK_R_MIN + tone * BRICK_R_RANGE),
    g: Math.round(BRICK_G_MIN + tone * BRICK_G_RANGE),
    b: Math.round(BRICK_B_MIN + tone * BRICK_B_RANGE),
  };
}

// --- WEB ipi ---

// Oyuncudan (sx,sy) hedefe (tx,ty) giden ip noktalari. t = ucus ilerlemesi (0..1).
// Ip kubik ease-out ile yavaslayarak hedefe ulasir; dalga hedefe dogru soner.
export function ropePoints(sx, sy, tx, ty, t, segments = ROPE_SEGMENTS) {
  const progress = easeOutCubic(t);
  const hx = sx + (tx - sx) * progress;
  const hy = sy + (ty - sy) * progress;
  const dx = tx - sx;
  const dy = ty - sy;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const points = [];
  for (let i = 0; i <= segments; i += 1) {
    const s = i / segments;
    const bx = sx + (hx - sx) * s;
    const by = sy + (hy - sy) * s;
    const envelope = (1 - s) * Math.min(1, s / ROPE_START_RAMP);
    const wave =
      ROPE_WAVE_AMPLITUDE_PX *
      envelope *
      Math.min(1, progress * ROPE_LAUNCH_RAMP) *
      Math.sin(s * ROPE_WAVE_COUNT * TWO_PI - progress * ROPE_WAVE_PHASE_RAD);
    points.push({ x: bx + nx * wave, y: by + ny * wave });
  }
  return points;
}

// --- WEB agi ---

// Merkezi (0,0) olan ag geometrisi. Ag basina sabit tohum -> ayni sekil.
// { spokes: [{x,y}] (kol uclari), rings: [{ radius, points: [{x,y}], controls: [{x,y}] }] }
// controls[i], points[i] ile points[i+1] arasindaki egri icin ic kontrol noktasidir.
export function webGeometry(radius, seed, spokeCount = WEB_SPOKES, ringCount = WEB_RINGS) {
  const rng = makeRng(seed);
  const step = TWO_PI / spokeCount;
  const rot = rng() * step;
  const spokes = [];
  for (let i = 0; i < spokeCount; i += 1) {
    const a = rot + i * step;
    spokes.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  const rings = [];
  const ringGap = radius / ringCount;
  for (let k = 1; k <= ringCount; k += 1) {
    const base = ringGap * k;
    const radii = [];
    for (let i = 0; i < spokeCount; i += 1) {
      const jitter = k === ringCount ? 0 : (rng() * 2 - 1) * WEB_RING_JITTER * ringGap;
      radii.push(Math.min(radius, base + jitter));
    }
    const points = [];
    const controls = [];
    for (let i = 0; i < spokeCount; i += 1) {
      const a = rot + i * step;
      points.push({ x: Math.cos(a) * radii[i], y: Math.sin(a) * radii[i] });
      const mid = a + step / 2;
      const midR = ((radii[i] + radii[(i + 1) % spokeCount]) / 2) * Math.cos(step / 2) * WEB_RING_SAG;
      controls.push({ x: Math.cos(mid) * midR, y: Math.sin(mid) * midR });
    }
    rings.push({ radius: base, points, controls });
  }
  return { spokes, rings };
}

// Hedef konumundan ag tohumu (ayni yere inen ag hep ayni sekilde).
export function webSeed(x, y) {
  return hash2(Math.round(x), Math.round(y));
}

// Inen ag listesine ekler; ust sinir asilirsa en eskiler atilir.
export function addLandedWeb(list, web, max = MAX_LANDED_WEBS) {
  list.push(web);
  while (list.length > max) list.shift();
  return list;
}

// Omru dolan aglari listeden siler (yerinde).
export function pruneLandedWebs(list, nowMs, lifeMs = WEB_LIFE_MS) {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (nowMs - list[i].bornMs >= lifeMs) list.splice(i, 1);
  }
  return list;
}

// Inen agin gorunurlugu (0..1): omrun sonunda lineer solar.
export function webAlpha(ageMs, lifeMs = WEB_LIFE_MS, fadeMs = WEB_FADE_MS) {
  if (ageMs < 0 || ageMs >= lifeMs) return 0;
  const fadeStart = lifeMs - fadeMs;
  return ageMs <= fadeStart ? 1 : clamp01((lifeMs - ageMs) / fadeMs);
}

// --- FIRE kivilcimlari ---

// Ates topunun arkasindaki kivilcimlar. t = ucus ilerlemesi (0..1).
// Her eleman: { x, y, alpha, size } (px, 0..1)
export function fireSparks(sx, sy, tx, ty, t, seed, count = FIRE_SPARK_COUNT) {
  const rng = makeRng(seed);
  const head = clamp01(t);
  const sparks = [];
  for (let i = 0; i < count; i += 1) {
    const back = ((i + 1) / count) * FIRE_SPARK_TRAIL;
    const pos = Math.max(0, head - back);
    sparks.push({
      x: sx + (tx - sx) * pos + (rng() * 2 - 1) * FIRE_SPARK_SPREAD_PX,
      y: sy + (ty - sy) * pos + (rng() * 2 - 1) * FIRE_SPARK_SPREAD_PX,
      alpha: 1 - (i + 1) / (count + 1),
      size: 1 + rng() * 2,
    });
  }
  return sparks;
}

// --- Cizim durumu (yalnizca cizim tarafi) ---

let clockMs = 0;                 // main.js'in kare dt'lerinden ilerleyen cizim saati (ms)
let landedWebs = [];             // inen aglar (oyun mantigi orumcegi hemen siliyor)
let seenFx = new WeakSet();      // ayni efekti iki kez eklememek icin

// main.js her karede oyun dt'sini verir.
export function tickEffects(dtMs) {
  if (Number.isFinite(dtMs) && dtMs > 0) clockMs += dtMs;
  pruneLandedWebs(landedWebs, clockMs);
}

// Yeniden baslatmada cizim tarafi durumunu sifirlar.
export function resetEffects() {
  clockMs = 0;
  landedWebs = [];
  seenFx = new WeakSet();
}

export function getLandedWebs() {
  return landedWebs;
}

// WEB buyusu inmis ve daha kayitli degilse inen ag listesine ekler. Eklendiyse true.
export function trackLandedWeb(fx) {
  if (fx.kind !== 'spell' || fx.gesture !== 'WEB') return false;
  if (fx.ageMs < fx.flightMs || seenFx.has(fx)) return false;
  seenFx.add(fx);
  addLandedWeb(landedWebs, {
    x: fx.targetX,
    y: fx.targetY,
    hit: !!fx.hit,
    bornMs: clockMs - (fx.ageMs - fx.flightMs),
    seed: webSeed(fx.targetX, fx.targetY),
  });
  return true;
}

// --- Canvas cizimi ---

let wallCache = null; // { w, h, canvas }

// Yalnizca test icin: duvar onbellegini siler (davranis degismez).
export function resetWallCache() {
  wallCache = null;
}

function makeOffscreen(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function paintWall(wctx, width, height) {
  wctx.fillStyle = WALL_MORTAR_COLOR;
  wctx.fillRect(0, 0, width, height);
  const half = MORTAR_PX / 2;
  for (const b of brickLayout(width, height)) {
    const c = brickColor(b.col, b.row);
    const x = b.x + half;
    const y = b.y + half;
    const w = b.w - MORTAR_PX;
    const h = b.h - MORTAR_PX;
    wctx.fillStyle = `rgb(${c.r}, ${c.g}, ${c.b})`;
    wctx.fillRect(x, y, w, h);

    // Neon yakut ust parilti cizgisi ve derin mor alt golge
    wctx.fillStyle = 'rgba(255, 86, 146, 0.34)';
    wctx.fillRect(x, y, w, 1.5);
    wctx.fillStyle = 'rgba(9, 2, 22, 0.42)';
    wctx.fillRect(x, y + h - 2, w, 2);

    // Secili vurgulu neon-kirmizi tugla cerceveleri (deterministik)
    if (hash01(b.col + 17, b.row + 31) > 0.84) {
      wctx.strokeStyle = 'rgba(255, 45, 117, 0.42)';
      wctx.lineWidth = 1.2;
      wctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    }
  }

  // Neon Arcade kirmizi-mor radyal isik + kenar karartmasi (vignette)
  if (typeof wctx.createRadialGradient === 'function') {
    const glow = wctx.createRadialGradient(
      width * 0.5,
      height * 0.32,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    glow.addColorStop(0, 'rgba(255, 38, 102, 0.16)');
    glow.addColorStop(0.5, `rgba(18, 4, 34, ${WALL_DIM_ALPHA})`);
    glow.addColorStop(1, 'rgba(5, 1, 15, 0.78)');
    wctx.fillStyle = glow;
    wctx.fillRect(0, 0, width, height);
  } else {
    wctx.fillStyle = `rgba(12, 2, 18, ${WALL_DIM_ALPHA})`;
    wctx.fillRect(0, 0, width, height);
  }

  // Ince neon-kirmizi arena cercevesi
  wctx.strokeStyle = 'rgba(255, 45, 117, 0.36)';
  wctx.lineWidth = 2;
  wctx.strokeRect(8, 8, Math.max(0, width - 16), Math.max(0, height - 16));
}

// Duvari offscreen canvas'a bir kez cizer; boyut degisince yeniden cizer.
export function drawWall(ctx, width, height) {
  if (!wallCache || wallCache.w !== width || wallCache.h !== height) {
    const canvas = makeOffscreen(width, height);
    paintWall(canvas.getContext('2d'), width, height);
    wallCache = { w: width, h: height, canvas };
  }
  ctx.drawImage(wallCache.canvas, 0, 0);
}

function drawRope(ctx, fx, t) {
  const pts = ropePoints(fx.startX, fx.startY, fx.targetX, fx.targetY, t);
  const alpha = fx.hit ? 1 : 0.6;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = alpha;
  ctx.shadowColor = '#39ff88';
  ctx.shadowBlur = fx.hit ? 12 : 6;
  ctx.strokeStyle = '#39ff88';
  ctx.lineWidth = fx.hit ? 3.2 : 2;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();

  // Beyaz parlak ic iplik
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#eafff2';
  ctx.lineWidth = fx.hit ? 1.4 : 1;
  ctx.stroke();

  // Uctaki parlak dugum
  const tip = pts[pts.length - 1];
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, fx.hit ? 3.8 : 2.6, 0, TWO_PI);
  ctx.fill();
  ctx.restore();
}

function drawCocoon(ctx, r) {
  // Sarilmis orumcek kozasi: oval beyaz govde + capraz iplikler
  const rx = r * 0.3;
  const ry = r * 0.46;
  ctx.save();
  ctx.fillStyle = '#e2e8f0';
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TWO_PI);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(-rx, -ry, rx * 2, ry * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = -3; k <= 3; k += 1) {
    const y = (k / 3) * ry;
    ctx.moveTo(-rx, y - ry * 0.25);
    ctx.lineTo(rx, y + ry * 0.25);
    ctx.moveTo(-rx, y + ry * 0.25);
    ctx.lineTo(rx, y - ry * 0.25);
  }
  ctx.stroke();
  ctx.restore();
}

function drawLandedWeb(ctx, web) {
  const age = clockMs - web.bornMs;
  const alpha = webAlpha(age);
  if (alpha <= 0) return;
  const grow = easeOutCubic(age / WEB_GROW_MS);
  const radius = (web.hit ? WEB_RADIUS_HIT_PX : WEB_RADIUS_MISS_PX) * grow;
  if (radius < 1) return;
  const geo = webGeometry(radius, web.seed);

  ctx.save();
  ctx.translate(web.x, web.y);
  ctx.globalAlpha = alpha * (web.hit ? 1 : WEB_MISS_ALPHA);
  ctx.shadowColor = '#39ff88';
  ctx.shadowBlur = web.hit ? 10 : 4;
  ctx.strokeStyle = '#d1fae5';
  ctx.lineWidth = web.hit ? 1.6 : 1.1;
  ctx.lineCap = 'round';

  ctx.beginPath();
  for (const s of geo.spokes) {
    ctx.moveTo(0, 0);
    ctx.lineTo(s.x, s.y);
  }
  ctx.stroke();

  ctx.beginPath();
  for (const ring of geo.rings) {
    const n = ring.points.length;
    ctx.moveTo(ring.points[0].x, ring.points[0].y);
    for (let i = 0; i < n; i += 1) {
      const next = ring.points[(i + 1) % n];
      const c = ring.controls[i];
      ctx.quadraticCurveTo(c.x, c.y, next.x, next.y);
    }
  }
  ctx.stroke();

  if (web.hit) drawCocoon(ctx, radius);
  ctx.restore();
}

function drawFireball(ctx, fx, t) {
  const curX = fx.startX + (fx.targetX - fx.startX) * t;
  const curY = fx.startY + (fx.targetY - fx.startY) * t;
  const scale = fx.hit ? 1 : 0.65;
  const seed = webSeed(fx.targetX, fx.targetY);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const sp of fireSparks(fx.startX, fx.startY, fx.targetX, fx.targetY, t, seed)) {
    ctx.globalAlpha = sp.alpha * scale;
    ctx.fillStyle = sp.alpha > 0.5 ? '#fde047' : '#fb923c';
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.size, 0, TWO_PI);
    ctx.fill();
  }
  ctx.globalAlpha = scale;
  const r = FIRE_BALL_RADIUS_PX * scale;
  const grad = ctx.createRadialGradient(curX, curY, 0, curX, curY, r * 2);
  grad.addColorStop(0, 'rgba(254, 249, 195, 1)');
  grad.addColorStop(0.35, 'rgba(250, 204, 21, 0.95)');
  grad.addColorStop(0.7, 'rgba(249, 115, 22, 0.6)');
  grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(curX, curY, r * 2, 0, TWO_PI);
  ctx.fill();
  ctx.restore();
}

function drawFireBurst(ctx, fx, burstT) {
  const maxR = fx.hit ? FIRE_BURST_RADIUS_PX : FIRE_BURST_MISS_RADIUS_PX;
  const r = maxR * easeOutCubic(burstT);
  const fade = 1 - burstT;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = fade * (fx.hit ? 1 : 0.6);
  const grad = ctx.createRadialGradient(fx.targetX, fx.targetY, 0, fx.targetX, fx.targetY, Math.max(1, r));
  grad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
  grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.6)');
  grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(fx.targetX, fx.targetY, Math.max(1, r), 0, TWO_PI);
  ctx.fill();
  // Disa dogru savrulan kivilcimlar
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * TWO_PI + hash01(i, 7) * 0.4;
    const r0 = r * 0.7;
    const r1 = r * (1.0 + 0.3 * hash01(i, 3));
    ctx.moveTo(fx.targetX + Math.cos(a) * r0, fx.targetY + Math.sin(a) * r0);
    ctx.lineTo(fx.targetX + Math.cos(a) * r1, fx.targetY + Math.sin(a) * r1);
  }
  ctx.stroke();
  ctx.restore();
}

function drawIceGlint(ctx, x, y, radius, rays, burstT, alphaScale) {
  const r = radius * easeOutCubic(burstT);
  const fade = 1 - burstT;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = fade * alphaScale;
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = '#22e6ff';
  ctx.fillStyle = '#e0faff';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < rays; i += 1) {
    const a = (i / rays) * TWO_PI + burstT * 0.5;
    ctx.moveTo(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.stroke();
  // Isin uclarinda kucuk elmas parilti
  for (let i = 0; i < rays; i += 1) {
    const a = (i / rays) * TWO_PI + burstT * 0.5;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    const d = 3.5 * fade + 1;
    ctx.beginPath();
    ctx.moveTo(px, py - d);
    ctx.lineTo(px + d * 0.7, py);
    ctx.lineTo(px, py + d);
    ctx.lineTo(px - d * 0.7, py);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// state.effects listesini cizer. Oyun mantiginin sildigi WEB aglari burada kalir ve solar.
export function drawEffects(ctx, effects) {
  for (const fx of effects) trackLandedWeb(fx);
  for (const web of landedWebs) drawLandedWeb(ctx, web);

  for (const fx of effects) {
    const inFlight = fx.flightMs > 0 && fx.ageMs < fx.flightMs;
    const t = inFlight ? clamp01(fx.ageMs / fx.flightMs) : 1;
    const burstT = clamp01((fx.ageMs - fx.flightMs) / Math.max(1, fx.burstMs));

    if (fx.kind === 'shield') {
      drawIceGlint(ctx, fx.targetX, fx.targetY, ICE_GLINT_RADIUS_PX, ICE_GLINT_RAYS, burstT, 1);
    } else if (fx.kind === 'reflect') {
      drawIceGlint(ctx, fx.targetX, fx.targetY, ICE_REFLECT_RADIUS_PX, ICE_REFLECT_SPARKS, burstT, 0.9);
    } else if (fx.gesture === 'WEB') {
      if (inFlight) drawRope(ctx, fx, t);
    } else if (fx.gesture === 'FIRE') {
      if (inFlight) drawFireball(ctx, fx, t);
      else drawFireBurst(ctx, fx, burstT);
    }
  }
}
