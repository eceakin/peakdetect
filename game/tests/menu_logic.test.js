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

test('G2-1: klavye 1->shooter, 2->fruit, 3->serpent, 4->tower, 5->brick, 6->frenzy secer', () => {
  const layout = createMenuLayout(960, 600);
  const chooser = createChooser(layout);

  assert.equal(chooserHandle(chooser, { type: 'spell', gesture: 'WEB', via: 'key' }), 'shooter');
  assert.equal(chooserHandle(chooser, { type: 'spell', gesture: 'ICE', via: 'key' }), 'fruit');
  assert.equal(chooserHandle(chooser, { type: 'spell', gesture: 'FIRE', via: 'key' }), 'serpent');
  assert.equal(chooserHandle(chooser, { type: 'shortcut', index: 3 }), 'tower');
  assert.equal(chooserHandle(chooser, { type: 'shortcut', index: 4 }), 'brick');
  assert.equal(chooserHandle(chooser, { type: 'shortcut', index: 5 }), 'frenzy');
});

test('G2-2: ok tuslari vurgulamayi kaydirir, kenarda durur; Enter vurgulanan ogeyi secer', () => {
  const layout = createMenuLayout(960, 600);
  const chooser = createChooser(layout);

  assert.equal(chooser.focusedIndex, 0);

  // Sol kenarda durur
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: -1 }), null);
  assert.equal(chooser.focusedIndex, 0);

  // Saga gec -> 1 ('fruit') -> 2 ('serpent') -> 3 ('tower') -> 4 ('brick') -> 5 ('frenzy')
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 1);
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 2);
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 3);
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 4);
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 5);

  // Sag kenarda durur
  assert.equal(chooserHandle(chooser, { type: 'nav', dir: 1 }), null);
  assert.equal(chooser.focusedIndex, 5);

  // Enter vurgulanani ('frenzy') secer
  assert.equal(chooserHandle(chooser, { type: 'restart' }), 'frenzy');

  // Sola don + Enter -> 'brick'
  chooserHandle(chooser, { type: 'nav', dir: -1 });
  assert.equal(chooser.focusedIndex, 4);
  assert.equal(chooserHandle(chooser, { type: 'restart' }), 'brick');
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
  assert.equal(menu.length, 6);
  assert.equal(menu[0].id, 'shooter');
  assert.equal(menu[0].title, 'Web Shooter');
  assert.equal(menu[1].id, 'fruit');
  assert.equal(menu[1].title, 'Meyve Kılıcı');
  assert.equal(menu[2].id, 'serpent');
  assert.equal(menu[2].title, 'Işık Yılanı');
  assert.equal(menu[3].id, 'tower');
  assert.equal(menu[3].title, 'Kule Tırmanışı');
  assert.equal(menu[4].id, 'brick');
  assert.equal(menu[4].title, 'Tuğla Fırtınası');
  assert.equal(menu[5].id, 'frenzy');
  assert.equal(menu[5].title, 'Büyük Lokma');

  // Tum kartlar sinirlar icinde ve hicbiri birbiriyle ortusmez
  for (let i = 0; i < menu.length; i += 1) {
    const a = menu[i].rect;
    assert.ok(a.x >= 0 && a.x + a.w <= 960);
    assert.ok(a.y >= 0 && a.y + a.h <= 600);
    for (let j = i + 1; j < menu.length; j += 1) {
      const b = menu[j].rect;
      const separated =
        a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.equal(separated, true, `kart ${i} ve ${j} ortusmemeli`);
    }
  }

  const over = createGameOverLayout(960, 600);
  assert.equal(over.length, 2);
  assert.equal(over[0].id, 'restart');
  assert.equal(over[1].id, 'menu');
  assert.ok(over[0].rect.x + over[0].rect.w < over[1].rect.x);
  assert.equal(pointInRect(over[0].rect.x, over[0].rect.y, over[0].rect), true);
  assert.equal(pointInRect(over[0].rect.x - 1, over[0].rect.y, over[0].rect), false);
});
