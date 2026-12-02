import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'dnd-runtime-test-'));
process.env.DND_DATA_DIR = join(root, 'identity');
process.env.DND_OFFLINE = '1';
const { Storage, storage } = await import('../../server/storage.mjs');
const { DatabaseSync } = await import('node:sqlite');
const { DurableRuntime } = await import('../../server/runtime.mjs');
const { Rooms } = await import('../../server/game/rooms.mjs');
const { Game, getSequence } = await import('../../server/game/game.mjs');
const { Director } = await import('../../server/dm/director.mjs');
const { DUNGEONS } = await import('../../server/game/dungeon.mjs');
const { PERSONAS } = await import('../../server/dm/personas.mjs');
const { buildSheet } = await import('../../server/game/charsheet.mjs');
const { setSeed, rnd } = await import('../../server/util.mjs');
const { authorize, importEntry, listByAccount, settle, getById } = await import('../../server/characters.mjs');
const { createAccountService } = await import('../../server/account-service.mjs');
const { encodeState, decodeState } = await import('../../server/state-codec.mjs');
after(() => { storage.close(); rmSync(root, { recursive: true, force: true }); });

function rawSheet(name = 'Runtime hero') {
  return { name, raceId: 'human', classId: 'fighter', stats: { STR: 15, DEX: 13, CON: 14, INT: 10, WIS: 10, CHA: 8 }, flex: { CON: 1 } };
}
function registry(store) {
  const rooms = new Rooms(), players = new Map(), sessions = new Map(), emitted = [], failures = [];
  const runtime = new DurableRuntime(rooms, players, sessions, { store, onFailure: error => failures.push(error) });
  rooms.bindRegistry(id => players.get(id)?.name, id => !!players.get(id)?.online,
    room => runtime.emit(() => emitted.push({ version: runtime.version, room: room.code })),
    () => 0, id => players.get(id), id => players.get(id)?.account);
  return { rooms, players, sessions, runtime, emitted, failures };
}
async function world(store) {
  const setup = registry(store);
  for (const id of ['p-a', 'p-b']) setup.players.set(id, { pid: id, name: id, account: id, token: 'secret-' + id, online: true, roomCode: null });
  const host = setup.players.get('p-a');
  const { room } = setup.rooms.createRoom(host, { dungeonId: DUNGEONS[0].id, personaId: PERSONAS[0].id, mode: 'manual' });
  host.roomCode = room.code;
  const guest = setup.players.get('p-b');
  setup.rooms.joinRoom(room.code, guest); guest.roomCode = room.code;
  for (const id of room.members) room.sheets.set(id, buildSheet(rawSheet(id)));
  room.director = new Director({ personaId: room.personaId, dungeon: DUNGEONS[0] });
  room.director.online = false;
  room.game = new Game({ room: { code: room.code, dungeonId: room.dungeonId, hostId: host.pid, mode: 'manual' }, sheets: room.sheets, personaId: room.personaId, director: room.director });
  room.phase = 'playing'; room.game.state = 'playing';
  setup.rooms._bindGameEnd(room); setup.runtime.bindGame(room);
  room.game._startFirstTurn();
  for (const [id, p] of room.game.players) p.goals = [{ id: 'goal-' + id, name: 'Private ' + id, text: 'SECRET GOAL ' + id, status: 'assigned' }];
  // Complete the constructor's offline theme microtask before taking a checkpoint.
  await Promise.resolve(); await Promise.resolve();
  return { ...setup, room, game: room.game };
}
function dispose(rooms) {
  for (const room of rooms.rooms.values()) {
    rooms._clearConfirmTimer(room);
    if (!room.game) continue;
    room.game.closed = true;
    room.game._stopWander();
    for (const timer of room.game.timers) clearTimeout(timer);
  }
}

test('compound state tags preserve nested maps, sets and prototype-like own keys', () => {
  const input = new Map([['nested', new Set(['one', 'two'])], ['record', JSON.parse('{"__proto__":{"safe":true},"type":"map","values":[]}')]]);
  const result = decodeState(JSON.parse(JSON.stringify(encodeState(input))));
  assert.deepEqual(result, input);
  assert.equal(Object.getPrototypeOf(result.get('record')), Object.prototype);
  assert.equal(Object.hasOwn(result.get('record'), '__proto__'), true);
  assert.equal({}.safe, undefined);
});

