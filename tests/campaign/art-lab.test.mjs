import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { createArtLab } from '../../server/campaign/art-lab.mjs';
import { fixture } from './transport-fixture.mjs';

const create = lab => { const result = lab.dispatch({ op: 'create' }); assert.equal(result.status, 200); return result.body; };
const act = (lab, sessionId, action, memberId) => lab.dispatch({ op: 'act', sessionId, action, ...(memberId ? { memberId } : {}) });

test('art lab uses one real game for all selected characters and isolates opaque sessions', () => {
  const lab = createArtLab(), first = create(lab), second = create(lab);
  assert.match(first.sessionId, /^lab_[a-f0-9]{48}$/); assert.notEqual(first.sessionId, second.sessionId);
  assert.deepEqual(first.view.game, second.view.game, 'Same authored scene, presets and deterministic seed');
  assert.equal(first.view.game.episode.index, 0);
  assert.deepEqual(first.members.map(member => member.presetId), ['fighter', 'rogue', 'cleric']);
  const moved = act(lab, first.sessionId, { type: 'move', x: 2, y: 9 }); assert.equal(moved.status, 200);
  for (const member of first.members) {
    const selected = lab.dispatch({ op: 'select', sessionId: first.sessionId, memberId: member.id }).body;
    assert.equal(selected.view.game.me.id, member.id); assert.equal(selected.view.me.id, member.id);
    assert.equal(selected.view.game.me.classId, member.presetId);
    assert.deepEqual(selected.view.game.actors.find(actor => actor.id === first.members[0].id).position, { x: 2, y: 9 });
    assert.equal(selected.view.game.privateGoals, undefined);
  }
  assert.equal(lab.dispatch({ op: 'select', sessionId: second.sessionId, memberId: second.members[0].id }).body.view.game.me.position.y, 10);
  moved.body.view.game.actors[0].hp = 9999;
  assert.notEqual(lab.dispatch({ op: 'select', sessionId: first.sessionId, memberId: first.members[0].id }).body.view.game.me.hp, 9999, 'Returned snapshots cannot mutate authoritative state');
});

test('NPC choices, legal encounter approach, attacks and initiative use the production engine', () => {
  const lab = createArtLab(), initial = create(lab), id = initial.sessionId;
  for (const destination of [{ x: 2, y: 4 }, { x: 3, y: 3 }]) assert.equal(act(lab, id, { type: 'move', ...destination }).status, 200);
  const choice = { type: 'interact', targetId: 'p0-keeper', choiceId: 'shared-oil' };
  const spoken = act(lab, id, choice); assert.equal(spoken.status, 200);
  assert.equal(spoken.body.view.game.decisions['road-charter'], 'share');
  const repeated = act(lab, id, choice); assert.equal(repeated.status, 409); assert.equal(repeated.body.code, 'ALREADY_RESOLVED');
  assert.deepEqual(repeated.body.view, spoken.body.view, 'Rejected engine action returns the unchanged authoritative snapshot');
  const reset = lab.dispatch({ op: 'reset', sessionId: id }); assert.deepEqual(reset.body.view.game, initial.view.game);
  for (let i = 0; i < 2; i++) assert.equal(act(lab, id, { type: 'move', x: 13, y: 5 }).status, 200);
  const attack = act(lab, id, { type: 'attack', targetId: 'p0-rushes:0', weaponId: 'javelin', thrown: true });
  assert.equal(attack.status, 200); assert.equal(attack.body.view.game.phase, 'combat');
  assert.ok(attack.body.view.game.actors.find(actor => actor.id === 'p0-rushes:0').hp < initial.view.game.actors.find(actor => actor.id === 'p0-rushes:0').hp);
  let state = attack.body.view.game;
  for (let guard = 0; guard < 4 && state.turn?.memberId; guard++) {
    const ended = act(lab, id, { type: 'endturn' }, state.turn.memberId); assert.equal(ended.status, 200); state = ended.body.view.game;
  }
  assert.ok(state.turn && !state.turn.memberId, 'All three player turns can be controlled by the same demo user');
  const enemy = act(lab, id, { type: 'enemy-turn' }); assert.equal(enemy.status, 200);
  assert.ok(enemy.body.view.game.turn.id > state.turn.id);
});

test('strict bounded requests reject forged state, outcomes and unknown session/member identities', () => {
  const lab = createArtLab(), initial = create(lab), id = initial.sessionId;
  for (const body of [null, [], { op: { toString: null } }, { op: '__proto__' }, { op: 'create', seed: 1 },
    { op: 'reset', sessionId: id, game: {} }, { op: 'select', sessionId: id },
    { op: 'act', sessionId: id, action: { type: 'attack', targetId: 'p0-rushes:0', damage: 9999 } },
    { op: 'act', sessionId: id, action: { type: 'move', x: '2', y: 9 } },
    { op: 'act', sessionId: id, memberId: 'other-player', action: { type: 'endturn' } },
    { op: 'create', extra: Array(600).fill(0) }]) assert.ok(lab.dispatch(body).status >= 400, JSON.stringify(body));
  const missing = lab.dispatch({ op: 'select', sessionId: 'lab_' + '0'.repeat(48), memberId: 'lab-fighter' });
  assert.equal(missing.status, 404); assert.equal(missing.body.view, undefined);
  assert.deepEqual(lab.dispatch({ op: 'select', sessionId: id, memberId: 'lab-fighter' }).body.view.game, initial.view.game);
});

