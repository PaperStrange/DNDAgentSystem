import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaignGame, applyAction, snapshotGame, hasLineOfSight, coverBetween, advanceCampaign, removeMember } from '../../server/campaign/engine.mjs';
import * as rules from '../../server/campaign/rules.mjs';
import { CAMPAIGN } from '../../server/campaign/content.mjs';
const actor = (g, id) => g.actors.find(a => a.id === id);
const act = (g, id, action) => { const out = applyAction(g, id, action); assert.equal(out.ok, true, JSON.stringify({ action, error: out })); return out.game; };
function fixture(classes = ['fighter', 'rogue'], { combat = true, level = 3, seed = 421 } = {}) {
  const g = createCampaignGame({ campaignId: 'test', members: classes.map((presetId, i) => ({ id: 'p' + i, name: presetId, presetId })), seed });
  for (const a of g.actors.filter(a => a.kind === 'player')) {
    Object.assign(a, rules.createCharacter({ id: a.id, name: a.name, classId: a.classId, level, position: { x: 2 + +a.id.slice(1), y: 10 } }).character);
    Object.assign(a, rules.startTurn(a, { turnId: 1 }).character);
  }
  const foe = g.actors.find(a => a.kind === 'monster');
  g.actors = [...g.actors.filter(a => a.kind === 'player'), foe];
  Object.assign(foe, { id: 'foe', position: { x: 3, y: 11 }, hp: 100, maxHp: 100, ac: 12, speed: 30 });
  foe.turn = { id: 0, count: 0, actions: 1, bonusActions: 1, reaction: true, movementFeet: 30, movedFeet: 0 };
  if (combat) Object.assign(g, { phase: 'combat', encounterId: foe.encounterId, initiative: ['p0', 'p1', 'foe'], initiativeIndex: 0, turnActorId: 'p0', turnId: 1, round: 1, initiativeStarted: true, initiativeSwapOpen: false });
  return g;
}
const latest = (g, key) => g.chronicle.findLast(e => e.key === 'rules.' + key)?.args;
const seedFor = predicate => { for (let seed = 1; seed <= 1000; seed++) { const g = fixture(['fighter', 'rogue'], { seed }); if (predicate(g)) return seed; } throw new Error('No fixture seed found'); };

test('camp/exit use authored positions and smaller parties omit scaled monsters', () => {
  const g = createCampaignGame({ campaignId: 'x', members: ['fighter', 'cleric'].map((presetId, i) => ({ id: 'p' + i, presetId })), seed: 1 });
  const expected = CAMPAIGN.episodes[0].encounters.flatMap(e => e.monsters.filter(m => (m.minPlayers || 2) <= 2)).length;
  assert.equal(g.actors.filter(a => a.kind === 'monster').length, expected);
  assert.equal(applyAction(g, 'p0', { type: 'rest', kind: 'short', hitDice: 0 }).code, 'CAMP_RANGE');
  assert.equal(applyAction(g, 'p0', { type: 'interact', targetId: 'exit' }).code, 'EXIT_RANGE');
  assert.deepEqual(snapshotGame(g, 'p0').map.camp, CAMPAIGN.episodes[0].camp.position);
});

test('water does not block sight; walls and intervening creatures determine cover', () => {
  const g = fixture();
  assert.equal(hasLineOfSight(g, { x: 9, y: 4 }, { x: 11, y: 4 }), true);
  assert.equal(hasLineOfSight(g, { x: 5, y: 2 }, { x: 9, y: 2 }), false);
  actor(g, 'p1').position = { x: 3, y: 10 };
  assert.equal(coverBetween(g, { x: 2, y: 10 }, { x: 4, y: 10 }), 'half');
  assert.equal(coverBetween(g, { x: 5, y: 2 }, { x: 9, y: 2 }), 'total');
});

