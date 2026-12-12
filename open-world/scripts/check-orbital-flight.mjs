import assert from 'node:assert/strict'
import { advanceFlight, TRANSFER_LENGTH } from '../sources/Game/World/OrbitalFlight.js'

import { debrisField, crossedHazard } from '../sources/Game/World/OrbitalHazards.js'

import { CINDER_GRAVITY, cinderHeight, driveCinder, newSurfaceState } from '../sources/Game/World/CinderSurface.js'

const airborne = { ...newSurfaceState(), y: 8, vy: 5, grounded: false }
for(let frame = 0; frame < 60; frame++) driveCinder(airborne, { steer: 0 }, 1 / 60)
assert.ok(Math.abs(airborne.vy - (5 - CINDER_GRAVITY)) < 1e-8)
assert.ok(airborne.y > 11)
for(let frame = 0; frame < 600; frame++) driveCinder(airborne, { steer: 0 }, 1 / 60)
assert.equal(airborne.grounded, true)
assert.equal(airborne.y, cinderHeight(0, 0) + .68)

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
