import assert from 'node:assert/strict'
import { advanceFlight, OrbitalFlight } from '../sources/Game/World/OrbitalFlight.js'
import { debrisField, crossedHazard } from '../sources/Game/World/OrbitalHazards.js'
import { CINDER_GRAVITY, cinderHeight, driveCinder, newSurfaceState } from '../sources/Game/World/CinderSurface.js'
import { FROST_SEED, FrostSurface, SurveySurface, frostProfile, surveyProfile } from '../sources/Game/World/FrostSurface.js'
import { FROST_ROUTE, ORBITAL_ROUTES, TRANSFER_LENGTH, laneOffset } from '../sources/Game/World/OrbitalRoutes.js'
import { SpaceTravel, launchGateway } from '../sources/Game/World/SpaceTravel.js'
import { ARCHETYPES, planetChildren, planetNode, planetRoute } from '../sources/Game/World/PlanetNetwork.js'
import { GATEWAYS } from '../sources/Game/World/FrontierLayout.js'

for(const g of GATEWAYS) {
    const route = ORBITAL_ROUTES[g.road.id]
    assert.equal(launchGateway(g.x + g.start[0], g.z + g.start[1]), g)
    assert.equal(launchGateway(g.x - g.tz * 16, g.z + g.tx * 16), undefined)
    const out = debrisField(route)
    const back = debrisField(route, true).reverse()
    out.forEach((h, i) => {
        assert.equal(h.x, -back[i].x)
        assert.equal(h.station + back[i].station, TRANSFER_LENGTH)
        assert.equal(h.meteor, back[i].meteor)
    })
    assert.equal(laneOffset(route, 300, 0, false), 0)
}
// Recover on either side of the midpoint, including the reversed debris chart.
const flightScene = new OrbitalFlight()
flightScene.route = ORBITAL_ROUTES.south
for(const homeward of [false, true]) {
    flightScene.homeward = homeward
    for(const fraction of [.26, .72]) {
        flightScene.start()
        flightScene.state.distance = TRANSFER_LENGTH * fraction
        flightScene.state.shields = 0
        const travel = { active: true, mode: 'disabled', flight: flightScene, message() {} }
        SpaceTravel.prototype.act.call(travel)
        const checkpoint = fraction < .5 ? 0 : TRANSFER_LENGTH / 2
        assert.equal(travel.mode, 'orbit')
        assert.equal(flightScene.state.distance, checkpoint)
        assert.equal(flightScene.state.shields, 3)
        assert.ok(flightScene.hazards.field.every(h => h.spent === (h.station < checkpoint)))
    }
}

const parked = newSurfaceState()
driveCinder(parked, { steer: 0 }, 0)
assert.deepEqual(parked, newSurfaceState())

const airborne = { ...newSurfaceState(), y: 8, vy: 5, grounded: false }
for(let frame = 0; frame < 60; frame++) driveCinder(airborne, { steer: 0 }, 1 / 60)
assert.ok(Math.abs(airborne.vy - (5 - CINDER_GRAVITY)) < 1e-8)
assert.ok(airborne.y > 11)
for(let frame = 0; frame < 600; frame++) driveCinder(airborne, { steer: 0 }, 1 / 60)
assert.equal(airborne.grounded, true)
assert.equal(airborne.y, cinderHeight(0, 0) + .68)

const frost = new FrostSurface()
const original = frostProfile(FROST_SEED)
const sameSeed = frostProfile(FROST_SEED)
const differentSeed = frostProfile(FROST_SEED + 1)
assert.deepEqual(sameSeed.landmarks, original.landmarks)
assert.notDeepEqual(differentSeed.landmarks, original.landmarks)
for(const [x, z] of [[0, 0], [42, 87], [-117, 34]]) {
    assert.equal(sameSeed.heightAt(x, z), original.heightAt(x, z))
    assert.ok(Number.isFinite(differentSeed.heightAt(x, z)))
}
assert.notEqual(sameSeed.heightAt(42, 87), differentSeed.heightAt(42, 87))
assert.ok(frost.gravity > CINDER_GRAVITY && frost.traction < 1)
for(const site of frost.landmarks.slice(1)) {
    const x = site.x + 5, z = site.z
    Object.assign(frost.state, { x, z, y: frost.heightAt(x, z) + .68 })
    frost.tick({ steer: 0 }, 1 / 60)
}
assert.equal(frost.scanned.size, 3)
frost.reset()
assert.equal(frost.scanned.size, 3)
assert.equal(frost.state.x, 0)
assert.equal(frost.state.z, 0)
assert.equal(debrisField(FROST_ROUTE, true)[0].x, -FROST_ROUTE.lanes.at(-1))
console.log('Seeded terrain, Frostglass survey, revisit and Glacier Passage reversal passed')