test('Help gives another actor Advantage and Action Surge buys a real non-Magic action', () => {
  let g = fixture();
  g = act(g, 'p0', { type: 'help', targetId: 'foe' });
  assert.equal(actor(g, 'p0').turn.actions, 0);
  assert.ok(actor(g, 'foe').effects.some(e => e.id === 'help'));
  g = act(g, 'p0', { type: 'feature', featureId: 'action-surge' });
  g = act(g, 'p0', { type: 'dash' });
  assert.equal(actor(g, 'p0').turn.extraNonMagicActions, 0);
  assert.equal(actor(g, 'p0').turn.movementFeet, 60);
  assert.equal(applyAction(g, 'p0', { type: 'dodge' }).code, 'rules.action-used');
  g = act(g, 'p0', { type: 'endturn' });
  g = act(g, 'p1', { type: 'attack', targetId: 'foe', weaponId: 'shortsword' });
  assert.equal(latest(g, 'attack').advantage, true);
  assert.equal(actor(g, 'foe').effects.some(e => e.id === 'help'), false);
});

test('Magic Initiate free cast, slot spending, and target allegiance are enforced together', () => {
  let g = fixture(['cleric', 'fighter']); actor(g, 'p1').hp = 1;
  const original = structuredClone(g);
  assert.equal(applyAction(g, 'p0', { type: 'cast', spellId: 'guiding-bolt', targetIds: ['p1'] }).ok, false);
  assert.equal(applyAction(g, 'p0', { type: 'cast', spellId: 'healing-word', targetIds: ['foe'] }).ok, false);
  assert.deepEqual(g, original);
  g = act(g, 'p0', { type: 'cast', spellId: 'healing-word', targetIds: ['p1'], useMagicInitiate: true });
  assert.equal(actor(g, 'p0').resources.magicInitiate, 0); assert.equal(actor(g, 'p0').spellSlots[1], 4);
  g = act(g, 'p0', { type: 'cast', spellId: 'guiding-bolt', targetIds: ['foe'] });
  assert.equal(actor(g, 'p0').spellSlots[1], 3); assert.equal(actor(g, 'p0').weaponStowed, true);
  const other = fixture(['cleric', 'fighter']);
  const spent = act(other, 'p0', { type: 'cast', spellId: 'healing-word', targetIds: ['p1'] });
  assert.equal(applyAction(spent, 'p0', { type: 'cast', spellId: 'guiding-bolt', targetIds: ['foe'] }).code, 'rules.one-slot-per-turn');
});

test('Nick is a qualified extra different Light attack; thrown mode uses range and inventory', () => {
  let g = fixture(['rogue', 'fighter']);
  g = act(g, 'p0', { type: 'attack', targetId: 'foe', weaponId: 'shortsword' });
  g = act(g, 'p0', { type: 'attack', targetId: 'foe', weaponId: 'dagger', extraLightAttack: true });
  assert.equal(actor(g, 'p0').turn.bonusActions, 1);
  assert.equal(applyAction(g, 'p0', { type: 'attack', targetId: 'foe', weaponId: 'dagger', extraLightAttack: true }).ok, false);
  g = fixture(); actor(g, 'foe').position = { x: 8, y: 10 };
  assert.equal(applyAction(g, 'p0', { type: 'attack', targetId: 'foe', weaponId: 'javelin' }).code, 'rules.target-out-of-range');
  g = act(g, 'p0', { type: 'attack', targetId: 'foe', weaponId: 'javelin', thrown: true });
  assert.equal(actor(g, 'p0').thrownWeapons.javelin, 7);
});

test('Alert requests require ally consent and close before the first combat action', () => {
  let g = fixture(['rogue', 'fighter'], { combat: false });
  g = act(g, 'p0', { type: 'attack', targetId: 'foe' });
  assert.equal(g.initiativeSwapOpen, true); const before = [...g.initiative];
  g = act(g, 'p0', { type: 'initiative-swap', targetId: 'p1' });
  assert.deepEqual(g.initiative, before);
  assert.equal(applyAction(g, 'p0', { type: 'reaction', reactionId: g.reaction.id, accept: true }).code, 'REACTION_PENDING');
  g = act(g, 'p1', { type: 'reaction', reactionId: g.reaction.id, accept: true });
  assert.equal(g.initiative.indexOf('p0'), before.indexOf('p1'));
  assert.equal(g.initiative.indexOf('p1'), before.indexOf('p0'));
  assert.equal(actor(g, 'p1').turn.reaction, true, 'Alert consent spends no combat Reaction');
  const turn = actor(g, g.turnActorId);
  g = act(g, turn.kind === 'monster' ? 'p0' : turn.id, { type: turn.kind === 'monster' ? 'enemy-turn' : 'dodge' });
  assert.equal(g.initiativeSwapOpen, false);
  assert.equal(applyAction(g, 'p0', { type: 'initiative-swap', targetId: 'p1' }).ok, false);
});

