import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCampaignSimulation } from '../../tools/campaign-sim.mjs';

const cases = [
  { composition: ['fighter', 'cleric'], seed: 421, branch: 0 },
  { composition: ['rogue', 'cleric'], seed: 730, branch: 1 },
  { composition: ['fighter', 'rogue'], seed: 842, branch: 0 },
  { composition: ['fighter', 'rogue', 'cleric'], seed: 901, branch: 1 },
  { composition: ['fighter', 'rogue', 'cleric', 'rogue'], seed: 1224, branch: 0 },
  { composition: ['fighter', 'rogue', 'cleric', 'fighter', 'cleric'], seed: 422, branch: 1 },
];
const matrixResults = [];
for (const scenario of cases) {
  const players = scenario.composition.length;
  test(`${scenario.composition.join('/')} completes all four episodes with seed ${scenario.seed}, durable restart, and exactly-once milestones`, () => {
    const result = runCampaignSimulation({ players, ...scenario });
    matrixResults.push(result);
    assert.equal(result.ok, true);
    assert.equal(result.episodes.length, 4);
    assert.equal(result.combatCount, 7);
    assert.ok(result.reconnectCount >= 11);
    assert.ok(result.commandCount > 100);
    assert.ok(result.episodes.every(episode => episode.survivors === players));
    assert.deepEqual(result.finalLevels, Array(players).fill(3));
    assert.ok(result.chronicleEvents > 100);
    assert.equal(result.episodes[0].checks.length, 1);
    assert.equal(result.episodes[2].checks.length, 1);
    assert.deepEqual(result.episodes[2].traversals, ['gallery-ladder']);
    assert.deepEqual(result.episodes[3].traversals, ['terrace-handholds']);
    if (scenario.composition.includes('rogue')) {
      assert.ok(result.episodes[3].usedFeatures.includes('fast-hands'), 'the rescue latch must exercise the earned Thief bonus-action feature');
      assert.equal(result.episodes[3].checks.length, 1);
    }
  });
}

test('the fixed matrix exercises later class features through actual final-episode actions', () => {
  assert.equal(matrixResults.length, cases.length);
  const used = new Set(matrixResults.flatMap(result => result.episodes[3].usedFeatures));
  for (const feature of ['steady-aim', 'fast-hands', 'divine-spark', 'preserve-life', 'second-wind', 'action-surge']) {
    assert.ok(used.has(feature), feature + ' must be exercised in a complete journey');
  }
  assert.ok(matrixResults.some(result => result.waitCommands > 0), 'eligible overnight rests must use the real world clock');
});
