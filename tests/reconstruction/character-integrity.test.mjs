import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'dnd-character-integrity-'));
process.env.DND_DATA_DIR = dataDir;
const { buildSheet, RACES } = await import('../../server/game/charsheet.mjs');
const { Rooms } = await import('../../server/game/rooms.mjs');
const { authorize, getById, importEntry, settle } = await import('../../server/characters.mjs');
const { flexSlots, validateFlex } = await import('../../public/shared/chargen-points.mjs');
after(() => rmSync(dataDir, { recursive: true, force: true }));

const raw = (patch = {}) => ({
  name: 'Guard', raceId: 'human', classId: 'fighter',
  stats: { STR: 15, DEX: 13, CON: 14, INT: 10, WIS: 10, CHA: 8 },
  flex: { STR: 1, CON: 1 }, level: 1, xp: 0, ...patch,
});

test('oversized bonuses are rejected before deriving HP or persisting a character', () => {
  const sheet = raw({ flex: { CON: 1000 } });
  assert.throws(() => buildSheet(sheet), /自由属性/);
  assert.match(authorize('guard', null, sheet).err, /自由属性/);
  assert.match(importEntry('guard', 'oversized-legacy', sheet).err, /自由属性/);
});

test('flex validates total points, integer values, and object shape without coercion', () => {
  const malformed = [
    { CON: 2, STR: 1 }, { STR: 1, DEX: 1, CON: 1 },
    { CON: Number.MAX_SAFE_INTEGER }, { CON: Infinity }, { CON: NaN },
    { CON: -1 }, { CON: 1.5 }, { CON: '1' }, { CON: true },
    { LCK: 0 }, { constructor: 1 }, null, [], '', 2, true,
  ];
  for (const flex of malformed) {
    assert.throws(() => buildSheet(raw({ flex })), /自由属性/, JSON.stringify(flex));
  }
});

test('legacy valid allocations remain usable, including two slots on one ability', () => {
  const doubled = buildSheet(raw({ flex: { CON: 2 } }));
  assert.equal(doubled.stats.CON, 16);
  assert.equal(doubled.maxHp, 13);
  assert.deepEqual(buildSheet(raw({ flex: { CON: 1, STR: 0, DEX: 0 } })).flex, { CON: 1 });
  assert.deepEqual(buildSheet(raw({ flex: {} })).flex, {});
  for (const race of RACES) {
    const flex = race.flex ? { CON: race.flex } : { CON: 0 };
    const sheet = buildSheet(raw({ raceId: race.id, flex }));
    assert.ok(Number.isFinite(sheet.maxHp));
    assert.ok(Object.values(sheet.stats).every(value => value <= 19));
    if (!race.flex) assert.throws(() => buildSheet(raw({ raceId: race.id, flex: { CON: 1 } })), /自由属性/);
  }
});

test('local legacy bonus expansion is bounded even for poisoned saved records', () => {
  assert.deepEqual(flexSlots({ STR: Infinity, DEX: 1e9, CON: 2 }), ['CON', 'CON']);
  assert.deepEqual(validateFlex({ CON: 2, STR: 0 }, 2), { CON: 2 });
});

test('XP cannot inject negative, nonnumeric, fractional, or nonfinite state', () => {
  for (const xp of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '100']) {
    assert.throws(() => buildSheet(raw({ xp })), /经验/);
  }
});

test('a settled dead character cannot be readmitted or edited through authorize', () => {
  const { characterId } = authorize('dead-guard', null, raw());
  assert.ok(characterId);
  assert.equal(settle(characterId, { dead: true }).ok, true);
  const before = getById(characterId);
  for (const patch of [{}, { status: 'alive' }, { colors: { skin: '#000000' } }]) {
    assert.match(authorize('dead-guard', characterId, raw(patch)).err, /阵亡/);
    assert.deepEqual(getById(characterId), before, 'rejected admission must not update the record');
  }
});

test('an imported dead character cannot be readmitted by omitting its local death flag', () => {
  const { characterId } = importEntry('dead-import', 'dead-local', raw({ status: 'dead' }));
  assert.ok(characterId);
  assert.match(authorize('dead-import', characterId, raw()).err, /阵亡/);
});

function roomFixture() {
  const account = 'room-guard';
  const { characterId } = authorize(account, null, raw());
  const rooms = new Rooms();
  rooms.bindRegistry(pid => pid, () => true, () => {}, () => 1, () => null, () => account);
  const player = { pid: 'p1', roomCode: 'GUARD', account };
  const room = {
    code: 'GUARD', hostId: player.pid, phase: 'prepare', members: ['p1'],
    sheets: new Map([['p1', buildSheet(raw())]]), charIds: new Map([['p1', characterId]]),
    ready: new Set(), confirmed: new Set(), afterEnd: new Map(),
    game: null, director: null, confirmTimer: null,
  };
  rooms.rooms.set(room.code, room);
  return { rooms, room, player, characterId };
}

test('a cached sheet cannot ready a character settled dead in another adventure', () => {
  const { rooms, room, player, characterId } = roomFixture();
  settle(characterId, { dead: true });
  assert.match(rooms.setReady(player, true).err, /阵亡/);
  assert.equal(room.ready.has(player.pid), false);
  assert.equal(room.phase, 'prepare');
});

test('explicit and direct starts recheck death after readiness', async () => {
  const { rooms, room, player, characterId } = roomFixture();
  assert.ok(rooms.setReady(player, true).room);
  settle(characterId, { dead: true });
  assert.match((await rooms.dispatch(player, { t: 'room:start' })).err, /阵亡/);
  assert.match((await rooms.startGame(room)).err, /阵亡/);
  assert.equal(room.phase, 'prepare');
  assert.equal(room.game, null);
});

test('the automatic party start cannot bypass a teammate becoming dead', () => {
  const { rooms, room, player, characterId } = roomFixture();
  rooms.setReady(player, true);
  settle(characterId, { dead: true });
  const second = { pid: 'p2', roomCode: room.code, account: player.account };
  room.members.push(second.pid);
  room.sheets.set(second.pid, buildSheet(raw({ name: 'Second' })));
  room.charIds.set(second.pid, authorize(player.account, null, raw({ name: 'Second' })).characterId);
  assert.match(rooms.setReady(second, true).err, /阵亡/);
  assert.equal(room.ready.has(player.pid), false);
  assert.equal(room.phase, 'prepare');
  assert.equal(room.game, null);
});

test('returning after death releases the room slot while preserving the dead archive', () => {
  const { rooms, room, player, characterId } = roomFixture();
  room.game = { players: new Map([[player.pid, { dead: true, level: 1, xp: 0 }]]) };
  rooms._settleGrowth(room);
  room.phase = 'ended';
  rooms._resetToPrepare(room);
  assert.equal(room.sheets.has(player.pid), false);
  assert.equal(room.charIds.has(player.pid), false);
  const replacement = rooms.setSheet(player, raw({ name: 'Replacement' }));
  assert.ok(replacement.characterId);
  assert.notEqual(replacement.characterId, characterId);
  assert.equal(getById(characterId).status, 'dead');
});