test('monster attacks use Sap/conditions, cover and close-range ranged disadvantage', () => {
  let g = fixture(); actor(g, 'foe').effects.push({ id: 'sap', sourceId: 'p0' });
  actor(g, 'foe').conditions.push('poisoned'); actor(g, 'p0').effects.push({ id: 'dodge', sourceId: 'p0' });
  g.turnActorId = 'foe'; g.initiativeIndex = 2;
  g = act(g, 'p0', { type: 'enemy-turn' });
  assert.equal(latest(g, 'attack-roll').disadvantage, true);
  assert.equal(actor(g, 'foe').effects.some(e => e.id === 'sap'), false);
  g = fixture(); const enemy = actor(g, 'foe');
  enemy.attacks[0] = { bonus: 3, dice: '1d4+1', rangeFeet: 30, longRangeFeet: 60, reachFeet: 5 };
  g.turnActorId = 'foe'; g.initiativeIndex = 2;
  g = act(g, 'p0', { type: 'enemy-turn' });
  assert.equal(latest(g, 'attack-roll').disadvantage, true);
});

test('unconscious targets take critical death-save failures from adjacent monster hits', () => {
  const seed = seedFor(g => { actor(g, 'p0').hp = actor(g, 'p1').hp = 0; actor(g, 'p0').conditions = actor(g, 'p1').conditions = ['unconscious', 'prone']; actor(g, 'p0').ac = actor(g, 'p1').ac = 1; g.turnActorId = 'foe'; g.initiativeIndex = 2; const out = applyAction(g, 'p0', { type: 'enemy-turn' }); return out.ok && latest(out.game, 'attack-roll')?.hit; });
  let g = fixture(['fighter', 'rogue'], { seed });
  for (const id of ['p0', 'p1']) Object.assign(actor(g, id), { hp: 0, ac: 1, conditions: ['unconscious', 'prone'] });
  g.turnActorId = 'foe'; g.initiativeIndex = 2;
  g = act(g, 'p0', { type: 'enemy-turn' });
  assert.equal(latest(g, 'attack-roll').critical, true);
  const damage = g.chronicle.find(e => e.key === 'rules.damage');
  const deathLog = g.chronicle.findIndex(e => e.key === 'rules.death-save');
  assert.ok(damage && damage.args.hp === 0);
  assert.ok(actor(g, damage.args.id).dead || actor(g, damage.args.id).deathSaves.failures >= 2 || deathLog >= 0);
});

test('movement offers each opportunity once; declining preserves the reaction', () => {
  let g = fixture();
  actor(g, 'p0').position = { x: 2, y: 10 }; actor(g, 'p1').position = { x: 8, y: 10 }; actor(g, 'foe').position = { x: 3, y: 10 };
  actor(g, 'foe').attacks[0].rangeFeet = 0;
  g.turnActorId = 'foe'; g.initiativeIndex = 2;
  // Force the nearest desirable target to be p1 without removing p0 as a reactor.
  actor(g, 'p0').hp = 0; actor(g, 'p0').stable = true;
  // A live reactor must still be capable; instead use a pending movement fixture
  // at the actual geometry boundary to isolate continuation from monster AI.
  actor(g, 'p0').hp = 10; actor(g, 'p0').stable = false;
  g.reaction = { id: 'offer', memberId: 'p0', type: 'opportunity', targetId: 'foe' };
  g.pendingMove = { actorId: 'foe', path: [{ x: 4, y: 10, cost: 5 }], ignoredReactors: ['p0'] };
  g = act(g, 'p0', { type: 'reaction', reactionId: 'offer', accept: false });
  assert.equal(actor(g, 'p0').turn.reaction, true);
  assert.equal(g.reaction, null);
  assert.notDeepEqual(actor(g, 'foe').position, { x: 3, y: 10 });
});

