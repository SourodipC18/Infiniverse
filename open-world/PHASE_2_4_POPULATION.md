# Phase 2.4 population

## Asset inventory

The local game ships 64 GLB files, including compressed variants. Their scene
hierarchies contain no glTF skins or animation clips. The cat and owl in
`static/areas/areas.glb` and its compressed variant are the two reusable animal
models. The cat root is `baguiraPhysicalDynamic` and the owl root is
`sudoPhysicalDynamic`. Both have visual meshes and physics helper nodes.
The owl includes separate wing meshes. The current population uses visual
meshes and procedural movement.

The multipart `static/vehicle/oldSchool.glb` chassis, lights, and wheels are
the best local candidate for a small utility runabout in 2.4.8. The player
vehicle model can serve as a second hovercraft body if needed. Vehicle
movement will need to be driven in code.

The inventory found no reusable human model. Phase 2.4.3 introduced an
original low-poly resident with animated arms and legs, and outfits and
props that vary by role. Additional land or shoreline species need their
own models. The wolf audio is an ambient sound.

## District placement

Coordinates are world metres in `[x, z]`. The table records the initial
placement targets. The playable roster is listed below.

| District | People and walking route | Habitat, cover, and wildlife | Through access and service |
| --- | --- | --- | --- |
| Lantern Harbor | 4–6 patrons and market workers between the west forecourt `[137, 53]` and the cafe. Step back toward the storefronts for refuge. | 3 cats live around the west forecourt. Their homes are west of the quay lane. The bank shrub pocket `[128, 59]` has room for a later group with a suitable shoreline model. | Use North and South Quay for signed crossings. Service vehicles start from the east freight court. |
| Crossroads Village | 6–12 shoppers, vendors, and walkers around Market Square `[235, 60]`. Use storefront setbacks and the cottage lane, with refuge beside the stalls and benches. | 3 cats move in the open part of the square. Cottage gardens around `[245, 14]` provide a second, quieter habitat. | Use the square-side crossings and the east workshop service lane. Keep the highway open. |
| Cherry Gardens | 3–5 orchard or packing workers between the shed forecourt `[318, 7]`, row ends, and packing apron. Use the shed and hedges for cover. | 4 cats and 3 owls use the tool-shed verge and tree line near `[344, -5]`. | Deliver via Packing Lane. Keep the crate yard entrance and the centre orchard lane open. |
| Birch Overlook | 2–3 visitors between the lookout bench `[301, -60]` and the spectator fence. | 2–3 owls can use birch cover around `[308, -49]`. | Use the spectator path. Keep the slalom and landing clear. |
| Meadow Stunt Park | 3–5 spectators and a marshal between spectator parking `[156, -53]` and the viewing side of the fence. | 2–3 owls can use woodland near `[157, -86]`, behind the arrival. | Route service traffic around the perimeter, away from the trial start and landings. |
| North Ridge Lodge | 4–6 guests and staff from the courtyard `[161, -522]` to the cabin lane and overlook benches. Use the courtyard and cabin fronts as refuges. | 3–4 owls can use the clearing and trees behind Forest Pullout `[92, -348]`. Additional forest species need suitable models. | Keep the overlook spur and reserved jump corridor open. |
| South Field Market | 4–6 vendors, farm workers, and customers around the market frontage `[184, 802]` and farmhouse verge. Use covered stalls and the verge as refuges. | 3–5 cats could use the dry south orchard near `[105, 834]`. Farm animals need suitable models. | Use Market Bridge and Field Bridge for deliveries. Keep marked bays and barn aprons clear. |
| West Quarry Workshop | 3–5 workers and visitors split between the forecourt `[-855, 96]` and fenced overlook `[-991, 67]`. Keep walking routes inside those areas. | 2–3 owls can use cover near `[-1013, 55]` on the vegetated rim. | Use Workshop Approach and Haul Loop for the service route. Keep the lower turnback and stunt area open. |

## Population streaming

