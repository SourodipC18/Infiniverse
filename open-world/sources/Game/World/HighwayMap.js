import { DESTINATIONS, GATEWAYS, HIGHWAYS, RIDGE_LAYOUT, ROADSIDE_FRONTAGES, SIDE_ROADS, SOUTH_FIELDS, SOUTH_FIELD_LAYOUT, SPEED_PADS, SPEED_PAD_KMH, WEST_QUARRY, gatewayAt, nearestRoad, pointAlongRoad } from './FrontierLayout.js'

const MAP_SIZE = 640
const SCALE = 0.105
const CENTER = MAP_SIZE / 2
const km = distance => `${(distance / 1000).toFixed(2)} km`
let roadPaths

export function drawRoadNetwork(context, originX, originZ, scale, widthScale = 1)
{
    roadPaths ??= [...SIDE_ROADS, ...HIGHWAYS].map(road =>
    {
        const path = new Path2D()
        const first = road.segments[0]
        path.moveTo(first.x, first.z)
        for(const { x, z, tx, tz, size } of road.segments)
            path.lineTo(x + tx * size, z + tz * size)

        const width = road.highway ? 4.5 : road.id === 'park-bypass' ? 2.3 : 1.5
        return { path, width, color: road.color }
    })

    context.save()
    context.translate(originX, originZ)
    context.scale(scale, scale)
    context.lineCap = 'round'
    context.lineJoin = 'round'
    for(const { path, width, color } of roadPaths)
    {
        context.strokeStyle = color
        context.lineWidth = width * widthScale / scale
        context.stroke(path)
    }
    context.restore()
}

export function drawPlayerMarker(context, x, y, forward, size = 1)
{
    context.save()
    context.translate(x, y)
    context.rotate(Math.atan2(forward.z, forward.x))
    context.scale(size, size)
    context.fillStyle = '#fff'
    context.strokeStyle = '#322512'
    context.lineWidth = 2
    context.beginPath()
    context.moveTo(11, 0)
    context.lineTo(-7, 7)
    context.lineTo(-4, 0)
    context.lineTo(-7, -7)
    context.closePath()
    context.fill()
    context.stroke()
    context.restore()
}

export function drawSpeedPadMarkers(context, originX, originZ, scale, label = false)
{
    context.save()
    context.fillStyle = '#9decff'
    context.font = '700 11px sans-serif'
    context.textAlign = 'left'
    for(const { x, z, tx, tz } of SPEED_PADS)
    {
        const px = originX + x * scale
        const py = originZ + z * scale
        context.save()
        context.translate(px, py)
        context.rotate(Math.atan2(tz, tx))
        context.beginPath()
        context.moveTo(6, 0)
        context.lineTo(-4, 4)
        context.lineTo(-2, 0)
        context.lineTo(-4, -4)
        context.closePath()
        context.fill()
        context.restore()
        if(label)
            context.fillText(`${SPEED_PAD_KMH} km/h pad`, px + 9, py - 7)
    }
    context.restore()
}

export function drawGatewayMarkers(context, originX, originZ, scale, labels = false)
{
    context.save()
    context.font = '800 13px sans-serif'
    context.textAlign = 'center'
    context.lineWidth = 2.2
    for(const gateway of GATEWAYS)
    {
        const x = originX + gateway.x * scale
        const z = originZ + gateway.z * scale
        context.strokeStyle = context.fillStyle = gateway.road.color
        context.strokeRect(x - 5, z - 5, 10, 10)
        if(labels)
        {
            const labelX = originX + (x - originX) * 0.94
            context.fillText(`${gateway.name} · 2.00 km`, labelX, z + (gateway.road.id === 'north' ? 23 : -14))
        }
    }
    context.restore()
}

export class HighwayMap
{
    constructor(container)
    {
        this.canvas = document.createElement('canvas')
        this.canvas.className = 'highway-map'
        this.canvas.width = this.canvas.height = MAP_SIZE
        this.canvas.setAttribute('role', 'img')
        this.canvas.setAttribute('aria-label', 'East, North, West and South gateways are 2.00 km from the island hub along their highways. West Quarry and South Field have outbound 500 km/h speed pads.')
        this.context = this.canvas.getContext('2d')
        container.prepend(this.canvas)

        this.layer = document.createElement('canvas')
        this.layer.width = this.layer.height = MAP_SIZE
        this.drawRoutes(this.layer.getContext('2d'))
    }