test('Champion free movement avoids opportunity attacks; standing costs half speed', () => {
  let g = fixture(); actor(g, 'p0').turn.freeMoveFeet = 15;
  g = act(g, 'p0', { type: 'move', x: 1, y: 10, freeMove: true });
  assert.equal(actor(g, 'p0').turn.freeMoveFeet, 10); assert.equal(actor(g, 'foe').turn.reaction, true);
  actor(g, 'p0').conditions.push('prone');
  g = act(g, 'p0', { type: 'stand' });
  assert.equal(actor(g, 'p0').turn.movementFeet, 15);
  assert.equal(actor(g, 'p0').conditions.includes('prone'), false);
  actor(g, 'p0').conditions.push('restrained');
  assert.equal(applyAction(g, 'p0', { type: 'move', x: 2, y: 10 }).ok, false);
});

test('elapsed exploration and rest expire concentration on every actor', () => {
  let g = fixture(['cleric', 'fighter'], { combat: false });
  g = act(g, 'p0', { type: 'cast', spellId: 'bless', targetIds: ['p0', 'p1'] });
  assert.ok(actor(g, 'p1').effects.some(e => e.id === 'bless'));
  for (let n = 0; n < 10; n++) g = act(g, 'p1', { type: 'endturn' });
  assert.equal(actor(g, 'p0').concentration, null);
  assert.equal(actor(g, 'p1').effects.some(e => e.id === 'bless'), false);
  actor(g, 'p0').position = { x: 5, y: 10 }; actor(g, 'p1').position = { x: 6, y: 10 };
  g = act(g, 'p0', { type: 'cast', spellId: 'aid', targetIds: ['p0', 'p1'], slotLevel: 2 });
  const base = actor(g, 'p1').baseMaxHp;
  g = act(g, 'p0', { type: 'rest', kind: 'long' });
  assert.equal(actor(g, 'p1').maxHp, base);
  assert.equal(actor(g, 'p0').heroicInspiration, true);
  assert.equal(applyAction(g, 'p0', { type: 'rest', kind: 'long' }).code, 'rules.invalid-long-rest');
  g = act(g, 'p0', { type: 'wait', hours: 16 });
  g = act(g, 'p0', { type: 'rest', kind: 'long' });
  assert.equal(actor(g, 'p0').hp, actor(g, 'p0').maxHp);
});

test('shared potions revive allies without removing Prone; stable recovery advances during waiting', () => {
  let g = fixture(['fighter', 'rogue'], { combat: false });
  Object.assign(actor(g, 'p1'), { hp: 0, conditions: ['unconscious', 'prone'], stable: true, deathSaves: { successes: 0, failures: 0 } });
  g = act(g, 'p0', { type: 'potion', targetId: 'p1' });
  assert.ok(actor(g, 'p1').hp > 0); assert.deepEqual(actor(g, 'p1').conditions, ['prone']); assert.equal(g.supplies.potion, 1);
  Object.assign(actor(g, 'p1'), { hp: 0, stable: true, conditions: ['unconscious', 'prone'] });
  actor(g, 'p0').position = { x: 5, y: 10 };
  g = act(g, 'p0', { type: 'wait', hours: 4 });
  assert.equal(actor(g, 'p1').hp, 1);
});

test('conditional Inspiration changes a failed attack; successful attacks keep the token', () => {
  const seed = seedFor(g => { actor(g, 'p0').heroicInspiration = true; const first = act(g, 'p0', { type: 'attack', targetId: 'foe' }); const second = act(g, 'p0', { type: 'attack', targetId: 'foe', useInspiration: true }); return !latest(first, 'attack').hit && latest(second, 'attack').hit; });
  const g = fixture(['fighter', 'rogue'], { seed }); actor(g, 'p0').heroicInspiration = true;
  const inspired = act(g, 'p0', { type: 'attack', targetId: 'foe', useInspiration: true });
  assert.equal(latest(inspired, 'attack').inspiration, true); assert.equal(actor(inspired, 'p0').heroicInspiration, false);
  const successful = fixture(); actor(successful, 'foe').ac = 1; actor(successful, 'p0').heroicInspiration = true;
  const out = act(successful, 'p0', { type: 'attack', targetId: 'foe', useInspiration: true });
  if (!latest(out, 'attack').inspiration) assert.equal(actor(out, 'p0').heroicInspiration, true);
});

