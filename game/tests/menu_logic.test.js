import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createChooser,
  chooserHandle,
  createMenuLayout,
  createGameOverLayout,
  pointInRect,
} from '../menu_logic.js';

function centerOf(rect) {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

test('G2-1: klavye 1->shooter, 2->fruit, 3->serpent, 4 (shortcut)->tower secer', () => {
  const layout = createMenuLayout(960, 600);
  const chooser = createChooser(layout);

  assert.equal(chooserHandle(chooser, { type: 'spell', gesture: 'WEB', via: 'key' }), 'shooter');
  assert.equal(chooserHandle(chooser, { type: 'spell', gesture: 'ICE', via: 'key' }), 'fruit');
  assert.equal(chooserHandle(chooser, { type: 'spell', gesture: 'FIRE', via: 'key' }), 'serpent');
  assert.equal(chooserHandle(chooser, { type: 'shortcut', index: 3 }), 'tower');
});

test('G2-2: ok tuslari vurgulamayi kaydirir, kenarda durur; Enter vurgulanan ogeyi secer', () => {
  const layout = createMenuLayout(960, 600);
  const chooser = createChooser(layout);

  assert.equal(chooser.focusedIndex, 0);

  // Sol kenarda durur
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: -1 }), null);
  assert.equal(chooser.focusedIndex, 0);

  // Saga gec -> 1 ('fruit') -> 2 ('serpent') -> 3 ('tower')
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 1);
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 2);
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 3);

  // Sag kenarda durur
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 3);

  // Enter vurgulanani ('tower') secer
  assert.equal(chooserHandle(chooser, { type: 'restart' }), 'tower');

  // Sola don + Enter -> 'serpent'
  chooserHandle(chooser, { type: 'nav', dir: -1 });
  assert.equal(chooser.focusedIndex, 2);
  assert.equal(chooserHandle(chooser, { type: 'restart' }), 'serpent');
});

test('G2-3: nisangah kartin ustundeyken via:card hareketi (WEB, ICE, FIRE) o karti secer', () => {
  const layout = createMenuLayout(960, 600);
  const chooser = createChooser(layout);
  const left = centerOf(layout[0].rect);
  const right = centerOf(layout[1].rect);

  chooserHandle(chooser, { type: 'aim', x: left.x, y: left.y });
  assert.equal(chooser.hoveredIndex, 0);
  assert.equal(chooser.focusedIndex, 0);
  for (const gesture of ['WEB', 'ICE', 'FIRE']) {
    assert.equal(
      chooserHandle(chooser, { type: 'spell', gesture, via: 'card' }),
      'shooter',
    );
  }

  chooserHandle(chooser, { type: 'aim', x: right.x, y: right.y });
  assert.equal(chooser.hoveredIndex, 1);
  assert.equal(chooser.focusedIndex, 1);
  for (const gesture of ['WEB', 'ICE', 'FIRE']) {
    assert.equal(
      chooserHandle(chooser, { type: 'spell', gesture, via: 'card' }),
      'fruit',
    );
  }
});

test('G2-4: nisangah hicbir kartin ustunde degilken via:card hareketi secmez (vurgu son degerde kalir)', () => {
  const layout = createMenuLayout(960, 600);
  const chooser = createChooser(layout);

  // Baslangicta hoveredIndex = -1
  assert.equal(chooserHandle(chooser, { type: 'spell', gesture: 'WEB', via: 'card' }), null);

  // Sag karta gel, sonra bosluga cik
  const right = centerOf(layout[1].rect);
  chooserHandle(chooser, { type: 'aim', x: right.x, y: right.y });
  assert.equal(chooser.hoveredIndex, 1);
  assert.equal(chooser.focusedIndex, 1);

  chooserHandle(chooser, { type: 'aim', x: 5, y: 5 });
  assert.equal(chooser.hoveredIndex, -1);
  assert.equal(chooser.focusedIndex, 1, 'vurgu son degerde kalmali');

  for (const gesture of ['WEB', 'ICE', 'FIRE']) {
    assert.equal(chooserHandle(chooser, { type: 'spell', gesture, via: 'card' }), null);
  }
});

