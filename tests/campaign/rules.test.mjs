import test from 'node:test';
import assert from 'node:assert/strict';
import * as r from '../../server/campaign/rules.mjs';
const low = () => 0, high = () => 0.999;
const sequence = (...numbers) => { let i = 0; return () => numbers[i++] ?? 0; };
const actor = (classId = 'fighter', level = 1, id = classId) => r.startTurn(r.createCharacter({ id, classId, level }).character, { turnId: 'turn:1' }).character;
const foe = (overrides = {}) => ({ id: 'foe', kind: 'monster', monster: true, creatureType: 'humanoid', hp: 100, maxHp: 100, ac: 10,
  stats: { STR: 10, DEX: 10, CON: 10, INT: 10, WIS: 10, CHA: 10 }, speed: 30, conditions: [], effects: [], position: { x: 1, y: 0 }, ...overrides });

test('SRD point buy uses nonlinear costs and background-limited increases', () => {
  assert.equal(r.validatePointBuy({ STR: 15, DEX: 15, CON: 15, INT: 8, WIS: 8, CHA: 8 }).cost, 27);
  assert.equal(r.validatePointBuy({ STR: 16, DEX: 8, CON: 8, INT: 8, WIS: 8, CHA: 8 }).ok, false);
  assert.equal(r.validatePointBuy({ STR: 15, DEX: 15, CON: 15, INT: 15, WIS: 15, CHA: 15 }).ok, false);
  const base = r.PRESETS.fighter.baseStats;
  assert.equal(r.applyOrigin(base, 'soldier', { STR: 2, CON: 1 }).stats.STR, 17);
  assert.equal(r.applyOrigin(base, 'soldier', { WIS: 2, CON: 1 }).ok, false);
  assert.equal(r.applyOrigin(base, 'soldier', { CON: 1000 }).ok, false);
  assert.equal(r.applyOrigin(base, 'soldier', { STR: 3 }).ok, false);
  assert.equal(r.applyOrigin(base, 'soldier', { STR: 1, DEX: 1, CON: 1 }).ok, true);
});

test('only bounded human presets and levels are exposed, with correct derived values', () => {
  for (const classId of ['fighter', 'rogue', 'cleric']) for (const level of [1, 2, 3]) {
    const c = actor(classId, level);
    assert.equal(c.speciesId, 'human'); assert.equal(c.proficiencyBonus, 2); assert.equal(c.hitDice.max, level);
    assert.equal(c.subclassId, level === 3 ? r.PRESETS[classId].subclassId : null);
    assert.equal(c.ruleset, r.RULESET);
  }
  assert.equal(actor('fighter').hp, 12); assert.equal(actor('fighter', 3).hp, 28); assert.equal(actor('fighter').ac, 17);
  assert.equal(actor('rogue', 3).hp, 24); assert.equal(actor('rogue').ac, 14);
  assert.equal(actor('cleric').hp, 9); assert.equal(actor('cleric').ac, 14);
  assert.deepEqual(actor('cleric', 3).spellSlots, { 1: 4, 2: 2 });
  assert.equal(actor('cleric', 3).preparedSpells.length, 6); assert.equal(actor('cleric', 3).domainSpells.length, 4);
  assert.equal(r.createCharacter({ id: 'x', classId: 'wizard' }).ok, false);
  assert.equal(r.createCharacter({ id: 'x', classId: 'constructor' }).ok, false);
  assert.equal(r.createCharacter({ id: 'x', classId: 'fighter', level: 4 }).ok, false);
});

test('advancement is exactly one level and never silently translates legacy sheets', () => {
  const c = actor('fighter'); c.hp = 4;
  const advanced = r.advanceCharacter(c, { targetLevel: 2 });
  assert.equal(advanced.character.hp, 12); assert.equal(advanced.character.maxHp, 20); assert.equal(advanced.character.resources.actionSurge, 1);
  assert.equal(r.advanceCharacter(advanced.character, { targetLevel: 2 }).ok, false);
  assert.equal(r.advanceCharacter({ ...c, ruleset: 'legacy-prototype' }, { targetLevel: 2 }).ok, false);
  assert.equal(r.advanceCharacter(c, { targetLevel: 3 }).ok, false);
  assert.equal(c.hp, 4);
});

