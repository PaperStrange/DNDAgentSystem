# DNDAgentSystem reconstruction plan

## 1. Review verdict

**Preserve the useful foundation, but reconstruct the rules, persistence, onboarding, and visual presentation before commercialization.** The repository is a substantial playable prototype; it is not yet a faithful SRD 5.2.1 implementation or a reliable paid service.

Reviewed commit: `806bb1c`. No repository files were changed.

**Verified baseline:** 184 tests passed; authentication checks passed; the offline five-player simulation completed all six chapters, including reconnect, kicking, victory, and room cleanup. Current desktop and mobile screens were inspected in Chromium. Live model behavior and native builds remain unverified.

| Priority | Finding | Consequence |
|---|---|---|
| Release blocker | Character validation accepts oversized bonuses: `CON:1000` produced 512 HP. Late difficulty updates can respawn defeated enemies. Hidden-goal verification contains several reproducible failures. | Shared play cannot reliably enforce its own rules. |
| Release blocker | Active adventures exist only in memory; storage failures can still return success. | Restarts can erase sessions, and saves can silently fail. |
| High | Local rosters are shared across accounts; changing the server destination can forward an existing token. | Account and server boundaries need reconstruction. |
| High | Mobile onboarding traps content below the viewport; gameplay keyboard handlers survive screen disposal. | Players can become unable to start or send duplicate actions. See the [mobile capture](/tmp/dnd-client-review-mobile.png). |
| High | Locked `ws` version has a published high-severity advisory; synchronous password hashing blocks gameplay. CI omits the full journey, and its historical compliance gate currently fails. | Public hosting needs additional reliability and security work. [Maintainer advisory](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr) |
| Strategic | Initiative, spells, rests, and progression contain deliberate house rules. The campaign uses *Lost Mine of Phandelver* content. | Rules conformance and original commercial content are substantial workstreams. |
| Art | Tiny procedural sprites, detailed portraits, emoji, and dashboard-like panels compete visually. Terrain lacks variety and meaningful landmarks. | The product lacks a coherent visual identity despite promising lighting. |

Keep the authoritative server, offline narration fallback, modular game systems, reconnect handling, viewer-specific snapshots, regression tests, and world → lighting → HUD rendering order.

## 2. Product, rules, and character growth

**Confirmed direction:** you develop alone with AI agents; international browser release; English and Simplified Chinese; cooperative play; rich pixel fantasy; faithful **SRD 5.2.1** mechanics; level 1 first, followed by levels 1–3.

The initial promise is:

> A beautiful fantasy adventure friends can start without preparing or recruiting a dungeon master, with characters they want to continue playing.

**Initial scope**

- Private parties of 2–5 players; one complete 45–60-minute original episode.
- Three level-one presets: Fighter, Rogue, and Cleric, with a bounded equipment and spell catalog.
- Exploration, dialogue, tactical encounters, campfire downtime, private objectives, and a saved chronicle.
- Manual play as the normal experience; autoplay remains a testing aid.
- Browser delivery first. Defer native applications, public matchmaking, world editors, crafting, multiclassing, and broad character customization.

**Faithfulness requires a supported subset.** Every exposed feature must follow the selected rules; unavailable options remain unavailable. Build a conformance matrix linking each feature to SRD 5.2.1 and executable examples. In particular, revised surprise affects initiative, the spellcasting restriction concerns spell-slot expenditure per turn, and backgrounds/species differ from the older implementation. [Official SRD](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf)

Your limited tabletop experience is a material design risk. Before locking encounters, play two guided revised-rules sessions and recruit two experienced reviewers. Test newcomers separately. Measure turn waiting, unclear decisions, reaction interruptions, and encounter duration; automated victories cannot establish whether a session is enjoyable.

**Growth arc**

- First prove a complete level-one adventure.
- Expand into three linked episodes played at levels 1, 2, and 3.
- Default to explicitly disclosed **campaign milestone advancement** after episodes one and two; remove the current mixed XP/chapter-level system.
- Level-up happens at camp: explain changes, resolve supported choices, confirm once, persist atomically, then introduce opportunities to use the new ability.
- Persist campaign-specific characters, equipment, decisions, and chronicles. Replays cannot duplicate advancement.
- At level three, expose only implemented SRD subclasses; do not imply a broader selection.

