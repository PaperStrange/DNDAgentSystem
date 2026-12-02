import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCampaignSimulation } from '../../tools/campaign-sim.mjs';

for (const players of [2, 5]) for (const branch of [0, 1]) {
  test(`${players} players complete all four episodes with civic choice branch ${branch}, durable restart, and exactly-once milestones`, () => {
    const result = runCampaignSimulation({ players, branch, seed: 421 + branch });
    assert.equal(result.ok, true);
    assert.equal(result.episodes.length, 4);
    assert.equal(result.combatCount, 7);
    assert.ok(result.reconnectCount >= 11);
    assert.ok(result.commandCount > 100);
    assert.ok(result.episodes.every(episode => episode.survivors === players));
    assert.deepEqual(result.finalLevels, Array(players).fill(3));
  });
}
