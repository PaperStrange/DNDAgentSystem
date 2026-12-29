// Original campaign orchestration. SRD mechanics live in rules.mjs; content is data.
// No wall-clock timers or provider calls: every action is a replayable transaction.
import { randomInt } from 'node:crypto';
import * as rules from './rules.mjs';
import { CAMPAIGN, CONTENT_REVISION, MONSTER_DEFINITIONS, episodeSummary, getEpisode, reedwakeReplies } from './content.mjs';
import { campaignRuleError } from '../../public/shared/campaign-messages.mjs';

const copy = value => structuredClone(value);
const pair = (en, zh) => ({ en, 'zh-CN': zh });
const fail = (code, en, zh = en) => ({ ok: false, code, err: en, errorKey: code, message: pair(en, zh) });
export const episodeAt = (index, revision) => getEpisode(index, revision);
// Games saved before the river was widened have no revision field. Resolve
// every map lookup from the save, including suspended reactions and advances.
const revisionOf = game => game.contentRevision ?? 1;
const episode = (game, index = game.episodeIndex) => episodeAt(index, revisionOf(game));
const at = (a, b) => a.x === b.x && a.y === b.y;
const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;
const alive = actor => !!actor && !actor.dead && actor.hp > 0;
const canAct = actor => alive(actor) && !['incapacitated', 'unconscious', 'paralyzed', 'stunned', 'petrified'].some(c => actor.conditions?.includes(c));
const positionOf = value => value?.position || value;
const HARMFUL_SPELLS = new Set(['sacred-flame', 'guiding-bolt', 'inflict-wounds', 'bane', 'blindness-deafness']);
const playerActors = game => game.actors.filter(a => a.kind === 'player' && !a.departed);
const actorFor = (game, id) => game.actors.find(a => a.id === id);
const current = game => actorFor(game, game.turnActorId);
function rng(game) {
  return () => {
    let t = game.rngState = (game.rngState + 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function roll(game, expression) {
  const match = String(expression).match(/^(\d*)d(\d+)([+-]\d+)?$/);
  if (!match) return Number(expression) || 0;
  const random = rng(game); let total = Number(match[3] || 0);
  for (let i = 0; i < Number(match[1] || 1); i++) total += 1 + Math.floor(random() * Number(match[2]));
  return total;
}
function log(game, key, args = {}, text = null, privateTo = null) {
  const entry = { id: ++game.logSequence, at: game.worldTimeMinutes, key, args, text, ...(privateTo ? { privateTo } : {}) };
  game.chronicle.push(entry);
  return entry;
}
function ruleEvents(game, result) {
  for (const event of result?.events || []) {
    // The rules layer knows the distance. Only the engine knows which square
    // was actually reached before a reaction, encounter or exhausted budget.
    const args = event.key === 'rules.move' && event.args.distanceFeet > 0 && result.character?.position
      ? { ...event.args, to: copy(result.character.position) } : event.args || {};
    log(game, event.key, args, event.text || null);
  }
}
function applyRule(game, result, actorId) {
  if (!result || result.ok === false) { const code = typeof result?.error === 'string' ? result.error : result?.error?.code || result?.code || 'RULE_REJECTED'; return fail(code, campaignRuleError(code, 'en'), campaignRuleError(code, 'zh-CN')); }
  if (result.character) replaceActor(game, actorId || result.character.id, result.character);
  if (result.target) replaceActor(game, result.target.id, result.target);
  for (const target of result.targets || []) replaceActor(game, target.id, target);
  ruleEvents(game, result);
  reconcile(game);
  return null;
}
function replaceActor(game, id, value) {
  const index = game.actors.findIndex(a => a.id === id);
  if (index >= 0) game.actors[index] = { ...game.actors[index], ...value };
}
function reconcile(game, phase, sourceId, elapsedRounds = 0) {
  if (rules.reconcileEffects) {
    const result = rules.reconcileEffects(game.actors, { phase, sourceId, elapsedRounds, rng: rng(game) });
    if (result?.actors) game.actors = result.actors;
    ruleEvents(game, result);
  }
  for (const actor of playerActors(game)) {
    if (actor.stable && actor.hp === 0 && !actor.dead && actor.stableRecoveryAt == null) actor.stableRecoveryAt = game.worldTimeMinutes + roll(game, '1d4') * 60;
    if (!actor.stable || actor.hp > 0 || actor.dead) delete actor.stableRecoveryAt;
  }
}
function advanceTime(game, minutes) {
  if (!(minutes > 0)) return;
  reconcile(game);
  const rounds = Math.floor(minutes * 10 + 1e-8);
  // Death saves continue every six seconds outside initiative. A stable
  // character recovers 1 HP after an independently rolled 1d4 hours.
  for (let n = 0; n < Math.min(rounds, 12); n++) for (const actor of playerActors(game)) {
    if (!actor.dead && actor.hp === 0 && !actor.stable) applyRule(game, rules.deathSave(actor, { rng: rng(game) }), actor.id);
  }
  game.worldTimeMinutes = Math.round((game.worldTimeMinutes + minutes) * 1e6) / 1e6;
  reconcile(game, undefined, undefined, rounds);
  for (const actor of playerActors(game)) if (actor.stable && actor.hp === 0 && actor.stableRecoveryAt <= game.worldTimeMinutes) applyRule(game, rules.healCharacter(actor, { amount: 1 }), actor.id);
}
function rows(game) { const map = episode(game).map; return map.rows || map.ascii || map; }
function walkable(game, x, y) {
  const map = rows(game);
  return Number.isInteger(x) && Number.isInteger(y) && y >= 0 && y < map.length && x >= 0 && x < map[y].length && !'#~T'.includes(map[y][x]);
}
const blocksSight = (game, x, y) => !rows(game)[y]?.[x] || '#T'.includes(rows(game)[y][x]);
export function hasLineOfSight(game, from, to) {
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - x), dy = -Math.abs(to.y - y), sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  while (x !== to.x || y !== to.y) {
    const twice = 2 * error;
    const px = x, py = y;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
    if (x !== px && y !== py && blocksSight(game, x, py) && blocksSight(game, px, y)) return false;
    if ((x !== to.x || y !== to.y) && blocksSight(game, x, y)) return false;
  }
  return true;
}
export function coverBetween(game, from, to) {
  if (!hasLineOfSight(game, from, to)) return 'total';
  const dx = to.x - from.x, dy = to.y - from.y, length = Math.max(Math.abs(dx), Math.abs(dy));
  let cover = 'none';
  for (let step = 1; step < length; step++) {
    const point = { x: Math.round(from.x + dx * step / length), y: Math.round(from.y + dy * step / length) };
    const terrain = episode(game).terrainLegend?.[rows(game)[point.y]?.[point.x]];
    if (terrain?.cover === 'three-quarters') cover = 'three-quarters';
    else if (cover === 'none' && (terrain?.cover === 'half' || game.actors.some(a => !a.dead && !a.departed && at(a.position, point)))) cover = 'half';
  }
  return cover;
}
const visibleEnemy = (game, actor, other) => other.kind !== actor.kind && !other.departed && alive(other) && (other.kind !== 'monster' || game.phase !== 'combat' || other.encounterId === game.encounterId);
const closeEnemy = (game, actor) => game.actors.some(other => visibleEnemy(game, actor, other) && canAct(other) && distance(actor.position, other.position) <= 5 && hasLineOfSight(game, other.position, actor.position) && !actor.hidden && !actor.conditions?.includes('invisible'));
const canSeeActor = (game, actor, target) => !actor.conditions?.includes('blinded') && !target.hidden && !target.conditions?.includes('invisible') && hasLineOfSight(game, actor.position, target.position);
const canHide = (game, actor) => !game.actors.some(other => visibleEnemy(game, actor, other) && canAct(other) && hasLineOfSight(game, other.position, actor.position) && !other.conditions?.includes('blinded'));
function pathTo(game, actor, destination) {
  if (!walkable(game, destination.x, destination.y)) return null;
  if (game.actors.some(a => a.id !== actor.id && !a.dead && !a.departed && at(a.position, destination))) return null;
  const key = p => p.x + ',' + p.y, start = key(actor.position), goal = key(destination);
  const costs = new Map([[start, 0]]), previous = new Map(), points = new Map([[start, actor.position]]), queue = [{ ...actor.position, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost); const here = queue.shift();
    if (key(here) === goal) break;
    if (here.cost !== costs.get(key(here))) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const next = { x: here.x + dx, y: here.y + dy };
      if (!walkable(game, next.x, next.y)) continue;
      if (dx && dy && (!walkable(game, here.x + dx, here.y) || !walkable(game, here.x, here.y + dy))) continue;
      const occupant = game.actors.find(a => a.id !== actor.id && !a.dead && !a.departed && at(a.position, next));
      if (occupant && occupant.kind !== actor.kind && canAct(occupant)) continue;
      const terrain = rows(game)[next.y][next.x] === '^' || (occupant && occupant.kind !== actor.kind);
      const cost = here.cost + (terrain ? 10 : 5) + (actor.conditions?.includes('prone') ? 5 : 0);
      if (cost >= (costs.get(key(next)) ?? Infinity)) continue;
      costs.set(key(next), cost); previous.set(key(next), key(here)); points.set(key(next), next); queue.push({ ...next, cost });
    }
  }
  if (!costs.has(goal)) return null;
  const path = []; let cursor = goal;
  while (cursor !== start) { path.push({ ...points.get(cursor), cost: costs.get(cursor) - costs.get(previous.get(cursor)) }); cursor = previous.get(cursor); }
  return path.reverse();
}
function newMonster(game, encounter, entry, index) {
  const def = MONSTER_DEFINITIONS[entry.definitionId];
  if (!def) throw new Error('Unknown campaign monster: ' + entry.definitionId);
  return {
    id: encounter.id + ':' + index, kind: 'monster', definitionId: entry.definitionId, encounterId: encounter.id,
    name: def.name, monster: true, creatureType: def.creatureType, size: def.size, position: copy(entry.position), hp: def.hp, maxHp: def.hp, tempHp: 0, ac: def.ac,
    stats: copy(def.stats || def.attrs), speed: def.speedFeet || 30, proficiencyBonus: 2,
    attacks: copy(def.attacks || [def.attack]), conditions: [], effects: [], savingThrows: def.savingThrows || [],
    dead: false, stable: false, deathSaves: { successes: 0, failures: 0 },
    turn: { id: 0, actions: 1, bonusActions: 1, reaction: true, movementFeet: def.speedFeet || 30, movedFeet: 0 },
  };
}
function loadEpisode(game, index) {
  const chapter = episode(game, index);
  if (!chapter) throw new Error('Missing campaign episode');
  game.episodeIndex = index; game.phase = 'exploration'; game.turnActorId = null; game.initiative = []; game.round = 0;
  game.reaction = null; game.pendingMove = null; game.encounterId = null; game.initiativeSwapOpen = false; game.initiativeSwapUsed = []; game.initiativeStarted = false;
  game.actors = playerActors(game);
  game.actors.forEach((actor, n) => { actor.position = copy(chapter.spawn[n % chapter.spawn.length]); actor.turn = { ...actor.turn, actions: 1, bonusActions: 1, reaction: true, movementFeet: actor.speed, movedFeet: 0 }; });
  for (const encounter of chapter.encounters) encounter.monsters.forEach((entry, n) => { if ((entry.minPlayers || 2) <= game.actors.filter(a => a.kind === 'player').length) game.actors.push(newMonster(game, encounter, entry, n)); });
  log(game, 'episode.start', { index, title: chapter.title }, chapter.intro);
}
export function createCampaignGame({ campaignId, members, narrationLocale = 'en', seed = randomInt(1, 0x7fffffff) }) {
  if (!Array.isArray(members) || members.length < 2 || members.length > 5) throw new Error('Campaigns require 2–5 players');
  const game = { schema: 1, contentRevision: CONTENT_REVISION, ruleset: 'srd-5.2.1', campaignId, narrationLocale, episodeIndex: 0, phase: 'exploration',
    actors: [], flags: [], decisions: {}, interactions: [], interactionCounts: {}, helpCounts: {}, clearedEncounters: [],
    chronicle: [], logSequence: 0, turnId: 0, round: 0, initiative: [], rngState: seed >>> 0,
    checkAttempts: [], worldTimeMinutes: 0, milestones: [], completedEpisodes: [], privateGoals: {}, supplies: { potion: 2, gold: 0 },
    reaction: null, pendingMove: null, encounterId: null };
  members.forEach((member, index) => {
    const result = rules.createCharacter({ id: member.id, name: member.name, classId: member.presetId, level: 1 });
    const character = result.character || result;
    if (result.ok === false) throw new Error('Invalid campaign preset');
    game.actors.push({ ...character, id: member.id, memberId: member.id, kind: 'player' });
    const definitions = CAMPAIGN.privateGoals || [{ id: 'road-witness', title: pair('Witness the road', '道路见证者'), predicate: { type: 'complete', target: 1 } }];
    game.privateGoals[member.id] = { ...copy(definitions[index % definitions.length]), complete: false };
  });
  loadEpisode(game, 0);
  return game;
}
function predicate(game, condition, memberId) {
  if (!condition) return true;
  if (condition.type === 'all') return (condition.predicates || []).every(p => predicate(game, p, memberId));
  if (condition.type === 'flag') return game.flags.includes(condition.flag);
  if (condition.type === 'encounter-cleared') return game.clearedEncounters.includes(condition.encounterId);
  if (condition.type === 'npc-interacted') return game.interactions.some(i => i.targetId === condition.npcId);
  if (condition.type === 'choice') return game.decisions[condition.id] === condition.value;
  if (condition.type === 'interact-count') return (game.interactionCounts[memberId] || 0) >= condition.target;
  if (condition.type === 'help-count') return (game.helpCounts[memberId] || 0) >= condition.target;
  if (condition.type === 'complete') return game.completedEpisodes.length >= condition.target;
  return false;
}
function finishEpisode(game) {
  const chapter = episode(game);
  if (game.completedEpisodes.includes(chapter.id)) return;
  game.completedEpisodes.push(chapter.id); game.phase = game.episodeIndex === CAMPAIGN.episodes.length - 1 ? 'ended' : 'camp';
  game.turnActorId = null; game.reaction = null; game.pendingMove = null;
  // The episode ends with the party gathering at its authored camp.
  const camp = positionOf(chapter.camp);
  const campSquares = [];
  for (let radius = 0; radius < 5 && campSquares.length < 5; radius++) for (let y = camp.y - radius; y <= camp.y + radius; y++) for (let x = camp.x - radius; x <= camp.x + radius; x++) if (walkable(game, x, y) && !campSquares.some(p => p.x === x && p.y === y)) campSquares.push({ x, y });
  for (const [index, actor] of playerActors(game).entries()) {
    if (alive(actor)) actor.position = copy(campSquares[index] || camp);
    const goal = game.privateGoals[actor.id];
    if (goal && predicate(game, goal.predicate, actor.id)) { goal.complete = true; log(game, 'goal.complete', { title: goal.title }, pair('Your private promise has been fulfilled.', '你的私人约定已完成。'), actor.id); }
  }
  log(game, 'episode.complete', { title: chapter.title, summary: episodeSummary(chapter, game.decisions) }, chapter.outro);
}
function checkCombat(game) {
  if (!playerActors(game).some(a => !a.dead)) { game.phase = 'defeat'; game.turnActorId = null; log(game, 'party.defeated', {}, pair('The party has fallen. This chronicle remains in your library.', '队伍已经倒下。这段经历会保存在纪事中。')); return; }
  if (game.phase !== 'combat') return;
  if (game.actors.some(a => a.kind === 'monster' && a.encounterId === game.encounterId && alive(a)) && !playerActors(game).some(alive) && playerActors(game).filter(a => !a.dead).every(a => a.stable)) { game.phase = 'defeat'; game.turnActorId = null; game.reaction = null; game.pendingMove = null; log(game, 'party.incapacitated', {}, pair('The party can no longer continue this encounter.', '队伍已无法继续这场遭遇。')); return; }
  if (!game.actors.some(a => a.kind === 'monster' && a.encounterId === game.encounterId && alive(a))) {
    if (!game.clearedEncounters.includes(game.encounterId)) game.clearedEncounters.push(game.encounterId);
    log(game, 'encounter.complete', {}, pair('The encounter is over.', '遭遇结束了。'));
    game.phase = 'exploration'; game.turnActorId = null; game.initiative = []; game.encounterId = null;
    game.reaction = null; game.pendingMove = null;
    for (const actor of playerActors(game)) actor.turn = { ...actor.turn, actions: 1, bonusActions: 1, movementFeet: actor.speed };
  }
}
function beginEncounter(game, encounter) {
  if (game.phase === 'combat' || game.clearedEncounters.includes(encounter.id)) return;
  game.phase = 'combat'; game.encounterId = encounter.id; game.round = 1;
  const actors = game.actors.filter(a => !a.dead && !a.departed && (a.kind === 'player' || a.encounterId === encounter.id));
  const result = rules.rollInitiative(actors, { rng: rng(game), surprisedIds: [] });
  game.initiative = result.order; game.initiativeIndex = 0;
  ruleEvents(game, result);
  log(game, 'encounter.start', { title: encounter.title || encounter.id }, encounter.intro || pair('Roll initiative.', '掷先攻。'));
  game.initiativeSwapOpen = true; game.initiativeSwapUsed = []; game.initiativeStarted = false;
  game.turnActorId = game.initiative[0];
}
function triggerEncounters(game) {
  if (game.phase !== 'exploration') return;
  for (const encounter of episode(game).encounters) {
    if (game.clearedEncounters.includes(encounter.id)) continue;
    const region = encounter.region || encounter.trigger?.region;
    const near = playerActors(game).some(a => alive(a) && (region
      ? a.position.x >= region.x && a.position.y >= region.y && a.position.x < region.x + region.w && a.position.y < region.y + region.h
      : encounter.monsters.some(m => distance(a.position, m.position) <= 30 && hasLineOfSight(game, a.position, m.position))));
    if (near) { beginEncounter(game, encounter); return; }
  }
}
function startCurrentTurn(game) {
  game.initiativeStarted = true;
  const actor = actorFor(game, game.initiative[game.initiativeIndex]);
  if (!actor || actor.dead || actor.departed || (actor.kind === 'monster' && actor.hp <= 0)) return nextTurn(game);
  game.turnActorId = actor.id; game.turnId++;
  const result = rules.startTurn(actor, { turnId: game.turnId });
  if (result.character) replaceActor(game, actor.id, result.character); else if (result.id) replaceActor(game, actor.id, result);
  ruleEvents(game, result); reconcile(game, 'start', actor.id);
  const fresh = actorFor(game, actor.id);
  log(game, 'turn.start', { name: fresh.name, round: game.round }, pair(`${typeof fresh.name === 'string' ? fresh.name : fresh.name.en}: your turn.`, `${typeof fresh.name === 'string' ? fresh.name : fresh.name['zh-CN']}的回合。`));
  if (fresh.kind === 'player' && fresh.hp <= 0) {
    if (!fresh.stable) applyRule(game, rules.deathSave(fresh, { rng: rng(game) }), fresh.id);
    if (!alive(actorFor(game, fresh.id))) { checkCombat(game); if (game.phase === 'combat') nextTurn(game); }
  }
}
function nextTurn(game) {
  if (game.phase !== 'combat') return;
  game.initiativeSwapOpen = false;
  const previous = current(game);
  if (previous) {
    if (rules.endTurn) applyRule(game, rules.endTurn(previous), previous.id);
    reconcile(game, 'end', previous.id);
  }
  checkCombat(game); if (game.phase !== 'combat') return;
  const living = game.initiative.filter(id => { const a = actorFor(game, id); return a && !a.dead && !a.departed && (a.kind !== 'monster' || a.hp > 0); });
  if (!living.length) return;
  game.initiativeIndex = (game.initiativeIndex + 1) % game.initiative.length;
  if (game.initiativeIndex === 0) { game.round++; game.worldTimeMinutes += 0.1; }
  // All stabilized unconscious characters wait; don't recurse forever.
  if (!living.some(id => { const a = actorFor(game, id); return a.kind === 'monster' || alive(a) || !a.stable; })) {
    game.phase = 'defeat'; game.turnActorId = null; return;
  }
  startCurrentTurn(game);
}
function monsterAttack(game, attacker, target, reaction = false) {
  const weapon = attacker.attacks.find(w => !reaction || w.reachFeet) || attacker.attacks[0];
  const ranged = !reaction && !!weapon.rangeFeet, dist = distance(attacker.position, target.position);
  if (!canAct(attacker) || !target || target.dead || (reaction ? !attacker.turn.reaction : attacker.turn.actions < 1) ||
      dist > (ranged ? weapon.longRangeFeet || weapon.rangeFeet : weapon.reachFeet || 5) || !hasLineOfSight(game, attacker.position, target.position)) return;
  if (reaction) attacker.turn.reaction = false; else attacker.turn.actions--;
  const result = rules.resolveAttackRoll(attacker, target, { bonus: weapon.bonus || 0, ranged, distanceFeet: dist,
    disadvantage: ranged && dist > weapon.rangeFeet, nearbyEnemy: ranged && closeEnemy(game, attacker),
    cover: coverBetween(game, attacker.position, target.position), rng: rng(game) });
  applyRule(game, result, attacker.id);
  if (result.hit) {
    const dice = weapon.dice || weapon.damage || '1d4'; let amount = roll(game, dice);
    if (result.critical) { const diceOnly = String(dice).match(/^(\d*d\d+)/)?.[1]; if (diceOnly) amount += roll(game, diceOnly); }
    applyRule(game, rules.applyDamage(actorFor(game, target.id), { amount, type: weapon.damageType || 'bludgeoning', critical: result.critical, rng: rng(game) }), target.id);
  }
}
function movement(game, actor, path, { ignoredReactors = [], freeMove = false } = {}) {
  for (let i = 0; i < path.length; i++) {
    actor = actorFor(game, actor.id); const step = { ...path[i] };
    if (!walkable(game, step.x, step.y) || distance(actor.position, step) !== 5) break;
    const occupant = game.actors.find(other => other.id !== actor.id && !other.dead && !other.departed && at(other.position, step));
    if (occupant && (occupant.kind !== actor.kind && canAct(occupant) || i === path.length - 1)) break;
    const difficult = rows(game)[step.y][step.x] === '^' || occupant && occupant.kind !== actor.kind;
    step.cost = 5 + (difficult ? 5 : 0) + (actor.conditions?.includes('prone') ? 5 : 0);
    const budget = freeMove ? actor.turn.freeMoveFeet || 0 : actor.turn.movementFeet;
    // A traversal through another creature's space must have a reachable empty
    // stopping point. Recheck after reactions: positions can change while paused.
    if (occupant) {
      let cost = step.cost, canFinish = false;
      for (let next = i + 1; next < path.length && cost < budget; next++) {
        const occupied = game.actors.find(other => other.id !== actor.id && !other.dead && !other.departed && at(other.position, path[next]));
        if (occupied && occupied.kind !== actor.kind && canAct(occupied)) break;
        cost += 5 + (rows(game)[path[next].y][path[next].x] === '^' || occupied && occupied.kind !== actor.kind ? 5 : 0) + (actor.conditions?.includes('prone') ? 5 : 0);
        if (!occupied && cost <= budget) { canFinish = true; break; }
      }
      if (!canFinish) break;
    }
    if (!alive(actor) || rules.effectiveSpeed(actor) <= 0 || step.cost > (freeMove ? actor.turn.freeMoveFeet || 0 : actor.turn.movementFeet)) break;
    const disengaged = freeMove || actor.effects?.some(e => e.id === 'disengage');
    if (game.phase === 'combat' && !disengaged) {
      const opponents = game.actors.filter(other => visibleEnemy(game, actor, other) && canAct(other) && other.turn?.reaction &&
        !(i === 0 && ignoredReactors.includes(other.id)) && !actor.hidden && !actor.conditions?.includes('invisible') && !other.conditions?.includes('blinded') &&
        distance(other.position, actor.position) <= 5 && distance(other.position, step) > 5 && hasLineOfSight(game, other.position, actor.position));
      for (const opponent of opponents) {
        if (opponent.kind === 'player') {
          game.reaction = { id: `${game.turnId}:${actor.id}:${opponent.id}:${i}`, memberId: opponent.id, type: 'opportunity', targetId: actor.id, options: ['accept', 'decline'] };
          game.pendingMove = { actorId: actor.id, path: path.slice(i), freeMove, ignoredReactors: [...(i === 0 ? ignoredReactors : []), opponent.id] }; return;
        }
        monsterAttack(game, opponent, actorFor(game, actor.id), true);
        if (!alive(actorFor(game, actor.id))) return;
      }
    }
    actor = actorFor(game, actor.id);
    const result = rules.moveCharacter(actor, { distanceFeet: 5, difficult: step.cost > 5 + (actor.conditions?.includes('prone') ? 5 : 0), freeMove });
    if (!result.ok) break;
    result.character.position = { x: step.x, y: step.y }; applyRule(game, result, actor.id);
    actor = actorFor(game, actor.id);
    if (actor.hidden && !canHide(game, actor)) actor.hidden = false;
    if (game.phase === 'exploration') { triggerEncounters(game); if (game.phase === 'combat') return; }
  }
}
function enemyTurn(game) {
  let actor = current(game);
  if (!actor || actor.kind !== 'monster') return fail('NOT_ENEMY_TURN', 'No enemy is waiting.', '当前不是敌方回合。');
  const turned = actor.effects?.find(e => e.id === 'turned');
  if (turned) {
    const source = actorFor(game, turned.sourceId), options = [];
    if (source) for (let y = 0; y < rows(game).length; y++) for (let x = 0; x < rows(game)[y].length; x++) { const path = pathTo(game, actor, { x, y }); if (path?.length && path.reduce((n, step) => n + step.cost, 0) <= actor.turn.movementFeet && path.every(step => distance(step, source.position) >= distance(actor.position, source.position))) options.push({ path, away: distance({ x, y }, source.position) }); }
    options.sort((a, b) => b.away - a.away); if (options[0]) movement(game, actor, options[0].path);
    if (!game.reaction) nextTurn(game); return null;
  }
  if (!canAct(actor)) { nextTurn(game); return null; }
  const standing = playerActors(game).filter(alive);
  const targets = (standing.length ? standing : playerActors(game).filter(a => !a.dead)).sort((a, b) => distance(actor.position, a.position) - distance(actor.position, b.position));
  if (!targets.length) { nextTurn(game); return null; }
  const target = targets[0], attack = actor.attacks[0], reach = attack.rangeFeet || attack.reachFeet || 5;
  if (distance(actor.position, target.position) > reach || !hasLineOfSight(game, actor.position, target.position)) {
    const options = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const path = pathTo(game, actor, { x: target.position.x + dx, y: target.position.y + dy });
      if (path) options.push(path);
    }
    options.sort((a, b) => a.reduce((n, s) => n + s.cost, 0) - b.reduce((n, s) => n + s.cost, 0));
    if (options[0]) movement(game, actor, options[0]);
    if (game.reaction) return null;
    actor = actorFor(game, actor.id);
  }
  if (alive(actor) && actor.turn.actions > 0 && distance(actor.position, target.position) <= reach && hasLineOfSight(game, actor.position, target.position)) monsterAttack(game, actor, actorFor(game, target.id));
  checkCombat(game); if (game.phase === 'combat') nextTurn(game);
  return null;
}
function applyEffects(game, actor, effects) {
  for (const effect of effects || []) {
    if (effect.type === 'flag' && !game.flags.includes(effect.flag)) game.flags.push(effect.flag);
    else if (effect.type === 'decision') game.decisions[effect.key] = effect.value;
    else if (effect.type === 'gold') game.supplies.gold += effect.amount;
    else if (effect.type === 'item') game.supplies[effect.itemId] = (game.supplies[effect.itemId] || 0) + effect.count;
    else if (effect.type === 'heal') applyRule(game, rules.healCharacter(actorFor(game, actor.id), { amount: effect.amount }), actor.id);
    else if (effect.type === 'clue') log(game, 'clue.found', {}, effect.text);
  }
}
function offerFreeMovement(game, actorId) {
  const actor = actorFor(game, actorId);
  if (game.phase !== 'combat' || !canAct(actor) || !(actor.turn.freeMoveFeet > 0)) return false;
  game.reaction = { id: `free-movement:${game.turnId}:${actorId}:${game.logSequence}`, type: 'free-movement', memberId: actorId, feet: actor.turn.freeMoveFeet, options: ['move', 'decline'] };
  return true;
}
function resumePendingMove(game) {
  const pending = game.pendingMove; game.pendingMove = null;
  if (!pending) return null;
  const mover = actorFor(game, pending.actorId);
  if (alive(mover)) movement(game, mover, pending.path, { ignoredReactors: pending.ignoredReactors || [], freeMove: pending.freeMove });
  if (!game.reaction && game.phase === 'combat' && mover.kind === 'monster') return enemyTurn(game);
  return null;
}
function contentCheck(game, me, action, fastHands = false) {
  const landmark = [...episode(game).npcs, ...episode(game).interactables].find(t => t.id === action.targetId);
  const check = landmark?.checks?.find(c => c.id === action.checkId);
  if (!check || distance(me.position, landmark.position) > 5 || !hasLineOfSight(game, me.position, landmark.position)) return fail('CHECK_RANGE', 'Move beside an offered challenge.', '请走到提供检定的地标旁。');
  game.checkAttempts ||= [];
  if (!check.repeatable && game.checkAttempts.some(c => c.targetId === landmark.id && c.checkId === check.id)) return fail('CHECK_RESOLVED', 'This challenge is already recorded.', '此挑战已经记录。');
  if (check.tool === 'thieves-tools' && !me.equipment?.thievesTools) return fail('rules.tool-required', campaignRuleError('tool-required', 'en'), campaignRuleError('tool-required', 'zh-CN'));
  let result;
  if (fastHands) {
    if (!['lock', 'trap', 'pickpocket'].includes(check.mode) || action.mode !== check.mode) return fail('INVALID_CHECK', 'Choose the offered Fast Hands task.', '请选择提供的快手任务。');
    result = rules.useFeature(me, { featureId: 'fast-hands', mode: check.mode, dc: check.dc, useInspiration: action.useInspiration, tacticalMind: action.tacticalMind, rng: rng(game) });
  } else {
    const consumed = rules.takeAction(me, { actionId: 'check' });
    if (!consumed.ok) return applyRule(game, consumed, me.id);
    result = rules.checkAbility(consumed.character, { ability: check.ability, skill: check.skill, tool: check.tool, dc: check.dc, useInspiration: action.useInspiration, tacticalMind: action.tacticalMind, rng: rng(game) });
  }
  const error = applyRule(game, result, me.id); if (error) return error;
  applyEffects(game, actorFor(game, me.id), result.passed ? check.onSuccess : check.onFailure);
  game.checkAttempts.push({ targetId: landmark.id, checkId: check.id, memberId: me.id, passed: result.passed });
  log(game, 'challenge.complete', { id: me.id, targetId: landmark.id, checkId: check.id, passed: result.passed }, pair(result.passed ? 'The challenge succeeds.' : 'The challenge fails; the road remains open.', result.passed ? '挑战成功。' : '挑战失败；道路仍然开放。'));
  return null;
}
function actionInner(game, memberId, action) {
  const actor = actorFor(game, memberId);
  if (!actor || actor.kind !== 'player' || actor.departed) return fail('NOT_MEMBER', 'You are not an active party member.', '你不在当前队伍中。');
  if (game.phase === 'ended' || game.phase === 'defeat') return fail('ADVENTURE_ENDED', 'This adventure has ended.', '这次冒险已经结束。');
  if (game.reaction) {
    if (game.reaction.type === 'free-movement') {
      if (game.reaction.memberId !== memberId) return fail('REACTION_PENDING', 'Wait for the Champion’s movement choice.', '请等待冠军勇士的移动选择。');
      if (action.type === 'move' && action.freeMove) {
        const path = pathTo(game, actor, { x: action.x, y: action.y });
        if (!path?.length || path.reduce((n, step) => n + step.cost, 0) > actor.turn.freeMoveFeet) return fail('NO_MOVEMENT', 'Choose a square within the offered free movement.', '请选择额外移动距离内的格子。');
        movement(game, actor, path, { freeMove: true });
      } else if (action.type !== 'reaction' || action.reactionId !== game.reaction.id) return fail('REACTION_PENDING', 'Move using the offered free movement, or decline it.', '请使用额外移动，或选择放弃。');
      actorFor(game, actor.id).turn.freeMoveFeet = 0; game.reaction = null;
      return resumePendingMove(game);
    }
    if (action.type !== 'reaction' || game.reaction.memberId !== memberId || action.reactionId !== game.reaction.id) return fail('REACTION_PENDING', 'Wait for the offered reaction.', '请等待反应选择。');
    if (game.reaction.type === 'initiative-swap') {
      const requester = actorFor(game, game.reaction.requesterId);
      if (action.accept) {
        const result = rules.swapInitiative(game.initiative, requester, actor, { willing: true });
        if (!result.ok) return applyRule(game, result, requester.id);
        game.initiative = result.order; game.initiativeIndex = 0; game.turnActorId = result.order[0]; ruleEvents(game, result);
      }
      game.reaction = null; return null;
    }
    const pending = game.pendingMove, target = actorFor(game, game.reaction.targetId);
    if (action.accept && canAct(actor) && alive(target)) {
      const weaponId = actor.weapons.find(id => !rules.WEAPONS?.[id]?.ranged) || actor.weapons[0];
      const error = applyRule(game, rules.attack(actor, target, { weaponId, reaction: true, opportunityTrigger: true, turnId: game.turnId,
        distanceFeet: distance(actor.position, target.position), cover: coverBetween(game, actor.position, target.position),
        allyAdjacent: playerActors(game).some(a => a.id !== actor.id && canAct(a) && distance(a.position, target.position) <= 5), rng: rng(game) }), actor.id);
      if (error) return error;
      if (offerFreeMovement(game, actor.id)) return null;
    }
    game.reaction = null;
    return resumePendingMove(game);
  }
  if (action.type === 'initiative-swap') {
    const ally = actorFor(game, action.targetId);
    if (game.phase !== 'combat' || !game.initiativeSwapOpen || !actor.features?.includes('alert') || game.initiativeSwapUsed.includes(actor.id) || !canAct(actor) || !canAct(ally) || ally.kind !== 'player' || ally.departed || ally.id === actor.id) return fail('rules.initiative-swap', campaignRuleError('initiative-swap', 'en'), campaignRuleError('initiative-swap', 'zh-CN'));
    game.initiativeSwapUsed.push(actor.id);
    game.reaction = { id: `initiative:${game.turnId}:${actor.id}:${ally.id}`, memberId: ally.id, requesterId: actor.id, targetId: actor.id, type: 'initiative-swap', options: ['accept', 'decline'] }; return null;
  }
  if (game.phase === 'combat' && !game.initiativeStarted) {
    const initialActorId = game.turnActorId; game.initiativeSwapOpen = false; startCurrentTurn(game);
    // Automatic death saves/skips are durable progression. Do not roll them
    // back merely because the requested actor's turn ended during startup.
    if (game.phase !== 'combat' || game.turnActorId !== initialActorId) return null;
  }
  if (action.type === 'enemy-turn') return enemyTurn(game);
  if (!canAct(actorFor(game, memberId)) && action.type !== 'endturn' && !(action.type === 'wait' && game.phase !== 'combat')) return fail('INCAPACITATED', 'This character cannot act.', '该角色无法行动。');
  if (game.phase === 'combat' && game.turnActorId !== memberId) return fail('NOT_YOUR_TURN', 'Wait for your initiative turn.', '请等待你的先攻回合。');
  if (game.phase === 'camp' && !['rest', 'wait', 'potion', 'cast'].includes(action.type)) return fail('AT_CAMP', 'Confirm advancement at camp.', '请在营地确认成长。');
  if (game.phase !== 'combat') {
    if (!['rest', 'wait'].includes(action.type)) advanceTime(game, 0.1);
    game.turnId++; const started = rules.startTurn(actorFor(game, actor.id), { turnId: game.turnId, advanceConcentration: false });
    if (started.character) replaceActor(game, actor.id, started.character);
  }
  const me = actorFor(game, memberId);
  if (action.type === 'move') {
    const path = pathTo(game, me, { x: action.x, y: action.y });
    if (!path || !path.length) return fail('INVALID_PATH', 'Choose a reachable unoccupied square.', '请选择可到达的空格。');
    if (game.phase === 'combat' && path.reduce((n, s) => n + s.cost, 0) > (action.freeMove ? me.turn.freeMoveFeet || 0 : me.turn.movementFeet)) return fail('NO_MOVEMENT', 'That path exceeds your remaining movement.', '剩余移动距离不足。');
    if (rules.effectiveSpeed(me) <= 0) return fail('NO_MOVEMENT', 'This character cannot move.', '该角色无法移动。');
    movement(game, me, path, { freeMove: !!action.freeMove }); return null;
  }
  if (action.type === 'attack') {
    const target = actorFor(game, action.targetId);
    if (!target || target.kind !== 'monster' || !alive(target)) return fail('INVALID_TARGET', 'Choose a living enemy.', '请选择存活的敌人。');
    if (game.phase === 'exploration') {
      const preflight = rules.attack(me, target, { weaponId: action.weaponId || me.weaponId, distanceFeet: distance(me.position, target.position), cover: coverBetween(game, me.position, target.position), thrown: !!action.thrown, extraLightAttack: !!action.extraLightAttack, rng: () => 0.5 });
      if (!preflight.ok) return applyRule(game, preflight, me.id);
      const encounter = episode(game).encounters.find(e => e.id === target.encounterId); beginEncounter(game, encounter);
      return null; // Starting hostility rolls initiative before anyone gets an attack.
    }
    if (target.encounterId !== game.encounterId || !hasLineOfSight(game, me.position, target.position)) return fail('NO_SIGHT', 'The target is not visible in this encounter.', '当前遭遇中无法看见该目标。');
    const result = rules.attack(me, target, { weaponId: action.weaponId || me.weaponId, distanceFeet: distance(me.position, target.position),
      nearbyEnemy: closeEnemy(game, me), cover: coverBetween(game, me.position, target.position),
      thrown: !!action.thrown, extraLightAttack: !!action.extraLightAttack, useInspiration: !!action.useInspiration,
      allyAdjacent: playerActors(game).some(a => a.id !== me.id && canAct(a) && distance(a.position, target.position) <= 5), turnId: game.turnId, rng: rng(game) });
    const error = applyRule(game, result, me.id); if (error) return error;
    if (result.attack?.critical) offerFreeMovement(game, me.id);
    return null;
  }
  if (action.type === 'cast') {
    const targets = [...new Set(action.targetIds || [action.targetId || me.id])].map(id => actorFor(game, id));
    const spell = rules.SPELLS[action.spellId];
    if (!spell || !me.knownSpells?.includes(action.spellId)) return fail('UNSUPPORTED_SPELL', 'That spell is unavailable.', '该法术尚未开放。');
    const harmful = HARMFUL_SPELLS.has(action.spellId);
    if (!targets.length || targets.some(t => !t || t.departed || t.dead || (harmful ? t.kind !== 'monster' || !alive(t) : t.kind !== 'player') || !hasLineOfSight(game, me.position, t.position) || spell.sight && !canSeeActor(game, me, t))) return fail('INVALID_TARGET', harmful ? 'Choose visible enemies.' : 'Choose visible party members.', harmful ? '请选择可见的敌人。' : '请选择可见的队友。');
    if (game.phase === 'combat' && harmful && targets.some(t => t.encounterId !== game.encounterId)) return fail('INVALID_TARGET', 'Choose enemies in this encounter.', '请选择当前遭遇中的敌人。');
    if (targets.some(t => distance(me.position, t.position) > spell.range)) return fail('rules.invalid-target', campaignRuleError('invalid-target', 'en'), campaignRuleError('invalid-target', 'zh-CN'));
    if (game.phase === 'exploration' && harmful) { const preflight = rules.castSpell(me, { spellId: action.spellId, targets, slotLevel: action.slotLevel, freeCast: !!action.useMagicInitiate, turnId: game.turnId, rng: () => 0.5 }); if (!preflight.ok) return applyRule(game, preflight, me.id); beginEncounter(game, episode(game).encounters.find(e => e.id === targets[0].encounterId)); return null; }
    // The cleric can stow the mace with the free object interaction to provide
    // a somatic hand while retaining the donned shield. Drawing it later costs
    // another interaction (or an action if the free one is already spent).
    if (spell.components.includes('S') && me.shield && !me.weaponStowed && !me.droppedWeapon) {
      if (me.turn.objectInteractionUsed) return fail('rules.somatic-component', campaignRuleError('somatic-component', 'en'), campaignRuleError('somatic-component', 'zh-CN'));
      me.turn.objectInteractionUsed = true; me.weaponStowed = true;
    }
    const result = rules.castSpell(me, { spellId: action.spellId, target: targets[0], targets, slotLevel: action.slotLevel,
      distanceFeet: distance(me.position, targets[0].position), distances: Object.fromEntries(targets.map(t => [t.id, distance(me.position, t.position)])),
      cover: coverBetween(game, me.position, targets[0].position), nearbyEnemy: closeEnemy(game, me), targetVisible: canSeeActor(game, me, targets[0]),
      skill: action.skill, condition: action.condition, freeCast: !!action.useMagicInitiate, useInspiration: !!action.useInspiration,
      turnId: game.turnId, rng: rng(game) });
    return applyRule(game, result, me.id);
  }
  if (action.type === 'feature') {
    if (action.featureId === 'fast-hands') return contentCheck(game, me, action, true);
    if (['heroic-inspiration'].includes(action.featureId)) return fail('UNSUPPORTED_FEATURE', 'Choose an Inspiration reroll on the action that uses the die.', '请在需要掷骰的行动上选择英雄激励重掷。');
    const hostile = action.featureId === 'turn-undead' || action.featureId === 'divine-spark' && action.mode === 'damage';
    let targets = [...new Set(action.targetIds || [action.targetId || me.id])].map(id => actorFor(game, id));
    if (action.featureId === 'turn-undead') targets = game.actors.filter(t => visibleEnemy(game, me, t) && t.creatureType === 'undead' && distance(me.position, t.position) <= 30 && hasLineOfSight(game, me.position, t.position));
    if (!targets.length || targets.some(t => !t || t.departed || t.dead || (hostile ? t.kind !== 'monster' || !alive(t) || game.phase === 'combat' && t.encounterId !== game.encounterId : t.kind !== 'player') || !hasLineOfSight(game, me.position, t.position))) return fail('INVALID_TARGET', hostile ? 'Choose visible enemies in range.' : 'Choose visible party members.', hostile ? '请选择范围内可见的敌人。' : '请选择可见的队友。');
    if (action.featureId === 'divine-spark' && !canSeeActor(game, me, targets[0])) return fail('INVALID_TARGET', 'Divine Spark needs a visible creature.', '神圣火花需要可见的生物。');
    if (hostile && game.phase === 'exploration') { const preflight = rules.useFeature(me, { featureId: action.featureId, targets, mode: action.mode, rng: () => 0.5 }); if (!preflight.ok) return applyRule(game, preflight, me.id); beginEncounter(game, episode(game).encounters.find(e => e.id === targets[0].encounterId)); return null; }
    let allocation = action.allocation;
    if (action.featureId === 'preserve-life' && !allocation) {
      allocation = {}; let remaining = 5 * me.level;
      for (const target of targets) { allocation[target.id] = Math.min(remaining, Math.max(0, Math.floor(target.maxHp / 2) - target.hp)); remaining -= allocation[target.id]; }
    }
    return applyRule(game, rules.useFeature(me, { featureId: action.featureId, target: targets[0], targets, mode: action.mode, allocation,
      damageType: action.damageType, useInspiration: action.useInspiration, tacticalMind: action.tacticalMind, hiddenAllowed: canHide(game, me),
      distanceFeet: distance(me.position, targets[0].position), distances: Object.fromEntries(targets.map(t => [t.id, distance(me.position, t.position)])), turnId: game.turnId, rng: rng(game) }), me.id);
  }
  if (['dodge', 'dash', 'disengage', 'help', 'search', 'hide'].includes(action.type)) {
    const target = actorFor(game, action.targetId);
    if (action.type === 'help' && (!target || target.kind !== 'monster' || !alive(target) || !hasLineOfSight(game, me.position, target.position) || game.phase === 'combat' && target.encounterId !== game.encounterId)) return fail('INVALID_TARGET', 'Choose an enemy to distract.', '请选择要干扰的敌人。');
    const hidden = game.actors.filter(a => a.kind !== me.kind && a.hidden && hasLineOfSight(game, me.position, a.position));
    const dc = hidden.length ? Math.min(...hidden.map(a => a.hideDc || 15)) : 15;
    const result = rules.takeAction(me, { actionId: action.type, target, hiddenAllowed: canHide(game, me), dc,
      useInspiration: action.useInspiration, tacticalMind: action.tacticalMind, rng: rng(game) });
    const error = applyRule(game, result, me.id); if (error) return error;
    if (action.type === 'help') game.helpCounts[me.id] = (game.helpCounts[me.id] || 0) + 1;
    if (action.type === 'search') for (const enemy of hidden) if (result.roll.total >= (enemy.hideDc || 15)) actorFor(game, enemy.id).hidden = false;
    return null;
  }
  if (action.type === 'check') return contentCheck(game, me, action);
  if (action.type === 'pickup') {
    if (!me.droppedWeapon || distance(me.position, me.droppedWeapon.position) > 5 || !hasLineOfSight(game, me.position, me.droppedWeapon.position)) return fail('PICKUP_RANGE', 'Move within 5 feet of your dropped weapon.', '请移动到掉落武器五尺以内。');
    if (me.turn.objectInteractionUsed) { const error = applyRule(game, rules.takeAction(me, { actionId: 'utilize' }), me.id); if (error) return error; }
    const fresh = actorFor(game, me.id); fresh.droppedWeapon = null; fresh.turn.objectInteractionUsed = true;
    log(game, 'weapon.retrieved', { id: me.id }, pair('You retrieve your dropped weapon.', '你拾回了掉落的武器。')); return null;
  }
  if (action.type === 'stand') return applyRule(game, rules.moveCharacter(me, { standing: true }), me.id);
  if (action.type === 'potion') {
    const target = actorFor(game, action.targetId || me.id);
    if (!target || target.kind !== 'player' || target.dead || target.departed || distance(me.position, target.position) > 5 || !hasLineOfSight(game, me.position, target.position)) return fail('INVALID_TARGET', 'Choose an adjacent party member.', '请选择相邻的队友。');
    if (!(game.supplies.potion > 0) || !(me.turn.bonusActions > 0)) return fail('POTION_UNAVAILABLE', 'A potion and a bonus action are required.', '需要一瓶药水和一个附赠动作。');
    me.turn.bonusActions--; game.supplies.potion--;
    return applyRule(game, rules.healCharacter(actorFor(game, target.id), { amount: roll(game, '2d4+2') }), target.id);
  }
  if (action.type === 'traverse') {
    const link = episode(game).traversals?.find(t => t.id === action.traversalId);
    if (!link) return fail('INVALID_PATH', 'Choose an authored crossing.', '请选择地图上的通道。');
    const from = at(me.position, link.from) ? link.from : at(me.position, link.to) ? link.to : null, to = from === link.from ? link.to : link.from;
    if (!from || game.actors.some(a => a.id !== me.id && !a.dead && !a.departed && at(a.position, to))) return fail('INVALID_PATH', 'Stand at an unoccupied crossing endpoint.', '请站在通道端点，并确保终点空闲。');
    if (link.kind === 'jump' && rules.jumpDistance(me, { running: me.turn.movedFeet >= 10 }) < link.distanceFeet) return fail('JUMP_RANGE', 'This jump exceeds your jump distance; a 10-foot run can help.', '此跳跃超过你的距离；十尺助跑可以增加距离。');
    if (game.phase !== 'combat') {
      const cost = link.distanceFeet * (1 + (me.conditions?.includes('prone') ? 1 : 0) + (link.kind === 'climb' && !me.features?.includes('second-story-work') ? 1 : 0));
      const speed = rules.effectiveSpeed(me); if (speed <= 0) return fail('NO_MOVEMENT', 'This character cannot move.', '该角色无法移动。');
      advanceTime(game, Math.max(0, Math.ceil(cost / speed) - 1) * 0.1);
      actorFor(game, me.id).turn.movementFeet = Math.max(actorFor(game, me.id).turn.movementFeet, cost);
    }
    const result = rules.moveCharacter(actorFor(game, me.id), { distanceFeet: link.distanceFeet, climbing: link.kind === 'climb' });
    if (!result.ok) return applyRule(game, result, me.id);
    // A crossing can provoke at departure, just like ordinary movement.
    const reactors = game.actors.filter(a => visibleEnemy(game, me, a) && canAct(a) && a.turn?.reaction && distance(a.position, from) <= 5 && distance(a.position, to) > 5 && hasLineOfSight(game, a.position, from));
    if (!me.effects?.some(e => e.id === 'disengage')) for (const enemy of reactors) if (!me.hidden && !me.conditions?.includes('invisible') && !enemy.conditions?.includes('blinded')) monsterAttack(game, enemy, me, true);
    if (!alive(actorFor(game, me.id))) return null;
    const moved = rules.moveCharacter(actorFor(game, me.id), { distanceFeet: link.distanceFeet, climbing: link.kind === 'climb' });
    if (!moved.ok) return null;
    moved.character.position = copy(to); const error = applyRule(game, moved, me.id); if (error) return error; triggerEncounters(game); return null;
  }
  if (action.type === 'interact') {
    if (game.phase === 'combat') return fail('IN_COMBAT', 'Finish the encounter before continuing the story.', '请先结束遭遇战。');
    const chapter = episode(game);
    if (action.targetId === 'exit') {
      if (distance(me.position, positionOf(chapter.exit)) > 5) return fail('EXIT_RANGE', 'Gather near the road marker.', '请走到道路标记旁。');
      if (!predicate(game, chapter.exit.predicate)) return fail('OBJECTIVES_PENDING', 'Resolve this episode’s objectives first.', '请先完成本章目标。');
      finishEpisode(game); return null;
    }
    const target = [...chapter.npcs, ...chapter.interactables].find(t => t.id === action.targetId);
    if (!target || distance(me.position, target.position) > 5) return fail('INTERACT_RANGE', 'Move next to that landmark first.', '请先走到该地标旁。');
    const choice = target.choices.find(c => c.id === action.choiceId);
    if (!choice) return fail('INVALID_CHOICE', 'Choose one of the offered responses.', '请选择提供的选项。');
    if (game.interactions.some(i => i.targetId === target.id)) return fail('ALREADY_RESOLVED', 'This choice is already recorded.', '这个选择已经记录。');
    applyEffects(game, me, choice.effects);
    game.interactions.push({ targetId: target.id, choiceId: choice.id, memberId });
    game.interactionCounts[memberId] = (game.interactionCounts[memberId] || 0) + 1;
    const entry = log(game, 'story.choice', { name: target.name, targetId: target.id, choiceId: choice.id }, choice.result || choice.text);
    const [reply] = reedwakeReplies(game, target.id, choice.id);
    if (reply) entry.reply = reply.text;
    advanceTime(game, 0.9); return null;
  }
  if (action.type === 'wait') {
    if (game.phase === 'combat' || !Number.isInteger(action.hours) || action.hours < 1 || action.hours > 24) return fail('WAIT_UNAVAILABLE', 'Wait 1–24 hours outside combat.', '请在战斗外等待一至二十四小时。');
    advanceTime(game, action.hours * 60); log(game, 'time.wait', { hours: action.hours }, pair(`The party waits ${action.hours} hours.`, `队伍等待了${action.hours}小时。`)); return null;
  }
  if (action.type === 'rest') {
    if (game.phase === 'combat') return fail('IN_COMBAT', 'You cannot rest in combat.', '战斗中无法休息。');
    const camp = positionOf(episode(game).camp || episode(game).spawn[0]);
    if (game.phase !== 'camp' && distance(me.position, camp) > 5) return fail('CAMP_RANGE', 'Return to the campfire to rest.', '请回到篝火旁休息。');
    const hours = action.kind === 'long' ? 8 : 1;
    const result = action.kind === 'long'
      ? rules.longRest(me, { elapsedHours: 8, nowHours: game.worldTimeMinutes / 60, rng: rng(game) })
      : rules.shortRest(me, { hitDice: action.hitDice ?? 1, rng: rng(game) });
    const error = applyRule(game, result, me.id); if (error) return error;
    advanceTime(game, hours * 60); log(game, 'rest.complete', { kind: action.kind }, pair('The rest is complete; resources follow the supported SRD rules.', '休息结束；资源按照已实现的SRD规则恢复。')); return null;
  }
  if (action.type === 'endturn') { if (game.phase === 'combat') nextTurn(game); return null; }
  return fail('UNKNOWN_ACTION', 'That action is unavailable.', '该行动尚未开放。');
}
export function applyAction(original, memberId, action) {
  const game = copy(original);
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') return fail('INVALID_ACTION', 'Malformed action.', '行动格式无效。');
  const error = actionInner(game, memberId, action);
  if (error) return error;
  checkCombat(game); reconcile(game);
  return { ok: true, game };
}
export function advanceCampaign(original) {
  const game = copy(original), chapter = episode(game);
  if (game.phase !== 'camp' || !game.completedEpisodes.includes(chapter.id)) return fail('NOT_AT_MILESTONE', 'Complete the episode and gather at camp first.', '请先完成本章并回到营地。');
  if (game.milestones.includes(chapter.id)) return fail('ALREADY_ADVANCED', 'This milestone is already recorded.', '本次成长已记录。');
  const next = episode(game, game.episodeIndex + 1);
  if (!next) return fail('CAMPAIGN_COMPLETE', 'The campaign is complete.', '战役已完成。');
  for (const actor of playerActors(game)) {
    if (actor.dead) continue;
    if (actor.level < next.level) {
      const result = rules.advanceCharacter(actor, { targetLevel: next.level });
      const error = applyRule(game, result, actor.id); if (error) return error;
    }
  }
  game.milestones.push(chapter.id);
  log(game, 'milestone.confirmed', { level: next.level }, pair(`Campaign milestone confirmed: level ${next.level}.`, `战役里程碑已确认：${next.level}级。`));
  loadEpisode(game, game.episodeIndex + 1);
  return { ok: true, game };
}
export function removeMember(original, memberId) {
  const game = copy(original), actor = actorFor(game, memberId);
  if (!actor) return { ok: true, game };
  actor.departed = true; actor.concentration = null;
  if (game.reaction?.memberId === memberId || game.reaction?.targetId === memberId) { game.reaction = null; game.pendingMove = null; }
  if (game.turnActorId === memberId && game.phase === 'combat') nextTurn(game);
  checkCombat(game); reconcile(game);
  return { ok: true, game };
}
export function snapshotGame(game, memberId) {
  const chapter = episode(game), me = actorFor(game, memberId), next = episode(game, game.episodeIndex + 1);
  const map = rows(game);
  return {
    contentRevision: revisionOf(game), ruleset: game.ruleset, phase: game.phase,
    episode: { id: chapter.id, index: game.episodeIndex, level: chapter.level, title: copy(chapter.title), intro: copy(chapter.intro),
      place: copy(chapter.place || chapter.location || chapter.title), ...(game.completedEpisodes.includes(chapter.id)
        ? { outro: copy(chapter.outro), summary: copy(episodeSummary(chapter, game.decisions)) } : {}) },
    map: { width: map[0].length, height: map.length, rows: copy(map), terrainLegend: copy(chapter.terrainLegend), camp: copy(positionOf(chapter.camp || chapter.spawn[0])), exit: copy(positionOf(chapter.exit)) },
    actors: game.actors.filter(a => !a.departed).map(a => ({ id: a.id, kind: a.kind, memberId: a.memberId, name: a.name, classId: a.classId, level: a.level, definitionId: a.definitionId, encounterId: a.encounterId,
      hp: a.hp, maxHp: a.maxHp, ac: a.ac, position: copy(a.position), dead: !!a.dead, stable: !!a.stable, deathSaves: copy(a.deathSaves), downed: a.hp <= 0 && !a.dead, conditions: copy(a.conditions), effects: (a.effects || []).map(e => ({ type: e.type, id: e.id })) })),
    encounterId: game.encounterId, initiative: copy(game.initiative), worldTimeMinutes: game.worldTimeMinutes, traversals: copy(chapter.traversals || []),
    me: me ? copy(me) : null, actionCatalog: actionCatalog(game, me), turn: game.turnActorId ? { actorId: game.turnActorId, memberId: current(game)?.memberId, round: game.round, id: game.turnId } : null,
    reaction: game.reaction ? copy(game.reaction) : null,
    objectives: chapter.objectives.map(o => ({ id: o.id, title: copy(o.title), complete: predicate(game, o.predicate) })),
    npcs: chapter.npcs.map(n => ({ ...copy(n), resolved: game.interactions.some(i => i.targetId === n.id), checks: (n.checks || []).map(c => ({ ...copy(c), resolved: (game.checkAttempts || []).some(a => a.targetId === n.id && a.checkId === c.id), available: !!me && distance(me.position, n.position) <= 5 && (c.repeatable || !(game.checkAttempts || []).some(a => a.targetId === n.id && a.checkId === c.id)) })) })),
    interactables: chapter.interactables.map(n => ({ ...copy(n), resolved: game.interactions.some(i => i.targetId === n.id), checks: (n.checks || []).map(c => ({ ...copy(c), resolved: (game.checkAttempts || []).some(a => a.targetId === n.id && a.checkId === c.id), available: !!me && distance(me.position, n.position) <= 5 && (c.repeatable || !(game.checkAttempts || []).some(a => a.targetId === n.id && a.checkId === c.id)) })) })),
    chronicle: game.chronicle.filter(e => !e.privateTo || e.privateTo === memberId).map(copy), privateGoal: copy(game.privateGoals[memberId] || null),
    supplies: copy(game.supplies), decisions: copy(game.decisions), canAdvance: game.phase === 'camp', completedEpisodes: copy(game.completedEpisodes),
    advancement: next && game.phase === 'camp' ? { previews: playerActors(game).map(a => ({ id: a.id, ...(a.level < next.level ? rules.getAdvancementPreview(a, next.level) : { ok: true, targetLevel: next.level, hpIncrease: 0, newFeatures: [], maxSpellSlots: a.maxSpellSlots, knownSpells: a.knownSpells }) })), targetLevel: next.level, requiresConfirmation: true, changes: pair(`Continue at level ${next.level}; class features and resources are saved together.`, `以${next.level}级继续旅程；职业特性与资源将一起保存。`) } : null,
  };
}

