import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  CAMPAIGN, getEpisode, MONSTER_DEFINITIONS, QUEST_ITEMS, PRIVATE_GOALS,
  TERRAIN_LEGEND, EFFECT_TYPES, PREDICATE_TYPES, PRIVATE_GOAL_TYPES,
} from '../../server/campaign/content.mjs';
import { CAMPAIGN_SUMMARY, localizedText, normalizeLocale } from '../../public/shared/campaign-content.mjs';

const key = point => `${point.x},${point.y}`;
function walkable(episode, point) { return TERRAIN_LEGEND[episode.map[point.y]?.[point.x]]?.walkable === true; }
function reachable(episode) {
  const queue = [episode.spawn[0]], found = new Set(queue.map(key));
  for (let index = 0; index < queue.length; index++) {
    const point = queue[index];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { x: point.x + dx, y: point.y + dy };
      if (walkable(episode, next) && !found.has(key(next))) { found.add(key(next)); queue.push(next); }
    }
  }
  return found;
}
function visit(value, callback) {
  if (!value || typeof value !== 'object') return;
  callback(value);
  for (const child of Object.values(value)) visit(child, callback);
}
function predicates(predicate, out = []) {
  out.push(predicate);
  for (const nested of predicate.predicates || []) predicates(nested, out);
  return out;
}
function satisfied(predicate, state) {
  switch (predicate.type) {
    case 'all': return predicate.predicates.every(item => satisfied(item, state));
    case 'flag': return state.flags.has(predicate.flag);
    case 'encounter-cleared': return state.encounters.has(predicate.encounterId);
    case 'npc-interacted': return state.interacted.has(predicate.npcId);
    case 'choice': return state.decisions[predicate.id] === predicate.value;
    default: throw new Error('Unknown declarative predicate: ' + predicate.type);
  }
}

test('catalog exposes a private 2–5 player prologue and a disclosed level 1–3 milestone campaign', () => {
  assert.deepEqual(CAMPAIGN.playerCount, { min: 2, max: 5 });
  assert.equal(CAMPAIGN.visibility, 'private');
  assert.deepEqual(CAMPAIGN.episodes.map(episode => episode.level), [1, 1, 2, 3]);
  assert.deepEqual(CAMPAIGN.episodes.map(episode => episode.free), [true, false, false, false]);
  assert.deepEqual(CAMPAIGN.advancement.afterEpisodes, ['walking-orchard', 'rain-clockhouse']);
  assert.equal(CAMPAIGN.advancement.method, 'campaign-milestone');
  for (const episode of CAMPAIGN.episodes) {
    assert.equal(episode.durationValidated, false, 'unobserved duration must not be represented as tested');
    assert.equal(getEpisode(episode.id), episode);
    assert.equal(getEpisode(CAMPAIGN.episodes.indexOf(episode)), episode);
    assert.ok(episode.estimatedMinutes[0] <= episode.estimatedMinutes[1]);
  }
  assert.equal(getEpisode(-1), null);
  assert.equal(getEpisode('unknown'), null);
  assert.deepEqual(CAMPAIGN_SUMMARY.episodes.map(episode => episode.id), CAMPAIGN.episodes.map(episode => episode.id));
  assert.equal('privateGoals' in CAMPAIGN_SUMMARY, false, 'private details do not belong in the public catalog');
});

test('both locales cover every authored player-facing content record', () => {
  let translations = 0;
  for (const content of [CAMPAIGN, MONSTER_DEFINITIONS, QUEST_ITEMS]) visit(content, value => {
    if (!Object.hasOwn(value, 'en') && !Object.hasOwn(value, 'zh-CN')) return;
    translations++;
    assert.equal(typeof value.en, 'string');
    assert.ok(value.en.trim().length > 0);
    assert.equal(typeof value['zh-CN'], 'string');
    assert.ok(value['zh-CN'].trim().length > 0);
    assert.doesNotMatch(value.en + value['zh-CN'], /<script|javascript:/i);
  });
  assert.ok(translations > 120, 'the actual episode dialogue must be translated, not only the catalog titles');
  assert.equal(normalizeLocale('zh-Hans'), 'zh-CN');
  assert.equal(normalizeLocale('zh'), 'zh-CN');
  assert.equal(normalizeLocale('en-US'), 'en');
  assert.equal(localizedText(CAMPAIGN.title, 'zh-CN'), '灯火之路');
  assert.equal(localizedText(CAMPAIGN.title, 'unsupported'), 'The Lantern Road');
});