test('each creature rolls initiative; surprise disadvantages rather than skips a turn', () => {
  const a = actor('fighter'), b = actor('rogue');
  const result = r.rollInitiative([a, b], { rng: sequence(0.9, 0.1, 0.5), surprisedIds: [a.id] });
  assert.deepEqual(result.rolls.find(x => x.id === a.id).rolls, [19, 3]);
  assert.equal(result.rolls.find(x => x.id === b.id).total, 16);
  assert.deepEqual(result.order, ['rogue', 'fighter']);
  const started = r.startTurn(a, { turnId: 'next' }).character;
  assert.equal(started.turn.actions, 1);
  const champion = r.rollInitiative([actor('fighter', 3)], { rng: sequence(0.1, 0.9), surprisedIds: ['fighter'] });
  assert.equal(champion.rolls[0].rolls.length, 1, 'advantage and disadvantage cancel');
});

test('Alert swaps only with willing, capable allies', () => {
  const a = actor('rogue'), b = actor('fighter');
  assert.deepEqual(r.swapInitiative(['fighter', 'rogue'], a, b, { willing: true }).order, ['rogue', 'fighter']);
  assert.equal(r.swapInitiative(['fighter', 'rogue'], a, b).ok, false);
  b.conditions = ['incapacitated'];
  assert.equal(r.swapInitiative(['fighter', 'rogue'], a, b, { willing: true }).ok, false);
});

test('critical hits double weapon and sneak dice, not ability modifiers', () => {
  const c = actor('rogue', 3);
  const result = r.attack(c, foe(), { rng: high, advantage: true });
  assert.equal(result.attack.critical, true); assert.equal(result.attack.sneakAttack, true);
  assert.equal(result.attack.damage, 39); // 2d6 shortsword + 4d6 sneak +3
  const natural1 = r.attack(actor('fighter'), foe({ ac: 1 }), { rng: low });
  assert.equal(natural1.attack.hit, false); assert.equal(natural1.attack.damage, 3, 'Graze only');
  const champion = r.attack(actor('fighter', 3), foe({ ac: 100 }), { rng: sequence(0.9) });
  assert.equal(champion.attack.critical, true); assert.equal(champion.attack.hit, true);
  assert.equal(champion.character.turn.freeMoveFeet, 15);
});

test('cover, reach, long range and adjacent enemies constrain attacks', () => {
  const c = actor('rogue');
  assert.equal(r.attack(c, foe(), { distanceFeet: 10 }).ok, false);
  assert.equal(r.attack(c, foe(), { cover: 'total' }).ok, false);
  assert.equal(r.attack(c, foe(), { weaponId: 'shortbow', distanceFeet: 325 }).ok, false);
  const ranged = r.attack(c, foe(), { weaponId: 'shortbow', distanceFeet: 100, rng: sequence(0.9, 0.1) });
  assert.equal(ranged.attack.disadvantage, true); assert.equal(ranged.attack.natural, 3);
  const adjacent = r.attack(c, foe(), { weaponId: 'shortbow', nearbyEnemy: true, rng: sequence(0.9, 0.1) });
  assert.equal(adjacent.attack.disadvantage, true);
  assert.equal(r.WEAPONS.longbow.range[1], 600);
});

test('actions, bonus actions and reactions are separate, and reaction recharges on own turn', () => {
  const c = actor('fighter', 2);
  const a = r.attack(c, foe(), { rng: low });
  assert.equal(r.attack(a.character, foe(), { rng: low }).ok, false);
  const reaction = r.attack(a.character, foe(), { reaction: true, opportunityTrigger: true, turnId: 'enemy:1', rng: low });
  assert.equal(reaction.ok, true); assert.equal(reaction.character.turn.actions, 0);
  assert.equal(r.attack(reaction.character, foe(), { reaction: true, opportunityTrigger: true, rng: low }).ok, false);
  assert.equal(r.attack(c, foe(), { reaction: true, rng: low }).ok, false);
  assert.equal(r.startTurn(reaction.character).character.turn.reaction, true);
});

