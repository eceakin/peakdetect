// menu_logic.js - Saf secici (menu ve oyun bitti ekranlari icin) ve yerlesim hesaplayici.
// DOM/Canvas bagimliligi yoktur; Node.js ile dogrudan test edilir.

export const MENU_CARD_WIDTH = 264;       // px - menu karti genisligi
export const MENU_CARD_HEIGHT = 176;      // px - menu karti yuksekligi
export const MENU_CARD_GAP = 22;          // px - menu kartlari yatay bosluk
export const MENU_ROW_GAP = 16;           // px - menu satirlari dikey bosluk
export const MENU_CARD_Y_OFFSET = 14;     // px - menu kartlarinin dikey merkezden kaymasi

export const GAMEOVER_BTN_WIDTH = 210;    // px - oyun bitti dugmesi genisligi
export const GAMEOVER_BTN_HEIGHT = 52;    // px - oyun bitti dugmesi yuksekligi
export const GAMEOVER_BTN_GAP = 28;       // px - oyun bitti dugmeleri arasi bosluk
export const GAMEOVER_BTN_Y_OFFSET = 76;  // px - oyun bitti dugmelerinin merkezden asagi kaymasi

const CARD_GESTURES = new Set(['WEB', 'ICE', 'FIRE']);

const KEY_GESTURE_INDEX = Object.freeze({
  WEB: 0,
  ICE: 1,
  FIRE: 2,
});

/**
 * (x, y) noktasi verilen dikdortgenin icinde (kenarlar dahil) mi?
 */
