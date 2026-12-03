#!/usr/bin/env node
// Deterministic tactical client for the real campaign service and rules engine.
// The only engine adaptation supplies its supported seed argument. All movement,
// combat, interactions, rests, and advancement go through CampaignService.dispatch.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { Storage } from '../server/storage.mjs';
import { CampaignService } from '../server/campaign/service.mjs';
import * as realEngine from '../server/campaign/engine.mjs';
import { CAMPAIGN } from '../server/campaign/content.mjs';
import { createCharacter, WEAPONS } from '../server/campaign/rules.mjs';
import { createPilotService } from '../server/pilot/service.mjs';

const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 5;
const key = p => `${p.x},${p.y}`;
const alive = actor => actor && !actor.dead && actor.hp > 0;
const walkable = (view, p) => view.map.rows[p.y]?.[p.x] !== undefined && !'#~T'.includes(view.map.rows[p.y][p.x]);
function sight(view, from, to) {
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - x), dy = -Math.abs(to.y - y), sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  while (x !== to.x || y !== to.y) {
    const twice = 2 * error, px = x, py = y;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
    if (x !== px && y !== py && !walkable(view, { x, y: py }) && !walkable(view, { x: px, y })) return false;
    if ((x !== to.x || y !== to.y) && !walkable(view, { x, y })) return false;
  }
  return true;
}
function paths(view, actor) {
  const result = new Map([[key(actor.position), { point: actor.position, cost: 0, path: [] }]]);
  const queue = [result.get(key(actor.position))];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const here = queue.shift();
    if (here.cost !== result.get(key(here.point)).cost) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const point = { x: here.point.x + dx, y: here.point.y + dy };
      if (!walkable(view, point)) continue;
      if (dx && dy && (!walkable(view, { x: point.x, y: here.point.y }) || !walkable(view, { x: here.point.x, y: point.y }))) continue;
      const occupant = view.actors.find(a => a.id !== actor.id && !a.dead && key(a.position) === key(point));
      if (occupant && occupant.kind !== actor.kind) continue;
      const cost = here.cost + (occupant || view.map.rows[point.y][point.x] === '^' ? 10 : 5);
      if (cost >= (result.get(key(point))?.cost ?? Infinity)) continue;
      const entry = { point, cost, path: [...here.path, point], occupied: !!occupant };
      result.set(key(point), entry); queue.push(entry);
    }
  }
  return [...result.values()].filter(point => !point.occupied);
}