const reachedTypes = new Set()
const testedTypes = new Set()
const seenSeeds = new Set()
let generation = [planetNode('cinder')]
for(let depth = 1; depth <= 8; depth++) {
    generation = generation.flatMap(node => planetChildren(node.id))
    for(const node of generation) {
        assert.equal(node.depth, depth)
        assert.deepEqual(planetNode(node.id), node)
        assert.ok(!seenSeeds.has(node.seed))
        seenSeeds.add(node.seed)
        assert.ok(planetChildren(node.parentId).some(child => child.id === node.id))
        reachedTypes.add(node.type)
        if(testedTypes.has(node.type)) continue
        testedTypes.add(node.type)
        const profile = surveyProfile(node)
        const scanned = new Set()
        const surface = new SurveySurface(node, scanned)
        assert.equal(surface.heightAt(0, 0), 0)
        assert.equal(surface.gravity, ARCHETYPES[node.type].gravity)
        assert.equal(surface.pods.length, profile.hazard ? 3 : 0)
        assert.equal(surface.beacons.length, 3)
        const route = planetRoute(node)
        assert.deepEqual(planetRoute(planetNode(node.id)), route)
        const outbound = debrisField(route)
        const inbound = debrisField(route, true)
        assert.equal(outbound[0].station + inbound.at(-1).station, TRANSFER_LENGTH)
        assert.equal(inbound.at(-1).x, -outbound[0].x)
        const first = profile.landmarks[1]
        scanned.add(0)
        surface.dispose()
        assert.equal(surface.scene.children.length, 0)
        const regenerated = new SurveySurface(planetNode(node.id), scanned)
        assert.equal(regenerated.landmarks[1].x, first.x)
        assert.equal(regenerated.landmarks[1].z, first.z)
        assert.equal(regenerated.landmarks[1].color, '#81ffdb')
        assert.equal(regenerated.heightAt(47, -58), profile.heightAt(47, -58))
        regenerated.dispose()
    }
}
assert.deepEqual(reachedTypes, new Set(Object.keys(ARCHETYPES)))
const deepAddress = 'cinder' + '/1'.repeat(250)
assert.equal(planetNode(deepAddress).depth, 250)
assert.ok(planetChildren(deepAddress).every(node => node.parentId === deepAddress))
console.log('Six archetypes, 510 deterministic addresses, deep recursion, reversible routes and survey restoration passed')

const field = debrisField()
for(const h of field)
{
    assert.equal(crossedHazard(field, { distance: h.station - 12, x: h.x }, { distance: h.station + 8, x: h.x }), h)
    assert.equal(crossedHazard(field, { distance: h.station - 12, x: h.x }, { distance: h.station + 8, x: h.x }), null)
}
assert.equal(crossedHazard(debrisField(), { distance: 330, x: 20 }, { distance: 360, x: 20 }), null)

for(const boost of [false, true])
{
    const flight = { distance: 0, speed: 86, x: 0, lateralSpeed: 0 }
    let frames = 0
    while(flight.distance < TRANSFER_LENGTH && frames++ < 4000)
        advanceFlight(flight, { boost, steer: 1 }, 1 / 60)
    const seconds = frames / 60
    assert.ok(seconds >= 30 && seconds <= 50)
    assert.equal(flight.x, 34)
    if(boost) assert.equal(flight.speed * 3.6, 500)
    for(let i = 0; i < 240; i++) advanceFlight(flight, { brake: true, steer: -1 }, 1 / 60)
    assert.equal(flight.speed, 0)
    assert.equal(flight.x, -34)
    console.log(boost ? 'Boost' : 'Cruise', seconds.toFixed(2), 'seconds')
}

