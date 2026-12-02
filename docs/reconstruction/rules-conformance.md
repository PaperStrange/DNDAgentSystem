# SRD 5.2.1 supported rules and verification

> **Unfinished checkpoint (2026-12-02):** the pure rules helpers pass 29 focused tests; full campaign integration and external rules review are incomplete. Some catalog actions are not yet wired into the game. See [rules handoff](../checkpoints/lantern-road-rules-handoff.md) before treating this matrix as an end-to-end conformance claim.

Source: [official System Reference Document 5.2.1](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf), downloaded and read on 2026-12-02. Page numbers below are the document's printed/PDF page numbers. The supported campaign engine is a separate ruleset (`srd-5.2.1`); legacy characters are never silently converted.

This document describes an implemented, bounded subset. It is not certification of the entire SRD or evidence of external tabletop review. Fixed presets deliberately restrict otherwise legal choices. Unlisted classes, species, spells, subclasses, equipment, multiclassing, level 4+, crafting, resurrection, and arbitrary character builds are unavailable. Scenario facts such as line of sight, actual distances, valid reaction triggers, cover, and willing allies must come from the authoritative campaign engine, never client claims.

## Presets and advancement

All presets are Medium Humans, speed 30 feet, with the Human Skilled feat and fixed skill choices. Human Resourceful grants Heroic Inspiration after a Long Rest. Species adds no ability bonuses. Standard-array scores use the SRD point-buy costs, then the listed background increases.

| Preset | Background and bonuses | Equipment / AC | Level 3 subclass |
|---|---|---|---|
| Fighter | Soldier: STR +2, CON +1; Savage Attacker | Chain Mail; Greatsword, Flail, Javelins; Defense style; AC 17 | Champion |
| Rogue | Criminal: DEX +2, CON +1; Alert | Leather; Shortsword, Daggers, Shortbow; AC 14 | Thief |
| Cleric | Acolyte: WIS +2, CHA +1; Magic Initiate (Cleric) | Chain Shirt, Shield, Mace, Holy Symbol; Protector order; AC 14 | Life Domain |

Cleric class cantrips are Sacred Flame, Spare the Dying, and Thaumaturgy. Magic Initiate supplies Guidance, Light, and one slot-free Healing Word per Long Rest. At level 3, six regular prepared spells and four always-prepared Life Domain spells form the supported ten-spell leveled catalog. The fixed level 3 preparation is Guiding Bolt, Shield of Faith, Healing Word, Inflict Wounds, Bane, and Blindness/Deafness; domain spells are Aid, Bless, Cure Wounds, and Lesser Restoration.

The campaign explicitly uses milestone advancement. The rules helper accepts only the next level, up to level 3; persistence supplies the unique milestone receipt. HP increases use the class's fixed average, not a concealed dice roll. A level-up increases current HP by the increase in maximum HP; it is not itself a Long Rest.

## Conformance matrix

Executable examples are in `tests/campaign/rules.test.mjs`; campaign orchestration examples are in `tests/campaign/engine.test.mjs`.

