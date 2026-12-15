import { SOLAR } from './SolarSystem.js'
import { DESTINATIONS, destinationAt, gatewayAt, nearestRoad } from './FrontierLayout.js'
import { drawGatewayMarkers, drawPlayerMarker, drawRoadNetwork, drawSpeedPadMarkers } from './HighwayMap.js'

const SIZE = 352
const CENTER = SIZE / 2
const SLOW_RANGE = 260
const FAST_RANGE = 1350
const GRID_SPACING = 100
const MAX_LOOK_AHEAD = 42
const km = distance => `${(distance / 1000).toFixed(2)} km`

export class MiniMap
{
    constructor(game, openMap)
    {
        this.game = game
        const button = game.domElement.querySelector('.js-mini-map')
        button.addEventListener('click', openMap)
        this.place = button.querySelector('.js-mini-map-place')
        this.distance = button.querySelector('.js-mini-map-distance')
        const canvas = button.querySelector('canvas')
        canvas.width = canvas.height = SIZE
        this.context = canvas.getContext('2d')
        this.range = SLOW_RANGE
        this.lookAheadX = 0
        this.lookAheadZ = 0
        this.lastDraw = -Infinity
        this.lastLabel = -Infinity
        game.ticker.events.on('tick', () => this.update(), 14)
    }

    drawBase(originX, originZ, scale)
    {
        const context = this.context
        context.fillStyle = '#211c29'
        context.fillRect(0, 0, SIZE, SIZE)

        context.strokeStyle = '#3a3040'
        context.lineWidth = 1
        context.beginPath()
        const step = scale * GRID_SPACING
        for(let offset = ((originX % step) + step) % step; offset < SIZE; offset += step)
        {
            context.moveTo(offset, 0)
            context.lineTo(offset, SIZE)
        }
        for(let offset = ((originZ % step) + step) % step; offset < SIZE; offset += step)
        {
            context.moveTo(0, offset)
            context.lineTo(SIZE, offset)
        }
        context.stroke()

        const hub = this.game.terrain.size * scale
        context.fillStyle = '#524553'
        context.fillRect(originX - hub / 2, originZ - hub / 2, hub, hub)
        drawRoadNetwork(context, originX, originZ, scale, 1.6)
        drawSpeedPadMarkers(context, originX, originZ, scale)
        drawGatewayMarkers(context, originX, originZ, scale)

        context.fillStyle = '#ffe2a2'
        for(const { x, z } of DESTINATIONS)
        {
            context.beginPath()
            context.arc(originX + x * scale, originZ + z * scale, 4, 0, Math.PI * 2)
            context.fill()
        }

        context.fillStyle = '#f6eade'
        context.font = '700 19px sans-serif'
        context.textAlign = 'center'
        context.fillText('N', CENTER, 22)
    }

    update()
    {
        const { inputs, player, physicalVehicle, ticker } = this.game
        if(!inputs.filters.has('wandering') && !inputs.filters.has('racing'))
            return
        const elapsed = ticker.elapsed - this.lastDraw
        const constrained = this.game.quality.level === 1 || this.game.rendering.renderScale <= .8
        const fps = physicalVehicle.xzSpeed < .1 ? 6 : constrained ? 18 : 30
        if(elapsed < 1 / fps) return
        this.lastDraw = ticker.elapsed

        const { x, z } = player.position
        const speed = Number.isFinite(physicalVehicle.xzSpeed) ? physicalVehicle.xzSpeed * 3.6 : 0
        const speedRatio = Math.min(1, Math.max(0, (speed - 6) / (500 - 6)))
        const zoom = speedRatio * (2 - speedRatio)
        const range = SLOW_RANGE + (FAST_RANGE - SLOW_RANGE) * zoom
        const blend = elapsed > 0.5 ? 1 : 1 - Math.exp(-elapsed * 4)
        this.range += (range - this.range) * blend

        const { x: travelX, z: travelZ } = physicalVehicle.direction
        const horizontal = Math.hypot(travelX, travelZ) || 1
        const lookAhead = MAX_LOOK_AHEAD * zoom / horizontal
        this.lookAheadX += (travelX * lookAhead - this.lookAheadX) * blend
        this.lookAheadZ += (travelZ * lookAhead - this.lookAheadZ) * blend

        const scale = SIZE / this.range
        const markerX = CENTER - this.lookAheadX
        const markerY = CENTER - this.lookAheadZ
        this.drawBase(markerX - x * scale, markerY - z * scale, scale)
        drawPlayerMarker(this.context, markerX, markerY, physicalVehicle.forward, 1.3)

        if(ticker.elapsed - this.lastLabel >= 0.2)
        {
            this.lastLabel = ticker.elapsed
            this.updateLabel(x, z)
        }
    }

    updateLabel(x, z)
    {
        const inside = Math.max(Math.abs(x), Math.abs(z)) <= this.game.terrain.size / 2
        const nearby = nearestRoad(x, z)
        const gateway = gatewayAt(x, z)
        const site = gateway ?? destinationAt(x, z)
        const road = nearby?.distance < 15 ? nearby.road : null
        const world = this.game.spaceTravel?.island.id ?? 'earth'
        const hub = world === 'earth' ? 'Island hub' : SOLAR[world].region
        const place = inside ? hub : site?.name ?? (road?.name || 'Open terrain')
        const distance = gateway ? '2.00 km · Launch pad' : !inside && road?.highway ? `${km(nearby.station)} along highway`
            : inside ? '' : `${km(Math.hypot(x, z))} from island`
        if(this.place.textContent !== place)
            this.place.textContent = place
        if(this.distance.textContent !== distance)
        {
            this.distance.textContent = distance
            this.distance.hidden = !distance
        }
    }
}
