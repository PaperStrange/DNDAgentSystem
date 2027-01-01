# A Light for the Crossing

[Download the prologue MP4](https://raw.githubusercontent.com/PaperStrange/DNDAgentSystem/refs/heads/codex/lantern-road-v4-beyond-reedwake/docs/design/evidence/reedwake/gameplay.mp4) · [Download the four-view MP4](https://raw.githubusercontent.com/PaperStrange/DNDAgentSystem/refs/heads/codex/lantern-road-v4-beyond-reedwake/docs/design/evidence/reedwake/four-views.mp4) · [Play offline](https://raw.githubusercontent.com/PaperStrange/DNDAgentSystem/refs/heads/codex/lantern-road-v4-beyond-reedwake/docs/design/evidence/beyond-reedwake/Play-Reedwake.zip) · [Play locally](../../../../README.md#run-locally)

![Three travelers gathered around the fire on the title screen](welcome.webp)

## From fire to ferry

The camera starts at eye level with the party. Start **Try Solo** to move into a tactical view. Pick a leader, ask Oru who can use the oil, and bring an ember to the crossing lamp. The boat arrives after all four goals are complete. The party chooses when to leave. At camp the chronicle keeps the decision you made.

| A closer look at the party | The beacon and the returning ferry |
| --- | --- |
| [![Rowan, Pip, Mira and Oru near the fire](campfire.webp)](campfire.webp) | [![A lit beacon on the far bank and the covered boat at the landing](arrival.webp)](arrival.webp) |

[Read the ending at camp](camp.webp) · [See the beacon on a phone in Simplified Chinese](mobile-zh.webp)

## One encounter, four views

Run `npm run showcase` and open [the live comparison](http://localhost:3000/art-lab.html). Choose **Move** and select a square in any panel. Watch the same character move on every board. Enlarge a view, turn the camera with Q or E in 3D, then return to the four panels. Choosing a favorite here is local to this comparison. Resetting it leaves your saved campaign untouched.

[![Pixel, storybook, 3D and tabletop views sharing one set of controls](compare.webp)](four-views.mp4)

In solo or a saved game, **Menu → World style** offers three of these views. The screenshot links below show the same opening position after replay. Storybook is available in the comparison only.

| 3D at dusk | Pixel fantasy | Illustrated tabletop |
| --- | --- | --- |
| [![Miniatures and two bridges](diorama.webp)](diorama.webp) | [![Pixel party on the west bank](pixel.webp)](pixel.webp) | [![Illustrated party tokens and parchment grid](tabletop.webp)](tabletop.webp) |

The [software 3D capture](software.webp) was taken after deliberately losing WebGL. Lighting and silhouettes simplify. The test continued with a keyboard move in that same game.

## Art review

The [original concept](../../concepts/reedwake-direction.png) put a bright fire against cool water, with a path toward an answering light and compact controls around the edges. The playable scene keeps those cues. The shoreline, ropes, lamps and boats have depth as the camera turns. Faces and equipment are easiest to read at the fire or in the portraits. The high tactical view trades some of the concept's painted texture and horizon for a view of both bridges and the far bank.

When reviewing, try to find the next objective without opening the journal. Check whether a foreground tree obscures a target as you rotate, and whether you can tell who is acting on the narrow Chinese screen. Feedback on those moments and first-play duration still needs people playing on real devices.

## Capture notes

Both videos come from actual Chromium sessions with automated player inputs and offline narration. The solo edit condenses a longer run into 69 seconds. The [game's music and river and fire tracks](../../../../public/assets/campaign/sound/) were mixed at normal speed over the silent browser recording. The four-view clip shows the live comparison with movement, a hit, the next turn and a reset. These sped-up clips cannot measure frame rate.

The screenshots are WebP encodings of the browser captures. Solo stills use reduced motion. The art lab ran both WebGL and explicitly disabled WebGL. The [verification record](../../../reconstruction/implementation-status.md) covers saved groups, reconnection and accessibility. For repeatable runs, install Chromium with `npx playwright install chromium` and see the [browser commands](../../diorama-runtime.md#reproduce). No account data, invite codes or raw browser traces are included here.
