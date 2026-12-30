import test from 'node:test';
import assert from 'node:assert/strict';
import { getEpisode, reedwakeReplies } from '../../server/campaign/content.mjs';
import { applyAction, createCampaignGame, hasLineOfSight, snapshotGame } from '../../server/campaign/engine.mjs';
import { REEDWAKE, SOLO_MEMBERS, reedwakePreview } from '../../public/shared/reedwake.mjs';
import { renderCampaignEvent } from '../../public/shared/campaign-messages.mjs';
import { paths, sight } from '../../tools/campaign-navigation.mjs';

const start = () => createCampaignGame({ campaignId: 'crossing-test', members: SOLO_MEMBERS, seed: 421 });
const [fighter, rogue, cleric] = SOLO_MEMBERS.map(member => member.id);
const move = (x, y) => ({ type: 'move', x, y });
const talk = (targetId, choiceId) => ({ type: 'interact', targetId, choiceId });
function act(game, memberId, action) {
  const result = applyAction(game, memberId, action);
  assert.ok(result.ok, JSON.stringify({ action, code: result.code }));
  return result.game;
}

test('the local lobby and playable game share public terrain, character starts and landmarks only', () => {
  const lobby = reedwakePreview(undefined, rogue);
  const game = snapshotGame(start(), rogue);
  assert.equal(lobby.me.id, rogue);
  assert.equal(lobby.contentRevision, 2);
  assert.equal(game.contentRevision, 2);
  assert.deepEqual(lobby.map.rows, game.map.rows);
  assert.deepEqual(lobby.map.camp, game.map.camp);
  assert.deepEqual(lobby.map.exit, game.map.exit);
  assert.deepEqual(lobby.map.rows.filter(row => row.includes('=')), ['#.####...===........#', '#........====.###...#']);
  assert.ok(lobby.map.rows.filter(row => row.includes('~')).every(row => /~{3,6}/.test(row)));
  for (const [field, items] of [['actors', lobby.actors], ['npcs', lobby.npcs], ['interactables', lobby.interactables]]) {
    for (const item of items) {
      const actual = game[field].find(a => a.id === item.id);
      assert.deepEqual(item.position, actual.position);
      assert.deepEqual(item.name, actual.name);
      assert.equal(item.hp, actual.hp);
      assert.equal(item.art, actual.art);
      assert.equal(item.choices, undefined);
    }
  }
  assert.equal(lobby.actionCatalog, undefined);
  assert.equal(lobby.privateGoal, undefined);
  assert.equal(lobby.actors.length, 3);
  lobby.me.position.x = 50;
  lobby.npcs[0].position.y = 100;
  assert.deepEqual(reedwakePreview().actors[1].position, game.me.position);
  assert.deepEqual(REEDWAKE.npcs[0].position, game.npcs[0].position);
  const duplicate = reedwakePreview([{ id: 'a', presetId: 'rogue' }, { id: 'b', presetId: 'rogue' }], 'b');
  assert.deepEqual(duplicate.actors.map(a => a.classId), ['rogue', 'rogue']);
  assert.equal(duplicate.me.id, 'b');
});

test('unversioned saves keep the narrow river, equipment and an interrupted movement through old land', () => {
  const game = start();
  delete game.contentRevision;
  const actor = game.actors[0], enemy = game.actors.find(a => a.kind === 'monster');
  actor.position = { x: 11, y: 11 };
  actor.droppedWeapon = { id: 'greatsword', position: { x: 12, y: 11 } };
  enemy.position = { x: 12, y: 10 };
  enemy.turn.actions = 0;
  enemy.turn.movementFeet = 5;
  Object.assign(game, {
    phase: 'combat', encounterId: enemy.encounterId, turnActorId: enemy.id, turnId: 1, round: 1,
    initiative: [enemy.id, fighter, rogue, cleric], initiativeIndex: 0, initiativeStarted: true,
    reaction: { id: 'saved', type: 'opportunity', memberId: fighter, targetId: enemy.id },
    pendingMove: { actorId: enemy.id, ignoredReactors: [fighter], path: [{ x: 13, y: 10, cost: 5 }] },
  });
  const restored = JSON.parse(JSON.stringify(game));
  const original = snapshotGame(restored, fighter);
  assert.equal(original.contentRevision, 1);
  assert.deepEqual(original.map.rows, getEpisode('crossing-light', 1).map);
  for (const { x, y } of [actor.position, actor.droppedWeapon.position, enemy.position, game.pendingMove.path[0]]) {
    assert.equal(original.map.rows[y][x], '.');
    assert.equal(getEpisode(0, 2).map[y][x], '~');
  }
  assert.deepEqual(original.me.droppedWeapon, actor.droppedWeapon);
  assert.equal(hasLineOfSight(restored, { x: 9, y: 10 }, enemy.position), true);
  assert.equal(sight(original, { x: 9, y: 10 }, enemy.position), true);
  assert.equal(hasLineOfSight(restored, { x: 5, y: 2 }, { x: 9, y: 2 }), false);
  const resumed = act(restored, fighter, { type: 'reaction', reactionId: 'saved', accept: false });
  assert.equal(resumed.pendingMove, null);
  assert.equal(resumed.reaction, null);
  assert.deepEqual(resumed.actors.find(a => a.id === enemy.id).position, { x: 13, y: 10 });
  assert.deepEqual(resumed.chronicle.find(e => e.key === 'rules.move').args.to, { x: 13, y: 10 });
  assert.equal(Object.hasOwn(resumed, 'contentRevision'), false, 'reads and actions never migrate old saves');
});

