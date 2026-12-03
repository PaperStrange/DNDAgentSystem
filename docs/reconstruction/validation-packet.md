# Lantern Road validation packet

This packet prepares the guided tabletop sessions, independent rules review, observed playtests, visual review, and paid-pilot decisions required by the [reconstruction plan](../plans/reconstruction-plan.md). These activities still need actual participants and recorded evidence. Automated simulations are engineering evidence, not completed human sessions or evidence of demand.

## Build and scope to identify before a session

Record the Git commit, server Node version, browser and operating system, screen size/device pixel ratio, UI language, narration language, party composition, and campaign invitation ID. Use isolated test accounts and a test data directory. Preserve the server log and a consented recording or observer notes; never publish session tokens, credentials, or another player's private goal.

The browser campaign is **The Lantern Road / 灯火之路**: a free level-one prologue and three linked full episodes at levels one, two, and three. Parties contain two to five players. The fixed Human presets are Fighter/Soldier → Champion, Rogue/Criminal → Thief, and Cleric/Acolyte → Life Domain. Milestones follow the first two full episodes; the prologue does not award a level. Level-up preserves spent resources and adds only the resource increase associated with the new level.

Review the actual [rules conformance matrix](rules-conformance.md), [content and asset inventory](campaign-originality.md), and [SRD attribution](srd-attribution.md). Use the official SRD 5.2.1 as the mechanics reference. A rule helper passing a unit test does not establish that the browser exposes that mechanic correctly. Mark a feature **unavailable** if the product offers no supported way to perform it; mark it **failed** if an offered control behaves incorrectly.

## Two guided revised-rules sessions

Recruit two people familiar with the revised rules for independent review. Record experience with the revised rules separately from experience with older editions. The developer participates as a learner. Newcomers participate in separate usability sessions so rules expertise does not mask onboarding confusion.

### Session A: learn the turn and resources

Suggested allowance: 75–90 minutes, followed by a 15-minute debrief. This is a tabletop learning session, not a timed product benchmark.

1. The guide explains one level-one Fighter, Rogue, and Cleric using the supported presets. Players locate ability modifiers, proficiency, armor class, movement, action, Bonus Action, Reaction, Hit Dice, and spell slots.
2. Run a short encounter with individual initiative. Discuss surprise as Disadvantage on initiative. Have the Rogue explain when Sneak Attack is eligible; have the Fighter explain that Action Surge is a level-two resource, not ordinary Extra Attack.
3. Demonstrate leaving reach, accepting and declining an opportunity attack, and the turn on which a Reaction refreshes. Discuss what changes if a creature cannot see the mover or is incapacitated.
4. Cast a concentration spell; apply damage and resolve its save; show what happens when concentration ends. Contrast a slot-expending spell with the Cleric's limited, slot-free Magic Initiate casting.
5. Resolve unconsciousness, death saves, healing, standing from Prone, and stabilization. Distinguish a living character at zero HP from a dead character.
6. Resolve one Short Rest using actual remaining Hit Dice and one Long Rest with the required elapsed time. Record which resources recover and which do not.

Evidence: completed character sheets, three rules questions the developer initially answered incorrectly or found unclear, the guide's corrections with SRD references, and unresolved questions assigned to a reviewer. A guide's attendance alone is not a mechanics sign-off.

### Session B: learn advancement and a cooperative evening

Suggested allowance: 90 minutes plus debrief. Use a continuation of the same characters.

1. Confirm the level-two changes and demonstrate the new feature during play. Verify the Fighter's Action Surge restriction on the Magic action, the Rogue's Cunning Action, and the Cleric's Channel Divinity limits.
2. Advance to level three using the supported fixed subclasses. Explain the subclass choice before the player confirms; do not imply a larger unimplemented catalog.
3. Use a skill/tool opportunity to discuss Expertise, relevant tools, and advantage. Compare a normal tool action with Thief Fast Hands. Compare normal climbing movement with Second-Story Work.
4. Ask the party to make a civic choice with two workable outcomes. The guide should keep the outcome separate from mechanical success and explain why private objectives do not override the episode's shared victory conditions.
5. End with a campfire recap and a saved-character review. Each player explains what changed, what resources remain spent, and what they want to do next.

Evidence: a short written explanation of each level-up, observed turn waiting and reaction interruptions, open rules disagreements, and the developer's revised encounter-design notes.

## Independent rules review worksheet

Give each reviewer the same build, source matrix, and reproduction instructions. Ask for independent notes before reconciling disagreements. Keep rule accuracy, interface clarity, and encounter taste as separate findings.