test('Sneak Attack is once per turn, including a distinct enemy reaction turn', () => {
  let c = actor('rogue', 3);
  const hit = r.attack(c, foe(), { rng: high, allyAdjacent: true }); c = hit.character;
  assert.equal(hit.attack.sneakAttack, true);
  const offTurn = r.attack(c, foe(), { rng: high, reaction: true, opportunityTrigger: true, turnId: 'enemy:2', allyAdjacent: true });
  assert.equal(offTurn.attack.sneakAttack, true);
  const disadvantaged = r.attack(actor('rogue'), foe(), { rng: high, disadvantage: true, allyAdjacent: true });
  assert.equal(disadvantaged.attack.sneakAttack, false);
});

test('Nick permits only one extra different Light weapon attack without spending bonus', () => {
  const first = r.attack(actor('rogue'), foe(), { weaponId: 'shortsword', rng: high });
  const nick = r.attack(first.character, first.target, { weaponId: 'dagger', extraLightAttack: true, rng: high });
  assert.equal(nick.ok, true); assert.equal(nick.character.turn.bonusActions, 1);
  assert.equal(nick.attack.damage, 8, 'critical dagger excludes positive Dexterity modifier');
  assert.equal(r.attack(nick.character, nick.target, { weaponId: 'dagger', extraLightAttack: true, rng: high }).ok, false);
});

test('Sap, Slow and Vex create source-timed effects and do not stack speed penalties', () => {
  const f = actor('fighter');
  const sap = r.attack(f, foe(), { weaponId: 'flail', rng: high });
  assert.equal(sap.target.effects[0].id, 'sap');
  const slow = r.attack(f, foe(), { weaponId: 'javelin', thrown: true, distanceFeet: 30, rng: high });
  assert.equal(r.effectiveSpeed(slow.target), 20);
  const next = r.startTurn(f).character;
  const cleaned = r.reconcileEffects([next, sap.target], { sourceId: f.id, phase: 'start' });
  assert.equal(cleaned.actors[1].effects.length, 0);
  const vex = r.attack(actor('rogue'), foe(), { weaponId: 'shortbow', rng: high });
  assert.equal(vex.target.effects.find(e => e.id === 'vex').sourceId, 'rogue');
});

test('Action Surge grants one non-Magic action and Second Wind uses a bonus and finite resource', () => {
  let f = actor('fighter', 2); f.hp = 1;
  const wind = r.useFeature(f, { featureId: 'second-wind', rng: high });
  assert.equal(wind.character.hp, 13); assert.equal(wind.character.resources.secondWind, 1);
  assert.equal(r.useFeature(wind.character, { featureId: 'second-wind', rng: high }).ok, false);
  f = r.attack(f, foe(), { rng: low }).character;
  f = r.useFeature(f, { featureId: 'action-surge' }).character;
  assert.equal(r.attack(f, foe(), { rng: low }).ok, true);
  // Explicitly exercise Magic exclusion with a test-only learned cantrip.
  f.knownSpells = ['sacred-flame'];
  assert.equal(r.castSpell(f, { spellId: 'sacred-flame', target: foe(), rng: low }).ok, false);
});

test('Tactical Mind spends Second Wind only when its d10 changes failure to success', () => {
  const f = actor('fighter', 2);
  const failed = r.checkAbility(f, { ability: 'INT', dc: 30, tacticalMind: true, rng: low });
  assert.equal(failed.character.resources.secondWind, 2);
  const success = r.checkAbility(f, { ability: 'INT', dc: 15, tacticalMind: true, rng: sequence(0.4, 0.9) });
  assert.equal(success.passed, true); assert.equal(success.character.resources.secondWind, 1);
});

test('Thief movement, Steady Aim and Fast Hands enforce their exact costs', () => {
  const rogue = actor('rogue', 3);
  assert.equal(r.moveCharacter(rogue, { distanceFeet: 15, climbing: true }).character.turn.movementFeet, 15);
  const aimed = r.useFeature(rogue, { featureId: 'steady-aim' });
  assert.equal(aimed.character.turn.movementFeet, 0);
  assert.equal(r.moveCharacter(aimed.character, { distanceFeet: 5 }).ok, false);
  const moved = r.moveCharacter(rogue, { distanceFeet: 5 }).character;
  assert.equal(r.useFeature(moved, { featureId: 'steady-aim' }).ok, false);
  const lock = r.useFeature(rogue, { featureId: 'fast-hands', mode: 'lock', dc: 15, rng: high });
  assert.equal(lock.passed, true); assert.equal(lock.character.turn.bonusActions, 0);
});