| Feature | SRD reference | Implemented behavior / executable examples |
|---|---|---|
| Ability generation and origins | pp. 20–22, 83 | Nonlinear 27-point budget; base 8–15; background-limited +2/+1 or +1/+1/+1; rejects oversized bonuses. Presets lock choices. |
| Human and origin feats | pp. 86–87, 183 | Fixed extra skill and Skilled choices; Resourceful after Long Rest; Alert initiative bonus and willing-ally swap; Savage Attacker once per turn; Magic Initiate slot-free casting; Heroic Inspiration reducer. |
| Proficiency and skills | pp. 7–9, 61, 93 | Proficiency once; Rogue Expertise doubles it; tool plus relevant skill grants Advantage; natural 1/20 are not automatic failures/successes on ordinary checks. |
| Initiative and surprise | p. 13; Champion p. 49 | Individual d20 + Dexterity; surprise gives Disadvantage, not a skipped turn. Champion Advantage cancels surprise Disadvantage. Ties use supplied party/GM agreement with stable insertion order as the disclosed default. |
| Attack rolls and critical hits | pp. 7–8, 14–17 | Natural 1 misses; natural 20 hits and doubles damage dice; Champion also crits on 19. Sneak Attack dice double; ability modifiers do not. |
| Range, reach, cover | pp. 14–15, 89–91 | Five-foot melee reach; ranged long-range and hostile-adjacent Disadvantage; cannot exceed maximum range; total cover prevents direct targeting; half/three-quarter cover +2/+5. Longbow data uses 150/600 feet. |
| Actions, Bonus Actions, Reactions | pp. 9–10, 13–15, 186 | Separate budgets; reactions refresh at own turn start; opportunity attack needs an authoritative leave-reach trigger and a melee attack. Declining a trigger does not consume a Reaction. |
| Light weapons and mastery | pp. 89–91 | One different Light weapon extra attack; no positive ability modifier on its damage; Nick moves that attack into Attack action once per turn; Graze, Sap, Slow, Vex implemented with source-timed expiration. |
| Fighter 1–3 | pp. 47–49, 88 | Defense; two Second Wind uses with one restored per Short Rest; Action Surge cannot supply Magic action; Tactical Mind consumes a use only when it turns failure into success; Champion critical range and Remarkable Athlete. |
| Rogue 1–3 | pp. 61–64 | Expertise; Sneak Attack once per global turn, including eligible off-turn attacks; Cunning Action; Steady Aim requires no movement and sets speed 0; Thief Fast Hands tool checks, climbing and jumping. |
| Cleric 1–3 | pp. 36–40 | Protector; slots 2 / 3 / 4+2; Channel Divinity two uses, one restored per Short Rest; Divine Spark targets another creature; Turn Undead applies Frightened/Incapacitated and flight; Life Domain slot-based healing and half-maximum Preserve Life. |
| Spell-slot restriction | p. 105 | At most one slot expended per global turn; applies to reactions too. Slot-free origin casting plus another slotted spell is allowed if action budgets permit. |
| Components and targeting | pp. 105–106 | Verbal/somatic/material requirements; Holy Symbol worth 5+ GP for Bless; range, sight, cover, target count, and target category validated. |
| Concentration | p. 179 | One concentration effect; damage saves DC max(10, half damage), capped at 30; temporary-HP damage still triggers saves; incapacitation/death ends it; linked buffs are removed. |
| Revised healing and spell damage | Cure Wounds p. 121; Healing Word p. 139; Inflict Wounds p. 143 | Cure Wounds 2d8 + ability per level-one slot; Healing Word 2d4 + ability; upcast +2 dice per level; Inflict Wounds uses a Constitution save, 2d10, half on success. |
| Other supported spells | Aid p. 107; Bane p. 112; Bless/Blindness p. 113; Guidance/Guiding Bolt p. 138; Light/Lesser Restoration p. 144; Sacred Flame p. 159; Shield of Faith p. 162; Spare the Dying p. 163; Thaumaturgy p. 169 | Aid modifies current and maximum HP without stacking; Bless/Bane modify attacks/saves; Guidance modifies the selected skill; Guiding Bolt grants next-attack Advantage; Lesser Restoration is a Bonus Action; Spare the Dying range is 15 feet; Sacred Flame ignores partial-cover saving bonuses. Light is restricted to the caster's own held object; Thaumaturgy currently exposes Booming Voice only. |
| Damage, healing, death | pp. 16–18 | Resistances/vulnerabilities apply once in correct order; damage cannot be negative; healing cannot revive dead characters; massive damage; natural 1/20 death saves; three successes stabilize, three failures kill; damage at zero and close-range critical hits; unconscious characters remain Prone after healing. |
| Rests | Short Rest p. 187; Long Rest p. 185 | One-hour Short Rest, individually selected Hit Dice and Constitution minimum 1; no automatic full heal or slot refill. Eight-hour Long Rest, six hours sleep; all Hit Dice recovered; 16 hours before starting another Long Rest; interruption validation. |

## Integration obligations and limits

All reducers return copied state and structured message keys. The engine must commit the returned actor/target arrays and RNG state atomically. `reconcileEffects` must run after mutations and at turn boundaries so effects attached to other creatures end when their source loses concentration or reaches an expiration boundary. Out-of-combat time must advance effect durations; a series of player clicks must not provide unlimited time-free resources.

Supported spells and class features remain deterministic when AI is disabled. Narration cannot supply damage, success, goal, progression, or reward decisions. No automated test establishes encounter enjoyment or human usability: external revised-rules reviewers and newcomer playtests remain release gates.

## Attribution

This work includes material taken from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC and available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode. Rules descriptions here are paraphrased implementation notes; the campaign's locations, characters, and story are original content.