| Review case | Expected question to resolve | Evidence to retain |
| --- | --- | --- |
| Fixed origins and scores | Do the background bonuses, point costs, Human traits, feats, skills, starting equipment, and AC match the declared presets? | Saved preset plus the relevant SRD passages. |
| Initiative and surprise | Is every combatant rolled correctly, including advantage/disadvantage cancellation and the disclosed tie order? | Initiative log and pre-encounter conditions. |
| Turn budgets | Are movement, actions, Bonus Actions, and Reactions independent? Can the player understand why a button is unavailable? | Before/after resource values and rejected command. |
| Attacks and mastery | Are range, cover, visibility, critical dice, Sneak Attack, Light/Nick, Graze, Sap, Slow, and Vex handled and expired correctly? | Attack and effect logs, positions, target AC. |
| Spell expenditure | Does the one-slot-per-turn restriction hold, including off-turn use? Is the free Magic Initiate use consumed separately? | Spell-slot and feature-use records on the same global turn. |
| Concentration and conditions | Are damage saves, incapacity, linked effects, and Prone recovery reflected on every affected actor? | Source and target snapshots before/after the trigger. |
| Healing and death | Can healing revive unconscious allies but not dead characters? Are death-save outcomes and stabilization correct? | Damage/healing rolls, death-save counters, resulting conditions. |
| Rests and time | Are Short Rest dice spent individually? Are Long Rest timing and resources correct? Does elapsed time expire temporary effects? | World time, Hit Dice, HP, slots, effects and resource counters. |
| Level two and three | Are the new class/subclass features available and correct? Does level-up avoid acting as a free rest? | Advancement preview, confirmation, before/after resources. |
| Contextual opportunities | Does the clockhouse Investigation check use its authored DC and Tactical Mind? Can the Thief operate the vigil rescue-cradle latch with Fast Hands and use the ridge handholds? | Check/feature result and action/movement budget. |

Finding template:

| Build / case | Observed behavior | Expected rule and source | Reproduction | Impact | Owner | Retest result |
| --- | --- | --- | --- | --- | --- | --- |
| Unrun | — | — | — | — | Unassigned | Unrun |

A reviewer can accept a deliberately unavailable option when the interface makes the boundary clear. A house rule must be explicitly labeled and agreed; it must not be recorded as SRD conformance.

## Observed product sessions

Start with two-player and five-player parties, then cover three and four players and more than one class composition. Include at least one party without a Fighter and one without a Cleric. Keep failing seeds and unsuccessful parties in the record. An automated tactical bot winning with one composition is not an encounter-balance certificate.

### Newcomer protocol

Use the free prologue first. Give only the product's promise and invitation; do not explain the UI in advance. Observe until the first encounter or a clear block. Record each hint, who supplied it, and when. A hinted completion is useful diagnosis but does not count as an unassisted onboarding success.

Ask players to think aloud when choosing a preset, finding their private objective, locating a companion, taking a turn, reacting, resting, and returning to a saved campaign. Do not prompt them with the correct answer. Ask afterward which decision felt unclear, which character ability they wanted to use, and whether the art helped them distinguish an enemy, civilian, usable landmark, camp, and exit.

### Full-episode protocol

Record real elapsed minutes separately from in-world hours. Measure initial setup, exploration/dialogue, each encounter, pauses, camp/advancement, and recovery from disconnects. Record the longest wait between meaningful player decisions and count interruptions caused by reactions or unclear controls. The 15–20-minute prologue and 45–60-minute episode figures remain targets until these sessions measure them.

For each civic choice, ask a different player to summarize both outcomes before the party chooses. At the next episode, ask what they remember. A durable database flag is not evidence that a choice matters to players.

| Party / build | Size and classes | Experience mix | UI / narration languages | Device mix | Help before first fight? | Episode finished? | Actual minutes | Longest wait | Main confusion |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Unrun | — | — | — | — | — | — | — | — | — |

## Art, bilingual, and accessibility review

Inspect camp/lobby, character selection, and a tactical encounter at desktop and mobile sizes. Compare the actual integrated 16-pixel gameplay atlas and authored creature/prop silhouettes with the static panorama; do not judge only enlarged concept art.

- Ask players to identify Fighter, Rogue, Cleric, all seven original creatures, civilians, the rescue cradle, lamp, root braid, signal drum, valve, and climbing endpoints without hovering. Record mistaken identities.
- Check the four chapter environments for a clear focal landmark, a visible party route, useful lighting, readable hazards, and a discernible camp/exit. Tiny assets and heavy overlays can each obscure those goals.
- Inspect integer and fractional device pixel ratios, including zoom. Confirm that disabling canvas smoothing still produces readable shapes and text at the rendered sizes.
- Run English and Simplified Chinese journeys. Mix player UI languages while keeping the host-selected narration language consistent. Check long translations, readable CJK body text, clipping, and button meaning.
- Use keyboard-only navigation, visible focus, browser zoom, reduced motion, and touch. Check normal-text contrast against 4.5:1 and frequent touch targets against 44 pixels. Record measured failures rather than assuming a dark palette is accessible.

