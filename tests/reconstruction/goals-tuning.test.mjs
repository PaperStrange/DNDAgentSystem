import test from 'node:test';
import assert from 'node:assert/strict';
import { offlineVerify } from '../../server/game/hiddengoals.mjs';
import { installGoals } from '../../server/game/systems/goals.mjs';
import { installCombat } from '../../server/game/systems/combat.mjs';
import { Director } from '../../server/dm/director.mjs';
import { Game } from '../../server/game/game.mjs';
import { DUNGEONS } from '../../server/game/dungeon.mjs';
import { buildSheet } from '../../server/game/charsheet.mjs';
import { makeGame } from '../r1-1/_fixture.mjs';

const statistics = () => ({
  damageDealt: 0, damageTaken: 0, kills: 0, goldEarned: 0, healed: 0,
  spellsCast: 0, talkTags: [], crits: 0, downedCount: 0, searches: 0,
  chestsOpened: 0, bossLastHit: false, usesHide: 0, maxMultiHit: 0,
  rescues: [], initiativeWins: 0, restsUsed: 0,
});
const verify = (id, stats, ended = true, alive = true) => offlineVerify({ id }, stats, alive, { ended });

function goalGame(id = 'hunter') {
  const p = { pid: 'p', name: 'Player', stats: statistics(), dead: false,
    goals: [{ id, name: id, status: 'pending' }], claimCooldown: 0 };
  const g = {
    state: 'playing', closed: false, players: new Map([['p', p]]), room: { hostId: 'p' },
    logs: [], logMsg(...entry) { this.logs.push(entry); }, narrate() {}, event() {},
    _endGame() { this.state = 'ended'; },
  };
  g.director = new Director({ personaId: 'aldric', dungeon: DUNGEONS[0] });
  installGoals(g);
  return { g, p };
}

function tuningGame() {
  const director = new Director({ personaId: 'aldric', dungeon: DUNGEONS[0] });
  director.online = false;
  director.chapterTheme = () => null;
  const sheet = buildSheet({ name: 'Player', raceId: 'human', classId: 'fighter',
    stats: { STR: 15, DEX: 13, CON: 14, INT: 10, WIS: 10, CHA: 8 }, flex: { CON: 1 } });
  return new Game({ room: { code: 'TEST', dungeonId: DUNGEONS[0].id, mode: 'manual' },
    sheets: new Map([['p', sheet]]), personaId: 'aldric', director });
}
const monsters = g => [...g.entities.values()].filter(e => e.kind === 'monster');
const monsterState = g => JSON.stringify(monsters(g));
const deferred = () => {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
};

test('survivor and flawless use the authoritative downedCount statistic', () => {
  const stats = statistics();
  assert.equal(verify('flawless', stats), true);
  assert.equal(verify('survivor', stats), false);
  stats.downedCount = 1;
  assert.equal(verify('flawless', stats), false);
  assert.equal(verify('survivor', stats), true);
  assert.equal(verify('survivor', stats, true, false), false);
});

test('survival goals cannot be claimed before the adventure has ended', () => {
  const cases = {
    pacifist: {}, survivor: { downedCount: 1 }, bastion: { damageTaken: 100 },
    flawless: {}, ascetic: {},
  };
  for (const [id, extra] of Object.entries(cases)) {
    const stats = { ...statistics(), ...extra };
    assert.equal(verify(id, stats, false), false, id);
    assert.equal(verify(id, stats, true), true, id);
    assert.equal(verify(id, stats, true, false), false, id);
  }
});

test('unknown goals and malformed evidence fail closed', () => {
  assert.equal(offlineVerify({ id: 'llm_p' }, statistics(), true, { ended: true }), false);
  assert.equal(offlineVerify(null, statistics(), true), false);
  assert.equal(verify('rescuer', {}), false);
  assert.equal(verify('diplomat', { talkTags: null }), false);
});

test('settlement reconsiders denied goals and rejects obsolete confirmed goals', () => {
  const { g, p } = goalGame();
  p.goals[0].status = 'denied';
  p.stats.kills = 4;
  g.state = 'ended';
  g._verifyPendingGoals();
  assert.equal(p.goals[0].status, 'confirmed');
  p.goals[0] = { id: 'flawless', name: 'flawless', status: 'confirmed' };
  p.stats.downedCount = 1;
  g._verifyPendingGoals();
  assert.equal(p.goals[0].status, 'denied');
});

test('online Director assigns executable goals and cannot invent a successful claim', async () => {
  const { g, p } = goalGame();
  p.sheet = { class: 'fighter' };
  g.director.online = true;
  const assigned = await g.director._assignGoals(g);
  assert.equal(assigned.size, 1);
  assert.equal(assigned.get('p').offline, true);
  assert.equal((await g.director.judgeClaim(g, p, p.goals[0], true)).ok, false);
  assert.equal(g.logs.at(-1)[2].private, 'p');
  g.director.judgeClaim = async () => ({ ok: true });
  await g.actClaim('p');
  assert.equal(p.goals[0].status, 'denied');
  assert.equal(g.state, 'playing');
});

