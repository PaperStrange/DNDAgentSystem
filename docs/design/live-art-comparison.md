# Live comparison of the same game scenario

The user clarified that the desired comparison is the actual game scenario rendered interactively in one window. The earlier four-image concept sheet does not satisfy that requirement.

## Delivered shape

`/art-lab.html` is an opt-in live comparison surface. One temporary instance of the real Reedwake rules-engine scenario supplies all four views: pixel fantasy, painted storybook, 3D diorama, and illustrated tabletop. Shared characters, coordinates, health, selection, turn, and action results prevent the views from drifting into different scenarios. A player can enlarge a view, compare the overview, and make a local presentation choice.

Movement, NPC interaction, attacks, and turns use the existing engine and shared command validation. The preview controls the three demo party members without requiring three accounts. It is limited to visual and interaction evaluation of this scenario; it is not a separate campaign progression or payment flow.

The diorama renders actual Three.js geometry and uses object/ground picking. Its projection differs from the top-down views, but its grid positions and game state are the same. Browsers without WebGL use the official Three SVGRenderer over the same scene and camera, with lower tessellation and simplified lighting clearly labeled. Rotation, selection and game actions remain live. Storybook, pixel, and tabletop draw individual live scene elements. No whole-scene concept image is used as the playable map.

## Isolation and operation

Run the normal server with `DND_ART_LAB=1` and an isolated `DND_DATA_DIR`. `/api/art-lab` and the comparison entry point are absent when the flag is off. Temporary sessions have opaque IDs, bounded requests/actions, a session cap and expiration. They use no account records, campaign-service persistence, model calls, checkout, or pilot metrics. Restarting the preview forgets these sessions.

Example on an available port:

```sh
DND_ART_LAB=1 DND_OFFLINE=1 DND_PORT=3000 DND_DATA_DIR=/tmp/lantern-art-preview node server/index.mjs
```

Open `/art-lab.html` on that server. Cloud-local addresses require the shared Cloud browser or a configured preview/forwarding connection. The regular campaign remains at `/`.

## Acceptance evidence

Verify all of the following on the running page before treating the live comparison as delivered:

- Four live views of the same authoritative snapshot; no separate simulations or static substitutes.
- Pointer selection in the diorama and top-down views resolves to the same authored tile/actor.
- Movement and actual damage/turn changes propagate to every view.
- Enlarge, compare and style choice preserve game state; reset is explicit.
- Character selection, keyboard movement and visible target/action feedback work.
- WebGL-disabled browsers render the same interactive 3D geometry in software; a failure of both paths produces an explicit message.
- Narrow layouts retain reachable controls; repeated mounting/updating releases animation, observer and WebGL resources.
- Flag-off access is unavailable and demo commands leave database documents/receipts unchanged.

Automated checks and live desktop observations are recorded with the implementation evidence. This comparison is a runtime proof for choosing a direction; it does not establish final art fidelity, animation completeness, production cost, or player preference.

## Reproducible checks

`npm run test:art-lab` starts isolated servers, drives actual browser controls and retains screenshots, a trace and a JSON result in `test-results/art-lab/`. It checks shared position/HP/turn state, pointer and keyboard input, presentation state, responsive layout, lifecycle cleanup, disabled routes and unchanged database documents/receipts. CI runs this separately from the full campaign browser journey. New backend, renderer and worker regressions also run in `npm test`.

The main campaign continues to offer its two existing player preferences. Selecting **Prefer this style** here records a comparison preference only. The storybook and diorama are candidates for further art development after user review, not approved replacements for every campaign screen.