test('G2-5: tiklama yalnizca kartin icindeyse secer', () => {
  const layout = createMenuLayout(960, 600);
  const chooser = createChooser(layout);
  const left = centerOf(layout[0].rect);
  const right = centerOf(layout[1].rect);

  // Bosluga tiklama -> null
  assert.equal(chooserHandle(chooser, { type: 'click', x: 10, y: 10 }), null);

  // Sol karta tiklama -> shooter
  assert.equal(chooserHandle(chooser, { type: 'click', x: left.x, y: left.y }), 'shooter');

  // Sag karta tiklama -> fruit
  assert.equal(chooserHandle(chooser, { type: 'click', x: right.x, y: right.y }), 'fruit');
});

test('oyun bitti secicisinde via:key yok sayilir; nisangah disaridayken kart hareketi secmez', () => {
  const buttons = createGameOverLayout(960, 600);
  const chooser = createChooser(buttons, { allowKeyShortcuts: false });

  // Klavye 1/2/3 tamamen yok sayilir
  for (const gesture of ['WEB', 'ICE', 'FIRE']) {
    assert.equal(chooserHandle(chooser, { type: 'spell', gesture, via: 'key' }), null);
  }

  // Nisangah dugmenin disindayken kart hareketi secmez
  chooserHandle(chooser, { type: 'aim', x: 20, y: 20 });
  assert.equal(chooser.hoveredIndex, -1);
  for (const gesture of ['WEB', 'ICE', 'FIRE']) {
    assert.equal(chooserHandle(chooser, { type: 'spell', gesture, via: 'card' }), null);
  }

  // Nisangah "Menu" dugmesinin uzerindeyken kart hareketi secer
  const menuCenter = centerOf(buttons[1].rect);
  chooserHandle(chooser, { type: 'aim', x: menuCenter.x, y: menuCenter.y });
  assert.equal(chooserHandle(chooser, { type: 'spell', gesture: 'ICE', via: 'card' }), 'menu');

  // "Tekrar" dugmesine tiklama secer
  const restartCenter = centerOf(buttons[0].rect);
  assert.equal(
    chooserHandle(chooser, { type: 'click', x: restartCenter.x, y: restartCenter.y }),
    'restart',
  );
});

test('createMenuLayout ve createGameOverLayout sinirlar icinde ve ortusmeden olusur', () => {
  const menu = createMenuLayout(960, 600);
  assert.equal(menu.length, 4);
  assert.equal(menu[0].id, 'shooter');
  assert.equal(menu[0].title, 'Web Shooter');
  assert.equal(menu[1].id, 'fruit');
  assert.equal(menu[1].title, 'Peak Slice');
  assert.equal(menu[2].id, 'serpent');
  assert.equal(menu[2].title, 'Neon Serpent');
  assert.equal(menu[3].id, 'tower');
  assert.equal(menu[3].title, 'Neon Tower');
  assert.ok(menu[0].rect.x >= 0);
  assert.ok(menu[0].rect.x + menu[0].rect.w < menu[1].rect.x);
  assert.ok(menu[1].rect.x + menu[1].rect.w < menu[2].rect.x);
  assert.ok(menu[2].rect.x + menu[2].rect.w < menu[3].rect.x);
  assert.ok(menu[3].rect.x + menu[3].rect.w <= 960);

  const over = createGameOverLayout(960, 600);
  assert.equal(over.length, 2);
  assert.equal(over[0].id, 'restart');
  assert.equal(over[1].id, 'menu');
  assert.ok(over[0].rect.x + over[0].rect.w < over[1].rect.x);
  assert.equal(pointInRect(over[0].rect.x, over[0].rect.y, over[0].rect), true);
  assert.equal(pointInRect(over[0].rect.x - 1, over[0].rect.y, over[0].rect), false);
});
