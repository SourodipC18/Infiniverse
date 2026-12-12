// World coordinates shared by terrain, scenery, activities and the map.
const GARDEN_WEST_GATE = [-23, 18]

export const SOUTH_FIELDS = { id: 'fields', name: 'South Field Market', x: 158, z: 791, radius: 88, start: [6, -35], heading: -Math.PI / 2 }
export const WEST_QUARRY = { id: 'quarry', name: 'West Quarry Workshop', x: -900, z: 91, radius: 129, start: [61, 4], heading: Math.PI }
const meadowDirt = { id: 'meadow-dirt', name: 'Meadow Dirt Circuit', x: 274, z: -132, radius: 115, start: [-105, 0], heading: 0 }
const ridgeDrop = { id: 'ridge-drop', name: 'Ridge Drop', x: 248, z: -607, radius: 49, start: [-23, 28], heading: 0.9 }

export const STUNT_COURSES = {
    'meadow-dirt': {
        site: meadowDirt, width: 5.5,
        profile: [[-14, 0.3], [0, 0.3], [15, 0.38], [21, 0.98], [29, 2.64], [33, 2.81], [39, 1.65],
            [47, 0.45], [137, 0.42], [145, 0.98], [154, 3.08], [158, 3.3], [164, 1.85], [173, 0.43], [219, 0.35]],
        barriers: [118, 130], markers: [[4, 'DIRT CIRCUIT'], [27, 'FIRST JUMP'], [100, 'BREAK THROUGH'],
            [151, 'SECOND JUMP'], [196, 'BRAKE FOR RETURN ROAD']]
    },
    'ridge-drop': {
        site: ridgeDrop, width: 5.5,
        profile: [[-9, 9.55], [0, 9.54], [9, 9.97], [17, 11.05], [21, 11.18], [28, 8.9], [38, 6.05],
            [46, 5.15], [55, 4.82], [66, 4.43], [76, 4.25]],
        barriers: [], markers: [[4, 'RIDGE DROP'], [16, 'TAKEOFF'], [39, 'LANDING'], [58, 'TURN BACK VIA RETURN LOOP']]
    }
}
const stuntCourses = Object.values(STUNT_COURSES)

export const DESTINATIONS = [
    { id: 'harbor', name: 'Lantern Harbor', x: 158, z: 44, radius: 33, start: [-20, 0], heading: 0 },
    { id: 'market', name: 'Crossroads Village', x: 234, z: 44, radius: 50, start: [-26, 0], heading: 0 },
    { id: 'grove', name: 'Cherry Gardens', x: 309, z: 14, radius: 54, start: [7, 0], heading: 0 },
    { id: 'overlook', name: 'Birch Overlook', x: 283, z: -65, radius: 27, start: [-21, 0], heading: 0 },
    { id: 'circuit', name: 'Meadow Stunt Park', x: 190, z: -59, radius: 40, start: [-18, 7], heading: 0 },
    { id: 'ridge', name: 'North Ridge Lodge', x: 171, z: -520, radius: 89, start: [-11, 3.6], heading: 0.39 },
    SOUTH_FIELDS,
    WEST_QUARRY,
    meadowDirt,
    ridgeDrop
]

export function stuntPoint(site, along, across = 0)
{
    const tx = Math.cos(site.heading)
    const tz = -Math.sin(site.heading)
    return [site.x + site.start[0] + tx * along - tz * across, site.z + site.start[1] + tz * along + tx * across]
}

function stuntCoordinates(site, x, z)
{
    const dx = x - site.x - site.start[0]
    const dz = z - site.z - site.start[1]
    const tx = Math.cos(site.heading)
    const tz = -Math.sin(site.heading)
    return { along: dx * tx + dz * tz, across: dz * tx - dx * tz }
}

export function stuntPathDistance(x, z)
{
    let distance = Infinity
    for(const { site, width, profile } of stuntCourses)
    {
        const { along, across } = stuntCoordinates(site, x, z)
        distance = Math.min(distance, Math.hypot(
            Math.max(0, -along - 3, along - profile.at(-1)[0]), Math.max(0, Math.abs(across) - width)))
    }
    return distance
}

export function stuntHeight(x, z, ground)
{
    const ease = value => {
        const t = Math.max(0, Math.min(1, value))
        return t * t * (3 - 2 * t)
    }
    for(const { site, width, profile } of stuntCourses)
    {
        if(Math.abs(x - site.x) > site.radius + 22 || Math.abs(z - site.z) > site.radius + 22)
            continue
        const { along, across } = stuntCoordinates(site, x, z)
        const end = profile.findIndex(([station]) => station > along)
        if(end < 1 || Math.abs(across) >= width + 6)
            continue
        const [from, lower] = profile[end - 1]
        const [to, upper] = profile[end]
        const height = lower + (upper - lower) * (along - from) / (to - from)
        const taper = Math.min(along - profile[0][0], profile.at(-1)[0] - along)
        const blend = ease(taper / 8) * (1 - ease((Math.abs(across) - width) / 6))
        return ground + (height - ground) * blend
    }
    return ground
}

const [harbor, market, grove, overlook, circuit] = DESTINATIONS
const at = site => [site.x, site.z]
export const HIGHWAY_LENGTH = 2000
export const HIGHWAY_HALF_WIDTH = 5.5

function roundedRoad(points, maximumCut = 85)
{
    const path = [points[0]]
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    for(let i = 1; i < points.length - 1; i++)
    {
        const [previous, corner, next] = points.slice(i - 1, i + 2)
        const entryLength = Math.hypot(previous[0] - corner[0], previous[1] - corner[1])
        const exitLength = Math.hypot(next[0] - corner[0], next[1] - corner[1])
        const cut = Math.min(maximumCut, entryLength * 0.28, exitLength * 0.28)
        const start = mix(corner, previous, cut / entryLength)
        const end = mix(corner, next, cut / exitLength)
        const samples = Math.max(4, Math.ceil(cut / 3))
        for(let j = 0; j <= samples; j++)
        {
            const t = j / samples
            path.push(mix(mix(start, corner, t), mix(corner, end, t), t))
        }
    }
    path.push(points.at(-1))
    return path
}