test('every spawn, interaction, enemy, camp, and exit is valid and reachable on each original map', () => {
  const mapHashes = new Set();
  const allIds = new Set();
  for (const episode of CAMPAIGN.episodes) {
    const width = episode.map[0].length;
    assert.ok(episode.map.length >= 10 && width >= 15);
    assert.ok(episode.map.every(row => row.length === width), episode.id + ' has uneven rows');
    assert.ok([...episode.map.join('')].every(tile => Object.hasOwn(TERRAIN_LEGEND, tile)));
    const hash = episode.map.join('\n');
    assert.ok(!mapHashes.has(hash), 'episodes must not reuse the same map');
    mapHashes.add(hash);
    const accessible = reachable(episode);
    const occupied = new Set();
    const actors = [...episode.npcs, ...episode.interactables, ...episode.encounters.flatMap(item => item.monsters)];
    for (const actor of [...episode.npcs, ...episode.interactables]) {
      assert.equal(typeof actor.art, 'string', actor.id + ' needs a readable role/landmark silhouette');
      assert.ok(actor.art.length > 0);
    }
    for (const point of [...episode.spawn, episode.camp.position, episode.exit.position, ...actors.map(item => item.position)]) {
      assert.ok(Number.isInteger(point.x) && Number.isInteger(point.y));
      assert.ok(walkable(episode, point), `${episode.id}: invalid tile ${key(point)}`);
      assert.ok(accessible.has(key(point)), `${episode.id}: inaccessible tile ${key(point)}`);
      assert.ok(!occupied.has(key(point)), `${episode.id}: overlapping initial actors/landmarks at ${key(point)}`);
      occupied.add(key(point));
    }
    assert.equal(episode.spawn.length, 5);
    for (const entry of [episode, ...actors, ...episode.encounters, ...episode.objectives]) {
      assert.ok(entry.id && !allIds.has(entry.id), `duplicate content id ${entry.id}`);
      allIds.add(entry.id);
    }
  }
});

test('encounters use bounded original definitions and explicit party-size additions', () => {
  for (const monster of Object.values(MONSTER_DEFINITIONS)) {
    assert.equal(monster.source.kind, 'original');
    assert.equal(monster.source.license, 'MIT');
    assert.equal(monster.source.reviewStatus, 'unplaytested');
    assert.ok(monster.hp >= 1 && monster.hp <= 30);
    assert.ok(monster.ac >= 10 && monster.ac <= 16);
    assert.ok(monster.speedFeet > 0 && monster.speedFeet <= 40 && monster.speedFeet % 5 === 0);
    assert.deepEqual(Object.keys(monster.attrs).sort(), ['CHA', 'CON', 'DEX', 'INT', 'STR', 'WIS']);
    assert.ok(Object.values(monster.attrs).every(score => Number.isInteger(score) && score >= 1 && score <= 20));
    assert.match(monster.attack.dice, /^1d[468](?:\+[1-3])?$/);
    assert.ok(monster.attack.bonus >= 2 && monster.attack.bonus <= 5);
    if (monster.attack.rangeFeet) assert.ok(monster.attack.longRangeFeet >= monster.attack.rangeFeet);
  }
  for (const episode of CAMPAIGN.episodes) for (const encounter of episode.encounters) {
    assert.equal(encounter.balanceValidated, false);
    assert.equal(encounter.trigger.regionId, encounter.region.id);
    const { x, y, w, h } = encounter.region;
    for (const monster of encounter.monsters) {
      assert.ok(Object.hasOwn(MONSTER_DEFINITIONS, monster.definitionId));
      assert.ok(monster.minPlayers >= 2 && monster.minPlayers <= 5);
      assert.ok(monster.position.x >= x && monster.position.x < x + w);
      assert.ok(monster.position.y >= y && monster.position.y < y + h);
    }
    for (let partySize = 2; partySize <= 5; partySize++) {
      const active = encounter.monsters.filter(monster => monster.minPlayers <= partySize);
      assert.ok(active.length >= 1 && active.length <= partySize + 1);
    }
  }
});

test('all objectives and exits have executable engine references and every decision branch can finish', () => {
  for (const episode of CAMPAIGN.episodes) {
    const actors = [...episode.npcs, ...episode.interactables];
    const flags = new Set(actors.flatMap(actor => actor.choices.flatMap(choice => choice.effects.filter(effect => effect.type === 'flag').map(effect => effect.flag))));
    const encounters = new Set(episode.encounters.map(encounter => encounter.id));
    const ids = new Set(actors.map(actor => actor.id));
    for (const predicate of [episode.exit.predicate, ...episode.objectives.map(objective => objective.predicate)].flatMap(item => predicates(item))) {
      assert.ok(PREDICATE_TYPES.includes(predicate.type));
      if (predicate.type === 'flag') assert.ok(flags.has(predicate.flag), `unreachable flag ${predicate.flag}`);
      if (predicate.type === 'encounter-cleared') assert.ok(encounters.has(predicate.encounterId));
      if (predicate.type === 'npc-interacted') assert.ok(ids.has(predicate.npcId));
      if (predicate.type === 'all') assert.ok(predicate.predicates.length > 0);
    }
    const variants = actors.reduce((states, actor) => states.flatMap(state => actor.choices.map(selected => {
      assert.equal(selected.once, true);
      assert.equal(actor.choicePolicy, 'one-per-party');
      const next = { flags: new Set(state.flags), encounters, interacted: new Set([...state.interacted, actor.id]), decisions: { ...state.decisions } };
      for (const effect of selected.effects) {
        assert.ok(EFFECT_TYPES.includes(effect.type));
        if (effect.type === 'flag') next.flags.add(effect.flag);
        if (effect.type === 'decision') next.decisions[effect.key] = effect.value;
        if (effect.type === 'item') {
          assert.ok(Object.hasOwn(QUEST_ITEMS, effect.itemId));
          assert.ok(Number.isSafeInteger(effect.count) && effect.count > 0 && effect.count <= 1);
        }
      }
      return next;
    })), [{ flags: new Set(), encounters, interacted: new Set(), decisions: {} }]);
    for (const state of variants) {
      assert.ok(satisfied(episode.exit.predicate, state), `${episode.id}: a supported choice branch prevents completion`);
      for (const objective of episode.objectives) assert.ok(satisfied(objective.predicate, state), objective.id);
    }
    assert.ok(!satisfied(episode.exit.predicate, { flags: new Set(), encounters: new Set(), interacted: new Set(), decisions: {} }), 'arrival alone cannot complete the episode');
  }
});