    drawRoutes(context)
    {
        context.fillStyle = '#211c29'
        context.fillRect(0, 0, MAP_SIZE, MAP_SIZE)
        context.strokeStyle = '#342b3d'
        context.lineWidth = 1
        for(let v = CENTER % (500 * SCALE); v < MAP_SIZE; v += 500 * SCALE)
        {
            context.beginPath()
            context.moveTo(v, 0)
            context.lineTo(v, MAP_SIZE)
            context.moveTo(0, v)
            context.lineTo(MAP_SIZE, v)
            context.stroke()
        }

        context.lineCap = 'round'
        context.lineJoin = 'round'
        const { canal } = SOUTH_FIELD_LAYOUT
        const canalZ = CENTER + (SOUTH_FIELDS.z + canal.z) * SCALE
        context.strokeStyle = '#79b7c7'
        context.lineWidth = 2
        context.beginPath()
        context.moveTo(CENTER + (SOUTH_FIELDS.x + canal.minX) * SCALE, canalZ)
        context.lineTo(CENTER + (SOUTH_FIELDS.x + canal.maxX) * SCALE, canalZ)
        context.stroke()
        drawRoadNetwork(context, CENTER, CENTER, SCALE)
        drawSpeedPadMarkers(context, CENTER, CENTER, SCALE, true)

        context.fillStyle = '#f6eade'
        context.fillRect(CENTER - 5, CENTER - 5, 10, 10)
        context.font = '600 14px sans-serif'
        context.textAlign = 'right'
        context.fillText('Island hub', CENTER - 14, CENTER - 13)
        for(const site of DESTINATIONS)
        {
            context.beginPath()
            context.arc(CENTER + site.x * SCALE, CENTER + site.z * SCALE, 2.6, 0, Math.PI * 2)
            context.fill()
        }

        context.fillStyle = '#c7e7c0'
        context.textAlign = 'left'
        context.font = '700 13px sans-serif'
        for(const site of DESTINATIONS.filter(site => site.id === 'ridge' || site.id === 'fields'))
            context.fillText(site.name, CENTER + site.x * SCALE + 9, CENTER + site.z * SCALE - 3)
        context.beginPath()
        context.arc(CENTER + RIDGE_LAYOUT.overlook.x * SCALE, CENTER + RIDGE_LAYOUT.overlook.z * SCALE, 2.4, 0, Math.PI * 2)
        context.fill()
        context.textAlign = 'right'
        context.fillText(WEST_QUARRY.name, CENTER + WEST_QUARRY.x * SCALE - 8, CENTER + WEST_QUARRY.z * SCALE + 17)
        for(const frontage of ROADSIDE_FRONTAGES)
        {
            if(!frontage.name)
                continue
            const sideX = CENTER + frontage.x * SCALE
            const sideZ = CENTER + frontage.z * SCALE
            context.fillStyle = '#211c29'
            context.fillRect(sideX - 3, sideZ - 3, 6, 6)
            context.strokeStyle = '#f4e0b4'
            context.lineWidth = 1.1
            context.strokeRect(sideX - 3, sideZ - 3, 6, 6)
        }

        drawGatewayMarkers(context, CENTER, CENTER, SCALE, true)
    }

    update(x, z, forward, plannedRoute)
    {
        const context = this.context
        context.drawImage(this.layer, 0, 0)
        if(plannedRoute)
        {
            context.lineWidth = 3.3
            context.lineCap = 'round'
            context.lineJoin = 'round'
            context.strokeStyle = '#ffdf91'
            context.beginPath()
            for(const [index, { road, from, to }] of plannedRoute.legs.entries())
            {
                const first = pointAlongRoad(road, from)
                if(index === 0)
                    context.moveTo(CENTER + first.x * SCALE, CENTER + first.z * SCALE)
                for(let station = from; station < to; station += 5)
                {
                    const point = pointAlongRoad(road, station)
                    context.lineTo(CENTER + point.x * SCALE, CENTER + point.z * SCALE)
                }
                const point = pointAlongRoad(road, to)
                context.lineTo(CENTER + point.x * SCALE, CENTER + point.z * SCALE)
            }
            context.stroke()
            const last = plannedRoute.legs.at(-1)
            const arrival = pointAlongRoad(last.road, last.to)
            context.beginPath()
            context.arc(CENTER + arrival.x * SCALE, CENTER + arrival.z * SCALE, 5.2, 0, Math.PI * 2)
            context.stroke()
        }
        const bound = value => Math.max(12, Math.min(MAP_SIZE - 12, value))
        drawPlayerMarker(context, bound(CENTER + x * SCALE), bound(CENTER + z * SCALE), forward)

        const gateway = gatewayAt(x, z)
        if(gateway)
            return `${gateway.name} · 2.00 km · Turnaround`
        const route = nearestRoad(x, z, true)
        if(route && route.distance < 18)
        {
            const stop = ROADSIDE_FRONTAGES.find(item => item.road === route.road && item.name && Math.abs(item.station - route.station) <= 45)
            return `${route.road.name} · ${km(route.station)} / 2 km${stop ? ' · ' + stop.name : ''}`
        }
        const local = nearestRoad(x, z)
        if(local?.road.name && local.distance < 14)
            return `${local.road.name} · ${Math.round(local.station)} m / ${Math.round(local.road.length)} m`
        return 'Regional map · Back roads connect the four highways'
    }
}
