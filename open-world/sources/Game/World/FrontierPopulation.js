import * as THREE from 'three/webgpu'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { RESIDENT_GROUPS } from './FrontierResidentRoutes.js'
import { ResidentModels, createResident } from './FrontierResidents.js'
import { WILDLIFE_HABITATS } from './FrontierWildlife.js'
import { updateReaction, vehicleApproach } from './FrontierAvoidance.js'

const DESKTOP = { spawn: 52, retire: 66, budget: 24, offscreenInterval: 0.125 }
const TOUCH = { spawn: 44, retire: 60, budget: 20, offscreenInterval: 0.18 }

const WILDLIFE = {
    cat: { scale: 0.65, lift: 0, pace: 0.72, hop: 0.035 },
    owl: { scale: 0.75, lift: 0.12, pace: 1.04, hop: 0.26 }
}

export class FrontierPopulation
{
    constructor(assets, residentMaterial, game)
    {
        this.assets = assets
        this.game = game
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
            age: 0,
            pending: 0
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
        group.pending = 0
        group.shadows = null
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

    setShadows(group, detail, touch)
    {
        const mode = detail ? (touch ? 'body' : 'all') : 'none'
        if(!group.routines || group.shadows === mode)
            return
        group.shadows = mode
        for(const { model } of group.members)
        {
            model.traverse(part =>
            {
                if(part.isMesh)
                    part.castShadow = mode === 'all' || (mode === 'body' && part.name === 'body')
            })
        }
    }

    update(position, delta, velocity, activeSite)
    {
        const touch = this.game.quality?.level === 1
        const profile = touch ? TOUCH : DESKTOP
        const view = this.game.view?.optimalArea
        const camera = view?.position ?? position
        const radius = view?.radius ?? 20
        const speed = velocity ? Math.hypot(velocity.x, velocity.z) : 0
        const leadTime = speed > 1 ? Math.min(0.35, 44 / speed) : 0
        const leadX = (velocity?.x ?? 0) * leadTime
        const leadZ = (velocity?.z ?? 0) * leadTime
        const leadLengthSquared = leadX * leadX + leadZ * leadZ
        const candidates = []
        for(const { groups } of this.districts.values())
        {
            for(const group of groups)
            {
                let playerDistanceSquared = Infinity
                let cameraDistanceSquared = Infinity
                let pathDistanceSquared = Infinity
                for(const [x, z] of group.homes)
                {
                    const dx = x - position.x
                    const dz = z - position.z
                    playerDistanceSquared = Math.min(playerDistanceSquared, dx * dx + dz * dz)
                    cameraDistanceSquared = Math.min(cameraDistanceSquared, (x - camera.x) ** 2 + (z - camera.z) ** 2)
                    const t = leadLengthSquared ? THREE.MathUtils.clamp((dx * leadX + dz * leadZ) / leadLengthSquared, 0, 1) : 0
                    pathDistanceSquared = Math.min(pathDistanceSquared, (dx - t * leadX) ** 2 + (dz - t * leadZ) ** 2)
                }
                const active = group.members.length > 0
                const inView = cameraDistanceSquared <= (radius + (active ? 9 : 5)) ** 2
                const distance = Math.sqrt(pathDistanceSquared)
                if(!inView && distance > (active ? profile.retire : profile.spawn))
                {
                    if(active)
                        this.despawn(group)
                    continue
                }

                const detail = cameraDistanceSquared <= (radius + 12) ** 2 || playerDistanceSquared < 30 ** 2
                // Keep groups already in the camera area ahead of groups
                // preloaded along the drive. The extra margin is hysteresis.
                const priority = inView ? Math.sqrt(cameraDistanceSquared) - radius - (active ? 100 : 80) : distance
                candidates.push({ group, detail, priority })
            }
        }

        candidates.sort((a, b) => a.priority - b.priority)
        let remaining = profile.budget
        const selected = []
        for(const candidate of candidates)
        {
            const { group } = candidate
            if(group.homes.length <= remaining)
            {
                remaining -= group.homes.length
                selected.push(candidate)
            }
            else if(group.members.length)
                this.despawn(group)
        }
        const approach = vehicleApproach(position, velocity)
        const step = Math.min(delta, 0.05)
        for(const { group, detail } of selected)
        {
            const fullRate = detail || (activeSite === group.site) ||
                this.impacts.some(impact => group.homes.some(([x, z]) => Math.hypot(impact.x - x, impact.z - z) < 17))
            if(!group.members.length)
            {
                this.spawn(group)
                this.setShadows(group, detail, touch)
                continue
            }
            this.setShadows(group, detail, touch)
            group.pending += step
            if(!fullRate && group.pending < profile.offscreenInterval)
                continue
            const ageStep = group.pending
            group.pending = 0
            group.age += ageStep
            if(group.routines)
            {
                for(const member of group.members)
                {
                    if(!updateReaction(member, group.site, approach, this.impacts, ageStep))
                    {
                        const { x, z } = member.model.position
                        if(activeSite === group.site && group.site.safety?.spectatorArea(group.site, x, z))
                        {
                            member.watch(position, ageStep)
                            continue
                        }
                        member.routineAge += ageStep
                        member.update(member.routineAge, ageStep)
                    }
                }
            }
            else
                this.moveWildlife(group, approach, ageStep)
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