test('private goals are bounded cooperative achievements and cannot end the campaign', () => {
  assert.equal(PRIVATE_GOALS.length, 3);
  for (const goal of PRIVATE_GOALS) {
    assert.ok(PRIVATE_GOAL_TYPES.includes(goal.predicate.type));
    assert.ok(Number.isSafeInteger(goal.predicate.target) && goal.predicate.target >= 1 && goal.predicate.target <= 2);
    assert.equal(goal.grantsVictory, false);
  }
  for (const episode of CAMPAIGN.episodes) {
    assert.ok(predicates(episode.exit.predicate).every(predicate => !PRIVATE_GOAL_TYPES.includes(predicate.type)));
  }
});

test('optional challenges have bounded server rules and traversals have accessible endpoints', () => {
  const challenges = [], crossings = [];
  for (const episode of CAMPAIGN.episodes) {
    const accessible = reachable(episode);
    const requiredFlags = new Set([episode.exit.predicate, ...episode.objectives.map(objective => objective.predicate)]
      .flatMap(item => predicates(item)).filter(item => item.type === 'flag').map(item => item.flag));
    for (const target of [...episode.npcs, ...episode.interactables]) for (const check of target.checks || []) {
      challenges.push(check);
      assert.ok(check.id && check.label.en && check.label['zh-CN']);
      assert.ok(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'].includes(check.ability));
      assert.ok(['perception', 'investigation', 'athletics', 'sleight-of-hand'].includes(check.skill));
      assert.ok(Number.isSafeInteger(check.dc) && check.dc >= 5 && check.dc <= 20);
      assert.equal(check.repeatable, false);
      if (check.tool) assert.equal(check.tool, 'thieves-tools');
      if (check.mode) assert.ok(['lock', 'trap', 'pickpocket'].includes(check.mode));
      for (const effect of [...check.onSuccess, ...(check.onFailure || [])]) {
        assert.ok(EFFECT_TYPES.includes(effect.type));
        if (effect.type === 'flag') assert.ok(!requiredFlags.has(effect.flag), 'a chance-based optional check must not block episode completion');
        if (effect.type === 'item') {
          assert.ok(Object.hasOwn(QUEST_ITEMS, effect.itemId));
          assert.equal(effect.count, 1);
        }
      }
    }
    for (const crossing of episode.traversals || []) {
      crossings.push(crossing);
      assert.ok(['climb', 'jump'].includes(crossing.kind));
      assert.equal(crossing.bidirectional, true);
      assert.ok(accessible.has(key(crossing.from)) && accessible.has(key(crossing.to)), 'normal routes must remain available');
      assert.ok(crossing.distanceFeet >= Math.max(Math.abs(crossing.from.x - crossing.to.x), Math.abs(crossing.from.y - crossing.to.y)) * 5);
      assert.ok(Number.isSafeInteger(crossing.distanceFeet) && crossing.distanceFeet <= 60);
    }
  }
  assert.equal(challenges.length, 3);
  assert.ok(challenges.some(check => check.tool === 'thieves-tools' && check.mode === 'lock'));
  assert.equal(crossings.length, 2);
});

test('original content avoids legacy names and records generated art without claiming human acceptance', () => {
  const content = JSON.stringify([CAMPAIGN, MONSTER_DEFINITIONS]);
  assert.doesNotMatch(content, /Phandelver|Phandalin|Gundren|Sildar|Cragmaw|Glasstaff|Nezznar|凡达林|凡杜尔|冈德伦|西达尔|黑蜘蛛|回声波洞穴/i);
  for (const episode of CAMPAIGN.episodes) {
    const image = new URL('../../public' + episode.illustration.asset, import.meta.url);
    assert.ok(existsSync(image));
    assert.equal(episode.illustration.status, 'produced');
    assert.equal(episode.illustration.review.humanArtDirection, 'pending');
    assert.equal(episode.illustration.review.playtest, 'pending');
    const sources = JSON.parse(readFileSync(new URL('../../public' + episode.illustration.source.manifest, import.meta.url)));
    assert.ok(sources.aiGenerated.some(asset => asset.id === episode.illustration.source.assetId));
  }
  assert.equal(CAMPAIGN.playtestStatus, 'not-yet-observed');
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(CAMPAIGN)));
});