test('a future database schema is rejected without changing its version or contents', () => {
  const directory = mkdtempSync(join(root, 'future-schema-'));
  const filename = join(directory, 'adventures.sqlite');
  const future = new DatabaseSync(filename);
  future.exec("PRAGMA user_version=99; CREATE TABLE future_data(value TEXT); INSERT INTO future_data VALUES('preserved');");
  future.close();
  assert.throws(() => new Storage(directory), /Unsupported database schema version/);
  const check = new DatabaseSync(filename, { readOnly: true });
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, 99);
    assert.equal(check.prepare('SELECT value FROM future_data').get().value, 'preserved');
    assert.equal(check.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name='documents'").get().n, 0);
  } finally { check.close(); }
});

test('committed world restores Maps, Sets, exact RNG sequence, private views and executable methods', async () => {
  const store = new Storage(mkdtempSync(join(root, 'world-')));
  let restored;
  const original = await world(store);
  try {
    setSeed(321);
    original.game.flags.add('preserved-flag');
    original.game.openedChests.add('chest-1');
    original.room.confirmed.add('p-a');
    original.game.logMsg('goal', 'PRIVATE LOG A', { private: 'p-a' });
    original.game.logMsg('goal', 'PRIVATE LOG B', { private: 'p-b' });
    const outcome = await original.runtime.run(() => {
      rnd(); original.game.logMsg('system', 'committed');
      original.runtime.emit(() => {
        const disk = store.readJson('world');
        assert.equal(disk.version, original.runtime.version, 'Nothing is emitted before the matching commit');
      });
      return { ok: true };
    }, (value, version) => ({ ...value, stateVersion: version }));
    assert.equal(outcome.stateVersion, store.readJson('world').version);
    const before = original.game.snapshotFor('p-a');
    const expectedRandom = Array.from({ length: 10 }, () => rnd());
    const expectedSequence = getSequence();
    dispose(original.rooms);
    restored = registry(store); restored.runtime.restore();
    const room = restored.rooms.rooms.get(original.room.code), game = room.game;
    assert.ok(room.sheets instanceof Map);
    assert.ok(room.ready instanceof Set);
    assert.ok(room.confirmed instanceof Set);
    assert.ok(game.entities instanceof Map);
    assert.ok(game.flags instanceof Set);
    assert.ok(game.openedChests.has('chest-1'));
    assert.deepEqual(Array.from({ length: 10 }, () => rnd()), expectedRandom);
    assert.equal(getSequence(), expectedSequence);
    assert.deepEqual(game.snapshotFor('p-a'), before);
    const wire = JSON.stringify(restored.rooms.snapshotFor(restored.players.get('p-a')));
    assert.match(wire, /SECRET GOAL p-a/);
    assert.match(wire, /PRIVATE LOG A/);
    assert.doesNotMatch(wire, /SECRET GOAL p-b|PRIVATE LOG B|secret-p-/);
    assert.equal(restored.players.get('p-a').online, false);
    assert.equal(restored.players.get('p-a').ws, null);
    assert.equal(restored.sessions.get('p-a'), 'secret-p-a');
    assert.equal(game.suspended, true);
    assert.equal(game.wanderTimer, null);
    restored.players.get('p-a').online = true;
    await restored.runtime.run(() => restored.runtime.resume(room));
    assert.equal(game.suspended, false);
    assert.ok(game.wanderTimer, 'Active room recreation starts its wander timer');
    assert.equal(game.turnTimer, null, 'Manual online turn must not gain an autoplay timer');
    const oldTurn = game.turn.playerId;
    await restored.runtime.run(() => game._endTurn());
    assert.notEqual(game.turn.playerId, oldTurn, 'Restored closures operate on restored player maps');
    assert.equal(restored.failures.length, 0);
  } finally { dispose(original.rooms); if (restored) dispose(restored.rooms); store.close(); }
});

for (const operation of ['BEGIN IMMEDIATE', 'COMMIT']) {
  test(`${operation} failure stops the runtime and emits no uncommitted success`, async () => {
    const store = new Storage(mkdtempSync(join(root, 'failure-')));
    const state = await world(store);
    try {
      await state.runtime.run(() => state.game.flags.add('last-good'));
      const before = store.readJson('world');
      const originalExec = store.db.exec.bind(store.db);
      store.db.exec = sql => { if (sql === operation) throw new Error('injected ' + operation); return originalExec(sql); };
      let executed = false, emitted = false;
      await assert.rejects(state.runtime.run(() => {
        executed = true;
        state.game.flags.add('uncommitted');
        store.recordAction('p-a', 'must-rollback', 'test', { ok: true });
        state.runtime.emit(() => { emitted = true; });
      }), /injected/);
      assert.equal(executed, operation === 'COMMIT');
      assert.equal(emitted, false);
      assert.equal(state.runtime.failed, true);
      assert.equal(state.failures.length, 1);
      assert.equal(state.game.closed, true);
      assert.equal(store.depth, 0);
      assert.equal(state.runtime.active, false);
      assert.deepEqual(store.readJson('world'), before);
      assert.equal(store.findAction('p-a', 'must-rollback'), null);
      await assert.rejects(state.runtime.run(() => { throw new Error('must not run'); }), /STORAGE_UNAVAILABLE/);
    } finally { dispose(state.rooms); store.close(); }
  });
}

