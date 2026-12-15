// input.js - Tek giris merkezi (InputHub) ve fare/klavye surucusu.
// Oyun yalnizca bu merkezden gelen standart olaylari dinler:
//   { type: 'aim', x, y }
//   { type: 'click', x, y }
//   { type: 'spell', gesture: 'WEB' | 'ICE' | 'FIRE', via: 'key' | 'card' }
//   { type: 'shortcut', index: 3 }
//   { type: 'nav', dir: -1 | 1 }
//   { type: 'menu' }
//   { type: 'recenter' }
//   { type: 'restart' }

const KEY_TO_GESTURE = Object.freeze({
  '1': 'WEB',
  '2': 'ICE',
  '3': 'FIRE',
  Digit1: 'WEB',
  Digit2: 'ICE',
  Digit3: 'FIRE',
});

/**
 * Klavye tusunu (code, key) standart hub olayina cevirir.
 * Bilinmeyen tuslar icin null doner. (DOM'suz, saf fonksiyon.)
 */
export function keyToHubEvent(code, key) {
  if (code === 'Space' || key === ' ') {
    return { type: 'recenter' };
  }
  if (code === 'Enter' || key === 'Enter') {
    return { type: 'restart' };
  }
  if (code === 'Escape' || key === 'Escape') {
    return { type: 'menu' };
  }
  if (code === 'ArrowLeft' || key === 'ArrowLeft') {
    return { type: 'nav', dir: -1 };
  }
  if (code === 'ArrowRight' || key === 'ArrowRight') {
    return { type: 'nav', dir: 1 };
  }
  const gesture = KEY_TO_GESTURE[code] ?? KEY_TO_GESTURE[key];
  if (gesture) {
    return { type: 'spell', gesture, via: 'key' };
  }
  if (code === 'Digit4' || key === '4') {
    return { type: 'shortcut', index: 3 };
  }
  if (code === 'Digit5' || key === '5') {
    return { type: 'shortcut', index: 4 };
  }
  if (code === 'Digit6' || key === '6') {
    return { type: 'shortcut', index: 5 };
  }
  return null;
}

/**
 * Tum giris kaynaklarinin (fare/klavye, Web Serial, kayit oynatma) olay yaydigi tek merkez.
 */
export function createInputHub(initialSource = 'Fare/klavye') {
  const listeners = new Set();
  let source = initialSource;

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function emit(event) {
    for (const listener of listeners) {
      listener(event);
    }
  }

  function setSource(nextSource) {
    source = nextSource;
  }

  function getSource() {
    return source;
  }

  return { subscribe, emit, setSource, getSource };
}

function clamp(v, min, max) {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

function eventToCanvasCoords(canvas, ev) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = clamp((ev.clientX - rect.left) * scaleX, 0, canvas.width);
  const y = clamp((ev.clientY - rect.top) * scaleY, 0, canvas.height);
  return { x, y };
}

/**
 * Fare (nisan, tiklama) ve klavye (1/2/3, oklar, Esc, Space, Enter) girisini hub'a baglar.
 * Temizleme icin detach() fonksiyonu doner.
 */
export function attachMouseKeyboard(canvas, hub) {
  function onMouseMove(ev) {
    const pos = eventToCanvasCoords(canvas, ev);
    if (!pos) return;
    hub.emit({ type: 'aim', x: pos.x, y: pos.y });
  }

  function onClick(ev) {
    const pos = eventToCanvasCoords(canvas, ev);
    if (!pos) return;
    hub.emit({ type: 'click', x: pos.x, y: pos.y });
  }

  function onKeyDown(ev) {
    const hubEv = keyToHubEvent(ev.code, ev.key);
    if (!hubEv) return;

    if (hubEv.type === 'recenter' || hubEv.type === 'nav') {
      ev.preventDefault();
    }
    if (ev.repeat) return;

    hub.emit(hubEv);
  }

  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('click', onClick);
  window.addEventListener('keydown', onKeyDown);

  return function detach() {
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('click', onClick);
    window.removeEventListener('keydown', onKeyDown);
  };
}
