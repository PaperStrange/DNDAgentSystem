# Recovering development work beyond Reedwake

Interrupted browser tests first left a replay fix, a renderer optimization, a software art pass and part of a multiplayer test on disk. During a later interruption on 2026-12-30, the watcher pushed two more uncommitted files to GitHub at `1abe3d4`. The next session restored that snapshot in an empty directory, verified its Git objects, compared both files byte for byte and ran the eight recovery tests present in that copy. The untracked gameplay recordings survived in this workspace and needed separate review before publication.

The product branch is `codex/lantern-road-v4-beyond-reedwake`. This version starts from [draft PR #3](https://github.com/PaperStrange/DNDAgentSystem/pull/3). Its local and remote backup pointers are independent of v3. The separate [recovery branch](https://github.com/PaperStrange/DNDAgentSystem/tree/codex/lantern-road-v4-recovery) can contain untested work. It is an append-only chain of Git trees that can be inspected independently. Never merge that branch into the product.

## Start a work session

1. Run `git status -sb`, `git log -4 --oneline` and `npm run backup:status`. Check the [resume record](v4-resume.md). A dirty worktree or a newer local snapshot can contain the only copy of a change.
2. Inspect and recover missing work as described below. Run `npm run backup:watch` in a second terminal during active development on the product branch. It runs immediately, checks the working tree every 30 seconds and verifies an ordinary fast-forward push to the recovery branch every ten minutes. It exits after five hours. Ctrl+C or SIGTERM requests a last sync. Use `npm run backup` at a handoff or before a long test.
3. Keep the resume record current. Commit and push reviewed changes separately. Recheck the recovery status after the final sync. Restart the watcher after a workspace restart. The game server, normal installs and playing the game never start a watcher.

An unchanged snapshot produces no new commit. Unsent snapshots stay in `refs/lantern-road-v4/last` until a subsequent sync. If a different worker advances the recovery branch, a push is refused. Inspect both histories instead of force-pushing. The timer needs a running workspace. A hard shutdown can lose the latest interval and a network outage can extend that window. There is no dependency on reading a subscription quota.

## Recover without replacing the working tree

Fetch both branches, even in a single-branch clone. Use a fresh destination for the detached checkout.

```sh
git fetch --no-tags origin refs/heads/codex/lantern-road-v4-beyond-reedwake:refs/remotes/origin/codex/lantern-road-v4-beyond-reedwake refs/heads/codex/lantern-road-v4-recovery:refs/remotes/origin/codex/lantern-road-v4-recovery
snap=refs/remotes/origin/codex/lantern-road-v4-recovery
git log -5 --format='%h %s' "$snap"
git log -5 --format='%h %s' refs/lantern-road-v4/last  # if available
base=$(git show -s --format='%(trailers:key=Reedwake-Base,valueonly)' "$snap")
git diff --stat "$base" "$snap"
git diff --stat origin/codex/lantern-road-v4-beyond-reedwake "$snap"
git worktree add --detach ../reedwake-inspect "$snap"
```

Choose the local ref or any previous snapshot SHA for `snap` if it contains newer work. Review the change relative to its recorded product base. Compare each missing file with both the current disk and the latest product branch. Apply only the needed changes on the product branch and rerun checks. If the CLI detects unrecovered edits in a **fresh** clone, first preserve or reconcile them, then initialize the absent local pointer with `git update-ref refs/lantern-road-v4/last "$snap" ""`. The empty expected value refuses to replace an existing pointer. Never run that command over divergent local history.

## What gets backed up

The snapshot starts with the published v4 tree and captures eligible **working copies**, including new files and deletions. See the allowlist in [the tool](../../tools/reedwake-backup.mjs). It includes campaign and comparison code, the server entry point, focused tests and tools, selected documentation, package files, Blender scripts in `tools/reedwake/` and GLB models and WebP portraits in `public/assets/campaign/reedwake/`. The real staging area stays intact. A separately staged variant of the same file is not saved. A temporary index, atomic local ref update and explicit destination keep PR history and earlier branches separate.

The watcher excludes changes to saves, account data, environment files, local config, recordings, screenshots, traces, logs and unrelated untracked files. Reviewed media already committed and pushed on the product branch stays in the base tree. Symlinks, files over 8 MiB and recognizable private-key or credential patterns are skipped. These checks are limited. Keep sensitive material out of source files. Review new media and out-of-scope files manually and commit them on the product branch when intended. Use the application's [operations documentation](../reconstruction/operations.md) for player data.

Run `node --test tests/campaign/reedwake-backup.test.mjs` for a disposable local recovery drill. It covers additions, partial staging, deletion, offline catch-up, prior versions, exclusions, fresh clones, unpublished changes, competing writers, the five-hour schedule, network latency and the final flush.