export function pointInRect(x, y, rect) {
  if (!rect || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  return (
    x >= rect.x &&
    x <= rect.x + rect.w &&
    y >= rect.y &&
    y <= rect.y + rect.h
  );
}

function findItemAt(items, x, y) {
  for (let i = 0; i < items.length; i += 1) {
    if (pointInRect(x, y, items[i].rect)) {
      return i;
    }
  }
  return -1;
}

/**
 * Genel secici durumu olusturur.
 * items: [{ id, rect: { x, y, w, h }, ... }]
 * options.allowKeyShortcuts: true ise klavye 1/2 (WEB/ICE) dogrudan 1./2. ogeyi secer (menu).
 *                            false ise via:'key' buyu olaylari yok sayilir (oyun bitti).
 */
export function createChooser(items, { allowKeyShortcuts = true } = {}) {
  const list = Array.isArray(items) ? items : [];
  return {
    items: list,
    focusedIndex: list.length > 0 ? 0 : -1,
    hoveredIndex: -1,
    allowKeyShortcuts: Boolean(allowKeyShortcuts),
  };
}

/**
 * Tek bir hub olayini seciciye uygular.
 * Secim yapildiysa secilen ogenin id'sini, yapilmadiysa null doner.
 */
export function chooserHandle(state, ev) {
  if (!state || !ev || !Array.isArray(state.items) || state.items.length === 0) {
    return null;
  }

  if (ev.type === 'aim') {
    const idx = findItemAt(state.items, ev.x, ev.y);
    state.hoveredIndex = idx;
    if (idx !== -1) {
      state.focusedIndex = idx;
    }
    return null;
  }

  if (ev.type === 'nav') {
    if (state.focusedIndex < 0) {
      state.focusedIndex = 0;
      return null;
    }
    if (ev.dir < 0) {
      state.focusedIndex = Math.max(0, state.focusedIndex - 1);
    } else if (ev.dir > 0) {
      state.focusedIndex = Math.min(state.items.length - 1, state.focusedIndex + 1);
    }
    return null;
  }

  if (ev.type === 'restart') {
    if (state.focusedIndex >= 0 && state.focusedIndex < state.items.length) {
      return state.items[state.focusedIndex].id;
    }
    return null;
  }

  if (ev.type === 'click') {
    const idx = findItemAt(state.items, ev.x, ev.y);
    if (idx !== -1) {
      state.hoveredIndex = idx;
      state.focusedIndex = idx;
      return state.items[idx].id;
    }
    return null;
  }

  if (ev.type === 'spell') {
    if (ev.via === 'card') {
      if (!CARD_GESTURES.has(ev.gesture)) return null;
      if (state.hoveredIndex >= 0 && state.hoveredIndex < state.items.length) {
        return state.items[state.hoveredIndex].id;
      }
      return null;
    }

    if (ev.via === 'key') {
      if (!state.allowKeyShortcuts) return null;
      const idx = KEY_GESTURE_INDEX[ev.gesture];
      if (idx !== undefined && idx < state.items.length) {
        state.focusedIndex = idx;
        return state.items[idx].id;
      }
      return null;
    }
  }

  if (ev.type === 'shortcut') {
    if (!state.allowKeyShortcuts) return null;
    const idx = ev.index;
    if (Number.isInteger(idx) && idx >= 0 && idx < state.items.length) {
      state.focusedIndex = idx;
      return state.items[idx].id;
    }
    return null;
  }

  return null;
}

/**
 * Ana menu icin 6 kartlik iki satirli yerlesim uretir (ust 3 + alt 3):
 * 'shooter', 'fruit', 'serpent', 'tower', 'brick', 'frenzy'.
 */
export function createMenuLayout(width, height) {
  const defs = [
    {
      id: 'shooter',
      title: 'Web Shooter',
      subtitle: 'Ağ · Buz · Ateş dalgaları',
      keyLabel: '1',
      accent: '#39ff88',
    },
    {
      id: 'fruit',
      title: 'Meyve Kılıcı',
      subtitle: 'Meyveleri hızla kes',
      keyLabel: '2',
      accent: '#ff9f1c',
    },
    {
      id: 'serpent',
      title: 'Işık Yılanı',
      subtitle: 'Küre topla · tuzaktan kaç',
      keyLabel: '3',
      accent: '#22e6ff',
    },
    {
      id: 'tower',
      title: 'Kule Tırmanışı',
      subtitle: 'Galata · İzmir · Bursa',
      keyLabel: '4',
      accent: '#ff2bd6',
    },
    {
      id: 'brick',
      title: 'Tuğla Fırtınası',
      subtitle: 'Raket · tuğla · power-up',
      keyLabel: '5',
      accent: '#ffd23f',
    },
    {
      id: 'frenzy',
      title: 'Büyük Lokma',
      subtitle: 'Büyü · küçükleri ye · kaç',
      keyLabel: '6',
      accent: '#ff5e7e',
    },
  ];

  const topCount = 3;
  const bottomCount = defs.length - topCount;
  const totalH = MENU_CARD_HEIGHT * 2 + MENU_ROW_GAP;
  const startY = Math.round((height - totalH) / 2 + MENU_CARD_Y_OFFSET + 14);
  const topW = MENU_CARD_WIDTH * topCount + MENU_CARD_GAP * (topCount - 1);
  const topStartX = Math.round((width - topW) / 2);
  const bottomW = MENU_CARD_WIDTH * bottomCount + MENU_CARD_GAP * Math.max(0, bottomCount - 1);
  const bottomStartX = Math.round((width - bottomW) / 2);

  return defs.map((def, i) => {
    const isTop = i < topCount;
    const col = isTop ? i : i - topCount;
    const rowStartX = isTop ? topStartX : bottomStartX;
    const x = rowStartX + col * (MENU_CARD_WIDTH + MENU_CARD_GAP);
    const y = isTop ? startY : startY + MENU_CARD_HEIGHT + MENU_ROW_GAP;
    return {
      ...def,
      rect: { x, y, w: MENU_CARD_WIDTH, h: MENU_CARD_HEIGHT },
    };
  });
}

/**
 * Oyun bitti ekrani icin iki dugmelik yerlesim uretir:
 * sol 'restart' ("Tekrar (Enter)"), sag 'menu' ("Menü (Esc)").
 */
export function createGameOverLayout(width, height) {
  const totalW = GAMEOVER_BTN_WIDTH * 2 + GAMEOVER_BTN_GAP;
  const startX = Math.round((width - totalW) / 2);
  const y = Math.round(height / 2 + GAMEOVER_BTN_Y_OFFSET);

  return [
    {
      id: 'restart',
      label: 'Tekrar (Enter)',
      rect: { x: startX, y, w: GAMEOVER_BTN_WIDTH, h: GAMEOVER_BTN_HEIGHT },
    },
    {
      id: 'menu',
      label: 'Menü (Esc)',
      rect: {
        x: startX + GAMEOVER_BTN_WIDTH + GAMEOVER_BTN_GAP,
        y,
        w: GAMEOVER_BTN_WIDTH,
        h: GAMEOVER_BTN_HEIGHT,
      },
    },
  ];
}