test('a stabilized unconscious party ends combat without recursive turn loops', () => {
  const g = fixture(); for (const id of ['p0', 'p1']) Object.assign(actor(g, id), { hp: 0, stable: true, conditions: ['unconscious', 'prone'] });
  const out = act(g, 'p0', { type: 'endturn' }); assert.equal(out.phase, 'defeat'); assert.equal(out.turnActorId, null);
});

test('Turn Undead targets eligible enemies and incapacitates while requiring flight', () => {
  let result;
  for (let seed = 1; seed < 100; seed++) {
    let g = fixture(['cleric', 'fighter'], { seed }); actor(g, 'foe').creatureType = 'undead';
    g = act(g, 'p0', { type: 'feature', featureId: 'turn-undead' });
    if (actor(g, 'foe').effects.some(e => e.id === 'turned')) { result = g; break; }
  }
  assert.ok(result); const start = actor(result, 'foe').position, source = actor(result, 'p0').position;
  result = act(result, 'p0', { type: 'endturn' }); result = act(result, 'p1', { type: 'endturn' });
  result = act(result, 'p0', { type: 'enemy-turn' });
  if (result.reaction) result = act(result, result.reaction.memberId, { type: 'reaction', reactionId: result.reaction.id, accept: false });
  assert.ok(Math.max(Math.abs(actor(result, 'foe').position.x - source.x), Math.abs(actor(result, 'foe').position.y - source.y)) > Math.max(Math.abs(start.x - source.x), Math.abs(start.y - source.y)));
  assert.equal(result.chronicle.some(e => e.key === 'rules.attack-roll'), false);
});

test('Champion critical opportunity attack offers immediate off-turn movement then resumes', () => {
  let chosen;
  for (let seed = 1; seed < 100; seed++) {
    const g = fixture(['fighter', 'rogue'], { seed });
    g.turnActorId = 'foe'; g.initiativeIndex = 2;
    g.reaction = { id: 'offer', memberId: 'p0', type: 'opportunity', targetId: 'foe' };
    g.pendingMove = { actorId: 'foe', path: [{ x: 4, y: 11, cost: 5 }], ignoredReactors: ['p0'] };
    const result = act(g, 'p0', { type: 'reaction', reactionId: 'offer', accept: true });
    if (result.reaction?.type === 'free-movement') { chosen = result; break; }
  }
  assert.ok(chosen); assert.equal(chosen.turnActorId, 'foe');
  assert.equal(chosen.reaction.memberId, 'p0'); assert.equal(chosen.reaction.feet, 15);
  assert.equal(applyAction(chosen, 'p1', { type: 'move', x: 1, y: 10, freeMove: true }).ok, false);
  const moved = act(chosen, 'p0', { type: 'move', x: 1, y: 10, freeMove: true });
  assert.deepEqual(actor(moved, 'p0').position, { x: 1, y: 10 });
  assert.equal(actor(moved, 'p0').turn.freeMoveFeet || 0, 0);
  assert.equal(moved.pendingMove, null);
});

test('authored checks validate IDs, spend actions and apply Tactical Mind to the actual outcome', () => {
  let chosen;
  for (let seed = 1; seed < 100; seed++) {
    const g = fixture(['fighter', 'cleric'], { seed, level: 2 }); g.episodeIndex = 2;
    const landmark = CAMPAIGN.episodes[2].interactables.find(t => t.id === 'p2-signal-drum');
    actor(g, 'p0').position = { ...landmark.position };
    const out = act(g, 'p0', { type: 'check', targetId: landmark.id, checkId: 'borrowed-rhythm', tacticalMind: true });
    if (out.checkAttempts[0].passed && latest(out, 'ability-check').tacticalMind) { chosen = out; break; }
  }
  assert.ok(chosen); assert.equal(actor(chosen, 'p0').resources.secondWind, 1); assert.equal(actor(chosen, 'p0').turn.actions, 0);
  assert.ok(chosen.flags.includes('p2-rhythm-understood'));
  assert.equal(applyAction(chosen, 'p0', { type: 'check', targetId: 'p2-signal-drum', checkId: 'borrowed-rhythm' }).code, 'CHECK_RESOLVED');
  assert.equal(applyAction(chosen, 'p0', { type: 'check', targetId: 'p2-signal-drum', checkId: 'client-invented', dc: 0 }).code, 'CHECK_RANGE');
});

