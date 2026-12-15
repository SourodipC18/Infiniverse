import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { SOLAR } from '../sources/Game/World/SolarSystem.js'
import { SolarIsland } from '../sources/Game/World/SolarIsland.js'
import { OrbitalFlight } from '../sources/Game/World/OrbitalFlight.js'
import { ORBITAL_ROUTES } from '../sources/Game/World/OrbitalRoutes.js'
import { FrontierPopulation } from '../sources/Game/World/FrontierPopulation.js'

const ids = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
assert.deepEqual(Object.keys(SOLAR), ids)
const flight = new OrbitalFlight()
const game = {
    scene: new THREE.Scene(), ticker: { events: { on() {} }, elapsedScaled: 0 },
    quality: { level: 0 }, player: { position: new THREE.Vector3() },
    terrain: { grassColorUniform: { value: new THREE.Color('green') },
        colors: ['red','blue','green'].map(value => ({ value })), updateGradient() {} },
    physics: { world: { gravity: { y: -9.81 } } }, objects: { list: new Map() },
    lighting: { update() {} }, dayCycles: { update() {} }, fog: { update() {} }
}
const population = new FrontierPopulation({}, new THREE.MeshBasicMaterial({ vertexColors: true }), game)
const site = { terrain: { triangleHeightAt: () => 1 }, group: new THREE.Group() }
const wildlife = { site, homes: [[5, 6]], members: [], radius: 2, kind: 'deer' }
const people = { site, homes: [[0, 0]], members: [], routines: [{
    role: 'visitor', variant: 1, pace: 1, stops: [[0, 0, 1, 'look'], [1, 0, 1, 'greet']]
}] }
population.encounters.set('one', wildlife)
population.encounters.set('two', people)
const foliage = () => ({ colorANode: { value: new THREE.Color('green') }, colorBNode: { value: new THREE.Color('lime') } })
const frontier = { sites: { population, onRespawn() {} }, vegetation: [], foliageTints: [] }
game.world = {
    floor: { streamedTerrain: { frontier } }, breakableScenery: { reset() {} }, explosiveCrates: { reset() {} },
    bushes: { foliage: foliage() }, oakTrees: { leaves: foliage() }, birchTrees: { leaves: foliage() }, cherryTrees: { leaves: foliage() }
}
const island = new SolarIsland(game)
assert.equal(island.nextDestination, 'mars')
assert.equal(island.complete, false)
let actorGeometry
const order = [...ids.filter(id => id !== 'earth'), 'earth']
for(let repeat = 0; repeat < 3; repeat++) {
    for(const id of order) {
        const profile = SOLAR[id]
        flight.from = island.id
        flight.to = id
        flight.route = ORBITAL_ROUTES[profile.route]
        flight.start()
        assert.ok(flight.hazards.field.length)
        assert.ok(flight.planets[id].levels.length === 2)
        island.apply(id)
        assert.notEqual(island.nextDestination, id)
        if(!island.complete) assert.ok(!island.visited.has(island.nextDestination))
        assert.equal(site.group.children.length, 0)
        assert.equal(game.physics.world.gravity.y, -9.81 * profile.gravity)
        assert.equal(population.gravity, -game.physics.world.gravity.y)
        population.spawn(wildlife)
        population.spawn(people)
        assert.equal(site.group.children.length, 2)
        people.members[0].update(1.3, .016)
        if(id !== 'earth') {
            actorGeometry ??= population.alienShape
            for(const model of site.group.children)
                assert.equal(model.children[0].geometry, actorGeometry)
            assert.ok(game.dayCycles.solarLight)
            assert.ok(island.dust.visible)
            assert.deepEqual(game.terrain.colors.map(stop => stop.value), profile.shore)
        }
    }
    assert.ok(wildlife.members[0].species)
    assert.equal(island.dust.visible, false)
    assert.equal(game.dayCycles.solarLight, null)
    assert.equal(game.terrain.grassColorUniform.value.getHexString(), '008000')
    assert.deepEqual(game.terrain.colors.map(c => c.value), ['red','blue','green'])
    assert.equal(game.world.bushes.foliage.colorANode.value.getHexString(), '008000')
    assert.equal(game.scene.children.length, 2)
    assert.equal(island.visited.size, 9)
    assert.equal(island.complete, true)
    assert.equal(island.nextDestination, 'mars')
    assert.equal(Object.keys(flight.planets).length, 11)
}
console.log('PASS: 27 solar transfers, globe reuse, actor replacement, gravity, atmosphere and Earth restoration')

// A hit must remain local to the same world and actor even if the group
// streams out mid-fall. A nearby inhabitant must still be able to move.
const resident = people.members[0]
const point = resident.model.position.clone()
population.contacts.reset()
population.contacts.begin(point.clone().add({ x: -.2, y: .6, z: 0 }), .05)
population.contacts.begin(point.clone().add({ x: .2, y: .6, z: 0 }), .05)
population.contacts.update(resident, .05, () => 1, () => {})
assert.ok(resident.hit)
const expected = resident.hit.frames.at(-1).clone()
population.releaseReactions()
assert.ok(resident.hit)
island.apply('mars')
population.spawn(people)
assert.ok(!people.members[0].dead)
island.apply('earth')
population.spawn(people)
population.spawn(wildlife)
assert.ok(people.members[0].dead)
assert.ok(!wildlife.members[0].dead)
assert.deepEqual(people.members[0].model.position, expected)
console.log('PASS: confirmed hits survive a mid-fall switch, with independent inhabitants per world')
