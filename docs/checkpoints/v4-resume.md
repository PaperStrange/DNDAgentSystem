# Beyond Reedwake · v4

Working branch `codex/lantern-road-v4-beyond-reedwake` builds on [v3](https://github.com/PaperStrange/DNDAgentSystem/pull/3) at `092d38c`. Keep all previous branches, pull requests and recovery histories intact. See the [plan](../plans/beyond-reedwake.md) and [automatic backup procedure](reedwake-backup.md).

Before resuming, inspect `git status -sb`, `git log -4 --oneline` and `npm run backup:status`. Compare the working copy, `refs/lantern-road-v4/last` and `codex/lantern-road-v4-recovery`. Recover any interrupted edits before restarting `npm run backup:watch`. Use offline tests with disposable data. Publish only reviewed game evidence and stop temporary servers.

## Recovery and implementation

[Draft PR #4](https://github.com/PaperStrange/DNDAgentSystem/pull/4) is stacked on v3. An interruption left the product branch at `c021c53` and the newest recovery tree at `8fc5f37`. The working copy matched all 21 changed files in that snapshot, including the eight untracked files. The watcher resumed on v4 only.

Gameplay commit `fa47610` implements the landscapes, 15 articulated residents and creatures, reactive landmarks, objective guidance and bilingual decision history. The visual pass fixed bridge occlusion in software 3D, foreground obstructions around the party and stale goal markers in the overview. Each of the 24 public goals is locatable when active.

## Offline review copy

The original MP4 and source ZIP were readable on the development machine. Links to that machine did not work in every client. [Play or watch](../../README.md#play-or-watch) now points to public downloads with a separate ZIP for the free prologue. The 1440 × 900 video is the original 55-second edit. The source archive includes the portable game and omits the legacy screenshot directory.

After changing the client, rules or assets, run `npm run build:portable` and review the ZIP and checksum file in `docs/design/evidence/beyond-reedwake/`. The watcher captures the generator and source. Generated downloads enter the recovery tree after publication of the product commit. Run `npm run test:portable` for an offline playthrough from the extracted ZIP. The build includes the public campaign catalog and only the prologue's playable content. It never reads a player database.

The offline Chromium journey reached camp, exported the promise and reply, replayed, switched views, lost WebGL and moved again with software rendering. It also checked sound, both languages, narrow screens and unsolicited requests. A ZIP can be tested independently using `DND_PORTABLE_ZIP=/path/to/Play-Reedwake.zip node tools/showcase-smoke.mjs --portable`. Compare a public download with its recorded SHA-256 before running it.

## Review build

[Review the gameplay](../design/evidence/beyond-reedwake/) or follow the [local instructions](../../README.md#run-locally). The prologue is available in solo. Use a saved cooperative party for the remaining chapters. A local free pilot can exercise the pack.

- Node 24 ran 497 tests with zero failures or skips. Type checking, content validation and the workflow self-tests passed.
- `npm run test:chapters` passed twelve Chromium sessions. The harness uses disposable saves from a three-player campaign and covers both rendering paths, a normal move, goal focus, a story action for each location, rejoining, each camp and the Chinese chronicle. The recording path waits for a frame after camera input when animations are enabled.
- Use the [GitHub checks](https://github.com/PaperStrange/DNDAgentSystem/pull/4/checks) for current CI results. The recovery branch stores a separate history. Compare tree IDs for a clean handoff and confirm that the recovery commit’s `Reedwake-Base` trailer names the published product tip.

Leave the PR in draft. First-time player feedback, preference testing and physical device performance remain open. The backup watcher is opt-in for each development session. There is no background process required to play.
