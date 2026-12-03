# The Lantern Road · 灯火之路

An original cooperative pixel-fantasy campaign for **2–5 players**, with English and Simplified Chinese interfaces and narration. A free prologue leads into three persistent episodes: a walking orchard, a rain clockhouse and a sky-seed vigil. Players share a campaign, make civic choices, discover individual objectives and resume their characters and chronicles across devices.

This is the **v2 development branch, `codex/lantern-road-v2`**. The earlier checkpoint remains separate. The campaign software, bounded rules, persistence and pilot payment/evidence systems are implemented. A first competitor-informed visual pass puts the world, party and actions together, with selectable pixel and illustrated tabletop presentations. Visual acceptance has equal priority with core systems. Human rules review, observed playtests, pacing, production art and real commercial gates remain pending. See [implementation status](docs/reconstruction/implementation-status.md) for current evidence and limits.

During play, use **Menu → Choose your view** to switch between atmospheric pixel fantasy and illustrated tabletop. Outside play, use **Presentation** in the footer. The preference stays in this browser for the current account/server; party members can choose independently and switch without changing their campaign.

For a playable art-direction comparison, start with `DND_ART_LAB=1 DND_OFFLINE=1 npm start` and open `/art-lab.html`. Pixel fantasy, painted storybook, a real 3D diorama and illustrated tabletop share one temporary Reedwake encounter: move, interact, fight and change turns in any view. Enlarge a style for precise play or compare all four together. Its preference applies only to this comparison; it does not change saved campaigns. See [live comparison and validation](docs/design/live-art-comparison.md).

## Run locally

The browser server requires **Node 22.13+** for built-in SQLite. CI targets Node 22; current local verification uses Node 24. Native Electron/Capacitor packages are retained but are not verified for this runtime.

```sh
npm ci
npm start
```

Open `http://localhost:3000` in separate browser profiles or devices, create accounts, create/join a campaign, choose presets and begin the free prologue. The default server does not offer checkout without merchant configuration. To exercise the complete pack in an explicitly free, offline invited pilot:

```sh
DND_PILOT_FREE=1 DND_OFFLINE=1 npm start
```

`DND_PORT` changes the port; `DND_DATA_DIR` selects a private persistent save directory. Keep that directory and backups outside the public web root. The current service uses one authoritative server process per database, not a distributed multi-instance deployment.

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
| Art | Licensed source atlas, original environments/creatures/icons and a labeled generated static illustration, with a source manifest and reproducible reference scenes. Human art acceptance remains open. |

## Optional model configuration

Without a provider key, the campaign remains playable using authored bilingual narration. Copy `config.example.json` to the ignored local `config.json`, or configure the existing OpenAI-compatible adapter with `DND_LLM_BASE_URL`, `DND_LLM_KEY` and `DND_LLM_MODEL`. `DND_OFFLINE=1` disables provider use. Credentials stay on the server; private player objectives are not included in campaign narration prompts.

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
npm run test:art-lab            # four live renderers over one temporary rules-engine scenario
node tools/ci-gate/selftest.mjs
```

Browser tools require Playwright Chromium (`npx playwright install chromium`) or their documented local Chromium override. They retain screenshots and failure traces under `test-results/`. Use isolated `DND_DATA_DIR` values for manual server tests. Automated tactical victories do not establish encounter balance, human usability, pacing, demand or an acceptable art direction.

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