const trip = Object.create(SpaceTravel.prototype)
trip.game = { quality: { level: 0 } }
trip.surveys = new Map()
trip.message = trip.blendView = () => {}
trip.to = 'cinder/1'
trip.prepareDestination()
assert.ok(trip.pending.work && !trip.pending.surface)
trip.discardDestination()
assert.equal(trip.pending, null)
for(let i = 0; i < 60; i++) trip.prepareDestination()
const staged = trip.pending.surface
assert.ok(staged && !trip.surveys.has(trip.to))
trip.landOnSurface(trip.to, true)
assert.equal(trip.surface, staged)
assert.equal(trip.surveys.get(trip.to), staged.scanned)
trip.to = 'cinder/1/0'
for(let i = 0; i < 60; i++) trip.prepareDestination()
const aborted = trip.pending.surface
trip.landOnSurface('cinder/1', true)
assert.equal(aborted.scene.children.length, 0)
assert.equal(trip.surface, staged)
assert.equal(trip.surveys.has(trip.to), false)
trip.to = 'home'
trip.prepareDestination()
assert.equal(trip.pending, null)
trip.surface.dispose()
console.log('Incremental destination preparation, landing reuse and abort cleanup passed')

for(const level of [0, 1]) {
    const travel = Object.assign(Object.create(SpaceTravel.prototype), {
        game: { quality: { level } }, surveys: new Map(), message() {}, blendView() {}
    })
    const visit = id => {
        travel.to = id
        for(let i = 0; i < 60; i++) travel.prepareDestination()
        travel.landOnSurface(id, true)
        assert.equal(travel.pending, null)
        return travel.surface
    }
    const basin = visit('cinder')
    const ice = visit('cinder/0')
    const ground = ice.scene.children.find(mesh => mesh.geometry?.type === 'PlaneGeometry').geometry
    assert.equal(ground.index.count / 3, 2 * (level ? 128 : 208) ** 2)
    ice.markScanned(ice.beacons[0])
    for(let i = 0; i < 32; i++) {
        assert.equal(visit('cinder'), basin)
        assert.equal(visit('cinder/0'), ice)
        assert.equal(ice.scanned.size, 1)
    }
    travel.to = 'cinder/0/1'
    travel.prepareDestination()
    assert.equal(basin.scene.children.length, 0)
    assert.equal(travel.cached, null)
    travel.discardDestination()
    assert.equal(travel.surface, ice)
    assert.equal(travel.surveys.has(travel.to), false)
    const rebuilt = visit('cinder')
    assert.notEqual(rebuilt, basin)
    assert.equal(travel.cached.surface, ice)
    rebuilt.dispose()
    ice.dispose()
}
console.log('Both quality tiers passed 64 cached return legs, eviction, abort, and rebuild checks')

// A cached planet and a regenerated copy share death records, never scene resources.
const journey = Object.assign(Object.create(SpaceTravel.prototype), {
    game: { quality: { level: 1 } }, surveys: new Map(), alienDeaths: new Map(),
    message() {}, blendView() {}
})
function land(id) {
    journey.to = id
    for(let i = 0; i < 60; i++) journey.prepareDestination()
    journey.landOnSurface(id, true)
    return journey.surface
}
const firstWorld = land('cinder')
const citizen = firstWorld.life.aliens[0]
const point = citizen.model.position.clone()
const hits = firstWorld.life.contacts
hits.begin(point.clone().add({ x: -3, y: .6, z: 0 }), .05)
hits.begin(point.clone().add({ x: 3, y: .6, z: 0 }), .05)
hits.update(citizen, .05, firstWorld.heightAt, () => {}, firstWorld.gravity)
assert.ok(citizen.hit)
firstWorld.reset()
assert.ok(citizen.hit, "a pad reset cannot cancel a fall")
for(let i = 0; i < 120; i++) firstWorld.life.update(.05, true)
assert.ok(citizen.dead)
const resting = citizen.model.position.clone()
firstWorld.reset()
assert.ok(citizen.dead)
land('cinder/0')
land('cinder/0/1')
assert.equal(firstWorld.scene.children.length, 0)
const rebuilt = land('cinder')
assert.ok(rebuilt.life.aliens[0].dead)
assert.deepEqual(rebuilt.life.aliens[0].model.position, resting)
assert.equal(rebuilt.life.aliens.filter(actor => actor.dead).length, 1)
rebuilt.dispose()
journey.cached.surface.dispose()
console.log('Alien resting pose survives pad reset and full scene eviction')
