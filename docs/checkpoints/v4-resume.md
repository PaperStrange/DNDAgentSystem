# Beyond Reedwake · v4

Working branch `codex/lantern-road-v4-beyond-reedwake` builds on [v3](https://github.com/PaperStrange/DNDAgentSystem/pull/3) at `092d38c`. Keep all previous branches, pull requests and recovery histories intact. See the [plan](../plans/beyond-reedwake.md) and [automatic backup procedure](reedwake-backup.md).

Before resuming, inspect `git status -sb`, `git log -4 --oneline` and `npm run backup:status`. Compare the working copy, `refs/lantern-road-v4/last` and `codex/lantern-road-v4-recovery`. Recover any interrupted edits before restarting `npm run backup:watch`. Use offline tests with disposable data. Publish only reviewed game evidence and stop temporary servers.

## In progress

Implementing chapter-specific landscapes, interactive landmarks, cast and objective guidance. Verify both rendering paths, rejoin and chapter progression before the handoff.