const LABELS = {
  greatsword: pair('Greatsword', '巨剑'), flail: pair('Flail', '连枷'), javelin: pair('Javelin', '标枪'),
  shortsword: pair('Shortsword', '短剑'), dagger: pair('Dagger', '匕首'), shortbow: pair('Shortbow', '短弓'), mace: pair('Mace', '硬头锤'),
  'sacred-flame': pair('Sacred Flame', '圣火术'), 'spare-the-dying': pair('Spare the Dying', '维生术'), thaumaturgy: pair('Thaumaturgy: Booming Voice', '奇术：洪亮之声'),
  guidance: pair('Guidance', '神导术'), light: pair('Light: Held Object', '光亮术：手持物品'), bless: pair('Bless', '祝福术'), bane: pair('Bane', '灾祸术'),
  'cure-wounds': pair('Cure Wounds', '疗伤术'), 'healing-word': pair('Healing Word', '治愈真言'), 'guiding-bolt': pair('Guiding Bolt', '曳光弹'),
  'inflict-wounds': pair('Inflict Wounds', '致伤术'), 'shield-of-faith': pair('Shield of Faith', '虔诚护盾'), aid: pair('Aid', '援助术'),
  'lesser-restoration': pair('Lesser Restoration', '次级复原术'), 'blindness-deafness': pair('Blindness / Deafness', '目盲／耳聋术'),
  'second-wind': pair('Second Wind', '回气'), 'action-surge': pair('Action Surge', '动作如潮'), 'steady-aim': pair('Steady Aim', '稳固瞄准'),
  'cunning-dash': pair('Cunning Action: Dash', '灵巧动作：疾走'), 'cunning-disengage': pair('Cunning Action: Disengage', '灵巧动作：撤离'),
  'cunning-hide': pair('Cunning Action: Hide', '灵巧动作：躲藏'), 'fast-hands': pair('Fast Hands', '快手'),
  'divine-spark': pair('Divine Spark', '神圣火花'), 'turn-undead': pair('Turn Undead', '驱散亡灵'), 'preserve-life': pair('Preserve Life', '维系生命'),
  attack: pair('Attack', '攻击'), dodge: pair('Dodge', '闪避'), dash: pair('Dash', '疾走'), disengage: pair('Disengage', '撤离'),
  help: pair('Help: Distract Enemy', '协助：干扰敌人'), search: pair('Search', '搜索'), hide: pair('Hide', '躲藏'), stand: pair('Stand Up', '起身'),
  pickup: pair('Pick Up Weapon', '拾取武器'), 'initiative-swap': pair('Alert: Swap Initiative', '警觉：交换先攻'), potion: pair('Healing Potion', '治疗药水'),
};
function actionCatalog(game, me) {
  if (!me) return { weapons: [], spells: [], features: [], actions: [] };
  const features = [], turn = game.phase === 'combat' ? me.turn : { ...me.turn, actions: 1, bonusActions: 1, movedFeet: 0, actionSurged: false };
  const actionAvailable = kind => kind === 'none' || (kind === 'bonus' ? turn.bonusActions > 0 : turn.actions > 0);
  const add = (id, action, target, available, modes) => features.push({ id, label: LABELS[id], action, target, available: !!available && canAct(me) && actionAvailable(action), rangeFeet: ['divine-spark', 'turn-undead', 'preserve-life'].includes(id) ? 30 : id === 'fast-hands' ? 5 : 0, maxTargets: id === 'turn-undead' ? 0 : id === 'preserve-life' ? 5 : 1, ...(modes ? { modes } : {}) });
  if (me.classId === 'fighter') {
    add('second-wind', 'bonus', 'self', me.resources.secondWind > 0);
    if (me.level >= 2) add('action-surge', 'none', 'self', me.resources.actionSurge > 0 && !turn.actionSurged);
  }
  if (me.classId === 'rogue' && me.level >= 2) for (const id of ['cunning-dash', 'cunning-disengage', 'cunning-hide']) add(id, 'bonus', 'self', turn.bonusActions > 0);
  if (me.classId === 'rogue' && me.level >= 3) {
    add('steady-aim', 'bonus', 'self', turn.bonusActions > 0 && !turn.movedFeet);
    add('fast-hands', 'bonus', 'landmark', turn.bonusActions > 0, ['lock', 'trap', 'pickpocket'].map(id => ({ id, label: pair(id, id === 'lock' ? '开锁' : id === 'trap' ? '解除陷阱' : '巧手') })));
  }
  if (me.classId === 'cleric' && me.level >= 2) {
    add('divine-spark', 'action', 'other-ally', me.resources.channelDivinity > 0, [{ id: 'heal', label: pair('Heal', '治疗') }, { id: 'damage', label: pair('Radiant damage (enemy)', '光耀伤害（敌人）') }]);
    add('turn-undead', 'action', 'enemy', me.resources.channelDivinity > 0);
    if (me.level >= 3) add('preserve-life', 'action', 'ally', me.resources.channelDivinity > 0);
  }
  return {
    weapons: (me.weapons || []).map(id => ({ ...rules.WEAPONS[id], label: LABELS[id], rangeFeet: rules.WEAPONS[id].range?.[0], reachFeet: rules.WEAPONS[id].reach })),
    spells: (me.knownSpells || []).map(id => { const spell = rules.SPELLS[id]; return { id, label: LABELS[id], level: spell.level, action: spell.action, rangeFeet: spell.range,
      target: HARMFUL_SPELLS.has(id) ? 'enemy' : ['light', 'thaumaturgy'].includes(id) ? 'self' : 'ally', maxTargets: spell.targets, maxUpcastTargets: ['bless', 'bane'].includes(id) ? 4 : spell.targets, available: canAct(me) && actionAvailable(spell.action) && (spell.level === 0 || Object.entries(me.spellSlots).some(([level, count]) => +level >= spell.level && count > 0) || id === 'healing-word' && me.resources.magicInitiate > 0),
      freeCastAvailable: id === 'healing-word' && me.resources.magicInitiate > 0 }; }),
    features,
    actions: ['dodge', 'dash', 'disengage', 'help', 'search', 'hide', 'stand', ...(me.droppedWeapon ? ['pickup'] : []), ...(me.features?.includes('alert') && game.initiativeSwapOpen && !game.initiativeSwapUsed.includes(me.id) ? ['initiative-swap'] : []), ...(game.supplies.potion > 0 ? ['potion'] : [])].map(id => ({ id, label: LABELS[id], target: id === 'help' ? 'enemy' : id === 'initiative-swap' || id === 'potion' ? 'ally' : 'self' })),
  };
}