test('only one spell slot can be spent on each global turn, even for reactions', () => {
  let c = actor('cleric', 3);
  c = r.spendSpellSlot(c, { slotLevel: 1, turnId: 'turn:1' }).character;
  assert.equal(r.spendSpellSlot(c, { slotLevel: 1, turnId: 'turn:1', reaction: true }).ok, false);
  const reaction = r.spendSpellSlot(c, { slotLevel: 1, turnId: 'enemy:2', reaction: true });
  assert.equal(reaction.ok, true); assert.equal(reaction.character.turn.reaction, false);
});

test('slot-free Magic Initiate plus a slotted spell is legal, two slotted spells are not', () => {
  const c = actor('cleric', 3), target = foe({ hp: 1 });
  const free = r.castSpell(c, { spellId: 'healing-word', target, freeCast: true, rng: low });
  assert.equal(free.ok, true); assert.equal(free.character.resources.magicInitiate, 0); assert.equal(free.character.spellSlots[1], 4);
  const regular = r.castSpell(free.character, { spellId: 'cure-wounds', target, rng: low });
  assert.equal(regular.ok, true); assert.equal(regular.character.spellSlots[1], 3);
  const bonus = r.castSpell(c, { spellId: 'healing-word', target, rng: low });
  assert.equal(r.castSpell(bonus.character, { spellId: 'cure-wounds', target, rng: low }).ok, false);
  assert.equal(r.castSpell(bonus.character, { spellId: 'sacred-flame', target, rng: low }).ok, true);
});

test('revised healing dice and Life Domain bonus use actual slot expenditure', () => {
  const c = actor('cleric', 3), target = foe({ hp: 1 });
  assert.equal(r.castSpell(c, { spellId: 'cure-wounds', target, rng: low }).target.hp, 9); //1+2d8(2)+WIS3+Life3
  assert.equal(r.castSpell(c, { spellId: 'cure-wounds', target, slotLevel: 2, rng: low }).target.hp, 12);
  assert.equal(r.castSpell(c, { spellId: 'healing-word', target, freeCast: true, rng: low }).target.hp, 6);
});

test('spell targeting and components fail without spending resources', () => {
  const c = actor('cleric', 3);
  for (const opts of [{ spellId: 'fireball' }, { spellId: 'cure-wounds', target: foe(), distanceFeet: 10 },
    { spellId: 'healing-word', target: foe(), visible: false }, { spellId: 'bless', silenced: true },
    { spellId: 'bless', materialAvailable: false }, { spellId: 'cure-wounds', freeHand: false }]) {
    assert.equal(r.castSpell(c, opts).ok, false);
  }
  assert.deepEqual(c.spellSlots, { 1: 4, 2: 2 });
});

test('concentration checks include damage absorbed by temporary HP and cap DC at30', () => {
  let c = actor('cleric', 3); c.hp = c.maxHp = c.baseMaxHp = 200;
  c.concentration = { spellId: 'bless', token: 'x', remainingRounds: 10 }; c.tempHp = 20;
  const hit = r.applyDamage(c, { amount: 10, rng: low });
  assert.equal(hit.character.hp, 200); assert.equal(hit.character.concentration, null);
  const big = r.applyDamage(c, { amount: 100, rng: high });
  assert.equal(big.events.find(e => e.key === 'rules.saving-throw').args.dc, 30);
});

test('new concentration drops linked effects on all targets and incapacitation drops concentration', () => {
  const c = actor('cleric', 3), fighter = actor('fighter');
  const bless = r.castSpell(c, { spellId: 'bless', targets: [c, fighter] });
  assert.equal(bless.targets.length, 2);
  const next = r.startTurn(bless.character, { turnId: 'turn:2' }).character;
  const shield = r.castSpell(next, { spellId: 'shield-of-faith', target: next });
  const cleaned = r.reconcileEffects([shield.character, bless.targets[1]]);
  assert.equal(cleaned.actors[1].effects.length, 0);
  const fallen = r.applyDamage(shield.character, { amount: shield.character.hp, rng: low });
  assert.equal(fallen.character.concentration, null);
});

