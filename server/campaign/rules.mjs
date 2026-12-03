// Supported SRD 5.2.1 subset. Pure functions: callers commit returned state and
// supply their persisted RNG. Never pass untrusted client outcomes as options.
export const RULESET = 'srd-5.2.1';
export const ABILITIES = Object.freeze(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);
export const BACKGROUNDS = Object.freeze({
  soldier: { abilities: ['STR', 'DEX', 'CON'], feat: 'savage-attacker' },
  criminal: { abilities: ['DEX', 'CON', 'INT'], feat: 'alert' },
  acolyte: { abilities: ['INT', 'WIS', 'CHA'], feat: 'magic-initiate-cleric' },
});
const SKILL_ABILITIES = { athletics: 'STR', acrobatics: 'DEX', stealth: 'DEX', 'sleight-of-hand': 'DEX',
  arcana: 'INT', history: 'INT', investigation: 'INT', nature: 'INT', religion: 'INT',
  'animal-handling': 'WIS', insight: 'WIS', medicine: 'WIS', perception: 'WIS', survival: 'WIS',
  deception: 'CHA', intimidation: 'CHA', performance: 'CHA', persuasion: 'CHA' };
export const WEAPONS = Object.freeze(Object.fromEntries([
  { id: 'greatsword', dice: '2d6', type: 'slashing', heavy: true, twoHanded: true, mastery: 'graze' },
  { id: 'flail', dice: '1d8', type: 'bludgeoning', mastery: 'sap' },
  { id: 'javelin', dice: '1d6', type: 'piercing', thrown: true, range: [30, 120], mastery: 'slow' },
  { id: 'shortsword', dice: '1d6', type: 'piercing', finesse: true, light: true, mastery: 'vex' },
  { id: 'dagger', dice: '1d4', type: 'piercing', finesse: true, light: true, thrown: true, range: [20, 60], mastery: 'nick' },
  { id: 'shortbow', dice: '1d6', type: 'piercing', ranged: true, range: [80, 320], ammo: 'arrows', twoHanded: true, mastery: 'vex' },
  { id: 'longbow', dice: '1d8', type: 'piercing', ranged: true, range: [150, 600], ammo: 'arrows', heavy: true, twoHanded: true, mastery: 'slow' },
  { id: 'mace', dice: '1d6', type: 'bludgeoning', mastery: 'sap' },
].map(w => [w.id, { nameKey: 'weapon.' + w.id, reach: 5, ...w }])));
export const SPELLS = Object.freeze(Object.fromEntries([
  { id: 'sacred-flame', level: 0, range: 60, action: 'action', components: 'VS', save: 'DEX', sight: true },
  { id: 'spare-the-dying', level: 0, range: 15, action: 'action', components: 'VS' },
  { id: 'thaumaturgy', level: 0, range: 30, action: 'action', components: 'V' },
  { id: 'guidance', level: 0, range: 5, action: 'action', components: 'VS', concentration: 10 },
  { id: 'light', level: 0, range: 5, action: 'action', components: 'VM' },
  { id: 'bless', level: 1, range: 30, action: 'action', components: 'VSM', concentration: 10, targets: 3 },
  { id: 'bane', level: 1, range: 30, action: 'action', components: 'VSM', concentration: 10, targets: 3, save: 'CHA', sight: true },
  { id: 'cure-wounds', level: 1, range: 5, action: 'action', components: 'VS' },
  { id: 'healing-word', level: 1, range: 60, action: 'bonus', components: 'V', sight: true },
  { id: 'guiding-bolt', level: 1, range: 120, action: 'action', components: 'VS' },
  { id: 'inflict-wounds', level: 1, range: 5, action: 'action', components: 'VS', save: 'CON' },
  { id: 'shield-of-faith', level: 1, range: 60, action: 'bonus', components: 'VSM', concentration: 100 },
  { id: 'aid', level: 2, range: 30, action: 'action', components: 'VSM', targets: 3 },
  { id: 'lesser-restoration', level: 2, range: 5, action: 'bonus', components: 'VS' },
  { id: 'blindness-deafness', level: 2, range: 120, action: 'action', components: 'V', save: 'CON', sight: true },
].map(s => [s.id, { nameKey: 'spell.' + s.id, targets: 1, ...s }])));
export const PRESETS = Object.freeze({
  fighter: { id: 'fighter', nameKey: 'class.fighter', backgroundId: 'soldier', subclassId: 'champion', hitDie: 10,
    baseStats: { STR: 15, DEX: 14, CON: 13, INT: 8, WIS: 10, CHA: 12 }, origin: { STR: 2, CON: 1 },
    savingThrows: ['STR', 'CON'], skills: ['athletics', 'intimidation', 'insight', 'perception', 'survival', 'acrobatics', 'animal-handling', 'investigation'],
    weapons: ['greatsword', 'flail', 'javelin'], masteries: ['greatsword', 'flail', 'javelin'], armor: 'chain-mail', shield: false },
  rogue: { id: 'rogue', nameKey: 'class.rogue', backgroundId: 'criminal', subclassId: 'thief', hitDie: 8,
    baseStats: { STR: 12, DEX: 15, CON: 13, INT: 14, WIS: 10, CHA: 8 }, origin: { DEX: 2, CON: 1 },
    savingThrows: ['DEX', 'INT'], skills: ['sleight-of-hand', 'stealth', 'acrobatics', 'deception', 'insight', 'investigation', 'perception', 'athletics', 'persuasion', 'intimidation'],
    weapons: ['shortsword', 'dagger', 'shortbow'], masteries: ['dagger', 'shortbow'], armor: 'leather', shield: false },
  cleric: { id: 'cleric', nameKey: 'class.cleric', backgroundId: 'acolyte', subclassId: 'life-domain', hitDie: 8,
    baseStats: { STR: 14, DEX: 8, CON: 13, INT: 10, WIS: 15, CHA: 12 }, origin: { WIS: 2, CHA: 1 },
    savingThrows: ['WIS', 'CHA'], skills: ['insight', 'religion', 'medicine', 'persuasion', 'perception', 'athletics', 'arcana', 'history'],
    weapons: ['mace'], masteries: [], armor: 'chain-shirt', shield: true },
});
const copy = value => structuredClone(value);
const event = (key, args = {}) => ({ key: 'rules.' + key, args });
const fail = code => ({ ok: false, error: 'rules.' + code, events: [event('error', { code })] });
const success = (character, events = [], extra = {}) => ({ ok: true, character, events, ...extra });
const has = (c, condition) => (c.conditions || []).includes(condition);
const incapacitated = c => c.dead || c.hp <= 0 || ['incapacitated', 'unconscious', 'paralyzed', 'stunned', 'petrified'].some(x => has(c, x));
const effect = (c, id) => (c.effects || []).find(e => e.id === id);
const strip = (c, id) => { c.effects = (c.effects || []).filter(e => e.id !== id); };
const putEffect = (c, e) => { c.effects ||= []; c.effects = c.effects.filter(x => !(x.id === e.id && x.sourceId === e.sourceId)); c.effects.push(e); };
export const abilityModifier = score => Math.floor((score - 10) / 2);
export const proficiencyBonus = level => level >= 1 && level <= 3 ? 2 : null;
const mod = (c, ability) => abilityModifier(c.stats?.[ability] ?? 10);
const pb = c => c.proficiencyBonus ?? 2;
function die(sides, rng = Math.random) { const x = rng(); if (!Number.isFinite(x) || x < 0 || x >= 1) throw new RangeError('RNG must return [0,1)'); return 1 + Math.floor(x * sides); }
export function rollDice(expression, { rng = Math.random } = {}) {
  const m = /^(\d{1,2})d(\d{1,3})([+-]\d{1,3})?$/.exec(String(expression));
  if (!m || +m[1] < 1 || +m[1] > 32 || +m[2] < 2 || +m[2] > 100) return { ok: false, error: 'rules.invalid-dice' };
  const rolls = Array.from({ length: +m[1] }, () => die(+m[2], rng));
  return { ok: true, rolls, total: rolls.reduce((a, b) => a + b, Number(m[3] || 0)) };
}
export function rollD20({ rng = Math.random, advantage = false, disadvantage = false, bonus = 0 } = {}) {
  const rolls = [die(20, rng)];
  if (!!advantage !== !!disadvantage) rolls.push(die(20, rng));
  const natural = advantage && !disadvantage ? Math.max(...rolls) : disadvantage && !advantage ? Math.min(...rolls) : rolls[0];
  return { rolls, natural, total: natural + bonus, advantage: !!advantage && !disadvantage, disadvantage: !!disadvantage && !advantage };
}
export function validatePointBuy(stats) {
  const costs = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  if (!stats || Object.keys(stats).length !== 6 || !ABILITIES.every(a => Number.isInteger(stats[a]) && costs[stats[a]] !== undefined)) return fail('invalid-point-buy');
  const cost = ABILITIES.reduce((n, a) => n + costs[stats[a]], 0);
  return cost <= 27 ? { ok: true, cost, remaining: 27 - cost } : fail('point-buy-budget');
}
export function applyOrigin(base, backgroundId, bonuses) {
  const b = Object.hasOwn(BACKGROUNDS, backgroundId) ? BACKGROUNDS[backgroundId] : null;
  if (!b || !bonuses || !validatePointBuy(base).ok) return fail('invalid-origin');
  const entries = Object.entries(bonuses), values = entries.map(([, n]) => n).sort();
  if (!entries.every(([k, n]) => b.abilities.includes(k) && Number.isInteger(n)) ||
      !['1,2', '1,1,1'].includes(values.join(','))) return fail('invalid-origin');
  const stats = { ...base };
  for (const [key, n] of entries) stats[key] += n;
  return ABILITIES.every(a => stats[a] <= 20) ? { ok: true, stats } : fail('invalid-origin');
}
const slotsAt = (c, level) => c === 'cleric' ? { 1: [0, 2, 3, 4][level], 2: level >= 3 ? 2 : 0 } : { 1: 0, 2: 0 };
function preparedAt(level) {
  if (level === 1) return ['bless', 'cure-wounds', 'guiding-bolt', 'shield-of-faith'];
  if (level === 2) return [...preparedAt(1), 'inflict-wounds'];
  return ['guiding-bolt', 'shield-of-faith', 'healing-word', 'inflict-wounds', 'bane', 'blindness-deafness'];
}
function featuresAt(cls, level) {
  const common = ['human-resourceful', 'human-skillful', 'skilled'];
  if (cls === 'fighter') return [...common, 'savage-attacker', 'defense', 'second-wind', 'weapon-mastery', ...(level >= 2 ? ['action-surge', 'tactical-mind'] : []), ...(level >= 3 ? ['improved-critical', 'remarkable-athlete'] : [])];
  if (cls === 'rogue') return [...common, 'alert', 'expertise', 'sneak-attack', 'thieves-cant', 'weapon-mastery', ...(level >= 2 ? ['cunning-action'] : []), ...(level >= 3 ? ['steady-aim', 'fast-hands', 'second-story-work'] : [])];
  return [...common, 'magic-initiate-cleric', 'spellcasting', 'protector', ...(level >= 2 ? ['divine-spark', 'turn-undead'] : []), ...(level >= 3 ? ['disciple-of-life', 'preserve-life', 'life-domain-spells'] : [])];
}
export function createCharacter({ id, name, classId, level = 1, position = { x: 0, y: 0 } } = {}) {
  const p = Object.hasOwn(PRESETS, classId) ? PRESETS[classId] : null;
  if (!p || !Number.isInteger(level) || level < 1 || level > 3 || typeof id !== 'string' || !id.length || id.length > 80) return fail('invalid-character');
  const stats = applyOrigin(p.baseStats, p.backgroundId, p.origin).stats;
  const maxHp = p.hitDie + abilityModifier(stats.CON) + (level - 1) * Math.max(1, p.hitDie / 2 + 1 + abilityModifier(stats.CON));
  const ac = classId === 'fighter' ? 17 : classId === 'rogue' ? 11 + abilityModifier(stats.DEX) : 13 + Math.min(2, abilityModifier(stats.DEX)) + 2;
  const resources = { secondWind: classId === 'fighter' ? 2 : 0, actionSurge: classId === 'fighter' && level >= 2 ? 1 : 0,
    channelDivinity: classId === 'cleric' && level >= 2 ? 2 : 0, magicInitiate: classId === 'cleric' ? 1 : 0 };
  const domainSpells = classId === 'cleric' && level >= 3 ? ['aid', 'bless', 'cure-wounds', 'lesser-restoration'] : [];
  const preparedSpells = classId === 'cleric' ? preparedAt(level) : [];
  const knownSpells = classId === 'cleric' ? [...new Set(['sacred-flame', 'spare-the-dying', 'thaumaturgy', 'guidance', 'light', 'healing-word', ...preparedSpells, ...domainSpells])] : [];
  const character = { ruleset: RULESET, id, name: String(name || classId).slice(0, 40), classId, level,
    subclassId: level >= 3 ? p.subclassId : null, speciesId: 'human', backgroundId: p.backgroundId, creatureType: 'humanoid', size: 'medium',
    languages: ['common', 'dwarvish', 'elvish', ...(classId === 'rogue' ? ['thieves-cant', 'goblin'] : [])],
    toolProficiencies: classId === 'rogue' ? ['thieves-tools'] : classId === 'cleric' ? ['calligraphers-supplies'] : ['dice-set'],
    baseStats: copy(p.baseStats), originBonuses: copy(p.origin), stats, hp: maxHp, maxHp, baseMaxHp: maxHp, tempHp: 0, ac, speed: 30,
    position: copy(position), dead: false, stable: false, deathSaves: { successes: 0, failures: 0 }, conditions: [], effects: [],
    proficiencyBonus: 2, savingThrows: [...p.savingThrows], skills: [...p.skills], expertise: classId === 'rogue' ? ['stealth', 'sleight-of-hand'] : [],
    features: featuresAt(classId, level), weapons: [...p.weapons], weaponId: p.weapons[0], masteries: [...p.masteries],
    armor: p.armor, shield: p.shield, ammo: { arrows: classId === 'rogue' ? 20 : 0 }, thrownWeapons: { javelin: classId === 'fighter' ? 8 : 0, dagger: classId === 'rogue' ? 2 : 0 },
    equipment: { holySymbol: classId === 'cleric', holySymbolValueGp: classId === 'cleric' ? 5 : 0, thievesTools: classId === 'rogue', potion: 0 },
    hitDice: { size: p.hitDie, available: level, max: level }, spellSlots: slotsAt(classId, level), maxSpellSlots: slotsAt(classId, level),
    resources, maxResources: { ...resources }, knownSpells, preparedSpells, domainSpells, concentration: null,
    heroicInspiration: false, exhaustion: 0, lastLongRestEndHours: null,
    turn: { id: null, count: 0, actions: 1, bonusActions: 1, reaction: true, movementFeet: 30, movedFeet: 0, extraNonMagicActions: 0 },
    lastSpellSlotTurnId: null, lastSneakAttackTurnId: null, lastSavageAttackerTurnId: null };
  return success(character, [event('character-created', { id, classId, level })]);
}
export function getAdvancementPreview(c, targetLevel) {
  if (c.ruleset !== RULESET || targetLevel !== c.level + 1 || targetLevel > 3) return fail('invalid-advancement');
  const fresh = createCharacter({ id: c.id, name: c.name, classId: c.classId, level: targetLevel });
  return { ok: true, targetLevel, hpIncrease: fresh.character.baseMaxHp - c.baseMaxHp,
    newFeatures: fresh.character.features.filter(f => !c.features.includes(f)), subclassId: fresh.character.subclassId,
    maxSpellSlots: fresh.character.maxSpellSlots, knownSpells: fresh.character.knownSpells };
}
export function advanceCharacter(character, { targetLevel } = {}) {
  const preview = getAdvancementPreview(character, targetLevel);
  if (!preview.ok || character.dead) return preview.ok ? fail('dead-character') : preview;
  const c = copy(character), fresh = createCharacter({ id: c.id, name: c.name, classId: c.classId, level: targetLevel }).character;
  c.level = targetLevel; c.subclassId = fresh.subclassId; c.maxHp += preview.hpIncrease; c.baseMaxHp += preview.hpIncrease; heal(c, preview.hpIncrease);
  c.features = fresh.features; c.knownSpells = fresh.knownSpells; c.preparedSpells = fresh.preparedSpells; c.domainSpells = fresh.domainSpells;
  for (const level of [1, 2]) c.spellSlots[level] += fresh.maxSpellSlots[level] - c.maxSpellSlots[level];
  c.maxSpellSlots = fresh.maxSpellSlots;
  for (const key of Object.keys(c.resources)) c.resources[key] += fresh.maxResources[key] - c.maxResources[key];
  c.maxResources = fresh.maxResources; c.hitDice.available++; c.hitDice.max++;
  return success(c, [event('level-up', { id: c.id, level: targetLevel, newFeatures: preview.newFeatures })]);
}
export function checkAbility(character, { ability, skill, tool, dc = 10, rng = Math.random, advantage = false, disadvantage = false, tacticalMind = false, inspiration = false, useInspiration = inspiration } = {}) {
  ability ||= SKILL_ABILITIES[skill];
  if (!ABILITIES.includes(ability) || (skill && SKILL_ABILITIES[skill] !== ability) || !Number.isFinite(dc)) return fail('invalid-check');
  const c = copy(character);
  if (skill === 'athletics' && c.features?.includes('remarkable-athlete')) advantage = true;
  if (skill === 'intimidation' && effect(c, 'booming-voice')) advantage = true;
  if (has(c, 'poisoned') || has(c, 'frightened')) disadvantage = true;
  const skillProficient = (c.skills || []).includes(skill), toolProficient = (c.toolProficiencies || []).includes(tool);
  if (skillProficient && toolProficient) advantage = true;
  let bonus = mod(c, ability) + (skillProficient ? pb(c) * ((c.expertise || []).includes(skill) ? 2 : 1) : toolProficient ? pb(c) : 0) - 2 * (c.exhaustion || 0);
  const guidance = effect(c, 'guidance');
  if (guidance && guidance.skill === skill) bonus += die(4, rng);
  let roll = rollD20({ rng, advantage, disadvantage, bonus });
  if (roll.total < dc && useInspiration && c.heroicInspiration) roll = rerollInspired(c, roll, rng);
  if (roll.total < dc && tacticalMind && c.features?.includes('tactical-mind') && c.resources.secondWind > 0) {
    roll.tacticalMind = die(10, rng); roll.total += roll.tacticalMind;
    if (roll.total >= dc) c.resources.secondWind--;
  }
  return success(c, [event('ability-check', { id: c.id, ability, skill, dc, ...roll })], { roll, passed: roll.total >= dc });
}
export const abilityCheck = checkAbility;
// Conditional authorization rerolls one failed d20, retaining the other die
// under Advantage/Disadvantage. The replacement is mandatory, even if worse.
function rerollInspired(c, roll, rng) {
  c.heroicInspiration = false;
  const rolls = [...roll.rolls], index = rolls.indexOf(Math.min(...rolls)), previous = rolls[index];
  rolls[index] = die(20, rng);
  const natural = roll.advantage ? Math.max(...rolls) : roll.disadvantage ? Math.min(...rolls) : rolls[0];
  return { ...roll, rolls, natural, total: natural + roll.total - roll.natural, inspiration: true, replaced: previous };
}
function maybeInspireAttack(c, roll, t, opts, rng) {
  const ac = (t.ac ?? 10) + (effect(t, 'shield-of-faith') ? 2 : 0) + (opts.cover === 'half' ? 2 : opts.cover === 'three-quarters' ? 5 : 0);
  const hit = roll.natural !== 1 && (roll.natural >= (opts.weapon && c.features?.includes('improved-critical') ? 19 : 20) || roll.total >= ac);
  return !hit && opts.useInspiration && c.heroicInspiration ? rerollInspired(c, roll, rng) : roll;
}
export function savingThrow(character, { ability, dc, rng = Math.random, advantage = false, disadvantage = false, cover = 'none' } = {}) {
  if (!ABILITIES.includes(ability) || !Number.isFinite(dc)) return fail('invalid-save');
  if ((ability === 'STR' || ability === 'DEX') && ['unconscious', 'paralyzed', 'stunned', 'petrified'].some(x => has(character, x))) return { ok: true, passed: false, roll: null, events: [event('save-failed', { id: character.id, ability, dc })] };
  if (ability === 'DEX' && has(character, 'restrained')) disadvantage = true;
  if (ability === 'DEX' && effect(character, 'dodge') && !incapacitated(character) && effectiveSpeed(character) > 0) advantage = true;
  let bonus = mod(character, ability) + ((character.savingThrows || []).includes(ability) ? pb(character) : 0) - 2 * (character.exhaustion || 0);
  if (ability === 'DEX') bonus += cover === 'half' ? 2 : cover === 'three-quarters' ? 5 : 0;
  if (effect(character, 'bless')) bonus += die(4, rng);
  if (effect(character, 'bane')) bonus -= die(4, rng);
  const roll = rollD20({ rng, advantage, disadvantage, bonus });
  return { ok: true, passed: roll.total >= dc, roll, events: [event('saving-throw', { id: character.id, ability, dc, ...roll })] };
}
export function rollInitiative(combatants, { rng = Math.random, surprisedIds = [], tieOrder = [] } = {}) {
  if (!Array.isArray(combatants) || new Set(combatants.map(c => c.id)).size !== combatants.length) return fail('invalid-initiative');
  const surprised = new Set(surprisedIds);
  const rolls = combatants.filter(c => !c.dead).map(c => ({ id: c.id, ...rollD20({ rng,
    advantage: c.features?.includes('remarkable-athlete') || has(c, 'invisible') || c.hidden, disadvantage: surprised.has(c.id) || c.surprised || incapacitated(c),
    bonus: mod(c, 'DEX') + (c.features?.includes('alert') ? pb(c) : 0) - 2 * (c.exhaustion || 0) }) }));
  // Ties use the engine/party's supplied agreement; insertion order is the
  // disclosed GM default, never a hidden extra ability modifier.
  rolls.sort((a, b) => b.total - a.total || ((tieOrder.includes(a.id) ? tieOrder.indexOf(a.id) : combatants.findIndex(c => c.id === a.id)) -
    (tieOrder.includes(b.id) ? tieOrder.indexOf(b.id) : combatants.findIndex(c => c.id === b.id))));
  return { ok: true, order: rolls.map(r => r.id), rolls, events: [event('initiative', { rolls })] };
}
export function swapInitiative(order, character, ally, { willing = false } = {}) {
  if (!character.features?.includes('alert') || !willing || incapacitated(character) || incapacitated(ally) || character.id === ally.id) return fail('initiative-swap');
  const result = [...order], a = result.indexOf(character.id), b = result.indexOf(ally.id);
  if (a < 0 || b < 0) return fail('initiative-swap');
  [result[a], result[b]] = [result[b], result[a]];
  return { ok: true, order: result, events: [event('initiative-swap', { id: character.id, allyId: ally.id })] };
}
export function effectiveSpeed(c) {
  if (c.dead || c.hp <= 0 || ['unconscious', 'grappled', 'restrained', 'paralyzed', 'petrified'].some(x => has(c, x)) || c.turn?.steadyAim) return 0;
  return Math.max(0, (c.speed ?? 30) - (effect(c, 'slow') ? 10 : 0) - 5 * (c.exhaustion || 0));
}
export function startTurn(character, { turnId = String((character.turn?.count || 0) + 1) + ':' + character.id, advanceConcentration = true } = {}) {
  const c = copy(character); strip(c, 'dodge'); strip(c, 'disengage');
  c.turn = { id: turnId, count: (c.turn?.count || 0) + 1, actions: 1, bonusActions: 1, reaction: true,
    movementFeet: 0, movedFeet: 0, extraNonMagicActions: 0, lightWeaponId: null, lightExtraUsed: false, steadyAim: false };
  c.turn.movementFeet = effectiveSpeed(c);
  if (c.concentration && advanceConcentration) { c.concentration.remainingRounds--; if (c.concentration.remainingRounds <= 0 || incapacitated(c)) c.concentration = null; }
  return success(c, [event('turn-start', { id: c.id, turnId })]);
}
export function endTurn(character) { const c = copy(character); c.turn.actions = 0; c.turn.bonusActions = 0; c.turn.movementFeet = 0; c.turn.extraNonMagicActions = 0; c.turn.steadyAim = false; return success(c, [event('turn-end', { id: c.id })]); }
function consume(c, action, { magic = false } = {}) {
  if (incapacitated(c)) return 'incapacitated';
  c.turn ||= { actions: 1, bonusActions: 1, reaction: true, movementFeet: 30, movedFeet: 0 };
  if (action === 'reaction') { if (!c.turn.reaction) return 'reaction-used'; c.turn.reaction = false; return null; }
  if (action === 'bonus') { if (!(c.turn.bonusActions > 0)) return 'bonus-used'; c.turn.bonusActions--; return null; }
  if (!magic && c.turn.extraNonMagicActions > 0) { c.turn.extraNonMagicActions--; return null; }
  if (!(c.turn.actions > 0)) return 'action-used';
  c.turn.actions--; return null;
}
export function takeAction(character, { actionId, bonus = false, rng = Math.random, hiddenAllowed = false, dc = 15, target, useInspiration = false, tacticalMind = false } = {}) {
  const c = copy(character);
  if (!['dash', 'disengage', 'dodge', 'hide', 'help', 'search', 'check', 'utilize'].includes(actionId)) return fail('unsupported-action');
  if (bonus && !(c.classId === 'rogue' && c.level >= 2 && ['dash', 'disengage', 'hide'].includes(actionId))) return fail('unsupported-bonus-action');
  if (actionId === 'hide' && !hiddenAllowed) return fail('cannot-hide');
  const err = consume(c, bonus ? 'bonus' : 'action'); if (err) return fail(err);
  if (actionId === 'help') {
    if (!target || target.dead || distance(c, target) > 5) return fail('help-range');
    const t = copy(target); putEffect(t, { id: 'help', sourceId: c.id, expires: sourceExpiry(c) });
    return success(c, [event('help', { id: c.id, targetId: t.id })], { target: t });
  }
  if (actionId === 'search') return checkAbility(c, { skill: 'perception', dc, rng, useInspiration, tacticalMind });
  if (actionId === 'dash') c.turn.movementFeet += effectiveSpeed(c);
  if (actionId === 'disengage' || actionId === 'dodge') putEffect(c, { id: actionId, sourceId: c.id });
  if (actionId === 'hide') { const check = checkAbility(c, { skill: 'stealth', dc: Math.max(15, dc), rng, useInspiration, tacticalMind }); if (check.passed) { check.character.hidden = true; check.character.hideDc = check.roll.total; } return success(check.character, check.events, { passed: check.passed, roll: check.roll }); }
  return success(c, [event(actionId, { id: c.id })]);
}
export function moveCharacter(character, { distanceFeet = 0, difficult = false, climbing = false, standing = false, freeMove = false } = {}) {
  const c = copy(character);
  if (!Number.isFinite(distanceFeet) || distanceFeet < 0 || effectiveSpeed(c) === 0 || (standing && !has(c, 'prone'))) return fail('invalid-movement');
  const cost = standing ? Math.floor(effectiveSpeed(c) / 2) : distanceFeet * (1 + (difficult ? 1 : 0) + (has(c, 'prone') ? 1 : 0) + (climbing && !c.features?.includes('second-story-work') ? 1 : 0));
  if (cost > (freeMove ? c.turn.freeMoveFeet || 0 : c.turn.movementFeet)) return fail('movement-exhausted');
  if (freeMove) c.turn.freeMoveFeet -= cost; else c.turn.movementFeet -= cost; c.turn.movedFeet += distanceFeet;
  if (standing) c.conditions = c.conditions.filter(x => x !== 'prone');
  return success(c, [event('move', { id: c.id, distanceFeet, cost })]);
}
export function dropConcentration(character) { const c = copy(character); const previous = c.concentration; c.concentration = null; return success(c, previous ? [event('concentration-ended', { id: c.id, spellId: previous.spellId })] : []); }
function heal(c, amount) { if (c.dead) return 0; const before = c.hp; c.hp = Math.min(c.maxHp, c.hp + Math.max(0, amount)); if (c.hp > 0) { c.stable = false; c.deathSaves = { successes: 0, failures: 0 }; c.conditions = (c.conditions || []).filter(x => x !== 'unconscious'); } return c.hp - before; }
export function applyDamage(character, { amount, type = 'bludgeoning', critical = false, rng = Math.random } = {}) {
  if (!Number.isFinite(amount) || amount < 0) return fail('invalid-damage');
  const c = copy(character), events = [];
  if (c.dead) return success(c);
  let damage = Math.floor(amount);
  if (c.immunities?.includes(type)) damage = 0;
  else { if (c.resistances?.includes(type) || c.resistances?.includes('all')) damage = Math.floor(damage / 2); if (c.vulnerabilities?.includes(type)) damage *= 2; }
  const absorbed = Math.min(c.tempHp || 0, damage); c.tempHp = (c.tempHp || 0) - absorbed;
  const hpDamage = damage - absorbed, before = c.hp;
  c.hp = Math.max(0, before - hpDamage);
  if (damage > 0) {
    const turned = effect(c, 'turned'); if (turned) { strip(c, 'turned'); c.conditions = (c.conditions || []).filter(x => !['frightened', 'incapacitated'].includes(x)); }
    if (before === 0) { c.stable = false; c.deathSaves ||= { successes: 0, failures: 0 }; c.deathSaves.failures += critical ? 2 : 1; if (c.deathSaves.failures >= 3 || hpDamage >= c.maxHp) c.dead = true; }
    else if (c.hp === 0) { c.dead = !!c.monster || c.kind === 'monster' || hpDamage - before >= c.maxHp; c.deathSaves = { successes: 0, failures: 0 }; }
    if (c.hp === 0 && !c.dead) { c.conditions ||= []; if (!c.conditions.includes('unconscious')) c.conditions.push('unconscious'); if (!c.conditions.includes('prone')) c.conditions.push('prone'); c.droppedWeapon = { id: c.weaponId, position: copy(c.position) }; }
    if (c.concentration) {
      if (incapacitated(c)) { events.push(event('concentration-ended', { id: c.id, spellId: c.concentration.spellId })); c.concentration = null; }
      else { const dc = Math.min(30, Math.max(10, Math.floor(damage / 2))); const save = savingThrow(c, { ability: 'CON', dc, rng }); events.push(...save.events); if (!save.passed) { events.push(event('concentration-ended', { id: c.id, spellId: c.concentration.spellId })); c.concentration = null; } }
    }
  }
  events.unshift(event('damage', { id: c.id, amount: damage, absorbed, type, hp: c.hp, dead: c.dead }));
  return success(c, events, { damage });
}
export function deathSave(character, { rng = Math.random } = {}) {
  const c = copy(character); if (c.dead || c.hp > 0 || c.stable) return fail('death-save-unavailable');
  let bonus = -2 * (c.exhaustion || 0); if (effect(c, 'bless')) bonus += die(4, rng); if (effect(c, 'bane')) bonus -= die(4, rng);
  const roll = rollD20({ rng, bonus }); c.deathSaves ||= { successes: 0, failures: 0 };
  if (roll.natural === 20) heal(c, 1);
  else { if (roll.natural === 1) c.deathSaves.failures += 2; else if (roll.total >= 10) c.deathSaves.successes++; else c.deathSaves.failures++;
    if (c.deathSaves.failures >= 3) c.dead = true;
    else if (c.deathSaves.successes >= 3) { c.stable = true; c.deathSaves = { successes: 0, failures: 0 }; } }
  return success(c, [event('death-save', { id: c.id, ...roll, dead: c.dead, stable: c.stable, hp: c.hp })], { roll });
}
function distance(a, b, explicit) { if (Number.isFinite(explicit)) return explicit; if (a.id === b.id) return 0; if (a.position && b.position) return 5 * Math.max(Math.abs(a.position.x - b.position.x), Math.abs(a.position.y - b.position.y)); return 5; }
function sourceExpiry(c, phase = 'start') { return { sourceTurn: (c.turn?.count || 0) + 1, phase }; }
function attackRoll(c, t, opts, bonus) {
  let advantage = !!opts.advantage || (t.effects || []).some(e => e.id === 'help' && e.sourceId !== c.id) || !!c.hidden || (has(c, 'invisible') && !opts.targetSeesInvisible) || !!c.turn?.steadyAimAdvantage || !!effect(t, 'guiding-bolt') ||
    (t.effects || []).some(e => e.id === 'vex' && e.sourceId === c.id) || has(t, 'blinded') || has(t, 'restrained') || has(t, 'unconscious') || has(t, 'paralyzed') || has(t, 'stunned');
  let disadvantage = !!opts.disadvantage || !!t.hidden || (has(t, 'invisible') && !opts.seesInvisible) || has(c, 'poisoned') || has(c, 'prone') || has(c, 'restrained') || has(c, 'blinded') || !!effect(c, 'sap') || opts.targetVisible === false;
  if (has(c, 'frightened') && opts.fearSourceVisible !== false) disadvantage = true;
  if (effect(t, 'dodge') && !incapacitated(t) && effectiveSpeed(t) > 0 && opts.attackerVisible !== false) disadvantage = true;
  if (has(t, 'prone')) { if (opts.distanceFeet <= 5) advantage = true; else disadvantage = true; }
  if (opts.ranged && opts.nearbyEnemy) disadvantage = true;
  if (opts.attackerVisible === false) advantage = true;
  if (effect(c, 'bless')) bonus += die(4, opts.rng); if (effect(c, 'bane')) bonus -= die(4, opts.rng);
  const roll = rollD20({ rng: opts.rng, advantage, disadvantage, bonus: bonus - 2 * (c.exhaustion || 0) });
  strip(c, 'sap'); strip(t, 'guiding-bolt'); t.effects = (t.effects || []).filter(e => !(e.id === 'help' && e.sourceId !== c.id)); t.effects = (t.effects || []).filter(e => !(e.id === 'vex' && e.sourceId === c.id));
  c.hidden = false; if (c.turn) c.turn.steadyAimAdvantage = false;
  return roll;
}
export function attack(character, target, opts = {}) {
  if (!target || target.dead) return fail('invalid-target');
  const c = copy(character), t = copy(target), weaponId = opts.weaponId || c.weaponId, w = WEAPONS[weaponId];
  if (!w || !(c.weapons || []).includes(weaponId)) return fail('unsupported-weapon');
  c.weaponId = weaponId; c.weaponStowed = false; // Equipping a weapon is permitted as part of an attack.
  if (c.droppedWeapon?.id === weaponId) {
    if (distance(c, { id: 'dropped', position: c.droppedWeapon.position }) > 0 || c.turn.objectInteractionUsed) return fail('weapon-dropped');
    c.droppedWeapon = null; c.turn.objectInteractionUsed = true;
  }
  const distanceFeet = distance(c, t, opts.distanceFeet), ranged = !!w.ranged || !!opts.thrown;
  if (opts.cover === 'total' || opts.lineOfSight === false || distanceFeet < 0 ||
      (ranged ? !w.range || distanceFeet > w.range[1] : distanceFeet > w.reach)) return fail('target-out-of-range');
  if (opts.reaction && (ranged || !opts.opportunityTrigger)) return fail('reaction-trigger-required');
  if (w.ammo && !(c.ammo?.[w.ammo] > 0)) return fail('ammunition-empty');
  if (opts.thrown && (!w.thrown || !(c.thrownWeapons?.[weaponId] > 0))) return fail('weapon-unavailable');
  let ability = w.ranged ? 'DEX' : 'STR'; if (w.finesse && mod(c, 'DEX') > mod(c, 'STR')) ability = 'DEX';
  const extra = !!opts.extraLightAttack;
  if (extra && (!w.light || !c.turn.lightWeaponId || c.turn.lightWeaponId === weaponId || c.turn.lightExtraUsed || opts.reaction)) return fail('light-attack-unavailable');
  const nick = extra && w.mastery === 'nick' && c.masteries?.includes(weaponId);
  if (!nick) { const err = consume(c, opts.reaction ? 'reaction' : extra ? 'bonus' : 'action'); if (err) return fail(err); }
  else if (incapacitated(c)) return fail('incapacitated');
  if (extra) c.turn.lightExtraUsed = true; else if (w.light && !opts.reaction) c.turn.lightWeaponId = weaponId;
  if (w.ammo) c.ammo[w.ammo]--; if (opts.thrown) c.thrownWeapons[weaponId]--;
  const rng = opts.rng || Math.random, turnId = opts.turnId ?? c.turn.id;
  let roll = attackRoll(c, t, { ...opts, rng, ranged, distanceFeet, disadvantage: opts.disadvantage || (ranged && distanceFeet > w.range[0]) || (w.heavy && c.stats[ability] < 13) }, mod(c, ability) + pb(c));
  roll = maybeInspireAttack(c, roll, t, { ...opts, weapon: true }, rng);
  const critical = roll.natural >= (c.features?.includes('improved-critical') ? 19 : 20) || ((has(t, 'unconscious') || has(t, 'paralyzed')) && distanceFeet <= 5 && roll.natural !== 1);
  const ac = (t.ac || 10) + (effect(t, 'shield-of-faith') ? 2 : 0) + (opts.cover === 'half' ? 2 : opts.cover === 'three-quarters' ? 5 : 0);
  const hit = roll.natural !== 1 && (roll.natural === 20 || (c.features?.includes('improved-critical') && roll.natural === 19) || roll.total >= ac);
  let damage = 0, sneak = false; const events = [];
  if (hit) {
    const [count, sides] = w.dice.split('d').map(Number), dice = `${count * (critical ? 2 : 1)}d${sides}`;
    damage = rollDice(dice, { rng }).total;
    if (c.features?.includes('savage-attacker') && c.lastSavageAttackerTurnId !== turnId && opts.savageAttacker !== false) { damage = Math.max(damage, rollDice(dice, { rng }).total); c.lastSavageAttackerTurnId = turnId; }
    damage += extra ? Math.min(0, mod(c, ability)) : mod(c, ability);
    if (c.classId === 'rogue' && (w.finesse || w.ranged) && !roll.disadvantage && (roll.advantage || opts.allyAdjacent) && c.lastSneakAttackTurnId !== turnId && opts.sneakAttack !== false) {
      damage += rollDice(`${(c.level >= 3 ? 2 : 1) * (critical ? 2 : 1)}d6`, { rng }).total; c.lastSneakAttackTurnId = turnId; sneak = true;
    }
  } else if (w.mastery === 'graze' && c.masteries?.includes(weaponId)) damage = Math.max(0, mod(c, ability));
  const applied = applyDamage(t, { amount: Math.max(0, damage), type: w.type, critical: hit && critical, rng });
  let out = applied.character; events.push(...applied.events);
  if (hit && c.masteries?.includes(weaponId)) {
    if (w.mastery === 'sap') putEffect(out, { id: 'sap', sourceId: c.id, expires: sourceExpiry(c) });
    if (w.mastery === 'slow' && applied.damage > 0) { if (!effect(out, 'slow') && out.turn) out.turn.movementFeet = Math.max(0, out.turn.movementFeet - 10); putEffect(out, { id: 'slow', sourceId: c.id, expires: sourceExpiry(c) }); }
    if (w.mastery === 'vex' && applied.damage > 0) putEffect(out, { id: 'vex', sourceId: c.id, expires: sourceExpiry(c, 'end') });
  }
  if (hit && critical && c.features?.includes('remarkable-athlete')) c.turn.freeMoveFeet = Math.floor(effectiveSpeed(c) / 2);
  const attackResult = { weaponId, ...roll, hit, critical: hit && critical, damage: applied.damage, sneakAttack: sneak };
  events.unshift(event('attack', { id: c.id, targetId: t.id, ...attackResult }));
  return success(c, events, { target: out, attack: attackResult });
}
export function spendSpellSlot(character, { slotLevel, turnId, reaction = false } = {}) {
  const c = copy(character);
  if (!Number.isInteger(slotLevel) || slotLevel < 1 || slotLevel > 2 || !turnId || !(c.spellSlots?.[slotLevel] > 0)) return fail('spell-slot-unavailable');
  if (c.lastSpellSlotTurnId === turnId) return fail('one-slot-per-turn');
  if (reaction) { const err = consume(c, 'reaction'); if (err) return fail(err); }
  c.spellSlots[slotLevel]--; c.lastSpellSlotTurnId = turnId;
  return success(c, [event('spell-slot', { id: c.id, slotLevel, turnId })]);
}
export function castSpell(character, opts = {}) {
  const spell = SPELLS[opts.spellId];
  if (!spell || !(character.knownSpells || []).includes(spell.id)) return fail('unsupported-spell');
  let c = copy(character); const rng = opts.rng || Math.random, events = [];
  const level = spell.level ? (opts.slotLevel ?? spell.level) : 0;
  const free = opts.freeCast === true && spell.id === 'healing-word' && c.resources?.magicInitiate > 0;
  if (opts.freeCast && !free) return fail('free-cast-unavailable');
  if (spell.level && (!Number.isInteger(level) || level < spell.level || level > 2 || (free && level !== 1))) return fail('invalid-slot-level');
  if (spell.components.includes('V') && (opts.silenced || has(c, 'silenced'))) return fail('verbal-component');
  if (spell.components.includes('S') && opts.freeHand === false) return fail('somatic-component');
  if (spell.components.includes('M') && (!c.equipment?.holySymbol || opts.materialAvailable === false)) return fail('material-component');
  if (spell.id === 'bless' && !(c.equipment?.holySymbolValueGp >= 5)) return fail('material-component');
  if (['light', 'thaumaturgy'].includes(spell.id) && (opts.target?.id && opts.target.id !== c.id || opts.targets?.some(t => t.id !== c.id))) return fail('self-object-only');
  if (spell.id === 'guidance' && !SKILL_ABILITIES[opts.skill || 'perception']) return fail('invalid-skill');
  if (spell.id === 'thaumaturgy' && opts.mode && opts.mode !== 'booming-voice') return fail('unsupported-manifestation');
  if (spell.id === 'blindness-deafness' && opts.condition && !['blinded', 'deafened'].includes(opts.condition)) return fail('invalid-condition');
  if (spell.id === 'lesser-restoration' && opts.condition && !['blinded', 'deafened', 'paralyzed', 'poisoned'].includes(opts.condition)) return fail('invalid-condition');
  let targets = opts.targets || (opts.target ? [opts.target] : [c]);
  const maxTargets = spell.targets + (['bless', 'bane'].includes(spell.id) ? level - 1 : 0);
  if (!Array.isArray(targets) || targets.length < 1 || targets.length > maxTargets || new Set(targets.map(t => t.id)).size !== targets.length) return fail('invalid-target-count');
  if (targets.some(t => !t || t.dead || distance(c, t, opts.distances?.[t.id] ?? (targets.length === 1 ? opts.distanceFeet : undefined)) > spell.range || opts.cover === 'total' || opts.lineOfSight === false || (spell.sight && opts.visible === false))) return fail('invalid-target');
  if (spell.id === 'spare-the-dying' && targets.some(t => t.hp !== 0)) return fail('target-not-dying');
  const err = consume(c, spell.action, { magic: true }); if (err) return fail(err);
  if (spell.level && !free) { const spent = spendSpellSlot(c, { slotLevel: level, turnId: opts.turnId ?? c.turn?.id }); if (!spent.ok) return spent; c = spent.character; }
  if (free) c.resources.magicInitiate--;
  if (spell.components.includes('V')) c.hidden = false;
  if (spell.concentration) {
    if (c.concentration) events.push(event('concentration-ended', { id: c.id, spellId: c.concentration.spellId }));
    c.concentration = { spellId: spell.id, remainingRounds: spell.concentration, targetIds: targets.map(t => t.id), token: `${c.id}:${c.turn?.id}:${spell.id}` };
  }
  targets = targets.map(t => t.id === c.id ? c : copy(t));
  const dc = 8 + pb(c) + mod(c, 'WIS');
  const linked = extra => ({ id: spell.id, sourceId: c.id, concentrationToken: c.concentration?.token, ...extra });
  const lifeBonus = c.subclassId === 'life-domain' && !free && spell.level > 0 ? 2 + level : 0;
  for (let i = 0; i < targets.length; i++) {
    let t = targets[i];
    switch (spell.id) {
      case 'cure-wounds': case 'healing-word': {
        const amount = rollDice(`${2 * level}d${spell.id === 'cure-wounds' ? 8 : 4}`, { rng }).total + mod(c, 'WIS') + lifeBonus;
        const healed = heal(t, amount); events.push(event('heal', { id: c.id, targetId: t.id, amount: healed })); break;
      }
      case 'sacred-flame': case 'inflict-wounds': {
        const save = savingThrow(t, { ability: spell.save, dc, rng }); events.push(...save.events);
        let amount = rollDice(spell.id === 'sacred-flame' ? '1d8' : `${level + 1}d10`, { rng }).total;
        if (save.passed) amount = spell.id === 'sacred-flame' ? 0 : Math.floor(amount / 2);
        const result = applyDamage(t, { amount, type: spell.id === 'sacred-flame' ? 'radiant' : 'necrotic', rng }); t = result.character; events.push(...result.events); break;
      }
      case 'guiding-bolt': {
        const dist = distance(c, t, opts.distanceFeet); let roll = attackRoll(c, t, { ...opts, rng, ranged: true, distanceFeet: dist }, pb(c) + mod(c, 'WIS'));
        roll = maybeInspireAttack(c, roll, t, opts, rng);
        const ac = t.ac + (effect(t, 'shield-of-faith') ? 2 : 0) + (opts.cover === 'half' ? 2 : opts.cover === 'three-quarters' ? 5 : 0);
        const hit = roll.natural !== 1 && (roll.natural === 20 || roll.total >= ac), critical = hit && (roll.natural === 20 || ((has(t, 'unconscious') || has(t, 'paralyzed')) && dist <= 5));
        if (hit) { const amount = rollDice(`${(level + 3) * (critical ? 2 : 1)}d6`, { rng }).total;
          const result = applyDamage(t, { amount, type: 'radiant', critical, rng }); t = result.character; events.push(...result.events);
          putEffect(t, { id: 'guiding-bolt', sourceId: c.id, expires: sourceExpiry(c, 'end') }); }
        events.push(event('spell-attack', { id: c.id, targetId: t.id, ...roll, hit, critical })); break;
      }
      case 'bless': case 'shield-of-faith': putEffect(t, linked({})); break;
      case 'bane': { const save = savingThrow(t, { ability: 'CHA', dc, rng }); events.push(...save.events); if (!save.passed) putEffect(t, linked({})); break; }
      case 'guidance': putEffect(t, linked({ skill: opts.skill || 'perception' })); break;
      case 'spare-the-dying': t.stable = true; t.deathSaves = { successes: 0, failures: 0 }; break;
      case 'aid': {
        const old = effect(t, 'aid'), gain = 5 * (level - 1);
        // Same-named effects never stack. A stronger casting supersedes the old.
        if (!old || old.amount < gain) { const delta = gain - (old?.amount || 0); t.maxHp += delta; t.hp += delta;
          putEffect(t, { id: 'aid', sourceId: c.id, amount: gain, remainingRounds: 4800 });
          if (t.hp > 0) { t.stable = false; t.deathSaves = { successes: 0, failures: 0 }; t.conditions = (t.conditions || []).filter(x => x !== 'unconscious'); } }
        break;
      }
      case 'lesser-restoration': {
        const condition = opts.condition || ['blinded', 'deafened', 'paralyzed', 'poisoned'].find(x => has(t, x));
        if (condition) { t.conditions = (t.conditions || []).filter(x => x !== condition); t.effects = (t.effects || []).filter(e => e.condition !== condition); }
        break;
      }
      case 'blindness-deafness': {
        const save = savingThrow(t, { ability: 'CON', dc, rng }); events.push(...save.events);
        if (!save.passed) { const condition = opts.condition || 'blinded'; t.conditions ||= []; if (!t.conditions.includes(condition)) t.conditions.push(condition);
          putEffect(t, { id: 'blindness-deafness', sourceId: c.id, condition, dc, remainingRounds: 10 }); }
        break;
      }
      case 'light': strip(c, 'light'); putEffect(c, { id: 'light', sourceId: c.id, objectId: opts.objectId || 'holy-symbol', brightFeet: 20, dimFeet: 20, remainingRounds: 600 }); break;
      case 'thaumaturgy': putEffect(c, { id: 'booming-voice', sourceId: c.id, remainingRounds: 10 }); break;
    }
    if (t.id === c.id && t !== c) c = t;
    targets[i] = t;
  }
  events.unshift(event('spell-cast', { id: c.id, spellId: spell.id, slotLevel: free ? 0 : level, targetIds: targets.map(t => t.id) }));
  return success(c, events, { targets, target: targets[0] });
}
export function useFeature(character, opts = {}) {
  let c = copy(character); const id = opts.featureId, rng = opts.rng || Math.random;
  if (id === 'heroic-inspiration') {
    if (!c.heroicInspiration || !Number.isInteger(opts.sides) || opts.sides < 2 || opts.sides > 100) return fail('inspiration-unavailable');
    c.heroicInspiration = false; const roll = die(opts.sides, rng); return success(c, [event('inspiration', { id: c.id, roll })], { roll });
  }
  if (id === 'drop-concentration') return dropConcentration(c);
  if (incapacitated(c)) return fail('incapacitated');
  if (id === 'second-wind') {
    if (!c.features?.includes(id) || !(c.resources.secondWind > 0)) return fail('feature-unavailable');
    const err = consume(c, 'bonus'); if (err) return fail(err);
    c.resources.secondWind--; const amount = heal(c, die(10, rng) + c.level);
    return success(c, [event('second-wind', { id: c.id, amount })]);
  }
  if (id === 'action-surge') {
    if (!c.features?.includes(id) || !(c.resources.actionSurge > 0) || c.turn.actionSurged) return fail('feature-unavailable');
    c.resources.actionSurge--; c.turn.extraNonMagicActions = (c.turn.extraNonMagicActions || 0) + 1; c.turn.actionSurged = true;
    return success(c, [event('action-surge', { id: c.id })]);
  }
  if (id === 'steady-aim') {
    if (!c.features?.includes(id) || c.turn.movedFeet > 0) return fail('feature-unavailable');
    const err = consume(c, 'bonus'); if (err) return fail(err);
    c.turn.steadyAim = true; c.turn.steadyAimAdvantage = true; c.turn.movementFeet = 0; return success(c, [event(id, { id: c.id })]);
  }
  if (id === 'fast-hands') {
    if (!c.features?.includes(id) || !['lock', 'trap', 'pickpocket', 'potion'].includes(opts.mode)) return fail('feature-unavailable');
    if (opts.mode !== 'potion' && opts.mode !== 'pickpocket' && !c.equipment?.thievesTools) return fail('tool-required');
    if (opts.mode === 'potion' && !(c.equipment?.potion > 0)) return fail('item-unavailable');
    const err = consume(c, 'bonus'); if (err) return fail(err);
    if (opts.mode === 'potion') { c.equipment.potion--; const target = opts.target?.id === c.id || !opts.target ? c : copy(opts.target);
      if (distance(c, target, opts.distanceFeet) > 5 || target.dead) return fail('invalid-target');
      const amount = heal(target, rollDice('2d4+2', { rng }).total); return success(c, [event('heal', { id: c.id, targetId: target.id, amount })], { target }); }
    return checkAbility(c, { ability: 'DEX', skill: 'sleight-of-hand', tool: ['lock', 'trap'].includes(opts.mode) ? 'thieves-tools' : undefined, dc: opts.dc ?? 15, rng, useInspiration: opts.useInspiration, tacticalMind: opts.tacticalMind });
  }
  if (['cunning-dash', 'cunning-disengage', 'cunning-hide'].includes(id)) return takeAction(c, { ...opts, actionId: id.slice(8), bonus: true });
  if (!['divine-spark', 'turn-undead', 'preserve-life'].includes(id) || !c.features?.includes(id) || !(c.resources.channelDivinity > 0)) return fail('feature-unavailable');
  if (!c.equipment?.holySymbol) return fail('material-component');
  let targets = opts.targets || (opts.target ? [opts.target] : [c]);
  if (!Array.isArray(targets) || !targets.length || new Set(targets.map(t => t.id)).size !== targets.length || targets.some(t => t.dead || distance(c, t, opts.distances?.[t.id] ?? opts.distanceFeet) > 30 || opts.visible === false)) return fail('invalid-target');
  if (id === 'divine-spark' && (targets.length !== 1 || targets[0].id === c.id)) return fail('divine-spark-another-creature');
  if (id === 'preserve-life') {
    const allocation = opts.allocation || { [targets[0].id]: 5 * c.level };
    if (Object.keys(allocation).some(key => !targets.some(t => t.id === key)) || Object.values(allocation).some(n => !Number.isInteger(n) || n < 0) || Object.values(allocation).reduce((a, b) => a + b, 0) > 5 * c.level) return fail('invalid-healing-allocation');
    if (targets.some(t => t.hp > Math.floor(t.maxHp / 2))) return fail('target-not-bloodied');
  }
  const err = consume(c, 'action', { magic: true }); if (err) return fail(err);
  c.resources.channelDivinity--; const events = [], dc = 8 + pb(c) + mod(c, 'WIS');
  targets = targets.map(t => t.id === c.id ? c : copy(t));
  for (let i = 0; i < targets.length; i++) {
    let t = targets[i];
    if (id === 'divine-spark') {
      const amount = Math.max(0, die(8, rng) + mod(c, 'WIS'));
      if (opts.mode !== 'damage') events.push(event('heal', { id: c.id, targetId: t.id, amount: heal(t, amount) }));
      else { const save = savingThrow(t, { ability: 'CON', dc, rng }); const result = applyDamage(t, { amount: save.passed ? Math.floor(amount / 2) : amount, type: opts.damageType === 'necrotic' ? 'necrotic' : 'radiant', rng }); t = result.character; events.push(...save.events, ...result.events); }
    } else if (id === 'turn-undead') {
      if (t.creatureType !== 'undead') continue;
      const save = savingThrow(t, { ability: 'WIS', dc, rng }); events.push(...save.events);
      if (!save.passed) { t.conditions ||= []; for (const cond of ['frightened', 'incapacitated']) if (!t.conditions.includes(cond)) t.conditions.push(cond);
        t.concentration = null; putEffect(t, { id: 'turned', sourceId: c.id, remainingRounds: 10, fleeFromId: c.id }); }
    } else {
      const allocation = opts.allocation || { [targets[0].id]: 5 * c.level };
      events.push(event('heal', { id: c.id, targetId: t.id, amount: heal(t, Math.min(allocation[t.id] || 0, Math.max(0, Math.floor(t.maxHp / 2) - t.hp))) }));
    }
    if (t.id === c.id) c = t; targets[i] = t;
  }
  return success(c, [event('feature', { id: c.id, featureId: id }), ...events], { targets, target: targets[0] });
}
export function reconcileEffects(actors, { sourceId, phase, rng = Math.random, elapsedRounds = 0 } = {}) {
  const out = actors.map(copy), byId = new Map(out.map(c => [c.id, c])), events = [];
  for (const c of out) {
    if (c.concentration && elapsedRounds > 0) { c.concentration.remainingRounds -= elapsedRounds; if (c.concentration.remainingRounds <= 0) { events.push(event('concentration-ended', { id: c.id, spellId: c.concentration.spellId })); c.concentration = null; } }
    const keep = [];
    for (const e of c.effects || []) {
      const source = byId.get(e.sourceId);
      let expired = !!e.concentrationToken && (!source || incapacitated(source) || source.concentration?.token !== e.concentrationToken);
      if (elapsedRounds > 0 && (e.expires || ['dodge', 'disengage'].includes(e.id))) expired = true;
      if (e.expires && sourceId === e.sourceId && phase === e.expires.phase && (source?.turn?.count || 0) >= e.expires.sourceTurn) expired = true;
      if (e.expires && source?.departed) expired = true;
      if (e.id === 'turned' && (!source || source.departed || incapacitated(source))) expired = true;
      if (e.remainingRounds != null) {
        if (elapsedRounds > 0) e.remainingRounds -= elapsedRounds;
        else if (phase === 'end' && sourceId === c.id) e.remainingRounds--;
        if (e.remainingRounds <= 0) expired = true;
      }
      if (e.id === 'blindness-deafness' && phase === 'end' && sourceId === c.id && !expired) { const save = savingThrow(c, { ability: 'CON', dc: e.dc, rng }); events.push(...save.events); if (save.passed) expired = true; }
      if (expired) {
        if (e.id === 'aid') { c.maxHp -= e.amount; c.hp = Math.min(c.hp, c.maxHp); }
        if (e.condition) c.conditions = (c.conditions || []).filter(x => x !== e.condition);
        if (e.id === 'turned') c.conditions = (c.conditions || []).filter(x => !['frightened', 'incapacitated'].includes(x));
        events.push(event('effect-ended', { id: c.id, effectId: e.id }));
      } else keep.push(e);
    }
    c.effects = keep;
    if (incapacitated(c) && c.concentration) { c.concentration = null; events.push(event('concentration-ended', { id: c.id })); }
  }
  // A source appearing later in the array may have just lost concentration.
  for (const c of out) c.effects = c.effects.filter(e => !e.concentrationToken || byId.get(e.sourceId)?.concentration?.token === e.concentrationToken);
  return { ok: true, actors: out, events };
}
export function shortRest(character, { hitDice = 0, rng = Math.random, elapsedHours = 1, interrupted = false } = {}) {
  const c = copy(character);
  if (c.dead || c.hp <= 0 || elapsedHours < 1 || interrupted || !Number.isInteger(hitDice) || hitDice < 0 || hitDice > c.hitDice.available) return fail('invalid-short-rest');
  let healed = 0; const rolls = [];
  for (let i = 0; i < hitDice; i++) { const roll = die(c.hitDice.size, rng); rolls.push(roll); healed += heal(c, Math.max(1, roll + mod(c, 'CON'))); c.hitDice.available--; }
  c.resources.secondWind = Math.min(c.maxResources.secondWind, c.resources.secondWind + 1);
  c.resources.actionSurge = c.maxResources.actionSurge;
  c.resources.channelDivinity = Math.min(c.maxResources.channelDivinity, c.resources.channelDivinity + 1);
  c.concentration = null;
  return success(c, [event('short-rest', { id: c.id, hitDice, healed, rolls })]);
}
export function longRest(character, { elapsedHours = 8, sleepHours = 6, nowHours = 0, interruptions = 0, interrupted = false } = {}) {
  const c = copy(character);
  if (c.dead || c.hp <= 0 || interrupted || elapsedHours < 8 + interruptions || sleepHours < 6 || !Number.isFinite(nowHours) ||
      (c.lastLongRestEndHours != null && nowHours - c.lastLongRestEndHours < 16)) return fail('invalid-long-rest');
  c.maxHp = c.baseMaxHp; heal(c, c.maxHp); c.tempHp = 0; c.hitDice.available = c.hitDice.max;
  c.spellSlots = copy(c.maxSpellSlots); c.resources = copy(c.maxResources); c.concentration = null;
  c.effects = (c.effects || []).filter(e => !['aid', 'bless', 'bane', 'guidance', 'shield-of-faith', 'light', 'booming-voice', 'sap', 'vex', 'guiding-bolt', 'slow', 'dodge', 'disengage'].includes(e.id));
  c.exhaustion = Math.max(0, (c.exhaustion || 0) - 1); c.heroicInspiration = true; c.lastLongRestEndHours = nowHours + elapsedHours;
  return success(c, [event('long-rest', { id: c.id, endedAtHours: c.lastLongRestEndHours })]);
}