function makeRoad(id, name, color, points, limit = Infinity)
{
    const path = roundedRoad(points, Number.isFinite(limit) ? 155 : 28)
    const segments = []
    let length = 0
    for(let i = 1; i < path.length && length < limit; i++)
    {
        const [x, z] = path[i - 1]
        const [nextX, nextZ] = path[i]
        const span = Math.hypot(nextX - x, nextZ - z)
        if(span < 0.001)
            continue

        const size = Math.min(span, limit - length)
        const tx = (nextX - x) / span
        const tz = (nextZ - z) / span
        segments.push({ x, z, tx, tz, size, start: length })
        length += size
    }
    return { id, name, color, highway: Number.isFinite(limit), segments, length }
}

export function pointAlongRoad(road, distance)
{
    const station = Math.max(0, Math.min(distance, road.length))
    const segment = road.segments.find(item => item.start + item.size >= station) ?? road.segments.at(-1)
    const { x, z, tx, tz, start } = segment
    return { x: x + tx * (station - start), z: z + tz * (station - start), tx, tz }
}

const highway = (id, name, color, points) => makeRoad(id, name, color, points, HIGHWAY_LENGTH)
export const HIGHWAYS = [
    highway('east', 'East Coast Highway', '#ffcc79', [[0, 0], [75, 44], [200, 44], [330, 44], [575, 81], [930, 149], [1250, 135], [1630, 67], [2180, 91]]),
    highway('north', 'North Ridge Highway', '#a8dffe', [[0, 0], [14, -82], [14, -200], [-46, -465], [-142, -770], [-134, -1080], [-47, -1430], [-44, -1750], [-101, -2200]]),
    highway('west', 'West Quarry Highway', '#efad9f', [[0, 0], [-88, -18], [-245, -18], [-547, -57], [-972, -143], [-1360, -127], [-1770, -72], [-2210, -122]]),
    highway('south', 'South Field Highway', '#c6ea9d', [[0, 0], [-23, 83], [-23, 209], [-42, 462], [32, 783], [64, 1100], [16, 1500], [-78, 2190]])
]

const [east, north, west, south] = HIGHWAYS
const coords = (road, distance) => {
    const { x, z } = pointAlongRoad(road, distance)
    return [x, z]
}
export const GATEWAYS = HIGHWAYS.map((road, index) => {
    const direction = ['East', 'North', 'West', 'South'][index]
    const { x, z, tx, tz } = pointAlongRoad(road, HIGHWAY_LENGTH)
    const spawn = pointAlongRoad(road, HIGHWAY_LENGTH - 24)
    return {
        id: `gateway-${road.id}`, name: `${direction} Gateway`, road, x, z, tx, tz,
        start: [spawn.x - x - spawn.tz * 2.5, spawn.z - z + spawn.tx * 2.5],
        heading: Math.atan2(-spawn.tz, spawn.tx), distance: HIGHWAY_LENGTH
    }
})

export function gatewaySurfaceDistance(x, z)
{
    for(const gateway of GATEWAYS)
    {
        const dx = x - gateway.x
        const dz = z - gateway.z
        if(Math.abs(dx) > 54 || Math.abs(dz) > 54)
            continue
        const along = dx * gateway.tx + dz * gateway.tz
        const across = dz * gateway.tx - dx * gateway.tz
        return Math.hypot(Math.max(0, Math.abs(along + 12) - 19), Math.max(0, Math.abs(across) - 10)) - 5
    }
    return Infinity
}

export function gatewayAt(x, z)
{
    return gatewaySurfaceDistance(x, z) <= 1
        ? GATEWAYS.find(gateway => Math.hypot(x - gateway.x, z - gateway.z) < 54)
        : undefined
}

export const SPEED_PAD_LENGTH = 7
export const SPEED_PAD_HALF_WIDTH = 1.8
export const SPEED_PAD_KMH = 500
export const SPEED_PADS = [
    { road: west, station: 1490 },
    { road: south, station: 1320 }
].map(({ road, station }) => {
    const { x, z, tx, tz } = pointAlongRoad(road, station)
    return { road, station, x: x - tz * 2.65, z: z + tx * 2.65, tx, tz }
})
const link = (id, points, name = '') => makeRoad(id, name, '#b7a392', points)

export const HARBOR_CROSSINGS = [
    { offset: -20, width: 8, label: 'NORTH QUAY' },
    { offset: 0, width: 12, label: 'LANTERN BRIDGE' },
    { offset: 20, width: 8, label: 'SOUTH QUAY' }
]

export const VILLAGE_SQUARE = { x: 1, z: 15.5, halfWidth: 10, halfDepth: 7.5 }
const villageLoop = [[-31, 0], [-24, 8], [-18, 19], [-10, 26], [10, 26], [18, 19], [23, 8], [32, 0]]
const villageLane = [[-23, 0], [-18, -9], [-9, -19], [6, -20], [17, -13], [23, 0]]
const villageRoad = (id, points) => link(id, points.map(([x, z]) => [market.x + x, market.z + z]))

export const GARDEN_LAYOUT = {
    westGate: GARDEN_WEST_GATE,
    packingYard: { x: 9.0, z: -7.1, halfWidth: 6.5, halfDepth: 5.6 },
    orchardColumns: [17, 23, 29, 35],
    orchardRows: [-12, -6, 6, 12],
    cropRows: [18, 21, 24],
    challenge: {
        start: [-33, -12],
        crates: [[-25, -12], [-21.5, -12], [-18, -12], [-12.5, -7], [-9, -7], [-5.5, -7]],
        yard: { x: -20, z: -10.5, halfWidth: 15.4, halfDepth: 6.2 }
    }
}
const gardenPoint = ([x, z]) => [grove.x + x, grove.z + z]
const gardenRoad = (id, points) => link(id, points.map(gardenPoint))