Each wildlife group belongs to a terrain chunk. District groups share
their district's owner. The North Ridge Forest Pullout has its own owner
so the clearing can load independently of the lodge. Lantern Harbor and
Crossroads Village demonstrate adjacent groups.

On the desktop quality setting, groups load within 52 m of their nearest
home and retire beyond 66 m, with a budget of 24 characters. The lower
quality setting uses 44 m, 60 m, and a budget of 20. The gap between load
and retire distances lets groups persist near a boundary. Complete groups
in the camera area take priority, and groups ahead can load early at speed.
Each character follows the same terrain surface as the district.
Wildlife movement stays inside the assigned home radius and residents
follow their authored routes. Unloading the district removes its models,
movement state, and group ownership. Model geometry and materials are shared.

The landmark integration check uses the real terrain streamer to step
from the harbor across the east road to the village, return, then leave
the district entirely. It checks group counts, ground height, model
cleanup, stable homes, and the Cherry Gardens groups. It also checks
habitat clearance from roads, activities, and district colliders.

## Playable resident routines in 2.4.3–2.4.4

| District | Where to see the residents | Roster |
| --- | --- | --- |
| Crossroads Village | Turn south off East Coast Highway at Market Square. The quieter route runs by the cottages to the north. | Eight shopkeepers, shoppers, and walkers around the square, plus two near Cottage Lane. |
| Lantern Harbor | Check the freight shed on the east bank and Lantern Cafe on the west bank. | Three freight workers and two cafe-side residents. |
| Cherry Gardens | Follow Orchard Road to the packing barn and the tool-shed verge. | Three packing-yard residents and one grower by the tool shed. |
| North Ridge Lodge | Follow Forest Loop to the lodge courtyard. Continue on the signed trail to Ridge Lookout. | Three visitors and staff at the lodge and two walkers at the lookout. |
| South Field Market | Check the pickup yard north of Market Bridge and the market forecourt on the south side. | Two farm workers near the pickup yard and four residents at the market. |
| West Quarry Workshop | Follow Shelf Road to Workshop Approach. Continue west on Shelf Road to the signed Quarry Overlook. | Three workshop workers and two overlook visitors. |
| Meadow Stunt Park | Turn onto Meadow Bypass and stop at the signed spectator parking. | One marshal and two spectators. |
| Birch Overlook | Follow the signed road past Cherry Gardens to the lookout benches. | Two visitors beside the slalom viewing area. |

Routes use staggered walks, different pause lengths, and work, greeting,
and lookout poses. The integration check samples the routes for clearance
from solid scenery, road lanes, and timed activities. It also checks
grounding, the crowd budget, and cleanup at every stop.

## Orchard and field wildlife in 2.4.5

- **Cherry Gardens.** Four cats forage in a short-grass strip between
  the orchard rows north of Orchard Lane. The opening around `[334, 14]`
  gives a view of all four. From Packing Lane, turn toward the orchard
  and continue to that opening. Three owls remain near the tool-shed tree line.
- **South Field Market.** Four farm cats forage along the east edge of
  the south orchard. Follow the signed Field Loop from either Market
  Bridge or the south highway return. Look west from the local road
  near `[126, 832]`.

The cats use separate foraging patches, pause to rest, and regroup at
their home spots on staggered schedules. The integration check follows a
full cycle from two approaches per site and checks ground, crop, and
road clearance.

## Forest and waterfront wildlife in 2.4.6

| Habitat | What to see | How to reach it |
| --- | --- | --- |
| Forest Pullout | Three owls hop between rest spots in a birch clearing. | Take Forest Loop off North Ridge Highway and follow the Forest Pullout sign. Stop beside the bench near `[98, -336]`. |
| Birch Overlook | Three owls use the birch cover below the spectator fence. | Follow Orchard Road to Birch Overlook. Look downhill from the spectator path near `[303, -54]`. |
| Lantern Harbor shore | Three cats patrol the dry shoreline garden beside Tide Market. | Turn onto the shore road on the west bank. Look toward the market from the bend near `[124, 56]`. |