The source manifest records one free asset family and one generated panorama family. Authored procedural elements are tracked separately. Complete the planned two-day production benchmark with actual attempts, correction time, integration time, accepted results, and rejection reasons before choosing the bulk-production ratio. Assistant visual inspection is not a substitute for the user's art-direction acceptance or observed player recognition.

## Recovery and multiplayer exercise

Use an operator-controlled test environment with an isolated data directory. Follow [operations](operations.md) for backups and restore.

1. Start a party, make a civic decision, spend a limited combat resource, and save the exact observed state. Disconnect one player and reconnect from the same account.
2. Stop and restart the server during a waiting combat turn. Confirm that identity, map position, HP, resources, initiative, RNG continuation, private objectives, decisions, and chronicle resume without replaying rewards.
3. Confirm a camp milestone, then repeat the confirmation/advance request and reconnect. Verify one advancement and one chronicle event.
4. Transfer hosting, remove a member, and check both the remaining party and removed account. Another player's private objective or private completion event must not leak.
5. Create an online backup, stop the server, restore into a separate test data directory, and open it with the normal service. Record the recovery point and time required. Verify that corrupt input and an active server lock prevent replacement.
6. Inject storage and provider failures using the existing automated fixtures; exercise a real deployed recovery separately. A fabricated successful payment, silent save success, or missing error response is a release blocker.

## Paid-pilot gate sheet

Purchasing remains a separately configured merchant operation. Free invited-pilot mode is a testing path, not evidence of real purchases. Use a provider test environment for checkout/webhook exercises; count actual purchases only after the merchant has enabled the finished offer and real qualified organizers have bought it.

| Gate | Required observation | Current human/commercial evidence |
| --- | --- | --- |
| Rules learning | Two guided revised-rules sessions completed and notes resolved | Pending |
| Independent review | Two experienced reviewers review the supported subset and encounters | Pending |
| Visual production | Three accepted reference scenes and a measured two-day asset benchmark | Human acceptance / benchmark pending |
| Onboarding | At least 8 of 10 complete parties reach the first encounter without developer assistance | Pending |
| Episode completion | At least 7 of 10 parties finish the episode | Pending |
| Continuation | At least 4 of 10 parties return with the same party within 14 days | Pending |
| Paid demand | At least five actual purchases from 20 qualified organizers offered the finished pack | Pending |
| Unit economics | AI plus hosting below 20% of revenue; contribution margin above 70% after fees and variable support | Measured production data pending |
| Recovery | Deployment backup, restore, and rollback exercised with recorded outcomes | Deployment exercise pending |

After the pilot, write one explicit **expand / repair / stop** decision. Attach the denominators, failures, support cost, content-production hours per episode, and open reviewer findings. Small samples guide the next step; they do not establish a market forecast.

## Reproducible engineering checks

The real-service tactical simulator is `tools/campaign-sim.mjs`; `tests/campaign/playthrough.test.mjs` records fixed party compositions and seeds. It uses public service commands, the real rules engine, SQLite close/reopen cycles, and explicit free-pilot configuration. It does not edit HP, monster outcomes, flags, or experience to obtain a win.

Its client strategy uses class resources, healing potions, Nick attacks, camp Short Rests, and explicit waits before the next eligible Long Rest between chapters. Every later-map crossing is traversed in both directions; optional checks and their repeat protection are exercised. Rogue parties use the rescue-cradle Fast Hands opportunity; the matrix also exercises Steady Aim at level three when an unmoved attacker has a target. The result records combat rounds, HP before and after encounters, rests, waits, and in-world hours. These are diagnostic observations: the bot knows legal actions and exact ranges, and its simulated world time is not a measured human session duration. The initial conservative strategy lost with the fixed Rogue/Cleric seed; improved ordinary tactics were tested with that same seed, not a replacement seed or changed monster statistics.

```sh
node tests/campaign/content.test.mjs
node tests/campaign/rules.test.mjs
node tests/campaign/engine.test.mjs
node tests/campaign/playthrough.test.mjs
node tools/campaign-sim.mjs --composition fighter,rogue,cleric --seed 901 --branch 1
```

Keep the exact test output tied to the tested commit. If production code changes after a passing run, rerun the affected checks before reporting that build as verified. Automated failures should retain their composition, seed, command transcript, and observed state; improve the implementation or the client strategy instead of silently discarding losing cases.
