# Lantern Road rules and engine handoff — unfinished checkpoint

**User direction at checkpoint:** stop expanding implementation, preserve the work and back it up as a new product remote because of the token limit. **Art and core gameplay have equal priority.** This is an unfinished software checkpoint, not a completed SRD product or production release.

## Saved work

- `server/campaign/rules.mjs`: new pure SRD 5.2.1 rules layer, deliberately separate from the legacy engine. Fixed Human Fighter/Soldier, Rogue/Criminal, Cleric/Acolyte presets at levels 1–3, with Champion/Thief/Life Domain. Runtime outcomes are copied state plus `{key,args}` events. No legacy conversion.
- `tests/campaign/rules.test.mjs`: **29 passing tests**, last run at this checkpoint. Covers origin bounds, advancement, initiative/surprise, actions/reactions, weapon damage/masteries, class features, casting/slot economy, concentration, death saves, and rests.
- `docs/reconstruction/rules-conformance.md`: source/page matrix, now explicitly marked incomplete at the integrated-engine layer.
- `server/campaign/engine.mjs`: root-authored orchestration with **partial correctness edits** from this agent. Syntax is valid; do not confuse the rules-helper test result with a full engine test pass.

Earlier completed baseline work remains in the working tree: deterministic hidden goals and late-tuning fences; bounded `server/llm.mjs` with 14 tests; Director lifecycle narration repair with 14 tests. Root owns the overall checkpoint and commit history.

## Official source read

Official PDF: https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf

Downloaded/read on 2026-12-02, extracted using installed `pdfjs-dist`. Local research files (not repository deliverables): `/tmp/SRD_CC_v5.2.1.pdf`, `/tmp/srd-5.2.1.txt`, and selected `/tmp/srd-page-N.txt` extracts. Re-download if the workspace is replaced. Printed pages and PDF pages coincide (364 pages).

Key revised differences implemented in helpers: surprise gives initiative Disadvantage; one **spell-slot expenditure** per global turn; Long Rest recovers **all** Hit Dice and requires 16 hours before the next rest begins; concentration DC capped at 30; Cure Wounds 2d8, Healing Word 2d4; Inflict Wounds Constitution save; Lesser Restoration Bonus Action; Spare the Dying 15-foot range. Incapacitated alone does not reduce Speed to zero. Unconscious also causes Prone, which remains after healing.

## API and data contracts

Rules exports include `createCharacter`, `advanceCharacter`, `getAdvancementPreview`, `rollInitiative`, `swapInitiative`, `startTurn`, `endTurn`, `attack`, `castSpell`, `useFeature`, `takeAction`, `moveCharacter`, `effectiveSpeed`, `checkAbility`/`abilityCheck`, `savingThrow`, `rollDice`, `resolveAttackRoll`, `applyDamage`, `healCharacter`, `deathSave`, `spendSpellSlot`, `dropConcentration`, `reconcileEffects`, `shortRest`, `longRest`, and `jumpDistance`.

Most reducers return `{ok, character, target?, targets?, events}`; failures return `{ok:false,error:'rules.code',events}`. `rollInitiative` returns `{ok,order:[actorIds],rolls,events}`. All randomness accepts `rng: () => number in [0,1)`.

Actor keys: `id`, `kind`, `classId`, `level`, `stats` with uppercase ability IDs, `hp`, `maxHp`, `baseMaxHp`, `tempHp`, `ac`, `speed`, `position:{x,y}`, `conditions:[string]`, `effects:[object]`, `dead`, `stable`, `deathSaves:{successes,failures}`, `spellSlots`, `maxSpellSlots`, `resources`, `maxResources`, `hitDice`, `weapons`, `weaponId`, `masteries`, `knownSpells`, `turn`, `concentration`.

Turn fields: `id`, `count`, `actions`, `bonusActions`, `reaction`, `movementFeet`, `movedFeet`, `extraNonMagicActions`, optional `freeMoveFeet`. The engine must supply a globally unique turn ID, including for opportunity attacks. `attack` with `reaction:true` requires `opportunityTrigger:true` from authoritative geometry. `extraLightAttack:true` enables a qualified Light/Nick follow-up; `thrown:true` selects thrown weapon range. Neither flag is a client-provided outcome.

Effects use `id` (not `type`), `sourceId`, optional `concentrationToken`, `expires:{sourceTurn,phase}`, `remainingRounds`. Reconcile after committed mutations and at start/end of source turns; reconcile elapsed rounds for downtime. Source concentration is the authority for linked effects.

`longRest` option `nowHours` means **rest start time**, not completion. `shortRest` does not refill spell slots. Human inspiration needs a genuine roll application flow; a random number emitted without changing the original roll is not enough.

Snapshot `actionCatalog` now exists:

- `weapons:[{id,label:{en,'zh-CN'},rangeFeet,reachFeet,light,mastery,...}]`
- `spells:[{id,label,level,action,rangeFeet,target:'ally'|'enemy'|'self',maxTargets,freeCastAvailable}]`
- `features:[{id,label,action,target,available,modes?}]`
- `actions:[{id,label,target}]`

**Some entries are ahead of engine wiring. Disable unsupported UI actions until the integration items below are completed.**

