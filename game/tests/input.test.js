import test from 'node:test';
import assert from 'node:assert/strict';

import { keyToHubEvent } from '../input.js';

test('keyToHubEvent: 1/2/3 tuslari via:key ile spell olayina donusur', () => {
  assert.deepEqual(keyToHubEvent('Digit1', '1'), {
    type: 'spell',
    gesture: 'WEB',
    via: 'key',
  });
  assert.deepEqual(keyToHubEvent('Digit2', '2'), {
    type: 'spell',
    gesture: 'ICE',
    via: 'key',
  });
  assert.deepEqual(keyToHubEvent('Digit3', '3'), {
    type: 'spell',
    gesture: 'FIRE',
    via: 'key',
  });
  // Yalnizca key veya yalnizca code ile de calisir
  assert.deepEqual(keyToHubEvent('', '1'), {
    type: 'spell',
    gesture: 'WEB',
    via: 'key',
  });
  assert.deepEqual(keyToHubEvent('Digit2', ''), {
    type: 'spell',
    gesture: 'ICE',
    via: 'key',
  });
  assert.deepEqual(keyToHubEvent('Digit4', '4'), {
    type: 'shortcut',
    index: 3,
  });
  assert.deepEqual(keyToHubEvent('Digit5', '5'), {
    type: 'shortcut',
    index: 4,
  });
  assert.deepEqual(keyToHubEvent('Digit6', '6'), {
    type: 'shortcut',
    index: 5,
  });
});

test('keyToHubEvent: ok tuslari, Esc, Space ve Enter dogru olaylari uretir', () => {
  assert.deepEqual(keyToHubEvent('ArrowLeft', 'ArrowLeft'), { type: 'nav', dir: -1 });
  assert.deepEqual(keyToHubEvent('ArrowRight', 'ArrowRight'), { type: 'nav', dir: 1 });
  assert.deepEqual(keyToHubEvent('Escape', 'Escape'), { type: 'menu' });
  assert.deepEqual(keyToHubEvent('Space', ' '), { type: 'recenter' });
  assert.deepEqual(keyToHubEvent('Enter', 'Enter'), { type: 'restart' });
});

test('keyToHubEvent: bilinmeyen tuslar null doner', () => {
  assert.equal(keyToHubEvent('KeyA', 'a'), null);
  assert.equal(keyToHubEvent('Digit7', '7'), null);
  assert.equal(keyToHubEvent('ArrowUp', 'ArrowUp'), null);
  assert.equal(keyToHubEvent('ShiftLeft', 'Shift'), null);
  assert.equal(keyToHubEvent(undefined, undefined), null);
});
