# Reedwake v3 resumption record

Work continues on `codex/lantern-road-v3-reedwake`, stacked on [v2](https://github.com/PaperStrange/DNDAgentSystem/pull/2) at `a3044395c12b6f9a9a6ffcb1454c51bcb88118c0`. Keep the original branches and both prior PRs intact. See the [milestone plan](../plans/reedwake-showcase.md).

## First checkpoint

The locked Three.js model loader and its two utilities are available locally. The base v2 build had 435 passing tests. V3 verification is pending. The work streams are character models and portraits, rules and session compatibility, interface and input, and world rendering, sound, optional dialogue and integration. Next integrate the game and renderer and exercise the full milestone.

## Recovery

Inspect `git status --short --branch` and `git log -5 --oneline` before making changes. Preserve any uncommitted work. On a new checkout select the v3 branch and install dependencies with `npm ci --ignore-scripts --no-audit --no-fund` under Node 22.13+ and `npx playwright install chromium`. Use isolated temporary data directories and `DND_OFFLINE=1` for checks. Run `npm test`, `npm run typecheck`, `npm run validate:content`, and the journey and browser jobs from the CI workflow. Store only public gameplay evidence. Stop temporary servers after checks and leave deployment to the owner.

Remote checkpoints let a later session continue from the branch. This file cannot schedule a session or read the account usage window.