export function resolveAttackRoll(character, target, { bonus = 0, ...options } = {}) {
  const c = copy(character), t = copy(target);
  const dist = distance(c, t, options.distanceFeet);
  const random = options.rng || Math.random;
  let roll = attackRoll(c, t, { ...options, rng: random, distanceFeet: dist }, bonus);
  roll = maybeInspireAttack(c, roll, t, options, random);
  const ac = (t.ac || 10) + (effect(t, 'shield-of-faith') ? 2 : 0) + (options.cover === 'half' ? 2 : options.cover === 'three-quarters' ? 5 : 0);
  const hit = roll.natural !== 1 && (roll.natural === 20 || roll.total >= ac);
  const critical = hit && (roll.natural === 20 || ((has(t, 'unconscious') || has(t, 'paralyzed')) && dist <= 5));
  return success(c, [event('attack-roll', { id: c.id, targetId: t.id, ...roll, hit, critical })], { target: t, roll, hit, critical });
}
export function healCharacter(character, { amount } = {}) {
  if (!Number.isFinite(amount) || amount < 0) return fail('invalid-healing');
  const c = copy(character); const healed = heal(c, amount);
  return success(c, [event('heal', { targetId: c.id, amount: healed })]);
}
export function jumpDistance(character, { type = 'long', running = true } = {}) {
  const ability = character.features?.includes('second-story-work') ? Math.max(character.stats.STR, character.stats.DEX) : character.stats.STR;
  const full = type === 'high' ? Math.max(0, 3 + abilityModifier(ability)) : ability;
  return Math.floor(full / (running ? 1 : 2));
}