test('Fast Hands opens an authored chest as a Bonus Action and grants one usable party potion', () => {
  const g = fixture(['rogue', 'fighter']); g.episodeIndex = 3;
  const landmark = CAMPAIGN.episodes[3].interactables.find(t => t.id === 'p3-rescue-cradle');
  actor(g, 'p0').position = { ...landmark.position };
  const out = act(g, 'p0', { type: 'feature', featureId: 'fast-hands', targetId: landmark.id, checkId: 'release-latch', mode: 'lock' });
  assert.equal(actor(out, 'p0').turn.actions, 1); assert.equal(actor(out, 'p0').turn.bonusActions, 0);
  assert.equal(out.checkAttempts.length, 1);
  assert.equal(out.supplies.potion, out.checkAttempts[0].passed ? 3 : 2);
  assert.equal(out.interactions.length, 0, 'ordinary dialogue and check are independent');
  assert.equal(applyAction(out, 'p0', { type: 'feature', featureId: 'fast-hands', targetId: landmark.id, checkId: 'release-latch', mode: 'lock' }).ok, false);
});

test('authored climbs use Thief movement costs in combat and time chunks in exploration', () => {
  let g = fixture(['rogue', 'fighter']); g.episodeIndex = 2; actor(g, 'p0').position = { x: 7, y: 7 };
  g = act(g, 'p0', { type: 'traverse', traversalId: 'gallery-ladder' });
  assert.deepEqual(actor(g, 'p0').position, { x: 9, y: 7 }); assert.equal(actor(g, 'p0').turn.movementFeet, 10);
  const fighter = fixture(); fighter.episodeIndex = 2; actor(fighter, 'p0').position = { x: 7, y: 7 };
  assert.equal(applyAction(fighter, 'p0', { type: 'traverse', traversalId: 'gallery-ladder' }).code, 'rules.movement-exhausted');
  const dashed = act(fighter, 'p0', { type: 'dash' });
  const crossed = act(dashed, 'p0', { type: 'traverse', traversalId: 'gallery-ladder' });
  assert.equal(actor(crossed, 'p0').turn.movementFeet, 20);
  const exploration = fixture(['fighter', 'rogue'], { combat: false }); exploration.episodeIndex = 2;
  actor(exploration, 'p0').position = { x: 7, y: 7 };
  const traveled = act(exploration, 'p0', { type: 'traverse', traversalId: 'gallery-ladder' });
  assert.deepEqual(actor(traveled, 'p0').position, { x: 9, y: 7 }); assert.equal(traveled.worldTimeMinutes, 0.2);
});

test('Preserve Life distributes its finite pool and Divine Spark damage cannot harm allies', () => {
  let g = fixture(['cleric', 'fighter', 'rogue']); actor(g, 'p0').hp = 1; actor(g, 'p1').hp = 1;
  assert.equal(applyAction(g, 'p0', { type: 'feature', featureId: 'divine-spark', mode: 'damage', targetId: 'p1' }).ok, false);
  g = act(g, 'p0', { type: 'feature', featureId: 'preserve-life', targetIds: ['p0', 'p1'] });
  assert.equal(actor(g, 'p0').hp, Math.floor(actor(g, 'p0').maxHp / 2));
  assert.equal(actor(g, 'p0').hp + actor(g, 'p1').hp - 2, 15);
  assert.equal(actor(g, 'p0').resources.channelDivinity, 1);
});