export function runCampaignSimulation({ players = 2, composition, branch = 0, seed = 421, onProgress = () => {}, keepDirectory = false } = {}) {
  assert.ok([2, 3, 4, 5].includes(players));
  assert.ok(Number.isSafeInteger(seed) && seed > 0 && seed <= 0xffffffff);
  assert.ok(Number.isSafeInteger(branch) && branch >= 0 && branch <= 1);
  const startedAt = performance.now(), directory = mkdtempSync(join(tmpdir(), 'lantern-road-sim-'));
  let store, service, campaignId, commandCount = 0, reconnectCount = 0, combatCount = 0, returningToCamp = false;
  const accounts = Array.from({ length: players }, (_, index) => 'sim-player-' + index);
  const presets = composition || (players === 2 ? ['fighter', 'cleric'] : ['fighter', 'rogue', 'cleric', 'fighter', 'cleric'].slice(0, players));
  assert.equal(presets.length, players);
  assert.ok(presets.every(preset => ['fighter', 'rogue', 'cleric'].includes(preset)));
  const ids = new Map(), accountById = new Map(), reports = [], encounterReports = [], transcript = [];
  const seededEngine = { ...realEngine, createCampaignGame: options => realEngine.createCampaignGame({ ...options, seed }) };
  const setup = () => {
    store = new Storage(directory, { migrate: false });
    const pilot = createPilotService({ storage: store, allowFree: true });
    service = new CampaignService({ store, engine: seededEngine, pilot, isOnline: () => true });
  };
  const read = () => store.readJson('campaign:' + campaignId, null);
  const view = (account = accounts[0]) => service.snapshotForAccount(campaignId, account).game;
  const command = (account, t, payload = {}, expectedFailure = false) => {
    if (++commandCount > 6000) throw new Error('Simulation exceeded command budget: ' + JSON.stringify({ phase: view()?.phase, episode: view()?.episode, last: transcript.slice(-8) }));
    const result = service.dispatch({ account, pid: 'pid-' + account, name: account }, { t: 'campaign:' + t, ...(campaignId ? { campaignId } : {}), ...payload });
    transcript.push({ account, t, ...payload, ok: result.ok, code: result.code, episode: result.view?.game?.episode?.index });
    if (!result.ok && !expectedFailure) throw new Error('Rejected simulation action: ' + JSON.stringify(transcript.at(-1)) + ' ' + result.err);
    return result;
  };
  const act = (account, action, expectedFailure = false) => command(account, 'act', { action }, expectedFailure);
  const currentAccount = state => accountById.get(state.turn?.actorId);
  const reviveTarget = state => state.actors.filter(a => a.kind === 'player' && !a.dead && a.hp < a.maxHp)
    .sort((a, b) => (a.hp === 0 ? -100 : a.hp / a.maxHp) - (b.hp === 0 ? -100 : b.hp / b.maxHp))[0];
  const checkPrivacy = () => {
    const raw = read().game;
    for (const account of accounts) {
      const state = view(account), id = ids.get(account);
      assert.equal(state.privateGoals, undefined);
      assert.deepEqual(state.privateGoal, raw.privateGoals[id]);
      assert.ok(state.chronicle.every(event => !event.privateTo || event.privateTo === id));
      for (const other of accounts.filter(a => a !== account)) {
        const otherId = ids.get(other);
        assert.ok(!state.chronicle.some(event => event.privateTo === otherId));
      }
    }
  };
  const reload = () => {
    const before = read(), snapshots = accounts.map(account => service.snapshotForAccount(campaignId, account));
    store.close(); setup(); reconnectCount++;
    assert.deepEqual(read(), before, 'SQLite reopening must restore the exact campaign, RNG, resources, decisions, and chronicle');
    assert.deepEqual(accounts.map(account => service.snapshotForAccount(campaignId, account)), snapshots);
    checkPrivacy();
  };
  const moveToward = (account, destination, { range = 5, combat = false, needSight = false } = {}) => {
    const state = view(account), me = state.me;
    const reachable = paths(state, me);
    const goals = reachable.filter(entry => distance(entry.point, destination) <= range && (!needSight || sight(state, entry.point, destination)));
    goals.sort((a, b) => a.cost - b.cost || distance(a.point, destination) - distance(b.point, destination));
    if (!goals.length) throw new Error('No route to ' + JSON.stringify(destination) + ' in ' + state.episode.id);
    const goal = goals[0];
    if (!goal.cost) return false;
    let target = goal.point;
    if (combat && goal.cost > me.turn.movementFeet) {
      const inRange = reachable.filter(entry => entry.cost > 0 && entry.cost <= me.turn.movementFeet);
      const desiredPath = new Set(goal.path.map(key));
      const progress = inRange.filter(entry => desiredPath.has(key(entry.point))).sort((a, b) => b.cost - a.cost);
      if (!progress.length) return false;
      target = progress[0].point;
    }
    act(account, { type: 'move', ...target });
    return true;
  };
  function combat() {
    const original = view(), encounterBefore = read().game.encounterId;
    combatCount++;
    onProgress({ stage: 'combat', players, branch, episode: original.episode.id, encounter: encounterBefore });
    reload(); // A real close/reopen during every encounter, without resetting RNG.
    let loops = 0, rounds = original.turn?.round || 1;
    while (view().phase === 'combat') {
      if (++loops > 400) throw new Error('Combat deadlock: ' + JSON.stringify({ encounter: encounterBefore, state: view(), recent: transcript.slice(-6) }));
      const state = view();
      rounds = Math.max(rounds, state.turn?.round || 1);
      if (state.reaction) {
        act(accountById.get(state.reaction.memberId), { type: 'reaction', reactionId: state.reaction.id, accept: true });
        continue;
      }
      const account = currentAccount(state);
      if (!account) { act(accounts[0], { type: 'enemy-turn' }); continue; }
      let own = view(account), me = own.me;
      if (!alive(me)) { act(account, { type: 'endturn' }); continue; }
      if (me.droppedWeapon && distance(me.position, me.droppedWeapon.position) <= 5 && !me.turn.objectInteractionUsed) {
        act(account, { type: 'pickup' }); continue;
      }
      if (me.conditions.includes('prone') && me.turn.movementFeet >= 15) {
        act(account, { type: 'stand' }); continue;
      }
      if (me.classId === 'fighter' && me.hp <= me.maxHp - 5 && me.turn.bonusActions > 0 && me.resources.secondWind > 0) {
        act(account, { type: 'feature', featureId: 'second-wind' }); continue;
      }
      const hurt = reviveTarget(own);
      if (hurt?.hp === 0 && own.supplies.potion > 0 && me.turn.bonusActions > 0
          && distance(me.position, hurt.position) <= 5 && sight(own, me.position, hurt.position)) {
        act(account, { type: 'potion', targetId: hurt.id }); continue;
      }
      if (me.hp <= Math.ceil(me.maxHp / 3) && own.supplies.potion > 0 && me.turn.bonusActions > 0) {
        act(account, { type: 'potion', targetId: me.id }); continue;
      }
      if (me.classId === 'cleric' && me.level >= 2 && hurt && hurt.id !== me.id && me.turn.actions > 0 && me.resources.channelDivinity > 0
          && hurt.hp <= hurt.maxHp - 5 && distance(me.position, hurt.position) <= 30 && sight(own, me.position, hurt.position)) {
        const featureId = me.level === 3 && hurt.hp <= Math.floor(hurt.maxHp / 2) - 4 ? 'preserve-life' : 'divine-spark';
        const support = act(account, { type: 'feature', featureId, targetId: hurt.id }, true);
        if (support.ok) continue;
      }
      if (me.classId === 'cleric' && hurt && (hurt.hp === 0 || hurt.hp <= Math.ceil(hurt.maxHp / 3)) && me.turn.bonusActions > 0
          && (me.resources.magicInitiate > 0 || me.spellSlots[1] > 0) && distance(me.position, hurt.position) <= 60 && sight(own, me.position, hurt.position)) {
        const healing = act(account, { type: 'cast', spellId: 'healing-word', targetId: hurt.id, useMagicInitiate: me.resources.magicInitiate > 0 }, true);
        if (healing.ok) continue;
      }
      own = view(account); me = own.me;
      const rescue = own.interactables.find(target => target.id === 'p3-rescue-cradle');
      if (me.classId === 'rogue' && me.level === 3 && encounterBefore === 'p3-ribbons' && me.turn.bonusActions > 0
          && rescue && !rescue.checks[0].resolved && me.hp > me.maxHp / 2) {
        if (distance(me.position, rescue.position) <= 5 && sight(own, me.position, rescue.position)) {
          act(account, { type: 'feature', featureId: 'fast-hands', targetId: rescue.id, checkId: rescue.checks[0].id, mode: 'lock', useInspiration: true }); continue;
        }
        if (me.turn.movementFeet > 0 && moveToward(account, rescue.position, { combat: true, needSight: true })) continue;
      }
      const enemies = own.actors.filter(a => a.kind === 'monster' && alive(a) && a.id.startsWith(encounterBefore + ':'))
        .sort((a, b) => distance(me.position, a.position) - distance(me.position, b.position) || a.hp - b.hp);
      if (!enemies.length) throw new Error('Combat has no active enemy but has not ended');
      const target = enemies[0];
      if (me.classId === 'rogue' && me.turn.lightWeaponId && !me.turn.lightExtraUsed && distance(me.position, target.position) <= 5 && sight(own, me.position, target.position)) {
        act(account, { type: 'attack', weaponId: 'dagger', targetId: target.id, extraLightAttack: true, useInspiration: true }); continue;
      }
      if (me.turn.actions > 0 || me.turn.extraNonMagicActions > 0) {
        if (me.classId === 'rogue' && me.level >= 3 && !me.turn.steadyAim && me.turn.movedFeet === 0 && me.turn.bonusActions > 0
            && (distance(me.position, target.position) <= 5 || me.ammo.arrows > 0 && distance(me.position, target.position) <= 80) && sight(own, me.position, target.position)) {
          act(account, { type: 'feature', featureId: 'steady-aim' }); continue;
        }
        if (me.classId === 'cleric') {
          if (distance(me.position, target.position) <= 60 && sight(own, me.position, target.position)) {
            const damagingSpell = me.turn.actions > 0 && me.spellSlots[1] > 0 && target.hp >= 7
              && me.lastSpellSlotTurnId !== own.turn.id ? 'guiding-bolt' : 'sacred-flame';
            act(account, { type: 'cast', spellId: damagingSpell, targetId: target.id, useInspiration: true }); continue;
          }
          if (me.turn.movementFeet > 0 && moveToward(account, target.position, { range: 60, combat: true, needSight: true })) continue;
        } else {
          const weaponId = me.classId === 'rogue'
            ? (distance(me.position, target.position) > 5 && me.ammo.arrows > 0 ? 'shortbow' : 'shortsword')
            : me.weaponId;
          const weapon = WEAPONS[weaponId], range = weapon.ranged ? weapon.range[0] : weapon.reach;
          if (distance(me.position, target.position) <= range && sight(own, me.position, target.position)) {
            act(account, { type: 'attack', weaponId, targetId: target.id, useInspiration: true }); continue;
          }
          if (me.turn.movementFeet > 0 && moveToward(account, target.position, { range, combat: true, needSight: true })) continue;
        }
        if (me.turn.actions > 0) { act(account, { type: 'dash' }); continue; }
      }
      if (me.classId === 'fighter' && me.resources.actionSurge > 0 && !me.turn.actionSurged && distance(me.position, target.position) <= 5 && target.hp > 8) {
        act(account, { type: 'feature', featureId: 'action-surge' }); continue;
      }
      act(account, { type: 'endturn' });
    }
    if (view().phase === 'defeat') throw new Error('Party defeated: ' + JSON.stringify({ players, branch, seed, episode: original.episode.id, actors: view().actors.filter(a => a.kind === 'player'), recent: transcript.slice(-8) }));
    assert.ok(read().game.clearedEncounters.includes(encounterBefore));
    encounterReports.push({ episode: original.episode.id, encounter: encounterBefore, rounds, commands: loops,
      hpBefore: original.actors.filter(actor => actor.kind === 'player').map(actor => actor.hp),
      hpAfter: view().actors.filter(actor => actor.kind === 'player').map(actor => actor.hp) });
    recoverParty();
    if (!returningToCamp && accounts.some(account => { const me = view(account).me; return alive(me) && me.hp <= me.maxHp * 0.65 && me.hitDice.available > 0; })) {
      returningToCamp = true;
      try { restAtCamp(); } finally { returningToCamp = false; }
    }
  }
  function approach(account, destination, options = {}) {
    const range = options.range ?? 5;
    for (let attempts = 0; ; attempts++) {
      assert.ok(attempts < 100, 'approach must reach its requested range');
      if (view().phase === 'combat') { combat(); continue; }
      if (distance(view(account).me.position, destination) <= range && (!options.needSight || sight(view(account), view(account).me.position, destination))) return;
      moveToward(account, destination, options);
    }
  }
  function recoverParty() {
    // Healing and standing are real commands. In particular, an unconscious
    // host cannot be silently teleported to the next story interaction.
    for (const targetAccount of accounts) {
      const target = view(targetAccount).me;
      if (target.dead || target.hp > 0) continue;
      const healer = accounts.find(account => {
        const me = view(account).me;
        return alive(me) && me.classId === 'cleric' && (me.resources.magicInitiate > 0 || me.spellSlots[1] > 0);
      });
      if (healer) {
        const state = view(healer);
        if (distance(state.me.position, target.position) > 60 || !sight(state, state.me.position, target.position)) approach(healer, target.position, { range: 60, needSight: true });
        act(healer, { type: 'cast', spellId: 'healing-word', targetId: target.id, useMagicInitiate: view(healer).me.resources.magicInitiate > 0 });
      } else if (view().supplies.potion > 0) {
        const helper = accounts.find(account => alive(view(account).me));
        assert.ok(helper, 'a conscious companion must administer the potion');
        if (distance(view(helper).me.position, target.position) > 5) approach(helper, target.position);
        act(helper, { type: 'potion', targetId: target.id });
      } else {
        assert.fail('No healing resource remains for downed companion: ' + JSON.stringify({ target, players, seed, episode: view().episode.id }));
      }
      assert.ok(alive(view(targetAccount).me), 'recovery must actually restore consciousness');
    }
    for (const account of accounts) if (alive(view(account).me) && view(account).me.conditions.includes('prone')) act(account, { type: 'stand' });
    for (const account of accounts) {
      const me = view(account).me;
      if (alive(me) && me.droppedWeapon && distance(me.position, me.droppedWeapon.position) <= 5) act(account, { type: 'pickup' });
    }
  }
  function authoredCheck(target) {
    for (const check of target.checks || []) {
      if (view().interactables.find(item => item.id === target.id)?.checks.find(item => item.id === check.id)?.resolved) continue;
      const preferred = check.tool ? 'rogue' : check.ability === 'INT' ? 'fighter' : 'cleric';
      const account = accounts.find(account => alive(view(account).me) && view(account).me.classId === preferred)
        || (!check.tool && accounts.find(account => alive(view(account).me)));
      if (!account) continue;
      if (distance(view(account).me.position, target.position) > 5 || !sight(view(account), view(account).me.position, target.position)) approach(account, target.position, { needSight: true });
      if (view().phase === 'combat') combat();
      if (view().interactables.find(item => item.id === target.id)?.checks.find(item => item.id === check.id)?.resolved) continue;
      const fastHands = check.mode && view(account).me.level === 3;
      const action = { type: fastHands ? 'feature' : 'check', ...(fastHands ? { featureId: 'fast-hands', mode: check.mode } : {}),
        targetId: target.id, checkId: check.id, tacticalMind: view(account).me.classId === 'fighter' && view(account).me.level >= 2, useInspiration: true };
      act(account, action);
      const beforeRepeat = read();
      assert.equal(act(account, action, true).code, 'CHECK_RESOLVED');
      assert.deepEqual(read(), beforeRepeat, 'a repeated challenge cannot duplicate supplies, time, or chronicle');
    }
  }
  function travel(destination) {
    let guard = 0;
    while (distance(view().me.position, destination) > 5) {
      if (++guard > 100) throw new Error('Travel deadlock at ' + JSON.stringify(destination));
      if (view().phase === 'combat') { combat(); continue; }
      moveToward(accounts[0], destination);
      if (view().phase === 'combat') { combat(); continue; }
      const leader = view().me.position;
      for (const account of accounts.slice(1)) {
        if (!alive(view(account).me)) continue;
        if (distance(view(account).me.position, leader) > 10) moveToward(account, leader, { range: 10 });
        if (view().phase === 'combat') { combat(); break; }
      }
    }
    if (view().phase === 'combat') combat();
  }
  function restAtCamp({ long = false } = {}) {
    if (view().phase !== 'camp') travel(CAMPAIGN.episodes[view().episode.index].camp.position);
    for (const account of accounts) {
      let state = view(account), me = state.me;
      if (!alive(me)) continue;
      const camp = CAMPAIGN.episodes[state.episode.index].camp.position;
      if (state.phase !== 'camp' && distance(me.position, camp) > 5) approach(account, camp);
      state = view(account); me = state.me;
      if (state.phase !== 'camp' && distance(me.position, camp) > 5) continue;
      if (long) {
        // Continuing on the next eligible day is an explicit camp wait, not a
        // resource reset disguised as advancement or a patched test clock.
        const remaining = me.lastLongRestEndHours == null ? 0 : 16 - (state.worldTimeMinutes / 60 - me.lastLongRestEndHours);
        if (remaining > 0) act(account, { type: 'wait', hours: Math.ceil(remaining) });
        const rested = act(account, { type: 'rest', kind: 'long' }, true);
        if (rested.ok) continue;
      }
      const need = me.hp < me.maxHp;
      if (need && me.hitDice.available > 0) act(account, { type: 'rest', kind: 'short', hitDice: 1 });
    }
  }
  try {
    setup();
    const created = command(accounts[0], 'create', { uiLocale: 'en', narrationLocale: branch ? 'zh-CN' : 'en' });
    campaignId = created.campaignId;
    ids.set(accounts[0], created.view.me.id);
    for (const account of accounts.slice(1)) {
      const joined = command(account, 'join', { code: created.view.campaign.code, uiLocale: 'zh-CN' });
      ids.set(account, joined.view.me.id);
    }
    for (const [index, account] of accounts.entries()) {
      accountById.set(ids.get(account), account);
      command(account, 'preset', { presetId: presets[index] });
      command(account, 'ready', { ready: true });
    }
    command(accounts[0], 'start');
    checkPrivacy();
    for (let index = 0; index < CAMPAIGN.episodes.length; index++) {
      const chapter = CAMPAIGN.episodes[index], priorCombat = combatCount, priorCommands = commandCount;
      assert.equal(view().episode.index, index);
      for (const target of [...chapter.npcs, ...chapter.interactables]) {
        travel(target.position);
        const selected = target.choices[branch % target.choices.length];
        act(accounts[0], { type: 'interact', targetId: target.id, choiceId: selected.id });
        const beforeRepeat = read();
        const repeat = act(accounts[0], { type: 'interact', targetId: target.id, choiceId: selected.id }, true);
        assert.equal(repeat.code, 'ALREADY_RESOLVED');
        assert.deepEqual(read(), beforeRepeat, 'a repeated choice cannot duplicate inventory, decisions, or chronicle');
        assert.equal(view().completedEpisodes.length, index, 'private progress cannot finish the episode early');
        authoredCheck(target);
      }
      for (const encounter of chapter.encounters) {
        if (read().game.clearedEncounters.includes(encounter.id)) continue;
        const target = view().actors.find(a => a.kind === 'monster' && a.id.startsWith(encounter.id + ':') && alive(a));
        assert.ok(target, 'uncleared encounter must have a living enemy');
        travel(target.position);
        if (view().phase === 'exploration' && !read().game.clearedEncounters.includes(encounter.id)) {
          // Hostility still goes through initiative; a nearby visible target is
          // selected with a real attack command, never marked cleared by a test.
          assert.ok(distance(view().me.position, target.position) <= 5);
          act(accounts[0], { type: 'attack', targetId: target.id }); combat();
        }
        if (index < 3) restAtCamp();
      }
      for (const traversal of chapter.traversals || []) {
        const account = accounts.find(account => alive(view(account).me) && view(account).me.classId === 'rogue') || accounts[0];
        approach(account, traversal.from, { range: 0 });
        act(account, { type: 'traverse', traversalId: traversal.id });
        assert.deepEqual(view(account).me.position, traversal.to);
        act(account, { type: 'traverse', traversalId: traversal.id });
        assert.deepEqual(view(account).me.position, traversal.from, 'authored optional crossings must work in both directions');
      }
      assert.ok(view().objectives.every(objective => objective.complete), chapter.id + ' has unfinished objectives');
      travel(chapter.exit.position);
      act(accounts[0], { type: 'interact', targetId: 'exit' });
      assert.deepEqual(view().completedEpisodes, CAMPAIGN.episodes.slice(0, index + 1).map(episode => episode.id));
      checkPrivacy(); reload();
      reports.push({ episode: chapter.id, level: chapter.level, commands: commandCount - priorCommands, encounters: combatCount - priorCombat,
        survivors: view().actors.filter(a => a.kind === 'player' && !a.dead).length,
        usedFeatures: [...new Set(transcript.filter(item => item.ok && item.episode === index && item.action?.type === 'feature').map(item => item.action.featureId))],
        checks: read().game.checkAttempts.filter(item => [...chapter.npcs, ...chapter.interactables].some(target => target.id === item.targetId)),
        traversals: [...new Set(transcript.filter(item => item.ok && item.episode === index && item.action?.type === 'traverse').map(item => item.action.traversalId))],
        castSpells: [...new Set(transcript.filter(item => item.ok && item.episode === index && item.action?.type === 'cast').map(item => item.action.spellId))] });
      onProgress({ stage: 'episode-complete', ...reports.at(-1), players, branch });
      if (index === 3) break;
      restAtCamp({ long: true });
      const beforeAdvance = read().game;
      const blocked = command(accounts[0], 'advance', {}, true);
      assert.equal(blocked.code, 'CONFIRMATION_REQUIRED');
      for (const account of accounts) {
        command(account, 'level-confirm');
        const duplicate = command(account, 'level-confirm'); assert.equal(duplicate.changed, false);
      }
      command(accounts[0], 'advance');
      const afterAdvance = read().game;
      const targetLevel = CAMPAIGN.episodes[index + 1].level;
      for (const before of beforeAdvance.actors.filter(a => a.kind === 'player' && !a.dead)) {
        const next = afterAdvance.actors.find(a => a.id === before.id);
        assert.equal(next.level, targetLevel);
        const expected = createCharacter({ id: before.id, name: before.name, classId: before.classId, level: targetLevel }).character;
        const addedLevel = targetLevel - before.level;
        assert.equal(next.hitDice.available, before.hitDice.available + addedLevel);
        assert.equal(next.hp, before.hp + expected.baseMaxHp - before.baseMaxHp);
        for (const slot of [1, 2]) assert.equal(next.spellSlots[slot], before.spellSlots[slot] + expected.maxSpellSlots[slot] - before.maxSpellSlots[slot]);
        for (const resource of Object.keys(before.resources)) assert.equal(next.resources[resource], before.resources[resource] + expected.maxResources[resource] - before.maxResources[resource]);
      }
      const committed = read();
      assert.equal(command(accounts[0], 'advance', {}, true).code, 'NOT_AT_MILESTONE');
      assert.deepEqual(read(), committed, 'duplicate advancement cannot change persisted resources or identity');
    }
    const final = read().game;
    assert.equal(final.phase, 'ended');
    assert.equal(final.completedEpisodes.length, 4);
    assert.equal(final.milestones.length, 3);
    assert.equal(new Set(final.milestones).size, 3);
    for (const [name, value] of Object.entries({ shared_ember: 1, seed_thread: 1, rain_dial: 1, sky_seed: 1 })) assert.equal(final.supplies[name], value);
    const expectedDecisions = branch ? { 'road-charter': 'steward', 'orchard-route': 'moorings', 'rain-allocation': 'cisterns', 'road-pattern': 'warm-hearths' }
      : { 'road-charter': 'share', 'orchard-route': 'seasonal', 'rain-allocation': 'gardens', 'road-pattern': 'many-lights' };
    assert.deepEqual(final.decisions, expectedDecisions);
    assert.ok(final.actors.filter(actor => actor.kind === 'player' && !actor.dead).every(actor => actor.level === 3));
    const completionEvents = final.chronicle.filter(event => event.key === 'episode.complete');
    assert.equal(completionEvents.length, 4, 'completed episode chronicles are written exactly once');
    assert.equal(final.chronicle.filter(event => event.key === 'milestone.confirmed').length, 3);
    assert.equal(new Set(final.chronicle.map(event => event.id)).size, final.chronicle.length, 'chronicle IDs must remain unique across SQLite reloads');
    return { ok: true, players, composition: presets, branch, seed, commandCount, reconnectCount, combatCount, episodes: reports, encounters: encounterReports,
      decisions: final.decisions, finalLevels: final.actors.filter(a => a.kind === 'player').map(a => a.level),
      finalHp: final.actors.filter(a => a.kind === 'player').map(a => a.hp), chronicleEvents: final.chronicle.length,
      restCommands: transcript.filter(item => item.ok && item.action?.type === 'rest').length,
      waitCommands: transcript.filter(item => item.ok && item.action?.type === 'wait').length,
      worldTimeHours: final.worldTimeMinutes / 60,
      runtimeMs: Math.round(performance.now() - startedAt),
      humanPlaytest: false, ...(keepDirectory ? { directory } : {}) };
  } catch (error) {
    error.message += '\nSimulation context: ' + JSON.stringify({ players, composition: presets, branch, seed, commandCount, phase: campaignId ? view()?.phase : null, recent: transcript.slice(-6) });
    throw error;
  } finally { store?.close(); if (!keepDirectory) rmSync(directory, { recursive: true, force: true }); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const option = name => { const index = process.argv.indexOf(name); return index >= 0 ? process.argv[index + 1] : undefined; };
  try {
    const composition = option('--composition')?.split(',');
    const result = runCampaignSimulation({ players: Number(option('--players') || composition?.length || 2), composition, branch: Number(option('--branch') || 0), seed: Number(option('--seed') || 421),
      onProgress: event => console.error(JSON.stringify(event)) });
    if (option('--output')) writeFileSync(option('--output'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result, null, 2));
  } catch (error) { console.error(error.stack); process.exitCode = 1; }
}