The owls use short hops across land. The waterfront uses the existing
cat model for dry-bank wildlife. The game has no aquatic animal model.
The terrain check exercises movement, clearance from vehicle lanes, and
stable group counts on return at all three stops.

## Hovercraft reactions in 2.4.7

Residents step to the side and wildlife retreats within its habitat when
the hovercraft approaches their path. Faster approaches extend the
warning distance. Settled hovercraft and passes in a separate lane let
routines continue. After a short recovery, characters return along the
same route. Nearby meteor impacts also trigger a retreat on dry ground.

## Service traffic in 2.4.8

| District | Where to follow a vehicle |
| --- | --- |
| South Field Market | Use Field Loop to reach the farm pickup yard north of Market Bridge. The runabout loops past the barn and pauses at a bay near `[158, 755]`. |
| West Quarry Workshop | Take Shelf Road to Workshop Approach. A service runabout loops in the workshop forecourt and pauses near `[-858, 99]`. |

Service vehicles brake for crossing traffic and a blocked lane. Their
turnarounds are on local approaches away from highways and stunt routes.
Leaving a district unloads the vehicle and its collider. On return, the
vehicle begins another run at its bay.

## Activities and hazards in 2.4.9

The Meadow and Birch viewing areas keep spectators outside the timed
lanes. Spectators face the course during a run and resume their routines
when it ends. Jump approaches, landings, and the Cherry Gardens crate
yard have protected boundaries for retreat paths and service traffic.

Meteors look for a landing site away from busy squares, viewing areas,
through lanes, and course boundaries. A landing marker gives nearby
residents and wildlife time to retreat during free roam. Starting an
activity disarms nearby free-play stacks, and cancelling a run or
respawning clears pending challenge blasts. Retry rearms the challenge.

## Visibility and performance in 2.4.10

The streamer looks up to 44 m ahead along the hovercraft's path and gives
groups near the camera extra room to stay loaded when the player passes
them. Nearby characters and characters reacting to an impact still
update each frame. Distant offscreen groups update about every 125 ms
at desktop quality and every 180 ms at lower quality. The lower setting
uses body-only shadows for nearby residents. Distant residents skip shadows.

Short local browser samples used the same stops for the desktop and touch
settings. Touch controls and lower quality ran in a desktop browser.
Each cell reports characters projected into the camera view out of the
active population. Camera projection does not account for occlusion.

| Stop | Desktop | Touch |
| --- | ---: | ---: |
| Crossroads Market Square | 11 of 16 | 11 of 13 |
| Cherry Gardens orchard | 4 of 11 | 5 of 11 |
| Forest Pullout | 3 of 3 | 3 of 3 |
| East Coast Highway approach | 0 of 13 | 0 of 11 |

The approach sample faced down the highway with nearby groups offscreen.
The integration check covers early loading at boost speed, retention in
view, the slower cadence offscreen, and the lower quality budget.

## Return visits in 2.4.11

The browser playtest parked in each district, stepped its normal
population routines, drove through the area, moved out of streaming
range, and returned. These are counts at the selected stopping points,
where some groups in the same district can be farther away.

| Stop | Before and after | Characters observed moving |
| --- | ---: | ---: |
| Crossroads Market Square | 13 | 11 |
| Lantern Harbor east quay | 5 | 3 |
| Cherry Gardens orchard | 11 | 8 |
| North Ridge Lodge trail | 3 | 2 |
| South Field farm pickup | 6 | 4 |
| West Quarry workshop | 3 | 2 |
| Meadow spectator parking | 3 | 1 |
| Birch Overlook | 5 | 4 |
| Forest Pullout | 3 | 2 |

Departing removed the old character models. Returning restored the
observed counts with distinct models and the same habitat homes.
The quarry runabout advanced around its service loop in the browser.
The integration checks also exercise reactions, full routine cycles,
and traffic yielding.

The playtest captured the busy market, farm pickup, owl clearing,
and quarry service route. The existing animals are cats and owls.
The waterfront wildlife remains on dry banks.