test('same-adventure settlement cannot duplicate progression or adventure count', () => {
  const created = authorize('settlement-owner', null, rawSheet());
  assert.ok(created.characterId);
  const first = settle(created.characterId, { level: 2, xp: 123, adventureId: 'episode-run-1' });
  assert.equal(first.ok, true);
  const saved = getById(created.characterId);
  assert.equal(saved.adventureCount, 1);
  const repeated = settle(created.characterId, { level: 3, xp: 999, dead: true, adventureId: 'episode-run-1' });
  assert.equal(repeated.duplicate, true);
  assert.deepEqual(getById(created.characterId), saved);
  settle(created.characterId, { level: 3, xp: 200, adventureId: 'episode-run-2' });
  assert.equal(getById(created.characterId).adventureCount, 2);
});

test('restored manual monster turn rebuilds the omitted action closure against current entities', async () => {
  const store = new Storage(mkdtempSync(join(root, 'monster-')));
  const original = await world(store);
  let restored;
  try {
    const monster = [...original.game.entities.values()].find(entity => entity.kind === 'monster');
    assert.ok(monster);
    await original.runtime.run(() => {
      original.game.turn = { kind: 'monster', actorEid: monster.eid, round: 1 };
      original.game._scheduleMonsterTurn(monster.eid);
    });
    assert.equal(typeof original.game._pendingMonster, 'function');
    dispose(original.rooms);
    restored = registry(store); restored.runtime.restore();
    const room = restored.rooms.rooms.get(original.room.code), game = room.game;
    assert.notEqual(typeof game._pendingMonster, 'function', 'Closures are reconstructed rather than serialized');
    await restored.runtime.run(() => restored.runtime.resume(room));
    assert.equal(typeof game._pendingMonster, 'function');
    let invoked;
    game._monsterAct = entity => { invoked = entity; };
    await restored.runtime.run(() => game._pendingMonster());
    assert.equal(invoked, game.entities.get(monster.eid));
    assert.notEqual(invoked, monster, 'No closure refers to the discarded world');
  } finally { dispose(original.rooms); if (restored) dispose(restored.rooms); store.close(); }
});

test('overlapping mutations run in order and emit only their committed state versions', async () => {
  const store = new Storage(mkdtempSync(join(root, 'queue-')));
  const state = registry(store);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const order = [], versions = [];
  try {
    const first = state.runtime.run(async () => {
      order.push('first-start');
      state.runtime.emit(() => versions.push(store.readJson('world').version));
      await gate;
      order.push('first-end');
    });
    const second = state.runtime.run(() => {
      order.push('second');
      state.runtime.emit(() => versions.push(store.readJson('world').version));
    });
    await Promise.resolve();
    assert.deepEqual(order, ['first-start']);
    assert.deepEqual(versions, []);
    release();
    await Promise.all([first, second]);
    assert.deepEqual(order, ['first-start', 'first-end', 'second']);
    assert.deepEqual(versions, [1, 2]);
    assert.equal(state.runtime.pending, 0);
    assert.equal(store.depth, 0);
  } finally { store.close(); }
});

test('prototype-like account names can register, sign in, create and list only their own characters', async () => {
  const accountService = createAccountService(storage);
  const ids = new Set();
  for (const name of ['constructor', '__proto__', 'toString']) {
    assert.equal((await accountService.registerAccount(name, 'test-password')).ok, true);
    assert.equal((await accountService.verifyAccount(name, 'test-password')).ok, true);
    assert.deepEqual(listByAccount(name), []);
    const created = authorize(name, null, rawSheet(name));
    assert.ok(created.characterId);
    const imported = importEntry(name, 'legacy-id', rawSheet('Imported ' + name));
    assert.ok(imported.characterId);
    const roster = listByAccount(name);
    assert.equal(roster.length, 2);
    assert.ok(roster.every(character => !ids.has(character.characterId)));
    roster.forEach(character => ids.add(character.characterId));
    assert.equal(importEntry(name, 'legacy-id', rawSheet()).characterId, imported.characterId);
  }
});
