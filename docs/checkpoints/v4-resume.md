# Beyond Reedwake · v4

Working branch `codex/lantern-road-v4-beyond-reedwake` builds on [v3](https://github.com/PaperStrange/DNDAgentSystem/pull/3) at `092d38c`. Keep all previous branches, pull requests and recovery histories intact. See the [plan](../plans/beyond-reedwake.md) and [automatic backup procedure](reedwake-backup.md).

Before resuming, inspect `git status -sb`, `git log -4 --oneline` and `npm run backup:status`. Compare the working copy, `refs/lantern-road-v4/last` and `codex/lantern-road-v4-recovery`. Recover any interrupted edits before restarting `npm run backup:watch`. Use offline tests with disposable data. Publish only reviewed game evidence and stop temporary servers.

## Verification in progress

[Draft PR #4](https://github.com/PaperStrange/DNDAgentSystem/pull/4) is stacked on v3. An interruption left the product branch at `c021c53` and the newest recovery tree at `8fc5f37`. The working copy matched all 21 changed files in that snapshot, including the eight untracked files. The watcher resumed on v4 only.

The three landscapes, 15 articulated characters and creatures, reactive story objects, public goal guidance and bilingual decision history are implemented. A first pass of 497 tests passed. The second visual pass fixed bridge occlusion in software 3D, visible obstructions around the party and goal markers on the overview. Verify with `npm run test:chapters`, inspect the captures and check the workflow on the product tip. Finish media, archive and fresh recovery checks before handoff.
