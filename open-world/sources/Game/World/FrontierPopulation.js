import * as THREE from 'three/webgpu'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { RESIDENT_GROUPS } from './FrontierResidentRoutes.js'
import { ResidentModels, createResident } from './FrontierResidents.js'
import { WILDLIFE_HABITATS } from './FrontierWildlife.js'
import { updateReaction, vehicleApproach } from './FrontierAvoidance.js'

const SPAWN_DISTANCE = 52
const RETIRE_DISTANCE = 64
const MAX_ACTIVE_CHARACTERS = 24

const WILDLIFE = {
    cat: { scale: 0.65, lift: 0, pace: 0.72, hop: 0.035 },
    owl: { scale: 0.75, lift: 0.12, pace: 1.04, hop: 0.26 }
}

export class FrontierPopulation
{
    constructor(assets, residentMaterial)
    {
        this.assets = assets
        this.residentModels = new ResidentModels(residentMaterial)
        this.districts = new Map()
        this.impacts = []
    }

    attach(site)
    {
        const { id } = site.definition
        if(this.districts.has(id))
            return

        const wildlife = (WILDLIFE_HABITATS[id] ?? []).filter(({ kind }) => this.assets[kind])
        const residents = (RESIDENT_GROUPS[id] ?? []).map(routines => ({ routines, homes: routines.map(({ stops }) => stops[0]) }))
        const groups = [...wildlife, ...residents].map(group => ({
            ...group,
            site,
            members: [],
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
        const { site, kind, homes, routines, forage } = group
        group.age = 0
        group.members = routines
            ? routines.map((routine, index) => createResident(this.residentModels, routine, site.terrain, index))
            : homes.map(([x, z], index) =>
        {
            const { scale, lift } = WILDLIFE[kind]
            const model = cloneSkeleton(this.assets[kind])
            model.position.set(x, site.terrain.triangleHeightAt(x, z) + lift, z)
            model.scale.setScalar(scale)
            const phase = index * 2.4 + x * 0.04
            model.rotation.y = phase
            const duration = 11 + index * 1.15
            return { model, homeX: x, homeZ: z, radius: group.radius, lift, phase, duration, forage: forage?.[index] }
        })
        for(const { model } of group.members)
            site.group.add(model)
    }

    despawn(group)
    {
        const skeletons = new Set()
        for(const { model } of group.members)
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
        group.members.length = 0
    }

    addImpact(position)
    {
        this.impacts.push(position.clone())
    }

    releaseReactions()
    {
        this.impacts.length = 0
        for(const { groups } of this.districts.values())
        {
            for(const group of groups)
            {
                for(const member of group.members)
                {
                    if(member.reaction)
                        member.reaction.time = 0
                }
            }
        }
    }

    update(position, delta, velocity, activeSite)
    {
        const candidates = []
        for(const { groups } of this.districts.values())
        {
            for(const group of groups)
            {
                const distance = Math.min(...group.homes.map(([x, z]) => Math.hypot(x - position.x, z - position.z)))
                const limit = group.members.length ? RETIRE_DISTANCE : SPAWN_DISTANCE
                if(distance > limit)
                {
                    if(group.members.length)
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
            else if(group.members.length)
                this.despawn(group)
        }
        const approach = vehicleApproach(position, velocity)
        const step = Math.min(delta, 0.05)
        for(const group of selected)
        {
            if(!group.members.length)
            {
                this.spawn(group)
                continue
            }
            group.age += step
            if(group.routines)
            {
                for(const member of group.members)
                {
                    if(!updateReaction(member, group.site, approach, this.impacts, step))
                    {
                        const { x, z } = member.model.position
                        if(activeSite === group.site && group.site.safety?.spectatorArea(group.site, x, z))
                        {
                            member.watch(position, step)
                            continue
                        }
                        member.routineAge += step
                        member.update(member.routineAge, step)
                    }
                }
            }
            else
                this.moveWildlife(group, approach, step)
        }
        this.impacts.length = 0
    }

    moveWildlife(group, approach, delta)
    {
        const { site, kind, radius, members } = group
        const { lift, scale, pace: defaultPace, hop } = WILDLIFE[kind]
        for(const animal of members)
        {
            if(updateReaction(animal, site, approach, this.impacts, delta))
                continue
            const { model, homeX, homeZ, phase } = animal
            const pace = group.pace ?? defaultPace
            const heading = group.age * 0.5 + phase
            let targetX = homeX + Math.cos(heading) * radius
            let targetZ = homeZ + Math.sin(heading) * radius
            if(animal.forage)
            {
                const cycle = ((group.age + phase) % animal.duration) / animal.duration
                const foraging = cycle >= 0.24 && cycle < 0.68
                targetX = homeX + (foraging ? animal.forage[0] : 0)
                targetZ = homeZ + (foraging ? animal.forage[1] : 0)
            }
            const dx = targetX - model.position.x
            const dz = targetZ - model.position.z
            const distance = Math.hypot(dx, dz)
            if(distance > 0.02)
            {
                const step = Math.min(1, pace * delta / distance)
                model.position.x += dx * step
                model.position.z += dz * step
                const turn = Math.atan2(dx, dz) - model.rotation.y
                model.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-delta * 9))
            }
            const gait = distance > 0.02 ? Math.abs(Math.sin(group.age * 5 + phase)) * hop : 0
            const posture = distance <= 0.02 && animal.forage ? 0.85 + 0.018 * Math.sin(group.age * 2 + phase) : 1
            model.scale.y = THREE.MathUtils.damp(model.scale.y, scale * posture, 9, delta)
            model.position.y = site.terrain.triangleHeightAt(model.position.x, model.position.z) + lift + gait
        }
    }
}