export const RIDGE_LAYOUT = {
    lodgeCourt: { x: 161, z: -522, halfWidth: 10, halfDepth: 10, height: 3.5 },
    crest: { x: 220, z: -566, height: 10.2 },
    overlook: { x: 224, z: -569, halfWidth: 7.6, halfDepth: 6.0, height: 9.7 },
    cabins: [
        { x: 168, z: -540, angle: 0.72, wall: 'clay', roof: 'trim', width: 4.7, depth: 4.0 },
        { x: 176, z: -549, angle: 0.52, wall: 'rust', roof: 'rail', width: 4.6, depth: 3.7 },
        { x: 195, z: -567, angle: 0.88, wall: 'wood', roof: 'blue', width: 4.8, depth: 4.1 }
    ],
}
const northRidgeLoop = link('north-ridge', [coords(north, 285), [106, -314], [151, -461], [129, -593], [35, -674], coords(north, 705)])
const ridgeTrail = link('north-lodge-trail', [coords(northRidgeLoop, 308), [155, -513], [176, -522], [194, -533],
    [207, -549], [215, -567], [213, -583], [201, -597], [179, -607], [147, -608], coords(northRidgeLoop, 418)])
const ridgeDropTurn = 110
const ridgeDropAccess = link('ridge-drop-access', [coords(ridgeTrail, ridgeDropTurn), [219, -579], stuntPoint(ridgeDrop, 0)])
const ridgeDropReturn = link('ridge-drop-return', [stuntPoint(ridgeDrop, 64), stuntPoint(ridgeDrop, 73), [249, -649],
    [228, -638], [214, -618], coords(ridgeTrail, 140)], 'Ridge Return Loop')

export const SOUTH_FIELD_LAYOUT = {
    canal: { z: -24, minX: -56, maxX: 60, halfWidth: 2.7, shoulder: 2.5 },
    crossings: [
        { x: -30, span: 15, width: 7.8, label: 'FIELD BRIDGE' },
        { x: 6, span: 15, width: 7.6, label: 'MARKET BRIDGE' }
    ],
    pickup: { x: -5, z: -40, halfWidth: 6.7, halfDepth: 8 },
    market: { x: 18, z: 6, halfWidth: 10.5, halfDepth: 13 },
    southYard: { x: -6, z: 45, halfWidth: 8.5, halfDepth: 7.5 },
    barnAprons: [
        { x: -1, z: -51, halfWidth: 5.8, halfDepth: 2.8 },
        { x: 4.3, z: 46, halfWidth: 2.8, halfDepth: 4.2 }
    ],
    plots: [
        { x: -49, z: -45, rows: 8, length: 19, spacing: 2.35, angle: 0, crop: 'greens' },
        { x: 36, z: -50, rows: 13, length: 32, spacing: 2.5, angle: 0, crop: 'blossom' },
        { x: -11, z: 4, rows: 6, length: 13, spacing: 2.35, angle: Math.PI / 2, crop: 'greens' },
        { x: 40, z: 40, rows: 10, length: 28, spacing: 2.7, angle: Math.PI / 2, crop: 'strawberries' }
    ],
    orchard: { x: -54, z: 43, columns: 4, rows: 4, spacing: 4.9 }
}

const fieldPoint = ([x, z]) => [SOUTH_FIELDS.x + x, SOUTH_FIELDS.z + z]
const [, marketBridge] = SOUTH_FIELD_LAYOUT.crossings
const southFlats = link('south-flats', [coords(south, 567), [93, 644], [108, 701], [118, 728], [128, 754],
    [128, 782], [135, 806], [121, 854], [88, 965], coords(south, 1000)])
const fieldLane = link('south-farm-lane', [coords(southFlats, 199), fieldPoint([-18, -55]), fieldPoint([-6, -46]),
    fieldPoint([marketBridge.x, -36]), fieldPoint([marketBridge.x, -12]), fieldPoint([11, -2]), fieldPoint([13, 13]),
    fieldPoint([-2, 29]), fieldPoint([-14, 39]), [136, 839], coords(southFlats, 346)])

export const QUARRY_LAYOUT = {
    cut: { x: -55, z: 9, halfWidth: 51, halfDepth: 46 },
    workshop: { x: 45, z: 5, halfWidth: 19, halfDepth: 10, height: 3.65 },
    floor: { x: -50, z: 12, halfWidth: 9.0, halfDepth: 8.0, height: 1.15 },
    overlook: { x: -91, z: -24, halfWidth: 7.5, halfDepth: 6.6, height: 5.15 },
    reserve: { x: 28, z: 54, halfWidth: 12, halfDepth: 17 }
}

export const MEADOW_ARRIVAL = { x: -34, z: 6, halfWidth: 6.5, halfDepth: 7.2 }
const eastDistricts = link('east-districts', [[121, 44], at(harbor), [189, 44], at(market), [273, 42], at(grove),
    [310, -26], at(overlook), [245, -62], [239, -41], [232, -23], [209, -20], [174, -21], [147, -25], [132, 5], [143, 44]])
const parkBypass = makeRoad('park-bypass', 'Meadow Bypass', '#b9d8c6', [coords(west, 167), [-178, -60], [-177, -115], [-150, -153],
    [-89, -171], coords(north, 163), [63, -158], [111, -137], [135, -108], [145, -74], [147, -47], [147, -25]])
const parkArrival = link('meadow-arrival', [coords(parkBypass, parkBypass.length - 29), [149, -53],
    [circuit.x + MEADOW_ARRIVAL.x, circuit.z + MEADOW_ARRIVAL.z]])
const meadowDirtTurn = 428
const meadowDirtAccess = link('meadow-dirt-access', [coords(parkBypass, meadowDirtTurn), [146, -132],
    stuntPoint(meadowDirt, 0)], 'Dirt Circuit Access')
