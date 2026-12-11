# Landmark expansion — 17 November 2026

Local implementation; no deployment or commit performed.

## Destinations

Follow the eastern road out of the original island near (96, 43):

- Lantern Harbor (158, 44): wide water channel, three bridges, four timber docks, four cabins, two shops, shore walks and an interactive beacon.
- Crossroads Village (234, 52): eight cabins, two shops, central square, streets, fences, lamps, flowering trees and a jukebox.
- Cherry Gardens (309, 20): 60 planted garden positions in six rows, eight orchard trees, two farm buildings, a stall and the existing six-crate timed challenge.
- Meadow Stunt Park (190, -59): four large ramps with an opposing jump pair, obstacle lane, eight-gate time trial, six free-play explosive crates and a reset interaction. Reach it from the island's northeastern road near (96, -23), or follow the district loop via Birch Overlook.
- Birch Overlook (283, -65): retained slalom and raised jump gate.

M opens destination travel. E activates nearby interaction prompts. No external art was added. Buildings reuse the island's cabin and cookie-shop models; the garden uses existing foliage and flowers rather than new crop meshes.

## Characters

The existing `baguiraPhysicalDynamic` and `sudoPhysicalDynamic` rigged models from the social area are reused as 13 moving characters across the harbor, village and garden. They follow bounded paths and move away when approached. No species or final visual suitability is confirmed until the pending playtest. There are no new animal art assets or animation clips.

## Confirmed checks

- Production build passed.
- Source and compressed runtime GLB node names match.
- `node scripts/check-frontier-landmarks.mjs` loads actual source geometry and exercises district construction, finite model bounds/colliders, reactive movement, ordered gate completion, and interaction/body cleanup using mocked game services.
- Ray checks against the actual bridge meshes confirmed the sampled planks meet road elevation within 0.001 units. Continuous deck collision covers plank gaps.
- District ownership now remains loaded while its footprint intersects the player/camera preload area.
- Git whitespace validation passed.

## Pending

Browser control was removed during the session after inspecting the old island intro and small market. The new build has NOT been visually inspected or driven. Screenshots, normal-view landmark visibility, character appearance, actual bridge traversal, ramp jumps, high-speed streaming, and full activity playthrough remain unverified. The geometry check is not a physics or rendering playtest. Do not treat this phase as visually accepted until those checks are completed.