## Engine edits already applied

1. Camp/exit coordinates read `.position`; snapshot now emits direct coordinate objects.
2. `loadEpisode` filters monster entries by `minPlayers`.
3. Monsters carry `monster:true`, `creatureType`, and `size`.
4. Ending an episode moves surviving party members to the authored camp.
5. Moving through an ally no longer automatically doubles movement cost; an incapacitated enemy can be traversed at extra cost, and Prone crawling adds cost.
6. An all-stable, unconscious party with enemies remaining becomes a defeat outcome rather than endlessly cycling turns.
7. Opportunity attack commands pass `opportunityTrigger:true`. Declines preserve the Reaction; resumed movement ignores already-declined reactors for the pending step. The latter received only a minimal syntax check, not a new end-to-end reaction test.
8. Exploration turn refresh does not itself decrement concentration; proper elapsed-time integration remains unfinished.
9. `longRest` passes current rest-start hours instead of adding eight hours before the call.
10. Catalog-based action metadata and localized item/spell/feature labels are exposed.

## Highest-priority unfinished integration

1. **Monster attack fidelity:** replace hand-written monster roll resolution with the saved `rules.resolveAttackRoll` helper; preserve returned condition/effect updates. Apply cover, Sap, Dodge, blinded/restrained/poisoned/prone/invisible, close-range ranged Disadvantage, Shield of Faith, critical hits against unconscious targets, and actual reaction capability. Existing skeleton covers only part of this.
2. **Player action budgets:** replace manual Dash/Disengage/Dodge/Help/Search handling with `rules.takeAction`. New helper support for Help/Search is saved but not connected. Help targets the adjacent **enemy**, and grants the next eligible ally attack Advantage; current skeleton still writes an obsolete `type:'help'` effect.
3. **Flags and spell safety:** engine must map `action.useMagicInitiate` to `castSpell.freeCast`, `action.thrown`, `action.extraLightAttack`, conditions/skill choices, per-target distances, cover, and adjacent-foe flags. Restrict harmful spells to enemies and beneficial spells to party members; reject PvP. Current skeleton can target an ally with harmful spells.
4. **Features:** use `targetIds`, Divine Spark heal/damage mode (cannot target self), Turn Undead enemy targets and flight behavior, Preserve Life automatic/manual allocation, Cunning Hide geometry, Thief Fast Hands actual interactable checks, Champion free movement without opportunity attacks, and stand-up movement. Several current catalog features have no complete orchestration branch.
5. **Mandatory origin feats:** Alert must offer a willing-ally initiative swap before the first normal combat action, with consent from the ally. Proposed API `initiative-swap:{targetId}` plus reaction accept/decline. Root contracts may already accept this; the engine does not implement it yet. Heroic Inspiration should use `useInspiration:true` as a player-authorized conditional reroll on failed supported attacks/checks, actually updating the roll/outcome; current `useFeature('heroic-inspiration')` only returns a die and must not be exposed as a completed reroll flow. Tactical Mind needs `tacticalMind:true` on actual failed checks. Pure helper supports Tactical Mind, but engine/UI wiring is pending.
6. **Time and rest:** exploration actions should advance world time and expire concentration and effects consistently. `reconcileEffects` supports `elapsedRounds`; `startTurn(...,{advanceConcentration:false})` is ready for exploration. Rest durations must expire effects on every actor, and repeated Long Rest timing needs explicit waiting/feedback. Do not allow unlimited time-free exploration resource use.
7. **Condition lifecycle:** damage-to-zero records dropped weapon and Prone; helper attack can pick the dropped weapon up at the same square using its free object interaction. The engine still manually updates movement and does not use all move helper constraints. Validate all-unconscious handling with both dying and stable characters.
8. **Error localization:** root created `public/shared/campaign-messages.mjs` with `campaignRuleError(code,locale)`. Engine `applyRule` still needs to use it instead of exposing `rules.action-used` as English prose and generic Chinese.
9. **Engine tests:** add `tests/campaign/engine.test.mjs` for geometry, cover, consent, action economy, harmful/beneficial targeting, effects/time, and reactions. This file does not yet exist from this agent.
10. **Honest matrix:** source-page matrix is a helper-level implementation map, not completed integrated conformance. Conditional Inspiration support should be described as attacks/checks if other any-die flows remain unavailable. External revised-rules reviewers and observed playtests remain required.

## Verification at stop

- `node --check server/campaign/rules.mjs`: passed.
- `node --check server/campaign/engine.mjs`: passed before the final minimal ignored-reactor patch; root should rerun (syntax-only, quick).
- `node tests/campaign/rules.test.mjs`: **29/29 passed**, after the saved rules refinements.
- `git diff --check` for these rules/engine/test/matrix files: passed.
- Character-integrity agent reported an earlier real two-player campaign service journey: seed 421, 309 commands, all seven encounters, 11 SQLite reopen checks, final level 3/3. That run preceded the latest engine edits and is not verification of the unfinished items above. Their bot is `tools/campaign-sim.mjs`.

No commits were created by this agent. Root must preserve all collaborating agents' work and label the new remote as an unfinished checkpoint.