const meadowDirtReturn = link('meadow-dirt-return', [stuntPoint(meadowDirt, 205), stuntPoint(meadowDirt, 216),
    [385, -157], [311, -167], [235, -167], [174, -159], [151, -146], coords(meadowDirtAccess, 19)], 'Dirt Circuit Return')

const westShelf = makeRoad('west-shelf', 'Shelf Road', '#b7a392', [coords(west, 610), [-686, 27], [-813, 56], [-870, 55], [-925, 44],
    [-998, 39], [-1049, 20], coords(west, 1080)])
const quarryApproach = makeRoad('quarry-approach', 'Workshop Approach', '#b7a392', [coords(westShelf, 252), [-823, 78], [-836, 94], [-855, 96], [-882, 97]])
const quarryHaul = makeRoad('quarry-haul', 'Quarry Haul Loop', '#b7a392', [[-882, 97], [-899, 119], [-918, 138], [-945, 139],
    [-973, 127], [-985, 111], [-979, 93], [-958, 92], [-947, 104], [-925, 111], [-912, 90],
    [-919, 68], [-940, 53], coords(westShelf, 392)])
const quarryOverlook = makeRoad('quarry-overlook', 'Quarry Overlook', '#b7a392', [coords(westShelf, 436), [-985, 53], [-991, 67]])

const QUARRY_GRADES = {
    'quarry-approach': [[0, 3.50], [38, 3.65], [quarryApproach.length, 3.65]],
    'quarry-haul': [[0, 3.65], [38, 4.7], [72, 6.65], [96, 6.7], [116, 5.25], [143, 3.07],
        [168, 1.38], [176, 1.15], [190, 1.15], [204, 1.62], [239, 4.15], [269, 4.60], [quarryHaul.length, 3.48]],
    'quarry-overlook': [[0, 3.45], [10, 3.96], [25, 5.15], [quarryOverlook.length, 5.15]]
}

export function quarryRoadHeight(road, station)
{
    const grades = QUARRY_GRADES[road.id]
    if(!grades)
        return null
    const end = grades.findIndex(([distance]) => distance >= station)
    if(end <= 0)
        return (end === 0 ? grades[0] : grades.at(-1))[1]
    const [start, startHeight] = grades[end - 1]
    const [finish, finishHeight] = grades[end]
    return startHeight + (finishHeight - startHeight) * (station - start) / (finish - start)
}

export const SIDE_ROADS = [
    eastDistricts,
    villageRoad('village-market-loop', villageLoop),
    villageRoad('village-cottage-lane', villageLane),
    villageRoad('village-service-lane', [[36, 0], [41, -5], [41, -18], [39, -23]]),
    link('east-shore', [[120, 44], [124, 64], [158, 64], [188, 64], [203, 44]]),
    link('harbor-north', [[121, 44], [125, 32], [135, 24], [181, 24], [193, 30], [200, 44]]),
    link('harbor-west-quay', [[142, 24], [142, 44], [142, 64]]),
    link('harbor-east-quay', [[174, 24], [174, 44], [174, 64]]),
    link('east-orchard', [[276, 44], [274, 72], [307, 74], [345, 65], coords(east, 371)]),
    gardenRoad('garden-orchard-lane', [[-2.4, 0], [11, 0], [35, 0], [43, 7], [46, 20]]),
    link('garden-east-entrance', [gardenPoint([46, 20]), [358, 40], coords(east, 374)]),
    gardenRoad('garden-packing-lane', [[3, 0], [8.8, -3], [9, -9.6]]),
    gardenRoad('garden-crate-entrance', [GARDEN_LAYOUT.westGate, [-25, 11], [-28, 3.5], [-33, -4], GARDEN_LAYOUT.challenge.start]),
    link('island-stunt', [[96, -23], [125, -31], [147, -25]]),
    parkBypass,
    parkArrival,
    meadowDirtAccess,
    meadowDirtReturn,
    northRidgeLoop,
    ridgeTrail,
    ridgeDropAccess,
    ridgeDropReturn,
    link('north-forest-pullout', [coords(northRidgeLoop, 130), [102, -333], [97, -336]], 'Forest Pullout'),
    link('north-lodge-cabin-lane', [[176, -522], [174, -529], [171, -534], [179, -540], [188, -554], [191, -562]]),
    link('north-lodge-lookout', [coords(ridgeTrail, 93), [218, -565], [224, -569]]),
    link('east-north', [coords(east, 535), [467, -145], [340, -296], [172, -386], coords(north, 475)]),
    link('north-west', [coords(north, 558), [-302, -403], [-421, -241], coords(west, 525)]),
    westShelf,
    quarryApproach,
    quarryHaul,
    quarryOverlook,
    link('west-south', [coords(west, 438), [-362, 184], [-237, 344], coords(south, 446)]),
    southFlats,
    fieldLane,
    link('south-farm-service', [coords(fieldLane, 149), fieldPoint([-7, 37]), fieldPoint([-6, 45])]),
    link('south-east', [coords(south, 400), [189, 416], [369, 306], coords(east, 480)])
]

const INDEX_SIZE = 64
const SEARCH_DISTANCE = 64
const roadIndex = new Map()
const indexKey = (x, z) => x + z * 65536
const indexCell = value => Math.floor(value / INDEX_SIZE)
for(const road of [...HIGHWAYS, ...SIDE_ROADS])
{
    for(const segment of road.segments)
    {
        const { x, z, tx, tz, size } = segment
        const endX = x + tx * size
        const endZ = z + tz * size
        for(let iz = indexCell(Math.min(z, endZ) - SEARCH_DISTANCE); iz <= indexCell(Math.max(z, endZ) + SEARCH_DISTANCE); iz++)
        {
            for(let ix = indexCell(Math.min(x, endX) - SEARCH_DISTANCE); ix <= indexCell(Math.max(x, endX) + SEARCH_DISTANCE); ix++)
            {
                const key = indexKey(ix, iz)
                if(!roadIndex.has(key))
                    roadIndex.set(key, [])
                roadIndex.get(key).push({ road, segment })
            }
        }
    }
}

