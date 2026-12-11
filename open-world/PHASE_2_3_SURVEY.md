# Phase 2.3.1–2.3.2 road survey and village benchmark

Distances are measured along a highway from the island hub. Coordinates are game metres in `[x, z]`. The east sites already exist. The north, south, and west entries identify locations and space for later district work.

| Corridor | Highway access | Local loop and anchor | Space for later work |
| --- | --- | --- | --- |
| East Coast | Lantern Harbor bridge at about 0.17 km, Crossroads turnoffs around 0.21 and 0.28 km, and the garden approach beyond the village. | Crossroads market square south of the main street, centred at `[235, 59.5]`. The market loop and cottage lane both return to the highway. The shoreline and orchard roads provide alternate routes around the nearby terrain. | Keep the harbour quays and crossings open. Preserve the gardens' service lane and crate challenge. The market's inner square has room for gathering points, with cottage frontages reserved for walking routes. |
| North Ridge | Ridge loop leaves near 0.285 km and rejoins near 0.705 km. | Candidate lodge near `[171, -520]`, on the outer edge of the ridge loop. Short stops can use the forest approach near `[108, -333]` and ridge pullout near `[137, -600]`. | Allow about 55 × 65 m for the lodge and cabins. Reserve a separate crest-to-landing line away from the highway for a later jump. |
| South Field | Field loop leaves near 0.567 km and rejoins near 1.00 km. | Candidate roadside market near `[158, 791]`, with farmsteads on the loop north and south of the market. The west and east links give deliveries two approaches. | Allow about 60 × 70 m for barns, turning space, and service yards. Keep field edges driveable and put irrigation crossings on the local road. |
| West Quarry | Shelf loop leaves near 0.61 km and rejoins near 1.08 km. | Candidate workshop yard near `[-858, 98]`, with the shelf road leading toward a quarry overlook near `[-1000, 52]`. | Allow about 80 × 90 m for haul roads and a later quarry stunt area. Preserve the existing Meadow Stunt Park activity and keep the new stunt approaches away from the through road. |

The previous road treatment used a wide, dark strip, three repeating rows of dashes, and similar bends across every region. The revised routes use longer curves, gravel approaches and shoulders, and a single subdued centre dash on rural highways. Painted lines stop before intersections, at the harbour crossing, and through the village. The village main street transitions to unmarked stone and contracts from 11 m to about 8.7 m of sealed width. The area between villages and outer route stations still needs the regional scenery work in 2.3.6–2.3.9.

## Crossroads benchmark

- **Approach:** Entry boards face both highway directions. The main street remains open past both local junctions, with lights set back from bends.
- **Destination:** A paved 20 × 15 m market square sits beside the through street. Shops, seating, and a taller cherry tree draw attention to the square. Nine cottages with varied setbacks face the surrounding streets.
- **Circulation:** The market loop is about 88 m and the cottage lane about 65 m. Both start and end on the main street, and neither doubles as a high-speed stunt approach. The outer edges hold buildings and fences, while trees and benches define smaller stopping areas within the square.
- **Verification:** The production build and existing landmark checks passed. A four-route geometry and streaming check sampled the full 2 km per highway, tested the causeway decks, and verified that adjacent chunk edges matched with a 500 km/h lookahead. The browser checks covered the village approach and local-street entrance. Full manual drives on the north, south, and west routes and a continuous village loop remain to be checked.

## 2.3.9–2.3.12 closeout

- **2.3.9 — Roadside scenery.** Twenty-six authored frontages break up the four highways. The East Coast runs past orchard rows and produce stands. North Ridge alternates forest edges and trailheads. South Field brings planted rows to the road. West Quarry has stone laydowns, works yards, and rest areas. Driveable pullouts and nearby poles help the stopping areas read from the driving camera.
- **2.3.10 — Navigation and stops.** Press **M**, choose **Plan a drive**, and select a district. The regional map highlights the signed route from the island and its turnoff. The same buttons still provide fast travel in the default mode. Existing challenges and district boards are available with **E**. The marked quarry repair bay clears impact effects in place.
- **2.3.11 — Terrain and collisions.** Fences share the source-model collision shapes. Ramps meet the terrain at both ends, pitched roofs have matching hulls, and building foundations follow their footprint. District owners load when a player or camera window touches the site, including the vehicle’s forward preload. The integration check verifies that each of the eight districts unloads and returns with one owner and the same collider layout.
- **2.3.12 — Regional review.** Added approach signs for named roadside stops and marked those stops on the regional map. Compared the four corridors to Crossroads’ layout, with a driveable arrival, an identifiable place to stop, and activity areas clear of through lanes. The locations below are reserved for Phase 2.4.

