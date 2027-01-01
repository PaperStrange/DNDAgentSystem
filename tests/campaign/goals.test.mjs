import test from 'node:test';
import assert from 'node:assert/strict';
import { goalGuide, readyForExit, campMemories } from '../../public/js/campaign/goals.mjs';
import { MESSAGES } from '../../public/js/campaign/i18n.mjs';
import { SOLO_MEMBERS } from '../../public/shared/reedwake.mjs';
import { createCampaignGame, applyAction, snapshotGame, advanceCampaign } from '../../server/campaign/engine.mjs';
import { CAMPAIGN } from '../../server/campaign/content.mjs';

const member = SOLO_MEMBERS[0].id;
function fixture(index) {
  let game = createCampaignGame({ campaignId: 'goals', members: SOLO_MEMBERS, seed: 231 });
  for (let i = 0; i < index; i++) {
    game.phase = 'camp';
    game.completedEpisodes.push(CAMPAIGN.episodes[i].id);
    game = advanceCampaign(game).game;
  }
  return game;
}

function checkBilingual(key) {
  assert.ok(MESSAGES.en[key], 'missing English ' + key);
  assert.match(MESSAGES['zh-CN'][key], /[\u4e00-\u9fff]/, 'missing Chinese ' + key);
}

test('all public objectives point to the matching story site or encounter in the current snapshot', () => {
  for (const [index, chapter] of CAMPAIGN.episodes.entries()) {
    const view = snapshotGame(fixture(index), member);
    const copy = structuredClone(view);
    const guide = goalGuide(view);
    assert.deepEqual(view, copy);
    assert.equal(guide.rows.length, chapter.objectives.length);
    assert.equal(readyForExit(view), false);
    for (const { objective, target, hint } of guide.rows) {
      const { predicate } = chapter.objectives.find(o => o.id === objective.id);
      assert.ok(target?.position, objective.id);
      assert.equal(objective.complete, false);
      checkBilingual(hint);
      if (predicate.type === 'encounter-cleared') {
        assert.equal(target.encounterId, predicate.encounterId);
        assert.equal(target.kind, 'monster');
      } else {
        const criteria = predicate.predicates || [predicate];
        const effects = target.choices.flatMap(choice => choice.effects);
        assert.ok(criteria.some(condition => effects.some(effect => effect.flag === condition.flag)), objective.id);
      }
    }
    assert.deepEqual(goalGuide({ ...view, privateGoal: null, chronicle: [], decisions: {} }), guide);
    for (const obj of view.objectives) obj.complete = true;
    assert.equal(readyForExit(view), true);
    const full = goalGuide(view);
    assert.equal(full.next, undefined);
    assert(full.rows.every(row => !row.target));
  }
});

test('the clock dial and the three lanterns advance on actual interactions, including a teammate acting out of order', () => {
  for (const [index, goalId, ids] of [
    [2, 'p2-mountain', ['p2-apprentice', 'p2-night-window']],
    [3, 'p3-lanterns', ['p3-west-light', 'p3-middle-light', 'p3-east-light']],
  ]) {
    for (const order of [ids, [...ids].reverse()]) {
      let game = fixture(index);
      for (let done = 0; done <= ids.length; done++) {
        const view = snapshotGame(game, member);
        const row = goalGuide(view).rows.find(r => r.objective.id === goalId);
        assert.deepEqual([row.done, row.total], [done, ids.length]);
        const pending = ids.filter(id => !order.slice(0, done).includes(id));
        assert.equal(row.target?.id, pending[0]);
        assert.equal(row.objective.complete, !pending.length);
        if (!pending.length) break;
        checkBilingual(row.hint);
        const target = [...view.interactables, ...view.npcs].find(site => site.id === order[done]);
        const friend = game.actors[1];
        friend.position = { ...target.position };
        const result = applyAction(game, friend.id, { type: 'interact', targetId: target.id, choiceId: target.choices[0].id });
        assert.ok(result.ok, target.id);
        game = result.game;
      }
    }
  }
});

test('enemy guidance follows a living member of the right encounter, including after movement and casualties', () => {
  const view = snapshotGame(fixture(3), member);
  const [first, second] = view.actors.filter(a => a.encounterId === 'p3-windbreak');
  const locate = () => goalGuide(view).rows.find(r => r.objective.id === 'p3-sentinel').target;
  first.position = {x: 23, y: 4};
  second.position = {x: 4, y: 13};
  assert.equal(locate(), second);
  second.dead = true;
  assert.equal(locate(), first);
  first.position = {x: 20, y: 8};
  view.encounterId = first.encounterId;
  assert.deepEqual(goalGuide(view).next.target.position, first.position);
  first.hp = 0;
  assert.equal(locate(), undefined);
  assert(!readyForExit(view));
});

test('missing public location data does not create a destination or make an early exit available', () => {
  const view = snapshotGame(fixture(0), member);
  view.interactables = [];
  const guide = goalGuide(view);
  assert.equal(guide.rows.find(r => r.objective.id === 'p0-carry').target, undefined);
  assert.equal(guide.next.target.id, 'p0-keeper');
  view.objectives = [];
  assert(!readyForExit(view));
});

test('decision recaps show only recorded choices, and recall the journey in order at the last fire', () => {
  const choices = CAMPAIGN.episodes.flatMap(episode => episode.npcs.flatMap(npc =>
    npc.choices.flatMap(choice => choice.effects.filter(effect => effect.type === 'decision'))));
  const game = snapshotGame(fixture(3), member);
  const distinct = new Set();
  for (const { key, value } of choices) {
    game.decisions[key] = value;
    assert.deepEqual(campMemories(game), []);
    const memories = campMemories({ ...game, phase: 'ended' });
    const message = memories.find(memory => memory.key === key).message;
    checkBilingual(message);
    distinct.add(message);
  }
  assert.equal(distinct.size, choices.length);
  assert.deepEqual(campMemories({ ...game, phase: 'ended' }).map(m => m.key),
    ['road-charter', 'orchard-route', 'rain-allocation', 'road-pattern']);
  const camp = { ...game, episode: CAMPAIGN.episodes[1], phase: 'camp' };
  assert.deepEqual(campMemories(camp).map(m => m.key), ['orchard-route']);
  camp.decisions['orchard-route'] = 'unknown';
  assert.deepEqual(campMemories(camp), []);
});
