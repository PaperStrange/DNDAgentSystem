import test from 'node:test';
import assert from 'node:assert/strict';
import { createArtLab } from '../../server/campaign/art-lab.mjs';
import { createSoloClient } from '../../public/js/campaign/solo.mjs';
import { fixture } from './transport-fixture.mjs';

const preview = options => createArtLab({ solo: true, ...options });

test('one solo player can complete the normal three-hero crossing, reach camp and restart', () => {
  const api = preview();
  const initial = api.dispatch({ op: 'create', uiLocale: 'zh-CN' }).body;
  const { sessionId, members } = initial;
  const [fighter, rogue, cleric] = members.map(member => member.id);
  assert.equal(initial.view.solo, true);
  assert.equal(initial.view.me.uiLocale, 'zh-CN');
  assert.equal(initial.view.game.contentRevision, 2);
  assert.equal(initial.view.campaign.access, undefined);
  assert.ok(!JSON.stringify(initial.view).includes(sessionId));
  let current = initial;
  const send = message => {
    const response = api.dispatch({ sessionId, ...message });
    assert.equal(response.status, 200, JSON.stringify({ message, code: response.body.code }));
    current = response.body;
    const { game, me } = current.view;
    assert.equal(current.selectedMemberId, me.id);
    assert.equal(game.me.id, me.id);
    assert.ok(game.actionCatalog.weapons.some(weapon => weapon.id === game.me.weaponId));
    assert.ok(game.chronicle.every(entry => !entry.privateTo || entry.privateTo === me.id));
    if (message.op === 'act' && (game.reaction || game.turn?.memberId)) {
      assert.equal(me.id, game.reaction?.memberId || game.turn.memberId);
    }
    return game;
  };
  const select = memberId => send({ op: 'select', memberId });
  const act = action => send({ op: 'act', action });
  const move = (x, y) => act({ type: 'move', x, y });
  const interact = (targetId, choiceId) => act({ type: 'interact', targetId, choiceId });
  select(cleric);
  move(5, 9);
  const story = interact('p0-cook', 'listen-to-tavi');
  assert.ok(story.chronicle.at(-1).reply['zh-CN']);
  interact('p0-ember', 'carry-the-ember');
  select(fighter);
  move(1, 4);
  move(3, 3);
  interact('p0-keeper', 'watched-reserve');
  send({ op: 'select', memberId: rogue, uiLocale: 'en' });
  assert.equal(current.view.me.uiLocale, 'en');
  move(7, 5);
  interact('p0-watermarks', 'remember-the-crossing');
  act({ type: 'check', targetId: 'p0-watermarks', checkId: 'old-ferry-marks' });
  select(cleric);
  move(8, 4);
  select(fighter);
  move(9, 5);
  assert.equal(move(12, 5).phase, 'combat');
  act({ type: 'attack', targetId: 'p0-rushes:0', weaponId: 'javelin', thrown: true });
  act({ type: 'endturn' });
  act({ type: 'enemy-turn' });
  assert.equal(current.selectedMemberId, rogue);
  const clear = act({ type: 'attack', targetId: 'p0-rushes:1', weaponId: 'shortbow' });
  assert.equal(clear.phase, 'exploration');
  assert.deepEqual(clear.objectives.filter(o => !o.complete).map(o => o.id), ['p0-light']);
  select(fighter);
  move(17, 3);
  const lit = interact('p0-lamp', 'aim-the-lamp');
  assert.ok(lit.objectives.every(o => o.complete));
  assert.equal(lit.phase, 'exploration', 'the exit remains an explicit choice');
  move(18, 9);
  const camp = act({ type: 'interact', targetId: 'exit' });
  assert.equal(camp.phase, 'camp');
  assert.equal(camp.canAdvance, false);
  assert.equal(camp.advancement, null);
  assert.equal(camp.me.level, 1);
  assert.deepEqual(camp.completedEpisodes, ['crossing-light']);
  assert.equal(camp.chronicle.filter(e => e.key === 'episode.complete').length, 1);
  assert.ok(camp.episode.summary.en && camp.episode.outro['zh-CN']);
  assert.equal(api.dispatch({ op: 'advance', sessionId }).body.code, 'INVALID_REQUEST');
  assert.equal(api.dispatch({ op: 'act', sessionId, action: { type: 'advance' } }).body.code, 'INVALID_ACTION');
  assert.deepEqual(send({ op: 'reset' }), initial.view.game);
});

test('solo hands control to the target of an initiative swap and back to the active turn', () => {
  const api = preview();
  const { sessionId, members } = api.dispatch({ op: 'create' }).body;
  const [fighter, rogue, cleric] = members.map(member => member.id);
  const act = (memberId, action) => {
    const result = api.dispatch({ op: 'act', sessionId, memberId, action });
    assert.equal(result.status, 200, result.body.code);
    return result.body;
  };
  for (let i = 0; i < 2; i++) act(fighter, { type: 'move', x: 13, y: 5 });
  const offer = act(rogue, { type: 'initiative-swap', targetId: cleric });
  assert.equal(offer.selectedMemberId, cleric);
  // A stale portrait click must not leave the pending response inaccessible.
  const stale = api.dispatch({ op: 'select', sessionId, memberId: rogue });
  assert.equal(stale.body.view.me.id, cleric);
  const agreed = act(cleric, { type: 'reaction', reactionId: offer.view.game.reaction.id, accept: true });
  assert.equal(agreed.view.game.reaction, null);
  assert.equal(agreed.selectedMemberId, agreed.view.game.turn.memberId);
});