export function destinationAt(x, z, margin = 0)
{
    return DESTINATIONS.find(site => Math.hypot(x - site.x, z - site.z) <= site.radius + margin)
}

export function nearestRoad(x, z, highwaysOnly = false)
{
    let nearest = null
    let best = SEARCH_DISTANCE * SEARCH_DISTANCE
    for(const { road, segment } of roadIndex.get(indexKey(indexCell(x), indexCell(z))) ?? [])
    {
        if(highwaysOnly && !road.highway)
            continue

        const { x: ax, z: az, tx, tz, size, start } = segment
        const dx = x - ax
        const dz = z - az
        const along = Math.max(0, Math.min(size, dx * tx + dz * tz))
        const offsetX = dx - tx * along
        const offsetZ = dz - tz * along
        const distance = offsetX * offsetX + offsetZ * offsetZ
        if(distance < best)
        {
            best = distance
            nearest = { road, x: ax + tx * along, z: az + tz * along, station: start + along, tx, tz }
        }
    }
    if(nearest)
        nearest.distance = Math.sqrt(best)
    return nearest
}

export function routeDistance(x, z)
{
    return nearestRoad(x, z)?.distance ?? Infinity
}

export function villageRoadBlend(x, z)
{
    const t = Math.max(0, Math.min(1, (45 - Math.abs(x - market.x)) / 12))
    const across = Math.max(0, Math.min(1, (18 - Math.abs(z - market.z)) / 6))
    return t * t * (3 - 2 * t) * across * across * (3 - 2 * across)
}

export function highwayWidthAt(x, z)
{
    const village = villageRoadBlend(x, z)
    return HIGHWAY_HALF_WIDTH - 1.15 * village
}

export const ROAD_SIGNS = [
    { road: north, station: 253, side: 1, label: 'NORTH RIDGE LODGE', detail: 'RIGHT AT FOREST LOOP' },
    { road: north, station: 740, side: -1, reverse: true, label: 'NORTH RIDGE LODGE', detail: 'LEFT AT FOREST LOOP' },
    { road: northRidgeLoop, station: 112, side: -1, label: 'FOREST PULLOUT', detail: 'OWLS BY THE BENCH' },
    { road: northRidgeLoop, station: 285, side: 1, label: 'LODGE AND OVERLOOK', detail: 'RIDGE TRAIL AHEAD' },
    { road: northRidgeLoop, station: 441, side: -1, reverse: true, label: 'LODGE AND OVERLOOK', detail: 'RIDGE TRAIL AHEAD' },
    { road: ridgeTrail, station: 77, side: 1, label: 'RIDGE LOOKOUT', detail: 'PULLOUT ON THE RIGHT' },
    { road: ridgeTrail, station: ridgeDropTurn - 13, side: 1, label: 'RIDGE DROP', detail: 'JUMP COURSE AT NEXT TURN' },
    { road: south, station: 534, side: -1, label: 'SOUTH FIELD MARKET', detail: 'LEFT ONTO FIELD LOOP' },
    { road: south, station: 1036, side: 1, reverse: true, label: 'SOUTH FIELD MARKET', detail: 'RIGHT ONTO FIELD LOOP' },
    { road: southFlats, station: 179, side: -1, label: 'SOUTH FIELD FARMS', detail: 'LEFT FOR PICKUP AND MARKET' },
    { road: southFlats, station: 367, side: -1, reverse: true, label: 'SOUTH FIELD MARKET', detail: 'RIGHT AT FARM LANE' },
    { road: west, station: 576, side: 1, label: 'WEST QUARRY WORKSHOP', detail: 'LEFT ONTO SHELF ROAD' },
    { road: west, station: 1118, side: -1, reverse: true, label: 'WEST QUARRY WORKSHOP', detail: 'RIGHT ONTO SHELF ROAD' },
    { road: westShelf, station: 225, side: 1, label: 'WORKSHOP AND QUARRY', detail: 'LEFT FOR THE SERVICE YARD' },
    { road: westShelf, station: 413, side: 1, label: 'QUARRY OVERLOOK', detail: 'LEFT FOR SPECTATOR PARKING' },
    { road: west, station: 200, side: 1, reverse: true, label: 'MEADOW STUNT PARK', detail: 'LEFT ONTO MEADOW BYPASS' },
    { road: parkBypass, station: 36, side: -1, label: 'MEADOW STUNT PARK', detail: 'FOLLOW MEADOW BYPASS' },
    { road: parkBypass, station: meadowDirtTurn - 21, side: -1, label: 'MEADOW DIRT CIRCUIT', detail: 'TURN OFF FOR JUMPS' },
    { road: parkBypass, station: meadowDirtTurn + 22, side: 1, reverse: true, label: 'MEADOW DIRT CIRCUIT', detail: 'TURN OFF FOR JUMPS' },
    { road: parkBypass, station: parkBypass.length - 51, side: -1, label: 'MEADOW STUNT PARK', detail: 'LEFT FOR SPECTATOR PARKING' },
    { road: parkBypass, station: parkBypass.length - 21, side: -1, reverse: true, label: 'MEADOW STUNT PARK', detail: 'RIGHT FOR SPECTATOR PARKING' },
    { road: east, station: 120, side: 1, label: 'LANTERN HARBOR', detail: 'EAST COAST' },
    { road: east, station: 191, side: -1, reverse: true, label: 'LANTERN HARBOR', detail: 'QUAYS AND BRIDGES AHEAD' },
    { road: east, station: 207, side: 1, label: 'CROSSROADS VILLAGE', detail: 'MARKET SQUARE AHEAD' },
    { road: east, station: 285, side: -1, reverse: true, label: 'CROSSROADS VILLAGE', detail: 'MARKET SQUARE AHEAD' },
    { road: east, station: 275, side: -1, label: 'CHERRY GARDENS', detail: 'LEFT AT ORCHARD ROAD' },
    { road: east, station: 372, side: 1, label: 'CHERRY GARDENS', detail: 'EAST ORCHARD ENTRANCE' },
    { road: eastDistricts, station: 219, side: 1, label: 'BIRCH OVERLOOK', detail: 'FOLLOW THE ORCHARD ROAD' },
    { road: eastDistricts, station: 312, side: -1, reverse: true, label: 'BIRCH OVERLOOK', detail: 'SLALOM AND LOOKOUT AHEAD' },
    ...[[east, 1095], [north, 178], [west, 1640], [south, 681]].map(([road, station]) => ({
        road, station, side: 1, label: 'CURVE AHEAD', detail: 'EASE OFF BOOST'
    })),
    ...SPEED_PADS.map(({ road, station }) => ({
        road, station: station - 30, side: 1, label: '500 KM/H SPEED PAD', detail: 'BLUE CHEVRONS IN OUTBOUND LANE'
    })),
    ...GATEWAYS.flatMap(gateway => [1760, 1940].map(station => ({
        road: gateway.road, station, side: 1, label: gateway.name.toUpperCase(),
        detail: station === 1760 ? 'BRAKING ZONE AHEAD' : 'TURNAROUND AT 2.00 KM'
    }))),
    ...HIGHWAYS.flatMap(road => [145, 500, 1000, 1500].filter(station => road !== east || station !== 145).map(station => ({
        road, station, side: 1, label: road.name.toUpperCase(),
        detail: `${((HIGHWAY_LENGTH - station) / 1000).toFixed(2)} KM TO GATEWAY`
    })))
].map(sign => ({ ...sign, point: pointAlongRoad(sign.road, sign.station) }))

