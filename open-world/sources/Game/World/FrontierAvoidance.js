import * as THREE from 'three/webgpu'
import { nearestRoad } from './FrontierLayout.js'

const RECOVERY_TIME = 1.65
const STOPPED_VELOCITY = { x: 0, z: 0 }

export function vehicleApproach(position, velocity = STOPPED_VELOCITY)
{
    const speed = Math.hypot(velocity.x, velocity.z)
    if(speed < 0.8)
        return null
    return {
        position,
        x: velocity.x / speed,
        z: velocity.z / speed,
        distance: Math.min(28, 4.5 + speed * 0.58),
        width: Math.min(3.2, 1.75 + speed * 0.025)
    }
}

function retreatDirection(position, approach, impacts, animal)
{
    for(const impact of impacts)
    {
        const x = position.x - impact.x
        const z = position.z - impact.z
        const length = Math.hypot(x, z)
        if(length < 11 && Math.abs(impact.y - position.y) < 6)
            return length > 0.01 ? [x / length, z / length] : [1, 0]
    }

    if(!approach || Math.abs(position.y - approach.position.y) > 4)
        return null
    const x = position.x - approach.position.x
    const z = position.z - approach.position.z
    const forward = x * approach.x + z * approach.z
    const side = z * approach.x - x * approach.z
    if(forward < -0.65 || forward > approach.distance || Math.abs(side) > approach.width + (animal ? 0.45 : 0))
        return null

    const direction = side >= 0 ? 1 : -1
    return [-approach.z * direction, approach.x * direction]
}

function clearPath(site, position, x, z)
{
    const { terrain, definition } = site
    const offset = new THREE.Vector3()
    const inverse = new THREE.Quaternion()
    const waterHeight = terrain.game?.water.surfaceElevation ?? -0.3
    for(const progress of [0.25, 0.5, 0.75, 1])
    {
        const px = THREE.MathUtils.lerp(position.x, x, progress)
        const pz = THREE.MathUtils.lerp(position.z, z, progress)
        if(site.safety && !site.safety.allowsRefuge(site, position, px, pz))
            return false
        const py = terrain.triangleHeightAt(px, pz)
        if(py < waterHeight + 0.12 || Math.abs(py - position.y) > 0.7)
            return false
        const road = nearestRoad(px, pz)
        if(road && road.distance < (road.road.highway ? 6 : 2.4))
            return false

        for(const solid of site.solids ?? [])
        {
            if(solid.shape !== 'cuboid' || solid.category === 'floor')
                continue
            offset.set(px - definition.x - solid.position.x, 0, pz - definition.z - solid.position.z)
            if(solid.quaternion)
                offset.applyQuaternion(inverse.copy(solid.quaternion).invert())
            const dx = Math.max(0, Math.abs(offset.x) - solid.parameters[0])
            const dz = Math.max(0, Math.abs(offset.z) - solid.parameters[2])
            if(dx * dx + dz * dz < 0.25)
                return false
        }
    }
    return true
}

function refugeFor(member, site, direction)
{
    const position = member.model.position
    const [nx, nz] = direction
    const distance = member.radius ? 1.6 : 2.2
    // Animals retreat toward the covered side of their own patch. Keep the
    // route further from the threat even when a forage point is outside it.
    const bounds = member.radius ? [
        [member.homeX + nx * member.radius, member.homeZ + nz * member.radius],
        [member.homeX, member.homeZ]
    ] : [
        [position.x + nx * distance, position.z + nz * distance],
        [position.x + nx * 1.25 - nz * 0.8, position.z + nz * 1.25 + nx * 0.8],
        [position.x + nx * 1.25 + nz * 0.8, position.z + nz * 1.25 - nx * 0.8],
        [position.x + nx * 0.65, position.z + nz * 0.65]
    ]
    for(const [x, z] of bounds)
    {
        if((x - position.x) * nx + (z - position.z) * nz > 0.12 && clearPath(site, position, x, z))
            return [x, z]
    }
    return [position.x, position.z]
}

export function updateReaction(member, site, approach, impacts, delta)
{
    const { model, radius, lift = 0 } = member
    const position = model.position
    const direction = retreatDirection(position, approach, impacts, radius)
    if(direction && !member.reaction)
    {
        member.reaction = {
            origin: [position.x, position.z],
            refuge: refugeFor(member, site, direction),
            time: RECOVERY_TIME,
            age: 0
        }
    }
    const reaction = member.reaction
    if(!reaction)
        return false

    reaction.age += delta
    reaction.time = direction ? RECOVERY_TIME : Math.max(0, reaction.time - delta)
    const [x, z] = reaction.time > 0 ? reaction.refuge : reaction.origin
    const dx = x - position.x
    const dz = z - position.z
    const distance = Math.hypot(dx, dz)
    const moving = distance > 0.025
    if(moving)
    {
        const pace = member.species ? member.species.pace * 3.1 : radius ? 2.9 : 2.15
        const step = Math.min(1, pace * delta / distance)
        position.x += dx * step
        position.z += dz * step
        const turn = Math.atan2(dx, dz) - model.rotation.y
        model.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-delta * 13))
    }
    else if(reaction.time === 0)
    {
        member.reaction = null
        return false
    }

    const stride = moving ? Math.sin(reaction.age * 14) : 0
    position.y = site.terrain.triangleHeightAt(position.x, position.z) + lift + (radius ? Math.abs(stride) * (member.species?.hop ?? .12) : 0)
    member.reactionPose?.(stride, reaction.time > 0)
    return true
}