test('session count, expiry, creation rate and action budgets stay bounded', () => {
  let now = 0; const lab = createArtLab({ now: () => now, ttlMs: 100, maxSessions: 2 });
  const first = create(lab); create(lab);
  assert.equal(lab.dispatch({ op: 'create' }).body.code, 'SESSION_LIMIT');
  now = 101;
  assert.equal(lab.dispatch({ op: 'reset', sessionId: first.sessionId }).status, 404);
  assert.equal(lab.dispatch({ op: 'create' }).status, 200, 'Expired sessions release capacity');
  const throttled = createArtLab({ maxCreatesPerMinute: 1, maxRequestsPerMinute: 2 }), created = create(throttled);
  assert.equal(throttled.dispatch({ op: 'create' }).body.code, 'RATE_LIMIT');
  for (let i = 0; i < 2; i++) assert.equal(throttled.dispatch({ op: 'select', sessionId: created.sessionId, memberId: 'lab-fighter' }).status, 200);
  assert.equal(throttled.dispatch({ op: 'select', sessionId: created.sessionId, memberId: 'lab-fighter' }).body.code, 'RATE_LIMIT');
  const bounded = createArtLab({ maxActions: 2 }), start = create(bounded);
  assert.equal(act(bounded, start.sessionId, { type: 'move', x: 2, y: 9 }).status, 200);
  assert.equal(act(bounded, start.sessionId, { type: 'move', x: 2, y: 8 }).status, 200);
  assert.equal(act(bounded, start.sessionId, { type: 'move', x: 2, y: 7 }).body.code, 'ACTION_LIMIT');
  assert.deepEqual(bounded.dispatch({ op: 'reset', sessionId: start.sessionId }).body.view.game, start.view.game);
});

test('demo API and entry points are absent by default, including with legacy enabled', { timeout: 10000 }, async t => {
  const f = await fixture(t, { DND_ART_LAB: '0', DND_ENABLE_LEGACY: '1' });
  assert.equal((await f.http('/api/art-lab', { body: { op: 'create' } })).status, 404);
  for (const path of ['/art-lab.html', '/%2fart-lab.html', '/css/art-lab.css', '/js/art-lab/app.mjs']) assert.equal((await f.http(path)).status, 404);
  for (const path of ['/vendor/three/three.module.js', '/vendor/three/three.core.js']) assert.equal((await f.http(path)).status, 200);
  assert.equal((await f.http('/server/campaign/engine.mjs')).status, 404);
});

test('live demo HTTP mutates only ephemeral state and validates origin, body size and method', { timeout: 15000 }, async t => {
  const f = await fixture(t, { DND_ART_LAB: '1' });
  const documents = () => { const db = f.db(); try { return db.prepare('SELECT key,value FROM documents ORDER BY key').all(); } finally { db.close(); } };
  const before = documents();
  const created = await f.http('/api/art-lab', { body: { op: 'create' } }); assert.equal(created.status, 200);
  assert.equal(created.headers.get('cache-control'), 'no-store'); const initial = await created.json(), sessionId = initial.sessionId;
  const move = await f.http('/api/art-lab', { body: { op: 'act', sessionId, action: { type: 'move', x: 2, y: 9 } } });
  assert.equal(move.status, 200); assert.deepEqual((await move.json()).view.game.me.position, { x: 2, y: 9 });
  assert.equal((await f.http('/api/art-lab')).status, 405);
  assert.equal((await f.http('/api/art-lab', { body: { op: 'create' }, headers: { origin: 'https://other.example', 'content-type': 'application/json' } })).status, 403);
  assert.equal((await f.http('/api/art-lab', { body: { op: 'create' }, headers: { origin: 'not a URL', 'content-type': 'application/json' } })).status, 403);
  assert.equal((await f.http('/api/art-lab', { body: { op: 'create' }, headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await f.http('/api/art-lab', { body: { op: 'create', padding: 'x'.repeat(17000) } })).status, 413);
  await new Promise((resolve, reject) => {
    const partial = request(f.url + '/api/art-lab', { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': '17000' } }, response => {
      assert.equal(response.statusCode, 413); response.resume(); partial.destroy(); resolve();
    });
    partial.once('error', error => { if (!partial.destroyed) reject(error); });
    partial.write('{'); // Reject by declared length before the body completes.
  });
  const malformed = await fetch(f.url + '/api/art-lab', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' });
  assert.equal(malformed.status, 400);
  const reset = await f.http('/api/art-lab', { body: { op: 'reset', sessionId } }); assert.equal(reset.status, 200);
  assert.deepEqual((await reset.json()).view.game, initial.view.game);
  assert.deepEqual(documents(), before, 'Demo creates no accounts, campaigns, receipts, narration reservations or purchases');
  const db = f.db(); assert.equal(db.prepare('SELECT COUNT(*) n FROM actions').get().n, 0); db.close();
  await f.exit(); await f.start();
  assert.equal((await f.http('/api/art-lab', { body: { op: 'reset', sessionId } })).status, 404, 'Demo bearer sessions never survive restart');
});
