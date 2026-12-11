import * as THREE from 'three/webgpu'
import { frontagePoint, ROADSIDE_FRONTAGES, routeDistance } from './FrontierLayout.js'

export function populateRoadside(frontier, terrain, group, owns)
{
    const { game, sites } = frontier
    const solid = []
    const frontagePlants = { group, batches: new Map() }
    for(const frontage of ROADSIDE_FRONTAGES)
    {
        if(!owns(frontage.x, frontage.z))
            continue

        const { kind, tx, tz } = frontage
        const theme = { east: 2, north: 1, south: 0, west: 0 }[frontage.road.id]
        const heading = -Math.atan2(tz, tx)
        const at = (along, outward) =>
        {
            const { x, z } = frontagePoint(frontage, along, outward)
            return new THREE.Vector3(x, terrain.triangleHeightAt(x, z), z)
        }
        const plant = (part, along, outward, scale) =>
        {
            const position = at(along, outward)
            if(routeDistance(position.x, position.z) > 9)
                sites.plant(frontagePlants, position, theme, part, scale)
        }
        const prop = (name, along, outward) =>
        {
            const p = at(along, outward)
            if(routeDistance(p.x, p.z) <= 8)
                return
            const model = frontier.placeProp(group, name, p.x, p.y, p.z, heading)
            if(name === 'fences')
                solid.push(...frontier.fenceColliders(model, new THREE.Vector3()))
        }
        const block = (material, along, outward, size) =>
        {
            const p = at(along, outward)
            if(routeDistance(p.x, p.z) < 10)
                return
            const [width, height, depth] = size
            sites.districtBox(group, material, size, [p.x, p.y + height / 2 - 0.06, p.z]).rotation.y = heading
            solid.push({
                shape: 'cuboid', parameters: [width / 2, height / 2, depth / 2],
                position: { x: p.x, y: p.y + height / 2 - 0.06, z: p.z },
                quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading),
                category: 'object'
            })
        }

        if(kind === 'orchard' || kind === 'woodland')
        {
            for(const along of [-16, -9, -2, 5, 12, 19])
            {
                plant(1, along, 1.2 + (kind === 'woodland' ? Math.cos(along) * 2 : 0), 0.9 + Math.sin(along) * 0.16)
                plant(1, along + 3.1, 8, 0.79 + Math.cos(along) * 0.1)
                plant(3, along + 1.8, -2.5, 0.85)
            }
            prop('poleLights', -12, -2)
        }
        else if(kind === 'field')
        {
            for(const outward of [-1, 2.2, 5.4, 8.6])
            {
                for(let along = -16; along <= 17; along += 2.7)
                    plant(0, along, outward, 0.42 + Math.cos(along) * 0.075)
            }
            prop('fences', -18, -2)
            prop('fences', 19, -2)
            plant(1, -17, 10, 0.96)
        }
        else if(kind === 'stone' || kind === 'works')
        {
            for(const [along, outward, height] of [[-9, 2, 0.7], [-5, 3.5, 1.05], [1, 5, 0.7], [11, 3.4, 0.52]])
            {
                block('quay', along, outward, [3.5, height, 2.15])
                block('limestone', along + 1.2, outward + 2.6, [2.1, height * 0.72, 1.7])
            }
            if(kind === 'works')
            {
                prop('poleLights', 2, -3.6)
                prop('benches', 6, -1.5)
                block('wood', -1, 0, [1.55, 0.87, 1.35])
            }
            plant(1, 15, 8.2, 0.88)
        }
        else
        {
            prop('poleLights', -8.5, -2.9)
            prop('benches', 1.8, 1)
            prop('fences', 5.1, 3.6)
            plant(1, 10, 5, 0.91)
            plant(3, 5.8, -2, 1.05)
            if(kind === 'produce')
            {
                block('rust', -9, 3.4, [2.75, 0.87, 1.75])
                block('wood', -12.2, 2, [1.5, 0.56, 1.1])
                block('wood', -6.5, 4.1, [1.4, 0.47, 1.26])
                for(const along of [-10.2, -8.7, -7.7])
                    plant(0, along, 5.5, 0.5)
            }
            if(kind === 'trail')
                for(const along of [-11, -6.5, 12.5])
                    plant(1, along, 7.5, 1.02)
        }
    }
    sites.flushPlants(frontagePlants)
    if(solid.length)
    {
        sites.flushDistrictBoxes(group)
        return game.physics.getPhysical({ type: 'fixed', colliders: solid })
    }
    return null
}