The [local evidence folder](../../phase-2.3-evidence) contains the normal-camera highway and district-loop recordings, plus stills of the districts and inter-district stretches. The recordings follow scripted route positions at ordinary driving speeds. Terrain and collision checks are separate from the camera review.

| Region | Highway recording | Local loops | Roadside still |
| --- | --- | --- | --- |
| East Coast | [Causeway to highway end](../../phase-2.3-evidence/highway-east.webm) | [Harbor, village and orchard](../../phase-2.3-evidence/loops-east.webm) | [Orchard Stand](../../phase-2.3-evidence/roadside-final-east.jpg) |
| North Ridge | [Causeway to highway end](../../phase-2.3-evidence/highway-north.webm) | [Forest Loop, lodge and lookout](../../phase-2.3-evidence/loops-north.webm) | [Birch Trailhead](../../phase-2.3-evidence/roadside-final-north.jpg) |
| South Field | [Causeway to highway end](../../phase-2.3-evidence/highway-south.webm) | [Field Loop and Farm Lane](../../phase-2.3-evidence/loops-south.webm) | [Field Produce](../../phase-2.3-evidence/roadside-final-south.jpg) |
| West Quarry | [Causeway to highway end](../../phase-2.3-evidence/highway-west.webm) | [Shelf Road, haul loop and Meadow Bypass](../../phase-2.3-evidence/loops-west.webm) | [Stoneworks](../../phase-2.3-evidence/roadside-final-west.jpg) |

The manual browser check covered selecting a route from the island map, driving Lantern Bridge at ordinary throttle and under boost, and opening the quarry repair bay. The production build and `node scripts/check-frontier-landmarks.mjs` passed.

## Phase 2.4 placement handoff

Coordinates are in world metres `[x, z]`. Use them as anchors for the asset and route work in 2.4.1. Keep signed vehicle lanes, marked loading bays, and stunt approaches clear when laying out people or wildlife.

| District and closest signed access | Gathering area | Wildlife pocket | Crossing and service route |
| --- | --- | --- | --- |
| **Lantern Harbor** · East Coast Highway, 0.17 km | West market and cafe forecourts `[137, 53]` | Sheltered west-bank greenery near `[128, 59]` | Cross on North or South Quay. Use the east-bank freight court for service. |
| **Crossroads Village** · East Coast Highway, Market Square near 0.25 km | Central square `[235, 60]` and shopfronts | Cottage gardens north of the highway near `[245, 14]` | Use the square-side crossings and cottage lane for walkers. Use the east service-yard lane for deliveries. |
| **Cherry Gardens** · Orchard Road at 0.28 km, east entrance at 0.37 km | Packing yard frontage `[318, 7]` | Orchard perimeter and tool-shed verge near `[344, -5]` | Cross the orchard lane at row ends. Use the packing lane for deliveries. Keep the crate yard and its entrance clear. |
| **Birch Overlook** · Orchard Road at 0.28 km, then the signed road past Cherry Gardens | Lookout bench and fence `[301, -60]` | Birch cover south of the lookout near `[308, -49]` | Approach behind the spectator fence. Keep the slalom and the jump landing open. |
| **Meadow Stunt Park** · Meadow Bypass at 0.17 km on West Quarry Highway | Spectator parking `[156, -53]` | Woodland behind the western arrival near `[157, -86]` | Use the signed approach from spectator parking to the trial start. Service traffic uses the perimeter road. |
| **North Ridge Lodge** · Forest Loop at 0.29 km, north return at 0.71 km | Lodge courtyard `[161, -522]` and overlook benches `[224, -569]` | Woodland behind the Forest Pullout near `[92, -348]` | Connect the courtyard to the cabins by Cabin Lane. Keep the overlook spur and reserved stunt slope open. |
| **South Field Market** · Field Loop at 0.57 km, south return at 1.00 km | Market frontage `[184, 802]` and farmhouse verge | South orchard `[105, 834]` | Use Market Bridge for pickup-to-market traffic and Field Bridge for the alternate route. Preserve the marked bays and barn aprons. |
| **West Quarry Workshop** · Shelf Road at 0.61 km, west return at 1.08 km | Quarry overlook `[-991, 67]` and workshop forecourt `[-855, 96]` | Vegetated rim outside the excavation near `[-1013, 55]` | Keep visitors on the overlook spur and within its fence. Use Workshop Approach and the Haul Loop for service. Keep the lower turnback open. |
