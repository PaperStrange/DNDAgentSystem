# Original content and simulation handoff

Work paused for the requested draft PR checkpoint. Art design and core systems retain equal acceptance weight.

## Saved content

`server/campaign/content.mjs` exports `CAMPAIGN`, `getEpisode`, `MONSTER_DEFINITIONS`, `QUEST_ITEMS`, `PRIVATE_GOALS`, `TERRAIN_LEGEND`, and predicate/effect allowlists. `public/shared/campaign-content.mjs` exports the safe public summary and locale helpers.

The four original bilingual episodes are the ferry-light prologue, walking raft orchard, municipal rain clockhouse, and mountain sky-seed vigil. They contain 4 reachable maps, 11 NPCs, 12 landmarks, 7 encounters, 7 authored creature definitions, 4 persistent civic decisions, 3 cooperative private goals, and 4 quest items. Creatures are authored bounded game content, not certified encounter balance. All session durations are estimates marked unvalidated.

Content contracts matter: `exit` and `camp` use a nested `position`; encounter entries use `definitionId`, `position`, and optional `minPlayers`. The engine must filter additions by actual party size. Choices are once-only per party; they must not duplicate items or overwrite contradictory decisions. Narrative text never supplies executable rules.

Originality and exact official SRD attribution are in `docs/reconstruction/campaign-originality.md` and `srd-attribution.md`. Generated static illustration references now point at the saved panorama; no claim of human art approval is made.

## Saved real campaign harness

`tools/campaign-sim.mjs` runs a tactical client against the real `CampaignService`, real engine, real SQLite storage and explicitly free pilot mode. It supplies a deterministic seed through the engine's supported creation option. All movement, attacks, spells, features, choices, rests and advancement use actual service commands; it does not edit gameplay state to force victories.

`tests/campaign/playthrough.test.mjs` covers 2/5 players and both civic-choice branches. Each run visits all four episodes and seven encounters, closes/reopens SQLite during encounters and episode endings, checks private-goal filtering, rejects repeated choices, and verifies exactly-once advancement/resource deltas. An earlier run passed all four scenarios in about25 seconds. See the parent checkpoint's validation record for the final frozen-tree run; later engine changes can invalidate earlier passes.

## Next work

- Rerun after any engine fix; investigate actual failures rather than weakening assertions or forcing outcomes.
- Test additional party compositions and seeds. The current two-person baseline is Fighter+Cleric; the five-person baseline includes all three classes. Automated success does not prove the adventure is balanced or enjoyable.
- Finish the reviewer/guided-session packet. Assign two revised-rules reviewers the matrix and reproducible examples; separately observe newcomers. Record reaction interruptions, unclear choices, turn waiting, failures and completion time. Do not mark these sessions done without participants.
- Inspect each full episode's environmental storytelling and visual coherence in play with the art/UI workstream.
- Validate authored choices and continuity with real groups, including whether the private cooperative promises are understandable and satisfying.

No external playtest, duration measurement, balance sign-off, or original-content legal review has been claimed.
