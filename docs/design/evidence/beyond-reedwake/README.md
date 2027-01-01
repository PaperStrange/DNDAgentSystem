# Beyond Reedwake

[Watch the three chapters](chapters.mp4) · [Run the game locally](../../../../README.md#run-locally) · [Return to the crossing](../reedwake/)

[![Rowan, Pip and Mira on Willowwake Raft Orchard](orchard.webp)](orchard.webp)

## Follow a promise from the orchard to the pass

Start a saved cooperative campaign. After the crossing, the growers ask which rafts should share a mooring. Choose **Goals** to see a destination, then zoom in on the braided roots at the crossroads. The guide leaves the decision to you. You can keep a record of the grafting tree even if you take the long way around.

| Stillhour Clockhouse | The Quiet Spindle |
| --- | --- |
| [![Nim stands between the rising rain wells](clockhouse.webp)](clockhouse.webp) | [![Three terraces joined by bridges above low clouds](high-bridges.webp)](high-bridges.webp) |
| The nearest brass frame clears Nim’s face. Turn the camera to watch it return. Opening the gutter reverses the rain. | The handholds and planked bridges offer different routes. The terrace lanterns stand on compass roses. |

## Light one lantern

| Before the party acts | After Rowan prepares the west light |
| --- | --- |
| [![Closed west lantern beside the party](west-before.webp)](west-before.webp) | [![The lantern petals unfold around warm light](west-lantern.webp)](west-lantern.webp) |

The first light counts toward the shared goal. Open **Goals** again to locate the middle lantern. **Interact** at the road marker to end the chapter once all the objectives are complete. The party’s four decisions return at the [last fire](camp.webp) and in the [Simplified Chinese chronicle summary on a phone](choices-zh.webp).

## Cast study

[![Nine people and six creatures displayed in three chapter rows](travelers.webp)](travelers.webp)

This separate studio lineup uses the game’s articulated figures. Each row shows the three residents and two creature designs of one chapter. Look for the rafter’s oar, the apprentice’s goggles and the skykeeper’s pointed hood while playing.

## Reproduce the scenes

Run `npm run test:chapters` with Chromium installed. A three-person rules simulation makes disposable saves at the start and end of each later chapter. The browser signs in, moves, locates goals, rotates the view, visits a story object, then opens the end save to check rejoining and camp. Each chapter runs with WebGL and [software 3D](software.webp). Details are in the [runtime notes](../../diorama-runtime.md).

The gameplay images come from the interactive client. The video cuts between real play sessions on a software WebGL renderer. The edit shortens waits, speeds up play and uses the game’s [original score](../../../../public/assets/campaign/sound/README.md). Use a local run to judge timing and smoothness on your device.