test('Sacred Flame ignores cover saves; Inflict Wounds is a Constitution save with half damage', () => {
  const c = actor('cleric', 3), target = foe();
  const flame = r.castSpell(c, { spellId: 'sacred-flame', target, cover: 'three-quarters', rng: sequence(0.5, 0.9) });
  assert.equal(flame.target.hp, 92, '11 fails DC13 despite cover');
  const wounds = r.castSpell(c, { spellId: 'inflict-wounds', target, rng: high });
  assert.equal(wounds.target.hp, 90, 'successful save halves2d10');
});

test('Aid increases current and maximum HP, does not stack, and expires cleanly', () => {
  const c = actor('cleric', 3), f = actor('fighter');
  const aid = r.castSpell(c, { spellId: 'aid', target: f });
  assert.equal(aid.target.hp, 17); assert.equal(aid.target.maxHp, 17);
  const again = r.castSpell(r.startTurn(aid.character, { turnId: 'turn:2' }).character, { spellId: 'aid', target: aid.target });
  assert.equal(again.target.maxHp, 17);
  const expired = r.reconcileEffects([again.character, again.target], { elapsedRounds: 4800 });
  assert.equal(expired.actors[1].maxHp, 12); assert.equal(expired.actors[1].hp, 12);
});

test('Life Domain Preserve Life heals only Bloodied targets to half maximum', () => {
  const c = actor('cleric', 3), f = actor('fighter'); f.hp = 1;
  const result = r.useFeature(c, { featureId: 'preserve-life', target: f });
  assert.equal(result.target.hp, 6); assert.equal(result.character.resources.channelDivinity, 1);
  assert.equal(r.useFeature(c, { featureId: 'preserve-life', target: actor('fighter') }).ok, false);
  assert.equal(r.useFeature(c, { featureId: 'preserve-life', target: f, allocation: { fighter: 16 } }).ok, false);
});

test('Channel Divinity Divine Spark excludes self and Turn Undead ends on damage', () => {
  const c = actor('cleric', 2);
  assert.equal(r.useFeature(c, { featureId: 'divine-spark', target: c }).ok, false);
  const turn = r.useFeature(c, { featureId: 'turn-undead', target: foe({ creatureType: 'undead' }), rng: low });
  assert.ok(turn.target.conditions.includes('incapacitated'));
  const damaged = r.applyDamage(turn.target, { amount: 1, rng: low });
  assert.equal(damaged.character.conditions.includes('incapacitated'), false);
});

test('death saves use natural1/20, three successes, and damage at zero', () => {
  let c = actor('fighter'); c.hp = 0; c.conditions = ['unconscious'];
  const fail = r.deathSave(c, { rng: low }); assert.equal(fail.character.deathSaves.failures, 2);
  const recover = r.deathSave(c, { rng: high }); assert.equal(recover.character.hp, 1); assert.equal(recover.character.conditions.includes('unconscious'), false);
  for (let i = 0; i < 3; i++) c = r.deathSave(c, { rng: () => 0.5 }).character;
  assert.equal(c.stable, true); assert.deepEqual(c.deathSaves, { successes: 0, failures: 0 });
  const damage = r.applyDamage(c, { amount: 1, critical: true }); assert.equal(damage.character.stable, false); assert.equal(damage.character.deathSaves.failures, 2);
  assert.equal(r.applyDamage(damage.character, { amount: 1 }).character.dead, true);
});

test('massive damage and monster zero HP kill, while temporary HP never revives', () => {
  let c = actor('fighter'); c.hp = 6;
  assert.equal(r.applyDamage(c, { amount: 18 }).character.dead, true);
  assert.equal(r.applyDamage(foe({ hp: 1 }), { amount: 1 }).character.dead, true);
  c.hp = 0; c.tempHp = 10;
  assert.equal(r.applyDamage(c, { amount: 1 }).character.hp, 0);
});

test('short rests spend Hit Dice and restore one limited use; no slots or full heal', () => {
  const c = actor('cleric', 3); c.hp = 1; c.resources.channelDivinity = 0; c.spellSlots[1] = 0;
  const rest = r.shortRest(c, { hitDice: 1, rng: low });
  assert.equal(rest.character.hp, 3); assert.equal(rest.character.hitDice.available, 2);
  assert.equal(rest.character.resources.channelDivinity, 1); assert.equal(rest.character.spellSlots[1], 0);
  assert.equal(r.shortRest(c, { hitDice: 4 }).ok, false);
  assert.equal(r.shortRest(c, { hitDice: 1, interrupted: true }).ok, false);
});

