import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { Director } from '../../server/dm/director.mjs';
import { config } from '../../server/config.mjs';
import { getLlmUsage } from '../../server/llm.mjs';

const deferred = () => {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
};
const response = (text = 'The fire warms the party.') => new Response(JSON.stringify({
  choices: [{ message: { content: text } }],
}));

function setup(t) {
  const original = config.llm;
  config.llm = { baseURL: 'https://provider.invalid/v1', apiKey: 'test-key', model: 'test',
    timeoutMs: 1000, maxConcurrent: 2, maxQueued: 16, maxInputTokens: 16384,
    maxOutputTokens: 256, maxResponseBytes: 1024, maxTimeoutMs: 2000 };
  const director = new Director({ personaId: 'aldric', dungeon: {} });
  const game = {
    director, closed: false, suspended: false, state: 'playing', chapter: { id: 'one' },
    combatCount: 1, combat: { active: true, round: 1 },
    players: new Map([['p', { dead: false }]]), entities: new Map(),
    log: [{ text: 'The party reaches a campfire.' }], notifications: 0,
    logMsg(kind, text, extra) { this.log.push({ kind, text, ...extra }); },
    onChange() { this.notifications++; },
  };
  t.after(async () => {
    await director.queue;
    for (let i = 0; i < 10 && getLlmUsage().active; i++) await nextTurn();
    assert.equal(director._pendingFlourishes, 0);
    assert.equal(getLlmUsage().active, 0);
    config.llm = original;
  });
  return { director, game };
}

const staleChanges = {
  closed: game => { game.closed = true; },
  suspended: game => { game.suspended = true; },
  chapter: game => { game.chapter = { id: 'two' }; },
  state: game => { game.state = 'ended'; },
  combatInstance: game => { game.combat = { active: false, round: 0 }; },
  combatCount: game => { game.combatCount++; },
  director: game => { game.director = {}; },
};

for (const [name, makeStale] of Object.entries(staleChanges)) {
  test('provider response is discarded after ' + name + ' changes', async t => {
    const { director, game } = setup(t);
    const provider = deferred();
    const fetch = t.mock.method(globalThis, 'fetch', async () => provider.promise);
    const task = director.flourish(game, 'hit', {}, { force: true });
    await nextTurn();
    assert.equal(fetch.mock.callCount(), 1);
    makeStale(game);
    provider.resolve(response());
    await task;
    assert.equal(game.log.length, 1);
    assert.equal(game.notifications, 0);
  });
}

test('stale queued narration is rejected before any provider call', async t => {
  const { director, game } = setup(t);
  const fetch = t.mock.method(globalThis, 'fetch', async () => response());
  const task = director.flourish(game, 'hit', {}, { force: true });
  game.chapter = { id: 'two' };
  await task;
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(game.log.length, 1);
});

test('valid narration is appended and notified inside the durable mutation callback', async t => {
  const { director, game } = setup(t);
  t.mock.method(globalThis, 'fetch', async () => response());
  let inMutation = false, mutations = 0, savedLog;
  game.runMutation = async apply => {
    mutations++;
    inMutation = true;
    apply();
    savedLog = structuredClone(game.log);
    inMutation = false;
  };
  game.onChange = () => {
    assert.equal(inMutation, true, 'broadcast must be part of the committed mutation');
    game.notifications++;
  };
  await director.flourish(game, 'hit', {}, { force: true });
  assert.equal(mutations, 1);
  assert.equal(game.notifications, 1);
  assert.equal(savedLog.at(-1).text, 'The fire warms the party.');
  assert.equal(savedLog.at(-1).llm, true);
});

test('a response that becomes stale while awaiting the mutation queue is discarded', async t => {
  const { director, game } = setup(t);
  t.mock.method(globalThis, 'fetch', async () => response());
  const barrier = deferred();
  let queuedApply;
  game.runMutation = async apply => { queuedApply = apply; await barrier.promise; apply(); };
  const task = director.flourish(game, 'hit', {}, { force: true });
  for (let i = 0; i < 10 && !queuedApply; i++) await nextTurn();
  assert.equal(typeof queuedApply, 'function');
  game.combatCount++;
  barrier.resolve();
  await task;
  assert.equal(game.log.length, 1);
  assert.equal(game.notifications, 0);
});

test('forced events cannot exceed the per-director pending limit', async t => {
  const { director, game } = setup(t);
  const first = deferred();
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => ++calls === 1 ? first.promise : response());
  for (let i = 0; i < 100; i++) director.flourish(game, 'crit', {}, { force: true });
  assert.equal(director._pendingFlourishes, 4);
  await nextTurn();
  assert.equal(calls, 1);
  first.resolve(response());
  await director.queue;
  assert.equal(calls, 4);
  assert.equal(game.notifications, 4);
  assert.equal(director._pendingFlourishes, 0);
  await director.flourish(game, 'crit', {}, { force: true });
  assert.equal(calls, 5, 'capacity is released after completion');
});

test('public narration excludes private logs and snapshots event-time context', async t => {
  const { director, game } = setup(t);
  let prompt;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    prompt = JSON.parse(options.body).messages.map(m => m.content).join('\n');
    return response();
  });
  game.log.push({ text: 'PRIVATE_OBJECTIVE', private: 'p' }, { text: 'PRIVATE_RULING', ruling: true });
  const task = director.flourish(game, 'hit', {}, { force: true });
  game.log.push({ text: 'FUTURE_EVENT' });
  await task;
  assert.equal(prompt.includes('PRIVATE_OBJECTIVE'), false);
  assert.equal(prompt.includes('PRIVATE_RULING'), false);
  assert.equal(prompt.includes('FUTURE_EVENT'), false);
  assert.equal(prompt.includes('The party reaches a campfire.'), true);
});

test('final narration is allowed for the same ended game, and direct games still notify', async t => {
  const { director, game } = setup(t);
  game.state = 'ended';
  t.mock.method(globalThis, 'fetch', async () => response('Their story is remembered.'));
  director.onGameEnd(game, 'victory');
  await director.queue;
  assert.equal(game.log.at(-1).text, 'Their story is remembered.');
  assert.equal(game.notifications, 1);
});

test('provider failure releases pending capacity and preserves fallback narration', async t => {
  const { director, game } = setup(t);
  t.mock.method(globalThis, 'fetch', async () => new Response('failure', { status: 503 }));
  await director.flourish(game, 'hit', {}, { force: true });
  assert.equal(director._pendingFlourishes, 0);
  assert.equal(game.log.length, 1);
  assert.equal(game.notifications, 0);
});
