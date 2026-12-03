# Lantern Road art checkpoint — 2026-12-02

The user requested a checkpoint and backup of the unfinished product. Expansion stopped after the in-flight reference render completed. Art remains equal in priority to core systems; this checkpoint is not final visual acceptance.

## Saved work

- `public/assets/campaign/`: unchanged licensed 0x72 atlas, source coordinate list/readme, CC0 text, source manifest, credit note, accepted generated panorama, seven actual-render reference PNGs and a 21-case DPR verification JSON.
- `public/js/campaign-art.mjs`: cached atlas loading; exact sprite/portrait identity; native-grid actors and terrain; original seven-creature set; four civic landmarks; episode-aware scene/terrain direction; reduced-motion handling; fixed SVG icon family.
- `tests/campaign/art.test.mjs`: five passing checks, including complete content creature/episode art coverage and provenance integrity.
- `tools/render-campaign-art.mjs`: reproducible reference renderer; seven compositions at DPR 1, 1.25, and 2, all 21 checks passing.
- `docs/reconstruction/art-production.md`: art direction, evidence, actual sourcing sample, and unfinished acceptance gates.

## Measured sample, not a production claim

Accepted external families: one CC0 pack + one generated static panorama (1:1 family count). Authored creatures/landmarks/icons are a third production category. The panorama took one attempt and one acceptance after assistant visual inspection; image_gen reported 43.9 seconds. No full two-day benchmark, continuous labor timing, preferred asset ratio, external audience acceptance, or human art sign-off has been completed. Do not label the sample as proof of 75/25.

## Integration contract

`drawCampScene(ctx,w,h,{scene,episode,time,reducedMotion})` accepts exact content episode IDs. `drawTile(ctx,id,x,y,size,{episode,time,reducedMotion})` must receive the episode ID for outdoor identity. `drawActor` needs original monsters' `definitionId` as `preset`. `drawLandmark(ctx,id,x,y,size)` supports `ferry`, `orchard`, `clockhouse`, and `vigil`, placed only in reserved scenery. `ART.keyArt` points to the generated panorama; `EPISODE_ART` supplies focal positions. The UI agent has this contract and was refreshing the playable integration.

The static panorama is `/assets/campaign/lantern-road-key-art.png`. Reference images are `/assets/campaign/reference-scenes/{camp,characters,encounter,walking-orchard,rain-clockhouse,sky-seed-vigil,creature-lineup}.png`. Existing actual-play captures are `test-results/campaign-ui/{01-home-desktop,03-camp-desktop,04-camp-mobile-zh,05-exploration-desktop,06-exploration-mobile-zh}.png`; these may precede the last terrain and portrait improvement and should be regenerated, not assumed current.

## Resume first

Inspect all newly expanded episode/creature references individually, then refresh desktop/mobile actual play after the latest art import. Earlier inspected gameplay had generic dungeon floors; the new episode option explicitly corrects this, but integration acceptance requires a refreshed capture. Verify original enemies no longer fall back to generic guards, and landmarks never obscure interactive cells. Review small portraits, party differentiation, reduced motion, fractional DPR, and static-image focal crops. Then obtain human art-direction and outside-player readability feedback with the same weight as system validation.

No art-agent commits were made. The parent agent owns the checkpoint commit and remote backup.
