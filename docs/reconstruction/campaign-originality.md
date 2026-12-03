# The Lantern Road content inventory

This inventory describes the authored campaign files and their provenance. It is not a legal opinion, external originality review, or evidence that the episodes have been playtested.

## Story and map inventory

| Episode | Authored setting and activity | Original map composition | Persistent choice |
| --- | --- | --- | --- |
| A Light for the Crossing / 渡口的一盏灯 | Neighbors repair a ferry signal and agree how to care for a shared road. | Two reed banks joined by two narrow crossings; camp, watermarks, and a lamp landing. | A common oil jar or a named steward for reserves. |
| The Orchard That Walked / 行走的果园 | Growers and boat operators negotiate how living orchard rafts can share a waterway. | Raft orchard around a central water basin with crossing boardwalks and separate tree groves. | Seasonal drift lanes or rotating shared moorings. |
| Rain in the Clockhouse / 钟屋里的雨 | A municipal weather store has postponed too many rainy days; the party helps return them. | Three workshop galleries, two rain vessels, maintained passages, and a high night window. | Rain for gardens or public cisterns first. |
| The Sky Seed Vigil / 天种守夜 | A mountain waystation prepares seeds that will become next year's road lights. | Three open mountain terraces joined by two bridge routes, with three distinct lantern overlooks. | Many small lights with darkness between, or fewer staffed shelters. |

The story does not use the former adventure's named locations, cast, map layouts, factions, prisoner-rescue sequence, mine plot, or final antagonist. The new maps and narrative were composed for this project with AI assistance. Automated tests catch accidental legacy-name leakage, invalid coordinates, disconnected destinations, and impossible completion references; those checks do not establish copyright clearance.

## Asset and text provenance

| Material | Source | License record | Current status |
| --- | --- | --- | --- |
| English episode prose, dialogue, names, choices, and chronicle summaries | Project-authored, AI-assisted | Repository `LICENSE` (MIT) | Implemented content data; editorial review pending. |
| Simplified Chinese episode prose and UI catalog translations | Project-authored, AI-assisted | Repository `LICENSE` (MIT) | Implemented; native-language usability testing pending. These are not official translations. |
| Four ASCII map layouts and placements | Project-authored | Repository `LICENSE` (MIT) | Coordinates and reachability checked automatically. |
| Seven creatures: Wickling, Bramble Knot, Amber Beetle, Brass Measure, Rain Mote, Gale Ribbon, Spindle Sentinel | Original adventure creatures with bounded stat blocks | `source` records in `server/campaign/content.mjs`; repository `LICENSE` | No CR certification or playtest balance claim. They are not renamed SRD monster entries. |
| Quest items, cooperative private objectives, completion predicates | Project-authored | Repository `LICENSE` (MIT) | Declarative server data; engine controls outcomes. |
| Ferry watermarks, clockhouse rhythm check, rescue-cradle latch, gallery ladder, and terrace handholds | Original optional adventure opportunities; checks and movement use supported SRD mechanics | Authored text and placement: MIT; rules and Potion of Healing: [SRD attribution](srd-attribution.md) | Checks can fail without blocking completion. Latch reward, tools, action cost, and traversal distance are server-owned. |
| Episode illustration briefs and panoramic chapter art | Project-authored briefs; OpenAI image generation | `public/assets/campaign/sources.json` records prompt, generation time, dimensions, hash, and provenance | One panorama with four chapter focal regions is integrated. Assistant visual inspection is complete; human art-direction approval and preference testing remain open. |
| Rules material used by the revised engine | SRD 5.2.1 | [SRD attribution](srd-attribution.md) | Rules conformance must be evaluated separately from content validity. |

The gameplay art integration records 0x72 DungeonTileset II v1.7 as CC0 in `public/assets/campaign/sources.json`, together with its creator page, archive hash, and unmodified atlas hash. Seven original adventure-creature silhouettes and the environmental landmarks are authored renderer elements. One generated panorama is used for static chapter/chronicle presentation; it is not labeled CC0 or attributed to the tileset creator. These two externally sourced families do not establish the plan's proposed 75/25 allocation. A genuine two-day production benchmark and human visual acceptance are still required.

## Mechanical boundaries

- Five-foot grid; two to five players in a private party.
- A free level-one prologue, then three episodes at levels one, two, and three. The milestone campaign variant advances after the first two full episodes; quest items and private goals do not grant XP or early victory.
- Monsters have original, fixed stat blocks. Larger parties add explicitly listed creatures, rather than changing a creature's statistics after combat begins.
- Dialogue choices have stable IDs and one-per-party rewards. The server must enforce this policy transactionally; content flags alone are not replay protection.
- Every noncombat objective can be resolved by an explicit reachable interaction. There are no hidden timer races, language-dependent text matching, arbitrary AI rulings, or unimplemented tile puzzles in the completion graph.
- Three optional challenges use Perception, Investigation, and a thieves' tools latch. The level-three latch can be operated with Fast Hands; two optional climbing routes expose movement costs and Second-Story Work. Normal routes and all required story outcomes remain available after a failed check.
- Prior decisions remain in the chronicle. The finale acknowledges shared stewardship without claiming that earlier choices secretly changed unsupported mechanics.

## Unfinished acceptance work

The prologue's 15–20 minutes and full episodes' 45–60 minutes are design targets, not measured durations. Run mixed-experience parties at two, three, four, and five players; record waiting time, encounter difficulty, rest usage, reading time, and completion time. Have experienced revised-rules reviewers check encounters and the supported mechanics. Review English and Simplified Chinese copy on mobile, commission or integrate consistent art, and observe whether the persistent choices matter to players before advertising a finished commercial campaign.
