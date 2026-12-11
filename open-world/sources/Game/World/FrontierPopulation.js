import * as THREE from 'three/webgpu'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'

const SPAWN_DISTANCE = 52
const RETIRE_DISTANCE = 64
const MAX_ACTIVE_CHARACTERS = 16

// Each home and its movement radius stay on the pedestrian or habitat side
// of the district's roads. The surrounding district chunk owns the group.
const HABITATS = {
    harbor: [
        { kind: 'cat', homes: [[136.4, 51.7], [137.4, 55.1], [138, 59.7]], radius: 0.65 }
    ],
    market: [
        { kind: 'cat', homes: [[233.8, 56.9], [235.4, 60.1], [237.8, 55.8]], radius: 0.85 }
    ],
    grove: [
        { kind: 'cat', homes: [[338, -5], [341.6, -6.2], [338, -1.3], [341.7, -2.5]], radius: 0.85 },
        { kind: 'owl', homes: [[347.8, -7.2], [351.5, -6.8], [348.5, -3.3]], radius: 0.8 }
    ]
}

const WILDLIFE = {
    cat: { scale: 0.65, lift: 0 },
    owl: { scale: 0.75, lift: 0.12 }
}

export class FrontierPopulation
{
    constructor(assets)
    {
        this.assets = assets
        this.districts = new Map()
    }

    attach(site)
    {
        const { id } = site.definition
        if(this.districts.has(id))
            return

        const groups = (HABITATS[id] ?? []).filter(({ kind }) => this.assets[kind]).map(habitat => ({
            ...habitat,
            site,
            animals: [],
            age: 0
        }))
        if(groups.length)
            this.districts.set(id, { site, groups })
    }

    detach(site)
    {
        const { id } = site.definition
        const district = this.districts.get(id)
        if(district?.site !== site)
            return

        for(const group of district.groups)
            this.despawn(group)
        this.districts.delete(id)
    }

    spawn(group)
    {
        const { site, kind, homes } = group
        const { scale, lift } = WILDLIFE[kind]
        group.age = 0
        group.animals = homes.map(([x, z], index) =>
        {
            const model = cloneSkeleton(this.assets[kind])
            model.position.set(x, site.terrain.triangleHeightAt(x, z) + lift, z)
            model.scale.setScalar(scale)
            const phase = index * 2.4 + x * 0.04
            model.rotation.y = phase
            site.group.add(model)
            return { model, homeX: x, homeZ: z, phase, alert: 0 }
        })
    }

    despawn(group)
    {
        const skeletons = new Set()
        for(const { model } of group.animals)
        {
            model.removeFromParent()
            model.traverse(child =>
            {
                if(child.isSkinnedMesh)
                    skeletons.add(child.skeleton)
            })
        }
        for(const skeleton of skeletons)
            skeleton.dispose()
        group.animals.length = 0
    }

    update(position, delta)
    {
        const candidates = []
        for(const { groups } of this.districts.values())
        {
            for(const group of groups)
            {
                const distance = Math.min(...group.homes.map(([x, z]) => Math.hypot(x - position.x, z - position.z)))
                const limit = group.animals.length ? RETIRE_DISTANCE : SPAWN_DISTANCE
                if(distance > limit)
                {
                    if(group.animals.length)
                        this.despawn(group)
                }
                else
                    candidates.push({ group, distance })
            }
        }

        // Keep groups intact under load and fill the budget starting nearest the player.
        candidates.sort((a, b) => a.distance - b.distance)
        let remaining = MAX_ACTIVE_CHARACTERS
        const selected = []
        for(const { group } of candidates)
        {
            if(group.homes.length <= remaining)
            {
                remaining -= group.homes.length
                selected.push(group)
            }
            else if(group.animals.length)
                this.despawn(group)
        }
        for(const group of selected)
        {
            if(group.animals.length)
                this.moveWildlife(group, position, Math.min(delta, 0.05))
            else
                this.spawn(group)
        }
    }

    moveWildlife(group, position, delta)
    {
        const { site, kind, radius, animals } = group
        group.age += delta
        for(const animal of animals)
        {
            const { model, homeX, homeZ, phase } = animal
            const nearby = Math.hypot(model.position.x - position.x, model.position.z - position.z) < 6
            animal.alert = nearby ? 1 : Math.max(0, animal.alert - delta * 0.35)
            const pace = animal.alert ? 2.8 : 0.65
            const heading = nearby
                ? Math.atan2(homeZ - position.z, homeX - position.x)
                : group.age * 0.5 + phase
            const targetX = homeX + Math.cos(heading) * radius
            const targetZ = homeZ + Math.sin(heading) * radius
            const dx = targetX - model.position.x
            const dz = targetZ - model.position.z
            const distance = Math.hypot(dx, dz)
            if(distance > 0.02)
            {
                const step = Math.min(1, pace * delta / distance)
                model.position.x += dx * step
                model.position.z += dz * step
                model.rotation.y = Math.atan2(dx, dz)
            }
            const gait = Math.abs(Math.sin(group.age * (animal.alert ? 13 : 5) + phase)) * (animal.alert ? 0.12 : 0.035)
            model.position.y = site.terrain.triangleHeightAt(model.position.x, model.position.z) + WILDLIFE[kind].lift + gait
        }
    }
}