test('long rests regain all Hit Dice and slots, grant Human inspiration and enforce timing', () => {
  const c = actor('cleric', 3); c.hp = 1; c.hitDice.available = 0; c.spellSlots[1] = 0;
  const rest = r.longRest(c, { nowHours: 0 });
  assert.equal(rest.character.hp, rest.character.maxHp); assert.equal(rest.character.hitDice.available, 3);
  assert.equal(rest.character.spellSlots[1], 4); assert.equal(rest.character.heroicInspiration, true);
  assert.equal(r.longRest(rest.character, { nowHours: 8 }).ok, false);
  assert.equal(r.longRest(rest.character, { nowHours: 24 }).ok, true);
  assert.equal(r.longRest(c, { elapsedHours: 7 }).ok, false);
  assert.equal(r.longRest(c, { interruptions: 1, elapsedHours: 8 }).ok, false);
});

test('all reducers preserve supplied state and use caller RNG', () => {
  const c = actor('fighter'), target = foe(), before = JSON.stringify({ c, target });
  r.attack(c, target, { rng: low }); r.applyDamage(c, { amount: 1, rng: low });
  assert.equal(JSON.stringify({ c, target }), before);
  assert.deepEqual(r.rollDice('2d6+3', { rng: low }), { ok: true, rolls: [1, 1], total: 5 });
});

test('conditional Inspiration rerolls one failed die and retains Advantage/Disadvantage', () => {
  const c = actor('fighter', 2); c.heroicInspiration = true;
  const rolled = r.checkAbility(c, { skill: 'perception', dc: 15, advantage: true, useInspiration: true, rng: sequence(0.1, 0.2, 0.9) });
  assert.deepEqual(rolled.roll.rolls, [19, 5]); assert.equal(rolled.passed, true); assert.equal(rolled.character.heroicInspiration, false);
  const passed = r.checkAbility(c, { skill: 'perception', dc: 10, useInspiration: true, rng: high });
  assert.equal(passed.character.heroicInspiration, true);
  const disadvantaged = r.checkAbility(c, { skill: 'perception', dc: 15, disadvantage: true, useInspiration: true, rng: sequence(0.1, 0.2, 0.9) });
  assert.equal(disadvantaged.roll.natural, 5); assert.equal(disadvantaged.passed, false);
});

test('tool proficiency combines with a skill without adding proficiency twice', () => {
  const c = actor('rogue', 3);
  const check = r.checkAbility(c, { skill: 'sleight-of-hand', tool: 'thieves-tools', dc: 12, rng: sequence(0.1, 0.5) });
  assert.equal(check.roll.advantage, true); assert.equal(check.roll.total, 18); // 11 + DEX3 + Expertise4
});

test('Hide preserves spent Inspiration and Tactical Mind resources in returned state', () => {
  const c = actor('fighter', 2); c.heroicInspiration = true;
  const result = r.takeAction(c, { actionId: 'hide', hiddenAllowed: true, useInspiration: true, rng: sequence(0, 0.99) });
  assert.equal(result.character.hidden, true); assert.equal(result.character.heroicInspiration, false); assert.equal(result.character.turn.actions, 0);
});

test('monster-compatible attack resolution consumes conditions and includes blinded targets', () => {
  const monster = foe({ id: 'attacker', effects: [{ id: 'sap' }], turn: { actions: 1 } });
  const c = actor('fighter'); c.conditions = ['blinded'];
  const result = r.resolveAttackRoll(monster, c, { bonus: 3, distanceFeet: 5, rng: high });
  assert.equal(result.roll.advantage, false); assert.equal(result.roll.disadvantage, false);
  assert.equal(result.character.effects.length, 0);
});


test('advancement revives a living downed character consistently with other HP gains', () => {
  const c = actor('fighter'); Object.assign(c, { hp: 0, stable: true, conditions: ['unconscious', 'prone'], deathSaves: { successes: 2, failures: 1 } });
  const result = r.advanceCharacter(c, { targetLevel: 2 });
  assert.equal(result.character.hp, 8); assert.equal(result.character.stable, false);
  assert.deepEqual(result.character.conditions, ['prone']); assert.deepEqual(result.character.deathSaves, { successes: 0, failures: 0 });
  assert.equal(r.longRest(result.character).character.conditions.includes('unconscious'), false);
});
