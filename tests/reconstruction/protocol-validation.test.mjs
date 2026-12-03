import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCommand } from '../../server/protocol.mjs';
import { installDialogue } from '../../server/game/systems/dialogue.mjs';
import { makeGame } from '../r1-1/_fixture.mjs';

test('malformed interaction, casting and item coordinates reject before dispatch', () => {
  for (const [t, field] of [['game:interact', 'tx'], ['game:cast', 'x'], ['game:item', 'x']]) {
    const second = field === 'tx' ? 'ty' : 'y';
    const base = { t, spellId: 's:burninghands', itemId: 'flask', [field]: 0, [second]: 0 };
    for (const bad of [null, '0', {}, [], -1, 0.5, Infinity, 10001]) {
      assert.equal(validateCommand({ ...base, [field]: bad }), 'INVALID_COORDINATES', `${t}: ${String(bad)}`);
    }
    const partial = { ...base }; delete partial[second];
    assert.equal(validateCommand(partial), 'INVALID_COORDINATES');
  }
  assert.equal(validateCommand({ t: 'game:interact' }), 'INVALID_COORDINATES');
});

test('entity targeting, map targeting and self-targeted abilities preserve valid forms', () => {
  for (const command of [
    { t: 'game:interact', targetEid: 'npc-1' },
    { t: 'game:interact', tx: 1, ty: 2 },
    { t: 'game:cast', spellId: 's:healingword' },
    { t: 'game:cast', spellId: 's:bless', targetEid: null },
    { t: 'game:cast', spellId: 's:burninghands', x: 1, y: 2 },
    { t: 'game:cast', spellId: 's:firebolt', targetEid: 'monster-1' },
    { t: 'game:item', itemId: 'potion' },
    { t: 'game:item', itemId: 'flask', targetEid: null, x: 1, y: 2 },
  ]) assert.equal(validateCommand(command), null, JSON.stringify(command));
});

test('coercion objects, prototype item keys and malformed property types cannot enter mutations', () => {
  for (const command of [
    { t: 'game:say', text: { toString: null } },
    { t: 'game:speed', speed: { toString: null, valueOf: null } },
    { t: 'game:camp-buy', itemId: '__proto__' },
    { t: 'game:item', itemId: 'constructor' },
    { t: 'game:attack', targetEid: {} },
    { t: 'room:kick', targetPid: [] },
    { t: 'game:dialogue', optionId: {} },
    { t: 'game:autoplay', on: 'false' },
    { t: 'room:ready', ready: {} },
    { t: 'game:pause', paused: 0 },
    { t: 'game:boss-vote', vote: {} },
    { t: 'roster:import', entries: [{ rosterId: { toString: null }, sheet: {} }] },
    { t: 'room:charsheet', characterId: { toString: null }, sheet: {} },
    { t: 'room:charsheet', sheet: { name: 'Hero', raceId: 'human', classId: 'fighter', background: { toString: null } } },
  ]) assert.notEqual(validateCommand(command), null, JSON.stringify(command));
  let deep = {};
  for (let i = 0; i < 30; i++) deep = { next: deep };
  assert.equal(validateCommand({ t: 'game:say', text: 'hello', extension: deep }), 'INVALID_PAYLOAD');
});

test('out-of-map interaction fails without a throw or spending the turn, then a valid action succeeds', () => {
  const g = makeGame({ w: 4, h: 4 });
  const { p } = g.addPlayer({ x: 1, y: 1 });
  g.startTurn(p.pid);
  installDialogue(g);
  for (const position of [{ tx: 0, ty: 9999 }, { tx: 9999, ty: 0 }, { tx: -1, ty: 0 }, {}, { tx: 1, ty: '1' }]) {
    assert.equal(g.actInteract(p.pid, position).ok, false);
    assert.equal(g.turn.actionUsed, false);
  }
  g.map.tiles[1][2] = { type: 'door', door: true, blockMove: true, blockSight: true };
  assert.equal(g.actInteract(p.pid, { tx: 2, ty: 1 }).ok, true);
  assert.equal(g.turn.actionUsed, true);
  assert.equal(g.map.tiles[1][2].blockMove, false);
});