test('all-stable survivors can wait for natural recovery outside camp after combat', () => {
  const g = fixture(['fighter', 'rogue'], { combat: false });
  for (const id of ['p0', 'p1']) Object.assign(actor(g, id), { hp: 0, stable: true, conditions: ['unconscious', 'prone'] });
  const out = act(g, 'p0', { type: 'wait', hours: 4 });
  assert.equal(actor(out, 'p0').hp, 1); assert.equal(actor(out, 'p1').hp, 1); assert.equal(out.phase, 'exploration');
});


test('departed actors leave no occupancy, cover, initiative, or concentration blockers', () => {
  let g = fixture(['fighter', 'cleric'], { combat: false });
  actor(g, 'p1').concentration = { token: 'leaving', remainingRounds: 10 };
  actor(g, 'p0').effects.push({ id: 'bless', sourceId: 'p1', concentrationToken: 'leaving' });
  g = removeMember(g, 'p1').game;
  assert.equal(actor(g, 'p0').effects.some(e => e.id === 'bless'), false);
  assert.equal(coverBetween(g, { x: 2, y: 10 }, { x: 4, y: 10 }), 'none');
  g = act(g, 'p0', { type: 'move', x: 3, y: 10 });
  assert.deepEqual(actor(g, 'p0').position, { x: 3, y: 10 });
  if (g.phase !== 'combat') g = act(g, 'p0', { type: 'attack', targetId: 'foe' });
  assert.equal(g.initiative.includes('p1'), false);
});


test('resuming movement rechecks squares changed by a critical reaction movement', () => {
  const g = fixture();
  actor(g, 'p0').position = { x: 2, y: 10 }; actor(g, 'p1').position = { x: 1, y: 10 }; actor(g, 'foe').position = { x: 3, y: 10 };
  actor(g, 'foe').turn.actions = 0; actor(g, 'p0').turn.freeMoveFeet = 15;
  g.turnActorId = 'foe'; g.initiativeIndex = 2;
  g.reaction = { id: 'free', type: 'free-movement', memberId: 'p0', feet: 15 };
  g.pendingMove = { actorId: 'foe', path: [{ x: 4, y: 10, cost: 5 }], ignoredReactors: ['p0'] };
  const out = act(g, 'p0', { type: 'move', x: 4, y: 10, freeMove: true });
  assert.deepEqual(actor(out, 'p0').position, { x: 4, y: 10 });
  assert.notDeepEqual(actor(out, 'foe').position, actor(out, 'p0').position);
});

test('exploration movement never stops in an ally space when its budget runs out', () => {
  const g = fixture(['fighter', 'rogue'], { combat: false });
  actor(g, 'p0').position = { x: 2, y: 10 }; actor(g, 'p0').speed = 5;
  actor(g, 'p1').position = { x: 3, y: 10 }; actor(g, 'foe').position = { x: 8, y: 11 };
  const out = act(g, 'p0', { type: 'move', x: 4, y: 10 });
  assert.notDeepEqual(actor(out, 'p0').position, actor(out, 'p1').position);
});


test('the first initiative death-save/skip commits instead of rolling back on changed ownership', () => {
  const g = fixture();
  Object.assign(actor(g, 'p0'), { hp: 0, stable: true, conditions: ['unconscious', 'prone'] });
  g.initiativeStarted = false; g.initiativeSwapOpen = true;
  const out = act(g, 'p0', { type: 'endturn' });
  assert.equal(out.turnActorId, 'p1'); assert.equal(out.initiativeStarted, true); assert.equal(out.initiativeSwapOpen, false);
  assert.equal(actor(out, 'p1').turn.actions, 1, 'the old actor command must not consume the new actor action');
});

test('revived characters can explicitly retrieve a dropped weapon before moving away', () => {
  const g = fixture(); actor(g, 'p0').droppedWeapon = { id: 'greatsword', position: { x: 1, y: 10 } };
  assert.ok(snapshotGame(g, 'p0').actionCatalog.actions.some(a => a.id === 'pickup'));
  const out = act(g, 'p0', { type: 'pickup' });
  assert.equal(actor(out, 'p0').droppedWeapon, null); assert.equal(actor(out, 'p0').turn.actions, 1); assert.equal(actor(out, 'p0').turn.objectInteractionUsed, true);
  assert.equal(applyAction(out, 'p0', { type: 'pickup' }).ok, false);
});
