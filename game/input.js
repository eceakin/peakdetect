// input.js - Tek giris merkezi (InputHub) ve fare/klavye surucusu.
// Oyun yalnizca bu merkezden gelen standart olaylari dinler:
//   { type: 'aim', x, y }
//   { type: 'spell', gesture: 'WEB' | 'ICE' | 'FIRE' }
//   { type: 'recenter' }
//   { type: 'restart' }
// 3.3'te Web Serial baglantisi da ayni hub.emit(...) arayuzune takilacak.

const KEY_TO_GESTURE = Object.freeze({
  '1': 'WEB',
  '2': 'ICE',
  '3': 'FIRE',
  Digit1: 'WEB',
  Digit2: 'ICE',
  Digit3: 'FIRE',
});

/**
 * Tum giris kaynaklarinin (fare/klavye, ileride Web Serial) olay yaydigi tek merkez.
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

/**
 * Fare (nisan) ve klavye (1/2/3 = WEB/ICE/FIRE, Space = ortala) girisini hub'a baglar.
 * Temizleme icin detach() fonksiyonu doner.
 */
export function attachMouseKeyboard(canvas, hub) {
  function onMouseMove(ev) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = clamp((ev.clientX - rect.left) * scaleX, 0, canvas.width);
    const y = clamp((ev.clientY - rect.top) * scaleY, 0, canvas.height);

    hub.emit({ type: 'aim', x, y });
  }

  function onKeyDown(ev) {
    if (ev.code === 'Space' || ev.key === ' ') {
      ev.preventDefault();
      if (ev.repeat) return;
      hub.emit({ type: 'recenter' });
      return;
    }

    if (ev.code === 'Enter' || ev.key === 'Enter') {
      if (ev.repeat) return;
      hub.emit({ type: 'restart' });
      return;
    }

    if (ev.repeat) return;
    const gesture = KEY_TO_GESTURE[ev.code] ?? KEY_TO_GESTURE[ev.key];
    if (gesture) {
      hub.emit({ type: 'spell', gesture });
    }
  }

  canvas.addEventListener('mousemove', onMouseMove);
  window.addEventListener('keydown', onKeyDown);

  return function detach() {
    canvas.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('keydown', onKeyDown);
  };
}