const routeLeg = (road, from, to = road.length) => ({ road, from, to })
export const DRIVING_ROUTES = {
    ...Object.fromEntries(GATEWAYS.map(gateway => [gateway.id, {
        approach: `${gateway.road.name} · Orbital launch at 2.00 km`,
        legs: [routeLeg(gateway.road, 0, gateway.distance)]
    }])),
    harbor: {
        approach: 'East Coast Highway · Quays at 0.17 km',
        legs: [routeLeg(east, 0, 169)]
    },
    market: {
        approach: 'East Coast Highway · Market Square near 0.25 km',
        legs: [routeLeg(east, 0, 245)]
    },
    grove: {
        approach: 'East Coast Highway · Orchard Road at 0.28 km',
        legs: [routeLeg(east, 0, 283), routeLeg(eastDistricts, 151.5, 196)]
    },
    overlook: {
        approach: 'Take Orchard Road at 0.28 km and follow signs past Cherry Gardens.',
        legs: [routeLeg(east, 0, 283), routeLeg(eastDistricts, 151.5, 281)]
    },
    circuit: {
        approach: 'West Quarry Highway · Meadow Bypass at 0.17 km',
        legs: [routeLeg(west, 0, 167), routeLeg(parkBypass, 0, parkBypass.length - 29), routeLeg(parkArrival, 0)]
    },
    ridge: {
        approach: 'North Ridge Highway · Forest Loop at 0.29 km',
        legs: [routeLeg(north, 0, 285), routeLeg(northRidgeLoop, 0, 308), routeLeg(ridgeTrail, 0, 20)]
    },
    fields: {
        approach: 'South Field Highway · Field Loop at 0.57 km',
        legs: [routeLeg(south, 0, 567), routeLeg(southFlats, 0, 199), routeLeg(fieldLane, 0, 119)]
    },
    quarry: {
        approach: 'West Quarry Highway · Shelf Road at 0.61 km',
        legs: [routeLeg(west, 0, 610), routeLeg(westShelf, 0, 252), routeLeg(quarryApproach, 0, 64)]
    },
    'meadow-dirt': {
        approach: 'Take Meadow Bypass and turn into Dirt Circuit Access at the signed junction.',
        legs: [routeLeg(north, 0, 163), routeLeg(parkBypass, 310.1, meadowDirtTurn), routeLeg(meadowDirtAccess, 0)]
    },
    'ridge-drop': {
        approach: 'Follow Forest Loop and Ridge Trail past the lodge, then take the signed Ridge Drop turnoff.',
        legs: [routeLeg(north, 0, 285), routeLeg(northRidgeLoop, 0, 308), routeLeg(ridgeTrail, 0, ridgeDropTurn), routeLeg(ridgeDropAccess, 0)]
    }
}

export const ROADSIDE_PULLOUTS = [
    { x: 124, z: 61, angle: 0.5 },
    { x: 191, z: 64, angle: Math.PI },
    { x: 272, z: 69, angle: Math.PI },
    { x: 345, z: 65, angle: Math.PI },
    { x: 96, z: -340, angle: Math.PI / 4 }
]

// Station, side of travel and frontage type. Keep the junctions and the ends of curves open.
const highwayFrontages = {
    east: [[422, 1, 'orchard'], [623, -1, 'produce'], [892, 1, 'orchard'], [1206, -1, 'rest'], [1554, 1, 'produce'], [1825, -1, 'orchard']],
    north: [[214, 1, 'woodland'], [396, -1, 'rest'], [642, 1, 'woodland'], [926, -1, 'trail'], [1258, 1, 'woodland'], [1616, -1, 'trail'], [1839, 1, 'woodland']],
    south: [[228, -1, 'field'], [492, 1, 'produce'], [726, -1, 'field'], [1106, 1, 'produce'], [1434, -1, 'field'], [1761, 1, 'rest']],
    west: [[234, 1, 'stone'], [374, -1, 'works'], [718, 1, 'stone'], [951, -1, 'rest'], [1241, 1, 'works'], [1539, -1, 'stone'], [1808, 1, 'works']]
}
const frontageNames = {
    east: { 623: 'Orchard Stand', 1206: 'Coast Rest Area' },
    north: { 396: 'Forest Rest Area', 926: 'Birch Trailhead', 1616: 'Upper Trailhead' },
    south: { 492: 'Farm Stand', 1106: 'Field Produce', 1761: 'Field Rest Area' },
    west: { 374: 'Stone Yard', 951: 'Shelf Rest Area', 1241: 'Stoneworks' }
}