Borrow character attachment and readable advancement from [Baldur’s Gate 3](https://baldursgate3.game/news/community-update-21-forging-your-legacy_77), campaign continuity from [Solasta](https://www.solasta-game.com/solasta-crown-of-the-magister/news/174-palace-of-ice-full-release-patch-notes), and compact adventure structure from [For the King II](https://curvegames.com/our-games/for-the-king-ii/). Their mechanics and production breadth are not the implementation specification.

## 3. Art direction and production mix

**Direction: warm campfire fantasy.** Use inviting amber light, cool mysterious ruins, strong character silhouettes, textured materials, and restrained storybook framing. Preserve the existing party lighting; rebuild composition and visual hierarchy around it.

Produce three reference scenes before expanding the asset library: camp/lobby, character selection, and a tactical encounter.

| Asset category | Default source | Reason |
|---|---|---|
| Terrain, characters, monsters, props, animation loops | One coherent free asset family | Consistent scale and reusable animation reduce solo production work. |
| Narrator portraits, chapter illustrations, chronicle covers | AI-generated, then curated and corrected | Static artwork tolerates iteration better than coordinated animation frames. |
| Controls, targeting, lighting, particles | Existing renderer plus authored HTML/CSS and simple graphics | Keeps interaction readable, responsive, and maintainable. |

**Starting allocation:** approximately **75% free resources / 25% AI-generated artwork**, measured by accepted externally sourced asset families—not animation frames. Procedural effects are tracked separately. This is a planning hypothesis, not a measured optimum.

Use [0x72 DungeonTileset II](https://0x72.itch.io/dungeontileset-ii) as the default gameplay foundation: its creator provides it under CC0. Retain its native pixel grid. Richness should come from composition, materials, landmarks, animation, and lighting.

**Determine the actual ratio through a two-day production benchmark:**

- Integrate a hero, enemy, terrain scene, essential icons, two matching portraits, and one chapter illustration.
- Record generation attempts, correction time, integration time, and accepted results.
- Require consistent palette, readable silhouettes, matching portrait/sprite identity, and usable animation coverage.
- Limit AI work to two revision rounds per item. If it still fails visual consistency, use a sprite-derived portrait or existing asset.
- Calculate the remaining workload from accepted samples and lock the production allocation before bulk generation.

Do not mix unrelated packs by resizing them. Keep source/license records and generated-art references. Keep all readable text outside artwork.

**Interface and visual acceptance**

- Replace platform emoji with a consistent icon family.
- Use readable English/CJK body typography; reserve decorative lettering for headings.
- Make onboarding scroll normally. Keep turn actions in a persistent mobile dock; collapse inventory and secondary information.
- Preserve browser zoom, keyboard navigation, visible focus, and reduced-motion preferences.
- Target normal-text contrast of 4.5:1 and 44px frequent touch controls; distinguish hazards and status through shape/text as well as color. [WCAG guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- Test pixel scaling at multiple device pixel ratios; disable canvas smoothing without assuming fractional scaling will always produce uniform pixels. [MDN guidance](https://developer.mozilla.org/en-US/docs/Games/Techniques/Crisp_pixel_art_look)

## 4. Engineering reconstruction and milestones

Retain Node ES modules, Canvas, and semantic HTML. Add checked shared types and runtime validation incrementally; avoid a simultaneous framework or game-engine migration.

**Core changes**

- **Rules:** separate rules, campaign content, AI presentation, and rendering. Replace legacy mechanics with reviewed SRD 5.2.1 implementations.
- **Protocol:** version commands and snapshots; add request IDs, acknowledgements, state versions, explicit errors, and per-room command serialization. Preserve private information filtering.
- **Persistence:** use SQLite on a persistent local volume for the initial single-server service. Store campaign state, characters, progression, RNG state, and accepted actions transactionally; acknowledge durable changes only after commit. Add backups and tested restore procedures. This fits the initial deployment model; horizontal scaling is deferred. [SQLite guidance](https://www.sqlite.org/whentouse.html)
- **AI:** keep rules authoritative. AI supplies bounded narration and dialogue; validated engine predicates determine goals and rewards. Add cancellation, stale-result rejection, token/queue limits, usage accounting, and complete fallback behavior.
- **Identity:** scope local state by server/account, remove implicit credential forwarding, use asynchronous password hashing, and add authentication-specific limits.
- **Bilingual delivery:** use shared message keys and localized content. Each player selects UI language; the host selects the room’s narration language.
- **Migration:** back up existing JSON records and preserve legacy characters as an archive. Create revised-rule characters explicitly; do not silently translate incompatible builds.

Planning allowance: **24 focused developer-weeks, plus roughly 25% contingency**. AI assistance is included in this estimate; calendar duration depends on your availability.

| Milestone | Effort | Exit condition |
|---|---:|---|
| **M0 — Learn and define** | 2 weeks | Guided tabletop sessions completed; experienced reviewers recruited; rules matrix, original episode outline, and commercial content inventory established. |
| **M1 — Visual proof and immediate repairs** | 3 weeks | Three coherent reference scenes; asset ratio measured; mobile onboarding usable; reproduced integrity and credential defects fixed. |
| **M2 — Reliable rules foundation** | 6 weeks | Supported level-one mechanics conform; versioned protocol and durable saves work; restart/reconnect restores play; AI cannot change authoritative outcomes. |
| **M3 — Bilingual level-one episode** | 5 weeks | Complete 45–60-minute adventure with production art, fallback narration, accessible controls, and observed external playtests. |
| **M4 — Character growth through level three** | 5 weeks | Three linked episodes; correct class advancement, persistent identity, campfire level-up, and duplicate-reward protection. |
| **M5 — Paid pilot** | 3 weeks | Real purchases, session-cost measurements, reliable campaign continuation, and a documented expand/repair/stop decision. |

**Required verification**

- Regression cases for oversized bonuses, dead-character admission, hidden goals, late AI results, and repeated screen mounting.
- Revised-rule fixtures for initiative, spell-slot restrictions, reactions, concentration, targeting, rests, death saves, origins, and levels 1–3.
- Multiplayer checks for simultaneous commands, reconnect, host transfer, private objectives, account switching, and exactly-once advancement.
- Crash, disk-failure, backup-restore, provider-timeout, malformed-output, and quota-exhaustion scenarios.
- English/Chinese browser journeys at desktop and mobile sizes, including reachable controls, long translations, zoom, and keyboard use.
- Required CI uses reproducible installs, meaningful assertions, content validation, browser smoke tests, and retained failure traces.

Ship to invited groups first. Expand access only after recovery and rollback have been exercised.

## 5. Business model and validation

**Sell an original cooperative mini-campaign to the host; invited friends join free.** The value is an enjoyable prepared adventure, coherent art, reliable rules, and continuing characters.

The host-pays model has relevant precedent: Friends & Fables currently lists a five-player plan at $29.95/month, with invited friends playing free. This supports the payment structure, not proof of demand for this game. [Official pricing](https://fables.gg/pricing)

**Initial offer hypothesis**

- Free 15–20-minute prologue.
- Test **$14.99 for a three-episode campaign**, including one resumable hosted campaign run for up to five players.
- Keep completed characters and chronicles accessible afterward.
- State the included hosted service clearly; do not promise unlimited lifetime AI inference.
- Defer subscriptions until repeat use and production capacity justify them. Do not sell XP, class power, or resurrection.

Replace the existing adventure with original locations, characters, maps, and story. Audit rules text against SRD 5.2.1 and supply attribution. The SRD license does not automatically cover Forgotten Realms adventures or other rulebooks. [Wizards’ licensing explanation](https://www.dndbeyond.com/srd)

**Pilot gates**

- Recruit 10 complete parties, including newcomers and experienced revised-rules players.
- At least 8/10 reach the first encounter without developer assistance.
- At least 7/10 complete the episode; at least 4/10 return within 14 days with the same party.
- Seek at least five actual purchases from 20 qualified organizers offered the finished paid pack.
- Target AI and hosting costs below 20% of revenue, and contribution margin above 70% after payment fees and variable support.
- Track content-production hours per finished episode alongside revenue: solo production capacity is a central business constraint.

These are small-sample decision gates, not market forecasts. Your strongest early advantage should be a visually memorable, trustworthy game night; the main risks to retire are tabletop design judgment, rules accuracy, art consistency, and the cost of producing the next adventure.