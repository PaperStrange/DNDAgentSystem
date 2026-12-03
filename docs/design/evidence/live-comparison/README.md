# Actual live comparison captures

These captures come from the actual `/art-lab.html` browser session, backed by the real Reedwake rules engine. They document the implementation; the review surface is the live playable page, not these pictures.

- [WebGL: four views of one encounter](webgl-four-views.png)
- [WebGL disabled: software 3D and the same three 2D renderers](software-four-views.png)

The final browser matrix passed both modes: 70 seconds for WebGL and 65 seconds for software 3D, with 32 named behavioral checkpoints per mode. It exercised actual movement, attack damage, turns, pointer/keyboard selection, responsive layout, focus/preference changes, repeated disposal, two browser Back returns and working movement after each return. No persistent documents or command receipts changed.

The test probe retains raw global listener counts. Its sole excluded instrumentation signature is the axe frame-messenger handler, identified by both exact function body and registration stack. An isolated static page reproduced one extra such handler per axe audit without any application loaded; see [attribution evidence](axe-listener-attribution.json). Application lifecycle listener counts remained exactly one each. This distinction prevents the test harness itself from being reported as a game listener leak.

See the [durable validation manifest](../../../checkpoints/lantern-road-live-art-validation.json), [comparison scope](../../live-art-comparison.md) and [3D limitations](../../diorama-runtime.md). Neither the screenshots nor automated accessibility checks establish human visual approval or complete accessibility.
