import assert from 'node:assert/strict'
import { advanceFlight, TRANSFER_LENGTH } from '../sources/Game/World/OrbitalFlight.js'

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