test('committed routes trace every step, stop at the encounter, and allow sight across water', () => {
  const game = start();
  const road = snapshotGame(game, fighter);
  const from = { x: 7, y: 7 }, to = { x: 13, y: 7 };
  assert.equal(sight(road, from, to), true);
  assert.equal(hasLineOfSight(game, from, to), true);
  assert.equal(sight(road, { x: 5, y: 2 }, { x: 15, y: 2 }), false);
  assert.equal(applyAction(game, fighter, move(8, 7)).code, 'INVALID_PATH');
  const destinations = paths(road, road.me);
  assert.ok(!destinations.some(d => d.point.x === 8 && d.point.y === 7));
  for (let y = 4; y <= 7; y++) for (let x = 12; x <= 18; x++) assert.equal(road.map.rows[y][x], '.');
  for (const bridge of [5, 9]) {
    const approach = start();
    approach.actors[0].position = { x: 8, y: bridge };
    const moved = act(approach, fighter, move(13, bridge));
    const steps = moved.chronicle.filter(line => line.key === 'rules.move');
    const xs = bridge === 5 ? [9, 10, 11, 12] : [9, 10, 11, 12, 13];
    assert.deepEqual(steps.map(step => step.args.to), xs.map(x => ({ x, y: bridge })));
    assert.ok(steps.every(step => step.args.id === fighter && step.args.cost === 5));
    assert.deepEqual(moved.actors[0].position, steps.at(-1).args.to);
    assert.equal(moved.phase, bridge === 5 ? 'combat' : 'exploration');
    if (bridge === 9) assert.equal(moved.rngState, approach.rngState);
  }
});

test('the charter changes authored replies and the camp summary without a new event or roll', () => {
  const original = start();
  original.actors[0].position = { x: 3, y: 3 };
  original.actors[2].position = { x: 5, y: 9 };
  const replies = new Set(), summaries = new Set();
  for (const [choiceId, charter] of [['shared-oil', 'share'], ['watched-reserve', 'steward']]) {
    const choice = talk('p0-keeper', choiceId);
    const spoken = act(original, fighter, choice);
    assert.equal(spoken.logSequence, original.logSequence + 1);
    assert.equal(spoken.decisions['road-charter'], charter);
    assert.equal(applyAction(spoken, rogue, choice).ok, false);
    const listened = act(spoken, cleric, talk('p0-cook', 'listen-to-tavi'));
    assert.equal(listened.rngState, original.rngState);
    const events = listened.chronicle.filter(e => e.key === 'story.choice');
    assert.equal(events.length, 2);
    assert.equal(events[0].args.targetId, 'p0-keeper');
    assert.equal(events[0].args.choiceId, choiceId);
    for (const event of events) {
      const choices = reedwakeReplies(listened, event.args.targetId, event.args.choiceId);
      assert.deepEqual(event.reply, choices[0].text);
      assert.ok(choices.length > 1 && choices.every(line => line.text.en && line.text['zh-CN']));
      replies.add(event.reply.en);
      for (const locale of ['en', 'zh-CN']) {
        const journal = renderCampaignEvent(event, locale);
        assert.ok(journal.includes(event.text[locale]) && journal.includes(event.reply[locale]));
      }
    }
    const carrying = act(listened, cleric, talk('p0-ember', 'carry-the-ember'));
    assert.equal(carrying.chronicle.at(-1).reply, undefined);
    assert.equal(carrying.supplies.shared_ember, 1);
    assert.equal(snapshotGame(carrying, fighter).episode.outro, undefined);
    carrying.flags.push('p0-lamp');
    carrying.clearedEncounters.push('p0-rushes');
    carrying.actors[0].position = { x: 18, y: 9 };
    const completed = act(carrying, fighter, { type: 'interact', targetId: 'exit' });
    const camp = snapshotGame(completed, fighter);
    const end = camp.chronicle.find(entry => entry.key === 'episode.complete');
    assert.equal(camp.phase, 'camp');
    assert.deepEqual(camp.episode.outro, getEpisode(0).outro);
    assert.deepEqual(camp.episode.outro, end.text);
    assert.deepEqual(camp.episode.summary, end.args.summary);
    assert.match(renderCampaignEvent(end, 'en'), charter === 'share' ? /common jar/ : /first watch/);
    assert.ok(renderCampaignEvent(end, 'zh-CN').includes(camp.episode.summary['zh-CN']));
    summaries.add(camp.episode.summary.en);
    assert.deepEqual(snapshotGame(JSON.parse(JSON.stringify(completed)), fighter).episode, camp.episode);
  }
  assert.equal(replies.size, 4);
  assert.equal(summaries.size, 2);
});
