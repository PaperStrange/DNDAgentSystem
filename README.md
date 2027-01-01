# The Lantern Road · 灯火之路

Bring a ferry home at dusk. Ask Oru who should keep the oil, carry the ember across Reedwake and face the Wicklings on the far bank. Play the free prologue on your own or start a saved campaign with a party of **2–5 players**. The campaign continues through the Walking Orchard, Rain Clockhouse and Sky Seed Vigil. English and Simplified Chinese are available throughout.

This is **v4 · Beyond Reedwake** on [draft PR #4](https://github.com/PaperStrange/DNDAgentSystem/pull/4). It builds on [v3](https://github.com/PaperStrange/DNDAgentSystem/pull/3). See the [chapter plan](docs/plans/beyond-reedwake.md) and [implementation record](docs/reconstruction/implementation-status.md).

## Play or watch

[**Download the offline prologue**](https://raw.githubusercontent.com/PaperStrange/DNDAgentSystem/refs/heads/codex/lantern-road-v4-beyond-reedwake/docs/design/evidence/beyond-reedwake/Play-Reedwake.zip) · [**Download the 55-second showcase**](https://raw.githubusercontent.com/PaperStrange/DNDAgentSystem/refs/heads/codex/lantern-road-v4-beyond-reedwake/docs/design/evidence/beyond-reedwake/chapters.mp4) · [**Download the v4 source**](https://github.com/PaperStrange/DNDAgentSystem/archive/refs/heads/codex/lantern-road-v4-beyond-reedwake.zip)

Extract **Play-Reedwake.zip** and open **Play.html** in a recent desktop browser. Choose **Play Reedwake** to lead Rowan, Pip and Mira. No installation, account or network connection is required. Use **Menu → World style** to change the scene while you play. Download your chronicle at camp. Leaving, reloading or going 45 minutes without an action ends the session.

The showcase is a 1440 × 900 MP4 of the three later chapters. Open it in a video player after downloading. For a saved campaign with friends, extract the source ZIP and follow [Run locally](#run-locally).

解压 **Play-Reedwake.zip**，用新版桌面浏览器打开 **Play.html**。在右上角选择中文，点击 **启程去苇醒渡口**。离线序章不保存进度，可在营地下载冒险纪事。完整合作战役需要[在本地运行](#run-locally)。

[![Rowan and the party approach the crossing in Willowwake Raft Orchard](docs/design/evidence/beyond-reedwake/orchard.webp)](docs/design/evidence/beyond-reedwake/)

[See the three chapters and the new cast](docs/design/evidence/beyond-reedwake/)

[Download the crossing video](https://raw.githubusercontent.com/PaperStrange/DNDAgentSystem/refs/heads/codex/lantern-road-v4-beyond-reedwake/docs/design/evidence/reedwake/gameplay.mp4) · [Download the four-view comparison](https://raw.githubusercontent.com/PaperStrange/DNDAgentSystem/refs/heads/codex/lantern-road-v4-beyond-reedwake/docs/design/evidence/reedwake/four-views.mp4) · [See the prologue gallery](docs/design/evidence/reedwake/)

## Run locally

Use **Node 22.13 or newer** with built-in SQLite. From the v4 checkout, run these commands.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run showcase
```

Open [localhost:3000](http://localhost:3000). The showcase enables the two temporary play modes and defaults to offline narration. It needs no provider key. Ctrl+C stops the server.

- **Try Solo** lets you control Rowan, Pip and Mira. Select a portrait to change leaders outside combat. Turns and reactions switch automatically. Reach camp to download your chronicle. This private preview ends on leave, reload or 45 minutes of inactivity.
- **Host Adventure** and **Join Friends** use accounts and persistent campaign saves. Share an invitation with friends or use separate browser profiles to test together. New parties see the wide river. Older campaigns keep their original geography.
- **[Art comparison](http://localhost:3000/art-lab.html)** gives four live views of one separate, temporary encounter. Move and fight in any panel to see the same outcome in all four. See [the comparison guide](docs/design/live-art-comparison.md).

## Controls

Choose **Menu → World style** to switch between **3D at dusk**, **Pixel fantasy** and **Illustrated tabletop**. Each player controls their own presentation. In 3D, drag to pan, pinch or scroll to zoom, and use Q/E or Shift-drag to rotate. Select the compass to return to the current hero. The map button fits the whole board. Arrow keys select tiles and Enter activates them. The setting for reduced motion follows the device. Enable sound when ready and adjust music and effects separately.

Choose **Goals** to locate a public objective or follow the suggestion above the action bar. Finding a person, object or opponent leaves the party in place. Walk to the target to act. The guide tracks unfinished steps, including each terrace lamp. The final camp and downloaded chronicle recall the choices the party actually made.

## Server options

Use `npm start` for the standard campaign server. Set `DND_SOLO_PREVIEW=1` and `DND_ART_LAB=1` independently to offer either temporary mode. The default configuration has no merchant checkout. For a local playtest of all four chapters on a POSIX shell, run `DND_PILOT_FREE=1 DND_OFFLINE=1 npm start`. This enables free pilot access for invited parties on that server.

`DND_PORT` changes the port. `DND_DATA_DIR` selects a private persistent save directory. Keep it outside the public web root and use one server process per database. The [working-copy backup](docs/checkpoints/reedwake-backup.md) protects development edits. Use [storage operations](docs/reconstruction/operations.md) for player saves.

## Implemented play

| Area | Current behavior |
| --- | --- |
| Party and identity | Account-bound campaigns; invitations, reconnects, host transfer and membership checks; another account cannot read private objectives or campaign saves. |
| Characters | Fixed Human Fighter, Rogue and Cleric presets, levels 1–3, with Champion, Thief and Life Domain progression. Existing legacy characters are never silently converted. |
| Supported rules | Authoritative movement, initiative, attacks, spell slots/components/targets, concentration, action/bonus/reaction budgets, death saves, rests and milestone confirmation. See the [bounded SRD 5.2.1 matrix](docs/reconstruction/rules-conformance.md), including deliberate restrictions. |
| Original campaign | One free prologue plus three original episodes; authored dialogue, encounters, civic decisions, interactions, traversal, private objectives and bilingual chronicle records. Episode duration remains a playtest target, not a measured promise. |
| Persistence | SQLite transactions commit campaign state, RNG, characters and command receipts before acknowledgement. Repeated/stale commands cannot duplicate rewards or advancement. |
| AI narration | Optional descriptions over public authored facts; no authority over mechanics. Bounded requests reserve durable campaign quota before provider work, reject stale output and use authored bilingual fallback offline. |
| Pilot payments | Optional host-funded Stripe Checkout for one resumable run; invited friends share access. Signed webhooks verify canonical payment details; duplicate delivery, refunds and disputes have durable handling. No redirect or test flag creates a paid grant. |
| Pilot evidence | Explicit analytics consent, observed same-party return sessions, operator evidence/invoice workflows, privacy retention and gates calculated from stored facts. Unknown costs or observations stay unknown. |
| Art and audio | Six rigged miniatures with matching portraits, nine additional people and six creature designs, four live 3D environments, two alternative board styles, a software renderer and an opt-in score with river, campfire and action sounds. Human visual review remains open. |

## Optional model configuration

Without a provider key, the campaign remains playable using authored bilingual narration. Copy `config.example.json` to the ignored local `config.json`, or configure the existing OpenAI-compatible adapter with `DND_LLM_BASE_URL`, `DND_LLM_KEY` and `DND_LLM_MODEL`. `DND_OFFLINE=1` disables provider use. Credentials stay on the server; private player objectives are not included in campaign narration prompts.

With `DND_NPC_DIALOGUE=1` an online saved campaign may ask the configured provider to select a valid authored line for Oru or Tavi. The initial response is immediate. Only a valid choice for the current exchange may update it, with at most one request per speaker and two per campaign. Private goals, free-form player prompts and rules changes are outside the selector. `DND_OFFLINE=1` takes precedence.

Measured tokens do not establish invoiced money. Uncertain charges after a timeout or crash retain a conservative budget until reconciled against evidence. Read the [pilot runbook](docs/reconstruction/pilot-runbook.md) before enabling merchant credentials, model spending or participant analytics.

## Verify and operate

```sh
npm test                       # unit, rules, persistence, transport and deterministic journey regressions
npm run typecheck              # checked shared campaign contract and consumer fixtures
npm run validate:content        # retained legacy-map integrity; original content checks also run in npm test
npm run sim:campaign            # real campaign service/rules/SQLite tactical journey
npm run auth
node tools/security-test.mjs
npm run test:browser            # retained prototype/browser lifecycle regressions
npm run test:campaign-browser   # current original campaign browser journey
npm run build:portable          # regenerate the offline ZIP after gameplay, interface or art changes
npm run test:portable           # verify the archive and play from Play.html with networking disabled
npm run test:showcase           # solo to camp, replay, sound, styles, recovery and worker privacy
npm run test:chapters           # later chapters, WebGL and software 3D, rejoin and bilingual chronicles
npm run test:art-lab            # four live renderers over one temporary rules-engine scenario
node tools/ci-gate/selftest.mjs
```

Browser tools require Playwright Chromium (`npx playwright install chromium`) or their documented local Chromium override. They retain screenshots and failure traces under `test-results/`. Use isolated `DND_DATA_DIR` values for manual server tests. Automated tactical victories do not establish encounter balance, human usability, pacing, demand or an acceptable art direction.

- [Developer checkpoints and recovery](docs/checkpoints/reedwake-backup.md)
- [Live 3D rendering](docs/design/diorama-runtime.md)
- [Reconstruction plan](docs/plans/reconstruction-plan.md)
- [Current implementation and verification status](docs/reconstruction/implementation-status.md)
- [Rules scope and attribution](docs/reconstruction/rules-conformance.md)
- [Art production and sources](docs/reconstruction/art-production.md)
- [Competitor study and visual direction](docs/design/competitor-study.md)
- [Human validation packet](docs/reconstruction/validation-packet.md)
- [Storage backup/restore operations](docs/reconstruction/operations.md)
- [Pilot merchant, consent, evidence and retention runbook](docs/reconstruction/pilot-runbook.md)
- [Historical checkpoint](docs/checkpoints/lantern-road-checkpoint.md)

The previous commercial-adventure prototype remains a historical compatibility path, disabled by default and excluded from the normal campaign static surface. Explicit `DND_ENABLE_LEGACY=1` exposes `/legacy.html` for regression/archive work; it is not the new product or a claim that legacy content is licensed for commercial release. Legacy accounts/saves remain tagged separately.

The supported rules use SRD 5.2.1 material under CC BY 4.0; the campaign story is original. See [rules attribution](docs/reconstruction/rules-conformance.md#attribution) and [art credits](public/assets/campaign/CREDITS.md) for source details.