test('late claims cannot overwrite settlement or a removed player', async () => {
  for (const mode of ['ended', 'closed', 'removed', 'replaced']) {
    const { g, p } = goalGame();
    const pending = deferred();
    p.stats.kills = 4;
    g.director.judgeClaim = () => pending.promise;
    const claim = g.actClaim('p');
    if (mode === 'ended') g.state = 'ended';
    if (mode === 'closed') g.closed = true;
    if (mode === 'removed') g.players.delete('p');
    if (mode === 'replaced') p.goals = [{ id: 'rich', status: 'pending' }];
    pending.resolve({ ok: true });
    assert.equal((await claim).ok, false, mode);
    assert.equal(p.goals[0].status, 'pending', mode);
  }
});

test('healing credit counts actual restoration by the actor, never the recipient or overheal', () => {
  const g = makeGame();
  const { p: healer, e: healerE } = g.addPlayer({ pid: 'healer' });
  const { p: target, e: targetE } = g.addPlayer({ pid: 'target' });
  installCombat(g);
  targetE.hp = targetE.maxHp - 3;
  g._heal(targetE, 40, healerE);
  assert.equal(healer.stats.healed, 3);
  assert.equal(target.stats.healed, 0);
  g._heal(targetE, 40, healerE);
  assert.equal(healer.stats.healed, 3);
  healerE.hp = healerE.maxHp - 2;
  g._heal(healerE, 5, healerE);
  assert.equal(healer.stats.healed, 5);
  target.dead = targetE.dead = true;
  targetE.hp = 0;
  g._heal(targetE, 40, healerE);
  assert.equal(targetE.hp, 0);
  assert.equal(healer.stats.healed, 5);
});

test('pre-play tuning leaves corpses at zero and never replaces defeated monsters', () => {
  const g = tuningGame();
  const all = monsters(g);
  const victim = all[0];
  victim.dead = true;
  victim.hp = 0;
  g.tuning.chapters[g.chapter.id] = { hpMul: 1.25, dmgMul: 1.1, countDelta: 0 };
  g.applyTuningForChapter(g.chapter.id);
  assert.equal(victim.hp, 0);
  assert.equal(victim.dead, true);
  assert.equal(monsters(g).length, all.length);
  g.deadSquads.add(g.chapter.id + ':' + victim.squad);
  for (const e of all) g.entities.delete(e.eid);
  g.applyTuningForChapter(g.chapter.id);
  assert.equal(monsters(g).length, 0);
});

test('tuning cannot hot-patch an active or finished adventure', () => {
  for (const state of ['playing', 'ended']) {
    const g = tuningGame();
    g.state = state;
    const before = monsterState(g);
    g.tuning.chapters[g.chapter.id] = { hpMul: 1.25, dmgMul: 1.15, countDelta: 1 };
    assert.equal(g.applyTuningForChapter(g.chapter.id), false);
    assert.equal(monsterState(g), before);
  }
});

test('late prepare results are fenced by game lifecycle and chapter instance', async () => {
  for (const mode of ['playing', 'ended', 'closed', 'chapter']) {
    const g = tuningGame();
    const pending = deferred();
    g.director.tuneAdventure = () => pending.promise;
    g.director.npcTextVariants = async () => ({ stale: { greet: 'late' } });
    const task = g.prepareTuning();
    if (mode === 'playing' || mode === 'ended') g.state = mode;
    if (mode === 'closed') g.closed = true;
    if (mode === 'chapter') g._loadChapter(1);
    const before = monsterState(g);
    const beforeTuning = JSON.stringify(g.tuning);
    pending.resolve({ chapters: { [g.chapter.id]: { hpMul: 1.25, dmgMul: 1.15, countDelta: 1 } } });
    await task;
    assert.equal(monsterState(g), before, mode);
    assert.equal(JSON.stringify(g.tuning), beforeTuning, mode);
    assert.deepEqual(g.npcTexts, {}, mode);
  }
});

test('newer preparation supersedes an older response', async () => {
  const g = tuningGame();
  const old = deferred(), latest = deferred();
  const jobs = [old, latest];
  g.director.tuneAdventure = () => jobs.shift().promise;
  g.director.npcTextVariants = async () => null;
  const a = g.prepareTuning(), b = g.prepareTuning();
  latest.resolve({ chapters: { [g.chapter.id]: { hpMul: 0.8, dmgMul: 0.8, countDelta: 0 } } });
  await b;
  const accepted = JSON.stringify(g.tuning);
  old.resolve({ chapters: { [g.chapter.id]: { hpMul: 1.25, dmgMul: 1.15, countDelta: 1 } } });
  await a;
  assert.equal(JSON.stringify(g.tuning), accepted);
});

test('chapter transitions use deterministic tuning and malformed provider numbers are rejected', () => {
  const g = tuningGame();
  g.state = 'playing';
  g.director.online = true;
  g.director.tuneChapter = () => { throw new Error('a chapter transition must not call the model'); };
  g._scheduleChapterAdjust(1, { downs: 2, damageTaken: 30, maxHpSum: 40 });
  assert.deepEqual(g.tuning.chapters[g.dungeon.chapters[1].id],
    g.offlineTuningFor(g.dungeon.chapters[1], { downs: 2, damageTaken: 30, maxHpSum: 40 }));
  for (const value of [[], {}, { hpMul: Infinity, dmgMul: 1, countDelta: 0 }, { hpMul: '1', dmgMul: 1, countDelta: 0 }]) {
    assert.equal(g._clampTuning(value, false), null);
  }
});
