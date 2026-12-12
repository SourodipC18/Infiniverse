import { DESTINATIONS, GARDEN_LAYOUT, VILLAGE_SQUARE, gatewaySurfaceDistance, stuntPathDistance } from './FrontierLayout.js'

// Areas where people stop to watch. These sit outside the competition lanes.
const SPECTATOR_AREAS = {
    circuit: { x: 157.5, z: -58.3, halfWidth: 6.2, halfDepth: 3.2 },
    overlook: { x: 301, z: -58.3, halfWidth: 6, halfDepth: 2.4 }
}

const village = DESTINATIONS.find(site => site.id === 'market')
const gardens = DESTINATIONS.find(site => site.id === 'grove')
const packing = GARDEN_LAYOUT.packingYard
const PUBLIC_AREAS = [
    { x: village.x + VILLAGE_SQUARE.x, z: village.z + VILLAGE_SQUARE.z,
        halfWidth: VILLAGE_SQUARE.halfWidth, halfDepth: VILLAGE_SQUARE.halfDepth },
    { x: 136, z: 53.8, halfWidth: 8, halfDepth: 6.5 }, // Tide Market and shore turnout
    { x: 183, z: 34.2, halfWidth: 9, halfDepth: 6.5 }, // Lantern Harbor freight court
    { x: gardens.x + packing.x, z: gardens.z + packing.z, halfWidth: packing.halfWidth, halfDepth: packing.halfDepth },
    ...Object.values(SPECTATOR_AREAS)
]

function boxDistance(area, x, z)
{
    return Math.hypot(Math.max(0, Math.abs(x - area.x) - area.halfWidth),
        Math.max(0, Math.abs(z - area.z) - area.halfDepth))
}

function laneDistance(lane, x, z)
{
    const dx = x - lane.x
    const dz = z - lane.z
    const t = Math.max(0, Math.min(1, (dx * lane.dx + dz * lane.dz) / (lane.dx ** 2 + lane.dz ** 2 || 1)))
    return Math.hypot(dx - t * lane.dx, dz - t * lane.dz) - lane.radius
}

const lane = (x, z, toX, toZ, radius) => ({ x, z, dx: toX - x, dz: toZ - z, radius })

export class FrontierSafety
{
    constructor(sites, activities)
    {
        this.sites = sites
        this.activities = activities
    }

    markCourse(site)
    {
        const lanes = []
        let previous = site.activityStart ?? site.start
        for(const gate of site.gates)
        {
            const { x, z } = gate.position
            lanes.push(lane(previous.x, previous.z, x, z, site.route ? 2.0 : gate.radius + 1.2))
            previous = gate.position
        }
        for(const { x, z, length, width, angle } of site.ramps)
        {
            const dx = Math.cos(angle)
            const dz = -Math.sin(angle)
            const landing = length + 11
            lanes.push(lane(x - dx * 5, z - dz * 5, x + dx * landing, z + dz * landing, width + 1.9))
        }
        if(site.definition.id === 'grove')
        {
            const { x, z, halfWidth, halfDepth } = GARDEN_LAYOUT.challenge.yard
            lanes.push(lane(site.definition.x + x - halfWidth, site.definition.z + z,
                site.definition.x + x + halfWidth, site.definition.z + z, halfDepth))
        }
        for(const { mesh } of site.freeHazards)
        {
            const { x, z } = mesh.position
            lanes.push(lane(x, z, x, z, 4))
        }
        site.activityLanes = lanes
    }

    blocksLane(x, z, margin = 0)
    {
        if(stuntPathDistance(x, z) <= margin)
            return true
        for(const site of this.sites)
        {
            if(site.route && this.activities.active?.site !== site)
                continue
            if(site.activityLanes?.some(zone => laneDistance(zone, x, z) <= margin))
                return true
        }
        return false
    }

    spectatorArea(site, x, z)
    {
        const area = SPECTATOR_AREAS[site.definition.id]
        return area && boxDistance(area, x, z) === 0 ? area : null
    }

    allowsRefuge(site, position, x, z)
    {
        const viewingArea = this.spectatorArea(site, position.x, position.z)
        return (!viewingArea || boxDistance(viewingArea, x, z) === 0) && !this.blocksLane(x, z, 0.3)
    }

    blocksMeteor(x, z)
    {
        return gatewaySurfaceDistance(x, z) < 7 || this.blocksLane(x, z, 5) || PUBLIC_AREAS.some(area => boxDistance(area, x, z) < 6)
    }
}
