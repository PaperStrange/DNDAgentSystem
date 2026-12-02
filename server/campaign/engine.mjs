// Original campaign orchestration. SRD mechanics live in rules.mjs; content is data.
// No wall-clock timers or provider calls: every action is a replayable transaction.
import { randomInt } from 'node:crypto';
import * as rules from './rules.mjs';
import { CAMPAIGN, MONSTER_DEFINITIONS } from './content.mjs';

const copy = value => structuredClone(value);
const pair = (en, zh) => ({ en, 'zh-CN': zh });
const fail = (code, en, zh = en) => ({ ok: false, code, err: en, errorKey: code, message: pair(en, zh) });
export const episodeAt = index => CAMPAIGN.episodes[index];
const episode = game => episodeAt(game.episodeIndex);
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
  game.chronicle.push({ id: ++game.logSequence, at: game.worldTimeMinutes, key, args, text, ...(privateTo ? { privateTo } : {}) });
}
function ruleEvents(game, result) {
  for (const event of result?.events || []) log(game, event.key, event.args || {}, event.text || null);
}
function applyRule(game, result, actorId) {
  if (!result || result.ok === false) return fail(result?.error?.code || result?.code || 'RULE_REJECTED', result?.error?.message || (typeof result?.error === 'string' ? result.error : 'That action is unavailable.'), '当前无法执行该行动。');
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
function reconcile(game, phase, sourceId) {
  if (rules.reconcileEffects) {
    const result = rules.reconcileEffects(game.actors, { phase, sourceId, rng: rng(game) });
    if (result?.actors) game.actors = result.actors;
    ruleEvents(game, result);
  }
}
function rows(game) { return episode(game).map.rows || episode(game).map.ascii || episode(game).map; }
function walkable(game, x, y) {
  const map = rows(game);
  return Number.isInteger(x) && Number.isInteger(y) && y >= 0 && y < map.length && x >= 0 && x < map[y].length && !'#~T'.includes(map[y][x]);
}
export function hasLineOfSight(game, from, to) {
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - x), dy = -Math.abs(to.y - y), sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  while (x !== to.x || y !== to.y) {
    const twice = 2 * error;
    const px = x, py = y;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
    if (x !== px && y !== py && !walkable(game, x, py) && !walkable(game, px, y)) return false;
    if ((x !== to.x || y !== to.y) && !walkable(game, x, y)) return false;
  }
  return true;
}
function pathTo(game, actor, destination) {
  if (!walkable(game, destination.x, destination.y)) return null;
  if (game.actors.some(a => a.id !== actor.id && !a.dead && at(a.position, destination))) return null;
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
      const occupant = game.actors.find(a => a.id !== actor.id && !a.dead && at(a.position, next));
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
  const chapter = episodeAt(index);
  if (!chapter) throw new Error('Missing campaign episode');
  game.episodeIndex = index; game.phase = 'exploration'; game.turnActorId = null; game.initiative = []; game.round = 0;
  game.reaction = null; game.pendingMove = null; game.encounterId = null;
  game.actors = playerActors(game);
  game.actors.forEach((actor, n) => { actor.position = copy(chapter.spawn[n % chapter.spawn.length]); actor.turn = { ...actor.turn, actions: 1, bonusActions: 1, reaction: true, movementFeet: actor.speed, movedFeet: 0 }; });
  for (const encounter of chapter.encounters) encounter.monsters.forEach((entry, n) => { if ((entry.minPlayers || 2) <= game.actors.filter(a => a.kind === 'player').length) game.actors.push(newMonster(game, encounter, entry, n)); });
  log(game, 'episode.start', { index, title: chapter.title }, chapter.intro);
}
export function createCampaignGame({ campaignId, members, narrationLocale = 'en', seed = randomInt(1, 0x7fffffff) }) {
  if (!Array.isArray(members) || members.length < 2 || members.length > 5) throw new Error('Campaigns require 2–5 players');
  const game = { schema: 1, ruleset: 'srd-5.2.1', campaignId, narrationLocale, episodeIndex: 0, phase: 'exploration',
    actors: [], flags: [], decisions: {}, interactions: [], interactionCounts: {}, helpCounts: {}, clearedEncounters: [],
    chronicle: [], logSequence: 0, turnId: 0, round: 0, initiative: [], rngState: seed >>> 0,
    worldTimeMinutes: 0, milestones: [], completedEpisodes: [], privateGoals: {}, supplies: { potion: 2, gold: 0 },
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
  log(game, 'episode.complete', { title: chapter.title }, pair('The road is safe. Gather at the campfire to record your choices and prepare the next journey.', '道路恢复了平静。请在篝火旁记录选择，准备下一段旅程。'));
}
function checkCombat(game) {
  if (!playerActors(game).some(a => !a.dead)) { game.phase = 'defeat'; game.turnActorId = null; log(game, 'party.defeated', {}, pair('The party has fallen. This chronicle remains in your library.', '队伍已经倒下。这段经历会保存在纪事中。')); return; }
  if (game.phase !== 'combat') return;
  if (!playerActors(game).some(alive) && playerActors(game).filter(a => !a.dead).every(a => a.stable)) { game.phase = 'defeat'; game.turnActorId = null; game.reaction = null; game.pendingMove = null; log(game, 'party.incapacitated', {}, pair('The party can no longer continue this encounter.', '队伍已无法继续这场遭遇。')); return; }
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
  const actors = game.actors.filter(a => !a.dead && (a.kind === 'player' || a.encounterId === encounter.id));
  const result = rules.rollInitiative(actors, { rng: rng(game), surprisedIds: [] });
  game.initiative = result.order; game.initiativeIndex = 0;
  ruleEvents(game, result);
  log(game, 'encounter.start', { title: encounter.title || encounter.id }, encounter.intro || pair('Roll initiative.', '掷先攻。'));
  startCurrentTurn(game);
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
  const weapon = attacker.attacks[0], attackRoll = roll(game, 'd20');
  if (reaction) attacker.turn.reaction = false; else attacker.turn.actions = Math.max(0, attacker.turn.actions - 1);
  let hitRoll = attackRoll;
  if (target.effects?.some(e => e.type === 'dodge' || e.id === 'dodge')) hitRoll = Math.min(attackRoll, roll(game, 'd20'));
  const bonus = weapon.bonus || 0;
  const hit = hitRoll === 20 || (hitRoll !== 1 && hitRoll + bonus >= target.ac);
  log(game, 'attack.roll', { name: attacker.name, target: target.name, roll: hitRoll, bonus, hit }, pair(`Attack: ${hitRoll} + ${bonus} ${hit ? 'hits' : 'misses'}.`, `攻击：${hitRoll} + ${bonus}，${hit ? '命中' : '未命中'}。`));
  if (hit) {
    const dice = weapon.dice || weapon.damage || '1d4';
    let amount = roll(game, dice);
    if (hitRoll === 20) { const diceOnly = String(dice).match(/^(\d*d\d+)/)?.[1]; if (diceOnly) amount += roll(game, diceOnly); }
    applyRule(game, rules.applyDamage(target, { amount, type: weapon.damageType || 'bludgeoning', critical: hitRoll === 20, rng: rng(game) }), target.id);
  }
}
function movement(game, actor, path, { ignoredReactors = [] } = {}) {
  for (let i = 0; i < path.length; i++) {
    const step = path[i];
    if (step.cost > actor.turn.movementFeet || !alive(actor)) break;
    const disengaged = actor.effects?.some(e => e.type === 'disengage' || e.id === 'disengage');
    if (game.phase === 'combat' && !disengaged) {
      const opponent = game.actors.find(other => other.kind !== actor.kind && alive(other) && other.turn?.reaction && !(i === 0 && ignoredReactors.includes(other.id)) && distance(other.position, actor.position) <= 5 && distance(other.position, step) > 5 && hasLineOfSight(game, other.position, actor.position));
      if (opponent?.kind === 'player') {
        game.reaction = { id: `${game.turnId}:${actor.id}:${i}`, memberId: opponent.id, type: 'opportunity', targetId: actor.id, options: ['accept', 'decline'] };
        game.pendingMove = { actorId: actor.id, path: path.slice(i), ignoredReactors: [...(i === 0 ? ignoredReactors : []), opponent.id] };
        return;
      }
      if (opponent) monsterAttack(game, opponent, actor, true);
      actor = actorFor(game, actor.id);
      if (!alive(actor)) return;
    }
    actor.position = { x: step.x, y: step.y }; actor.turn.movementFeet -= step.cost; actor.turn.movedFeet += step.cost;
    if (game.phase === 'exploration') { triggerEncounters(game); if (game.phase === 'combat') return; }
  }
}
function enemyTurn(game) {
  let actor = current(game);
  if (!actor || actor.kind !== 'monster') return fail('NOT_ENEMY_TURN', 'No enemy is waiting.', '当前不是敌方回合。');
  const targets = playerActors(game).filter(alive).sort((a, b) => distance(actor.position, a.position) - distance(actor.position, b.position));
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
    else if (effect.type === 'heal') actor.hp = Math.min(actor.maxHp, actor.hp + effect.amount);
    else if (effect.type === 'clue') log(game, 'clue.found', {}, effect.text);
  }
}
function actionInner(game, memberId, action) {
  const actor = actorFor(game, memberId);
  if (!actor || actor.kind !== 'player' || actor.departed) return fail('NOT_MEMBER', 'You are not an active party member.', '你不在当前队伍中。');
  if (game.phase === 'ended' || game.phase === 'defeat') return fail('ADVENTURE_ENDED', 'This adventure has ended.', '这次冒险已经结束。');
  if (game.reaction) {
    if (action.type !== 'reaction' || game.reaction.memberId !== memberId || action.reactionId !== game.reaction.id) return fail('REACTION_PENDING', 'Wait for the offered reaction.', '请等待反应选择。');
    const pending = game.pendingMove, target = actorFor(game, game.reaction.targetId);
    if (action.accept) {
      const weaponId = actor.weapons.find(id => !rules.WEAPONS?.[id]?.ranged) || actor.weapons[0];
      const error = applyRule(game, rules.attack(actor, target, { weaponId, reaction: true, opportunityTrigger: true, turnId: game.turnId, distanceFeet: distance(actor.position, target.position), rng: rng(game) }), actor.id);
      if (error) return error;
    } // Declining one trigger preserves the Reaction for a later trigger.
    game.reaction = null; game.pendingMove = null;
    const mover = actorFor(game, pending.actorId);
    if (alive(mover)) movement(game, mover, pending.path, { ignoredReactors: pending.ignoredReactors || [pending.ignoredReactor] });
    if (!game.reaction && game.phase === 'combat' && mover.kind === 'monster') return enemyTurn(game);
    return null;
  }
  if (action.type === 'enemy-turn') return enemyTurn(game);
  if (!canAct(actor) && action.type !== 'endturn') return fail('INCAPACITATED', 'This character cannot act.', '该角色无法行动。');
  if (game.phase === 'combat' && game.turnActorId !== memberId) return fail('NOT_YOUR_TURN', 'Wait for your initiative turn.', '请等待你的先攻回合。');
  if (game.phase === 'camp' && action.type !== 'rest') return fail('AT_CAMP', 'Confirm advancement at camp.', '请在营地确认成长。');
  if (game.phase === 'exploration') {
    game.turnId++; const started = rules.startTurn(actor, { turnId: game.turnId, advanceConcentration: false });
    if (started.character) replaceActor(game, actor.id, started.character);
  }
  const me = actorFor(game, memberId);
  if (action.type === 'move') {
    const path = pathTo(game, me, { x: action.x, y: action.y });
    if (!path || !path.length) return fail('INVALID_PATH', 'Choose a reachable unoccupied square.', '请选择可到达的空格。');
    if (game.phase === 'combat' && path.reduce((n, s) => n + s.cost, 0) > me.turn.movementFeet) return fail('NO_MOVEMENT', 'That path exceeds your remaining movement.', '剩余移动距离不足。');
    movement(game, me, path); return null;
  }
  if (action.type === 'attack') {
    const target = actorFor(game, action.targetId);
    if (!target || target.kind !== 'monster' || !alive(target)) return fail('INVALID_TARGET', 'Choose a living enemy.', '请选择存活的敌人。');
    if (game.phase === 'exploration') {
      const encounter = episode(game).encounters.find(e => e.id === target.encounterId); beginEncounter(game, encounter);
      return null; // Starting hostility rolls initiative before anyone gets an attack.
    }
    if (target.encounterId !== game.encounterId || !hasLineOfSight(game, me.position, target.position)) return fail('NO_SIGHT', 'The target is not visible in this encounter.', '当前遭遇中无法看见该目标。');
    const result = rules.attack(me, target, { weaponId: action.weaponId || me.weaponId, distanceFeet: distance(me.position, target.position),
      nearbyEnemy: game.actors.some(a => a.kind === 'monster' && alive(a) && distance(a.position, me.position) <= 5),
      allyAdjacent: playerActors(game).some(a => a.id !== me.id && alive(a) && distance(a.position, target.position) <= 5), turnId: game.turnId, rng: rng(game) });
    return applyRule(game, result, me.id);
  }
  if (action.type === 'cast') {
    const targets = [...new Set(action.targetIds || [action.targetId || me.id])].map(id => actorFor(game, id));
    if (!targets.length || targets.some(t => !t || t.dead || !hasLineOfSight(game, me.position, t.position))) return fail('INVALID_TARGET', 'Choose visible targets.', '请选择可见的目标。');
    const spell = rules.SPELLS?.[action.spellId];
    if (!spell) return fail('UNSUPPORTED_SPELL', 'That spell is unavailable.', '该法术尚未开放。');
    if (game.phase === 'exploration' && targets.some(t => t.kind === 'monster')) {
      beginEncounter(game, episode(game).encounters.find(e => e.id === targets.find(t => t.kind === 'monster').encounterId)); return null;
    }
    const result = rules.castSpell(me, { spellId: action.spellId, target: targets[0], targets, slotLevel: action.slotLevel,
      distanceFeet: Math.max(...targets.map(t => distance(me.position, t.position))), turnId: game.turnId, rng: rng(game), useMagicInitiate: !!action.useMagicInitiate });
    return applyRule(game, result, me.id);
  }
  if (action.type === 'feature') {
    const target = action.targetId ? actorFor(game, action.targetId) : me;
    if (!target || target.kind !== 'player' || !hasLineOfSight(game, me.position, target.position)) return fail('INVALID_TARGET', 'Choose a visible ally.', '请选择可见的队友。');
    return applyRule(game, rules.useFeature(me, { featureId: action.featureId, target, targets: [target], distanceFeet: distance(me.position, target.position), turnId: game.turnId, rng: rng(game) }), me.id);
  }
  if (['dodge', 'dash', 'disengage', 'help', 'search'].includes(action.type)) {
    if (me.turn.actions < 1) return fail('NO_ACTION', 'Your action has been spent.', '本回合动作已经用完。');
    if (action.type === 'help') {
      const target = actorFor(game, action.targetId);
      if (!target || target.kind !== 'monster' || distance(me.position, target.position) > 5) return fail('HELP_RANGE', 'Help against an enemy within 5 feet.', '帮助攻击需要相邻的敌人。');
      target.effects.push({ type: 'help', sourceId: me.id, expiresSourceTurn: (me.turn.count || 0) + 1 });
      game.helpCounts[me.id] = (game.helpCounts[me.id] || 0) + 1;
    } else if (action.type === 'dash') me.turn.movementFeet += me.speed;
    else if (action.type !== 'search') me.effects.push({ type: action.type, sourceId: me.id, expiresSourceTurn: (me.turn.count || 0) + 1 });
    else log(game, 'search.complete', {}, pair('You study the landmarks. Interact with people and objects nearby to uncover their choices.', '你查看了附近的地标。与邻近的人物和物品互动，发现可作出的选择。'));
    me.turn.actions--; return null;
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
    log(game, 'story.choice', { name: target.name }, choice.result || choice.text);
    game.worldTimeMinutes++; return null;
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
    game.worldTimeMinutes += hours * 60; log(game, 'rest.complete', { kind: action.kind }, pair('The rest is complete; resources follow the supported SRD rules.', '休息结束；资源按照已实现的SRD规则恢复。')); return null;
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
  const next = episodeAt(game.episodeIndex + 1);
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
  actor.departed = true;
  if (game.reaction?.memberId === memberId || game.reaction?.targetId === memberId) { game.reaction = null; game.pendingMove = null; }
  if (game.turnActorId === memberId && game.phase === 'combat') nextTurn(game);
  checkCombat(game);
  return { ok: true, game };
}
export function snapshotGame(game, memberId) {
  const chapter = episode(game), me = actorFor(game, memberId), next = episodeAt(game.episodeIndex + 1);
  const map = rows(game);
  return {
    ruleset: game.ruleset, phase: game.phase, episode: { id: chapter.id, index: game.episodeIndex, level: chapter.level, title: chapter.title, intro: chapter.intro, place: chapter.place || chapter.title },
    map: { width: map[0].length, height: map.length, rows: copy(map), terrainLegend: copy(chapter.terrainLegend), camp: copy(positionOf(chapter.camp || chapter.spawn[0])), exit: copy(positionOf(chapter.exit)) },
    actors: game.actors.filter(a => !a.departed).map(a => ({ id: a.id, kind: a.kind, memberId: a.memberId, name: a.name, classId: a.classId, level: a.level, definitionId: a.definitionId,
      hp: a.hp, maxHp: a.maxHp, ac: a.ac, position: copy(a.position), dead: !!a.dead, downed: a.hp <= 0 && !a.dead, conditions: copy(a.conditions), effects: (a.effects || []).map(e => ({ type: e.type, id: e.id })) })),
    me: me ? copy(me) : null, actionCatalog: actionCatalog(game, me), turn: game.turnActorId ? { actorId: game.turnActorId, memberId: current(game)?.memberId, round: game.round, id: game.turnId } : null,
    reaction: game.reaction ? copy(game.reaction) : null,
    objectives: chapter.objectives.map(o => ({ id: o.id, title: copy(o.title), complete: predicate(game, o.predicate) })),
    npcs: chapter.npcs.map(n => ({ ...copy(n), resolved: game.interactions.some(i => i.targetId === n.id) })),
    interactables: chapter.interactables.map(n => ({ ...copy(n), resolved: game.interactions.some(i => i.targetId === n.id) })),
    chronicle: game.chronicle.filter(e => !e.privateTo || e.privateTo === memberId).map(copy), privateGoal: copy(game.privateGoals[memberId] || null),
    supplies: copy(game.supplies), decisions: copy(game.decisions), canAdvance: game.phase === 'camp', completedEpisodes: copy(game.completedEpisodes),
    advancement: next && game.phase === 'camp' ? { targetLevel: next.level, requiresConfirmation: true, changes: pair(`Continue at level ${next.level}; class features and resources are saved together.`, `以${next.level}级继续旅程；职业特性与资源将一起保存。`) } : null,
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
  'initiative-swap': pair('Alert: Swap Initiative', '警觉：交换先攻'), potion: pair('Healing Potion', '治疗药水'),
};
function actionCatalog(game, me) {
  if (!me) return { weapons: [], spells: [], features: [], actions: [] };
  const features = [];
  const add = (id, action, target, available, modes) => features.push({ id, label: LABELS[id], action, target, available: !!available && canAct(me), ...(modes ? { modes } : {}) });
  if (me.classId === 'fighter') {
    add('second-wind', 'bonus', 'self', me.resources.secondWind > 0);
    if (me.level >= 2) add('action-surge', 'none', 'self', me.resources.actionSurge > 0 && !me.turn.actionSurged);
  }
  if (me.classId === 'rogue' && me.level >= 2) for (const id of ['cunning-dash', 'cunning-disengage', 'cunning-hide']) add(id, 'bonus', 'self', me.turn.bonusActions > 0);
  if (me.classId === 'rogue' && me.level >= 3) {
    add('steady-aim', 'bonus', 'self', me.turn.bonusActions > 0 && !me.turn.movedFeet);
    add('fast-hands', 'bonus', 'self', me.turn.bonusActions > 0, ['lock', 'trap', 'pickpocket'].map(id => ({ id, label: pair(id, id === 'lock' ? '开锁' : id === 'trap' ? '解除陷阱' : '巧手') })));
  }
  if (me.classId === 'cleric' && me.level >= 2) {
    add('divine-spark', 'action', 'other-ally', me.resources.channelDivinity > 0, [{ id: 'heal', label: pair('Heal', '治疗') }, { id: 'damage', label: pair('Radiant damage (enemy)', '光耀伤害（敌人）') }]);
    add('turn-undead', 'action', 'enemy', me.resources.channelDivinity > 0);
    if (me.level >= 3) add('preserve-life', 'action', 'ally', me.resources.channelDivinity > 0);
  }
  return {
    weapons: (me.weapons || []).map(id => ({ ...rules.WEAPONS[id], label: LABELS[id], rangeFeet: rules.WEAPONS[id].range?.[0], reachFeet: rules.WEAPONS[id].reach })),
    spells: (me.knownSpells || []).map(id => { const spell = rules.SPELLS[id]; return { id, label: LABELS[id], level: spell.level, action: spell.action, rangeFeet: spell.range,
      target: HARMFUL_SPELLS.has(id) ? 'enemy' : ['light', 'thaumaturgy'].includes(id) ? 'self' : 'ally', maxTargets: spell.targets,
      freeCastAvailable: id === 'healing-word' && me.resources.magicInitiate > 0 }; }),
    features,
    actions: ['dodge', 'dash', 'disengage', 'help', 'search', 'hide', 'stand', ...(me.features?.includes('alert') && game.initiativeSwapOpen ? ['initiative-swap'] : []), ...(game.supplies.potion > 0 ? ['potion'] : [])].map(id => ({ id, label: LABELS[id], target: id === 'help' ? 'enemy' : id === 'initiative-swap' || id === 'potion' ? 'ally' : 'self' })),
  };
}