export const ROADSIDE_FRONTAGES = HIGHWAYS.flatMap(road => highwayFrontages[road.id].map(([station, side, kind]) => {
    const { x, z, tx, tz } = pointAlongRoad(road, station)
    const nx = -tz * side
    const nz = tx * side
    const stopping = ['rest', 'produce', 'trail', 'works'].includes(kind)
    return { road, station, side, kind, stopping, name: frontageNames[road.id][station],
        x: x + nx * 14, z: z + nz * 14, tx, tz, nx, nz }
}))

export function frontagePoint(frontage, along, outward)
{
    return {
        x: frontage.x + frontage.tx * along + frontage.nx * outward,
        z: frontage.z + frontage.tz * along + frontage.nz * outward
    }
}

export function frontageAccessDistance(x, z)
{
    let distance = Infinity
    for(const stop of ROADSIDE_FRONTAGES)
    {
        if(!stop.stopping || Math.abs(x - stop.x) > 21 || Math.abs(z - stop.z) > 21)
            continue
        const dx = x - stop.x
        const dz = z - stop.z
        const along = dx * stop.tx + dz * stop.tz
        const outward = dx * stop.nx + dz * stop.nz
        const bay = Math.hypot(Math.max(0, Math.abs(along) - 8.5), Math.max(0, Math.abs(outward) - 3.6))
        const entrance = Math.hypot(Math.max(0, Math.abs(along + 4) - 1.8), Math.max(0, Math.abs(outward + 5.7) - 3))
        distance = Math.min(distance, bay, entrance)
    }
    return distance
}

export const ACTIVITY_ROUTES = {
    circuit: {
        label: 'Meadow time trial', limit: 45, hint: 'Follow the lit gates clockwise.',
        gates: [[-5, 7], [12, 7], [20, -2], [15, -16], [0, -20], [-15, -14], [-20, -3], [-16, 7]]
    },
    overlook: {
        label: 'Overlook slalom', limit: 35, hint: 'Weave through the gates, then take the ramp.',
        gates: [[-14, 3], [-8, -3], [-2, 3], [4, 0], [14, 0, true], [21, 0]]
    },
    'meadow-dirt': {
        label: 'Meadow Dirt Circuit', limit: 55, hint: 'Boost over the crests. Land before hitting the painted panels head-on.',
        gates: [[15, 0], [40, 0, true], [106, 0], [122, 0], [134, 0], [167, 0, true], [202, 0]]
            .map(([along, across, aerial]) => [along + meadowDirt.start[0], across, aerial])
    },
    'ridge-drop': {
        label: 'Ridge Drop', limit: 35, hint: 'Boost over the crest, then brake on the landing and follow the loop.',
        gates: [9, 27, 44, 70].map(along => {
            const [x, z] = stuntPoint(ridgeDrop, along)
            return [x - ridgeDrop.x, z - ridgeDrop.z, along === 27]
        })
    }
}

function roadCheckpoint(road, station)
{
    const { x, z } = pointAlongRoad(road, station)
    return [x, z]
}

function roadStart(road, station)
{
    const { x, z, tx, tz } = pointAlongRoad(road, station)
    return { position: [x, z], heading: Math.atan2(-tz, tx) }
}

export const REGIONAL_ACTIVITIES = {
    harbor: {
        label: 'Lantern Bridge Run', limit: 65,
        hint: 'Cross the stone bridge, turn north on East Quay, then return over the timber bridge.',
        start: { position: [138, 44], heading: 0 },
        gates: [[158, 44], [174, 44], [174, 33], [174, 24], [158, 24], [141, 24]]
    },
    ridge: {
        label: 'Ridge Hill Climb', limit: 80,
        hint: 'Follow Ridge Trail uphill. Turn into the signed overlook to finish.',
        start: roadStart(ridgeTrail, 22),
        gates: [...[36, 50, 64, 77, 89].map(station => roadCheckpoint(ridgeTrail, station)), [217, -565], [224, -569]]
    },
    fields: {
        label: 'Market Produce Delivery', limit: 75, delivery: true,
        hint: 'Produce loaded. Cross Market Bridge and stop in the marked bay to unload.',
        start: { position: [164, 756], heading: -Math.PI / 2 },
        gates: [...[87, 100, 111].map(station => roadCheckpoint(fieldLane, station)), [173.0, 796]]
    },
    quarry: {
        label: 'Quarry Haul Trial', limit: 100,
        hint: 'Follow the haul road down to the lower bench and climb back to Shelf Road.',
        start: roadStart(quarryHaul, 5),
        gates: [20, 42, 63, 83, 106, 124, 141, 160, 177, 195, 216, 236, 253, 272, 287]
            .map(station => roadCheckpoint(quarryHaul, station))
    }
}

export const REGIONAL_DISCOVERIES = {
    harbor: { label: 'Tide Gauge', position: [134, 61], bearing: Math.PI, description: 'The gauge marks the old ferry landing beside the south bridge.' },
    ridge: { label: 'Ridge Survey Mark', position: [227, -571], bearing: Math.PI / 2, description: 'The highest survey mark looks out across the far slope and Ridge Drop.' },
    fields: { label: 'South Canal Gauge', position: [212, 773], bearing: Math.PI, description: 'The pump house uses this gauge to feed water to the lower fields.' },
    quarry: { label: 'Quarry Bench Marker', position: [-994, 67], bearing: Math.PI, description: 'The retaining walls below mark the three benches cut into the hillside.' }
}

export function activityPathDistance(site, x, z)
{
    const activity = ACTIVITY_ROUTES[site.id]
    if(!activity)
        return Infinity
    const positions = [site.start, ...activity.gates]
    let best = Infinity
    for(let i = 1; i < positions.length; i++)
    {
        const [ax, az] = positions[i - 1]
        const dx = positions[i][0] - ax
        const dz = positions[i][1] - az
        const lx = x - site.x - ax
        const lz = z - site.z - az
        const t = Math.max(0, Math.min(1, (lx * dx + lz * dz) / (dx * dx + dz * dz)))
        best = Math.min(best, Math.hypot(lx - t * dx, lz - t * dz))
    }
    return best
}

