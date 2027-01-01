# Beyond Reedwake · v4

Working branch `codex/lantern-road-v4-beyond-reedwake` builds on [v3](https://github.com/PaperStrange/DNDAgentSystem/pull/3) at `092d38c`. Keep all previous branches, pull requests and recovery histories intact. See the [plan](../plans/beyond-reedwake.md) and [automatic backup procedure](reedwake-backup.md).

Before resuming, inspect `git status -sb`, `git log -4 --oneline` and `npm run backup:status`. Compare the working copy, `refs/lantern-road-v4/last` and `codex/lantern-road-v4-recovery`. Recover any interrupted edits before restarting `npm run backup:watch`. Use offline tests with disposable data. Publish only reviewed game evidence and stop temporary servers.

## Recovery and implementation

[Draft PR #4](https://github.com/PaperStrange/DNDAgentSystem/pull/4) is stacked on v3. An interruption left the product branch at `c021c53` and the newest recovery tree at `8fc5f37`. The working copy matched all 21 changed files in that snapshot, including the eight untracked files. The watcher resumed on v4 only.

Gameplay commit `fa47610` implements the landscapes, 15 articulated residents and creatures, reactive landmarks, objective guidance and bilingual decision history. The visual pass fixed bridge occlusion in software 3D, foreground obstructions around the party and stale goal markers in the overview. Each of the 24 public goals is locatable when active.

## Review build

[Review the gameplay](../design/evidence/beyond-reedwake/) or follow the [local instructions](../../README.md#run-locally). The prologue is available in solo. Use a saved cooperative party for the remaining chapters. A local free pilot can exercise the pack.

- Node 24 ran 497 tests with zero failures or skips. Type checking, content validation and the workflow self-tests passed.
- `npm run test:chapters` passed twelve Chromium sessions. The harness uses disposable saves from a three-player campaign and covers both rendering paths, a normal move, goal focus, a story action for each location, rejoining, each camp and the Chinese chronicle. The recording path waits for a frame after camera input when animations are enabled.
- Use the [GitHub checks](https://github.com/PaperStrange/DNDAgentSystem/pull/4/checks) for current CI results. The recovery branch stores a separate history. Compare tree IDs for a clean handoff and confirm that the recovery commit’s `Reedwake-Base` trailer names the published product tip.

Leave the PR in draft. First-time player feedback, preference testing and physical device performance remain open. The backup watcher is opt-in for each development session. There is no background process required to play.