test('solo refresh recovers lost responses after a handoff and reset without replaying commands', async () => {
  let now = 0, drop = false, last;
  const api = preview({ now: () => now, ttlMs: 500 });
  const client = createSoloClient(async (path, options) => {
    assert.equal(path, '/api/solo');
    const message = JSON.parse(options.body);
    const { status, body } = api.dispatch(message);
    if (message.op === 'refresh') {
      assert.equal(message.memberId, undefined);
      assert.equal(message.action, undefined);
    }
    last = body;
    if (drop) { drop = false; throw new Error('Connection interrupted after commit'); }
    return { ok: status === 200, json: async () => body };
  });
  const start = await client.run('create');
  const [fighter, rogue, cleric] = start.view.campaign.members.map(m => m.id);
  const act = (memberId, action) => client.run('act', { memberId, action });
  for (let i = 0; i < 2; i++) assert.ok((await act(fighter, { type: 'move', x: 13, y: 5 })).ok);
  await client.run('select', { memberId: rogue });
  drop = true;
  const offer = await act(rogue, { type: 'initiative-swap', targetId: cleric });
  assert.equal(offer.code, 'SOLO_OFFLINE');
  const committed = last;
  now += 50;
  const recovered = await client.run('refresh');
  assert.deepEqual(last, committed, 'recovering the response preserves version, selected hero, journal and expiry');
  assert.equal(recovered.view.me.id, cleric);
  const agreed = await act(cleric, { type: 'reaction', reactionId: recovered.view.game.reaction.id, accept: true });
  assert.equal(agreed.view.game.reaction, null);
  assert.equal(agreed.view.me.id, agreed.view.game.turn.memberId);
  drop = true;
  assert.equal((await client.run('reset')).code, 'SOLO_OFFLINE');
  assert.equal(last.sessionId, committed.sessionId);
  const reset = await client.run('refresh');
  assert.deepEqual(reset.view.game, start.view.game);
  now = last.expiresAt;
  assert.equal((await client.run('refresh')).code, 'SESSION_NOT_FOUND');
  assert.equal(client.active, false);
});

test('solo renews its 45-minute idle timeout only after valid requests and isolates the comparison lab', () => {
  let now = 0;
  const api = preview({ now: () => now, maxSessions: 1 });
  const lab = createArtLab({ now: () => now });
  assert.equal(api.dispatch({ op: 'create', uiLocale: 'xx' }).body.code, 'INVALID_REQUEST');
  const initial = api.dispatch({ op: 'create' }).body;
  const { sessionId, selectedMemberId: memberId, expiresAt } = initial;
  assert.equal(expiresAt, 45 * 60 * 1000);
  assert.equal(api.dispatch({ op: 'refresh', sessionId, memberId }).body.code, 'INVALID_REQUEST');
  assert.equal(lab.dispatch({ op: 'refresh', sessionId }).body.code, 'INVALID_REQUEST');
  assert.equal(lab.dispatch({ op: 'reset', sessionId }).status, 404);
  assert.equal(api.dispatch({ op: 'reset', sessionId: lab.dispatch({ op: 'create' }).body.sessionId }).status, 404);
  now = expiresAt - 1;
  const renewed = api.dispatch({ op: 'select', sessionId, memberId }).body;
  assert.equal(renewed.expiresAt, now + expiresAt);
  now += 100;
  for (const invalid of [{ uiLocale: 'zh' }, { account: 'host' }, { game: {} }, { contentRevision: 1 }, { episodeIndex: 1 }]) {
    assert.equal(api.dispatch({ op: 'select', sessionId, memberId, ...invalid }).status, 400);
  }
  assert.equal(api.dispatch({ op: 'act', sessionId, action: { type: 'move', x: 9, y: 10 } }).body.code, 'INVALID_PATH');
  assert.equal(api.dispatch({ op: 'create' }).body.code, 'SESSION_LIMIT');
  now = renewed.expiresAt;
  assert.equal(api.dispatch({ op: 'reset', sessionId }).body.code, 'SESSION_NOT_FOUND');
  assert.equal(api.dispatch({ op: 'create' }).status, 200);
});

test('solo HTTP remains opt-in, independent of the lab, and leaves no durable activity', { timeout: 15000 }, async t => {
  const f = await fixture(t, { DND_SOLO_PREVIEW: '0', DND_ART_LAB: '1' });
  const create = { body: { op: 'create' } };
  assert.equal((await (await f.http('/api/campaign-features')).json()).solo, false);
  assert.equal((await f.http('/api/solo', create)).status, 404);
  await f.exit();
  await f.start({ DND_SOLO_PREVIEW: '1', DND_ART_LAB: '0', DND_NPC_DIALOGUE: '1' });
  const documents = () => {
    const db = f.db();
    try {
      assert.equal(db.prepare('SELECT COUNT(*) n FROM actions').get().n, 0);
      return db.prepare('SELECT key,value FROM documents ORDER BY key').all();
    } finally { db.close(); }
  };
  const before = documents();
  assert.equal((await (await f.http('/api/campaign-features')).json()).solo, true);
  assert.equal((await f.http('/api/art-lab', create)).status, 404);
  const response = await f.http('/api/solo', create);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { sessionId } = await response.json();
  for (const action of [{ type: 'move', x: 5, y: 9 }, { type: 'interact', targetId: 'p0-cook', choiceId: 'listen-to-tavi' }]) {
    const res = await f.http('/api/solo', { body: { op: 'act', sessionId, action } });
    assert.equal(res.status, 200);
    if (action.type === 'interact') assert.ok((await res.json()).view.game.chronicle.at(-1).reply.en);
  }
  assert.deepEqual(documents(), before);
  await f.exit();
  await f.start({ DND_SOLO_PREVIEW: '1' });
  assert.equal((await f.http('/api/solo', { body: { op: 'reset', sessionId } })).status, 404);
});