// Forecourts connect to the road graph. Rectangles describe usable paved space.
const rectangleDistance = (x, z, centerX, centerZ, halfWidth, halfDepth) =>
    Math.hypot(Math.max(0, Math.abs(x - centerX) - halfWidth), Math.max(0, Math.abs(z - centerZ) - halfDepth))

export function quarryCutDistance(x, z)
{
    const { cut } = QUARRY_LAYOUT
    const dx = (x - WEST_QUARRY.x - cut.x) / cut.halfWidth
    const dz = (z - WEST_QUARRY.z - cut.z) / cut.halfDepth
    return Math.sqrt(Math.sqrt(dx ** 4 + dz ** 4))
}

export function quarryStoppingDistance(x, z)
{
    const { workshop, floor, overlook } = QUARRY_LAYOUT
    const dx = x - WEST_QUARRY.x
    const dz = z - WEST_QUARRY.z
    return Math.min(
        rectangleDistance(dx, dz, workshop.x, workshop.z, workshop.halfWidth, workshop.halfDepth),
        rectangleDistance(dx, dz, floor.x, floor.z, floor.halfWidth, floor.halfDepth),
        rectangleDistance(dx, dz, overlook.x, overlook.z, overlook.halfWidth, overlook.halfDepth)
    )
}

export function ridgePulloutDistance(x, z)
{
    const { lodgeCourt, overlook } = RIDGE_LAYOUT
    return Math.min(
        rectangleDistance(x, z, lodgeCourt.x, lodgeCourt.z, lodgeCourt.halfWidth, lodgeCourt.halfDepth),
        rectangleDistance(x, z, overlook.x, overlook.z, overlook.halfWidth, overlook.halfDepth)
    )
}

export function ridgeForestClearance(x, z)
{
    const { lodgeCourt, overlook, cabins } = RIDGE_LAYOUT
    if(Math.hypot(x - lodgeCourt.x, z - lodgeCourt.z) < 21 || Math.hypot(x - overlook.x, z - overlook.z) < 16 ||
        cabins.some(cabin => Math.hypot(x - cabin.x, z - cabin.z) < 7.5))
        return true

    return stuntPathDistance(x, z) < 3
}

export function gardenBedDistance(x, z)
{
    return Math.min(...GARDEN_LAYOUT.cropRows.map(row => rectangleDistance(x - grove.x, z - grove.z, 25, row, 11.5, 0.93)))
}

export function southFieldBedDistance(x, z)
{
    const dx = x - SOUTH_FIELDS.x
    const dz = z - SOUTH_FIELDS.z
    let distance = Infinity
    for(const plot of SOUTH_FIELD_LAYOUT.plots)
    {
        const halfLength = plot.length / 2
        const halfRows = (plot.rows - 1) * plot.spacing / 2 + 0.65
        const horizontal = plot.angle === 0
        distance = Math.min(distance, rectangleDistance(dx, dz, plot.x, plot.z,
            horizontal ? halfLength : halfRows, horizontal ? halfRows : halfLength))
    }
    return distance
}

export function southFieldYardDistance(x, z)
{
    const { pickup, market, southYard, barnAprons } = SOUTH_FIELD_LAYOUT
    const dx = x - SOUTH_FIELDS.x
    const dz = z - SOUTH_FIELDS.z
    return Math.min(
        rectangleDistance(dx, dz, pickup.x, pickup.z, pickup.halfWidth, pickup.halfDepth),
        rectangleDistance(dx, dz, market.x, market.z, market.halfWidth, market.halfDepth),
        rectangleDistance(dx, dz, southYard.x, southYard.z, southYard.halfWidth, southYard.halfDepth),
        ...barnAprons.map(apron => rectangleDistance(dx, dz, apron.x, apron.z, apron.halfWidth, apron.halfDepth))
    )
}

export function districtPathDistance(site, x, z)
{
    const dx = x - site.x
    const dz = z - site.z
    if(site.id === 'ridge')
        return ridgePulloutDistance(x, z)
    if(site.id === 'fields')
        return southFieldYardDistance(x, z)
    if(site.id === 'quarry')
        return quarryStoppingDistance(x, z)
    if(site.id === 'circuit')
    {
        const { x: px, z: pz, halfWidth, halfDepth } = MEADOW_ARRIVAL
        return Math.min(activityPathDistance(site, x, z), rectangleDistance(dx, dz, px, pz, halfWidth, halfDepth))
    }
    if(site.id === 'market')
    {
        const square = VILLAGE_SQUARE
        return Math.min(
            rectangleDistance(dx, dz, square.x, square.z, square.halfWidth, square.halfDepth),
            rectangleDistance(dx, dz, 38, -22, 6.5, 5.5),
            rectangleDistance(dx, dz, 1, 6.9, 3.0, 4.0),
            rectangleDistance(dx, dz, -7.2, -10.4, 3.1, 4.5)
        )
    }
    if(site.id === 'grove')
    {
        const packing = GARDEN_LAYOUT.packingYard
        const challenge = GARDEN_LAYOUT.challenge.yard
        return Math.min(
            rectangleDistance(dx, dz, packing.x, packing.z, packing.halfWidth, packing.halfDepth),
            rectangleDistance(dx, dz, challenge.x, challenge.z, challenge.halfWidth, challenge.halfDepth)
        )
    }
    if(site.id === 'harbor')
    {
        const shore = rectangleDistance(Math.abs(dx), dz, 13.5, 0, 2.4, 16)
        const westMarket = rectangleDistance(dx, dz, -22, 10, 7.8, 5.5)
        const freight = rectangleDistance(dx, dz, 24, -10, 8.6, 6)
        return Math.min(shore, westMarket, freight)
    }
    return activityPathDistance(site, x, z)
}
