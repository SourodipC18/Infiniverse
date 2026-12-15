import * as THREE from 'three/webgpu'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { RESIDENT_GROUPS } from './FrontierResidentRoutes.js'
import { ResidentModels, createResident } from './FrontierResidents.js'
import { WILDLIFE_HABITATS } from './FrontierWildlife.js'
import { updateReaction, vehicleApproach } from './FrontierAvoidance.js'

import { SPECIES, WILDLIFE_TYPES, WildlifeModels } from './WildlifeModels.js'
import { alienGeometry } from './PlanetLife.js'
import { ActorImpacts } from './ActorImpacts.js'
import { nearestRoad, destinationAt, gatewaySurfaceDistance, stuntPathDistance } from './FrontierLayout.js'

const DESKTOP = { spawn: 52, retire: 66, budget: 24, offscreenInterval: 0.125 }
const TOUCH = { spawn: 44, retire: 60, budget: 20, offscreenInterval: 0.18 }

const VISITOR = { scale: .58, lift: .06, pace: 1.15, hop: .13 }
const WILDLIFE = {
    ...SPECIES,
    cat: { scale: 0.65, lift: 0, pace: 0.72, hop: 0.035 },
    owl: { scale: 0.75, lift: 0.12, pace: 1.04, hop: 0.26 }
}

export class FrontierPopulation
{
    constructor(assets, residentMaterial, game)
    {
        this.assets = assets
        this.game = game
        this.wildlifeModels = new WildlifeModels(residentMaterial)
        this.residentModels = new ResidentModels(residentMaterial)
        this.districts = new Map()
        this.impacts = []
        this.encounters = new Map()
        this.contacts = new ActorImpacts(game.scene)
        this.planet = 'earth'
        this.gravity = 9.81
        this.residentMaterial = residentMaterial
        this.onHit = (strength, mass = 75) => {
            const vehicle = game.physicalVehicle
            vehicle.registerImpact(0)
            const body = vehicle.chassis.physical.body
            const speed = body.linvel()
            const retention = 1 - strength * Math.min(.09, mass / 3000)
            body.setLinvel({ x: speed.x * retention, y: speed.y, z: speed.z * retention }, true)
            game.audio.groups.get('hitDefault').playRandomNext(18, game.player.position)
        }
    }

    // A stable cell owns each travelling group, independent of streamed district boundaries.
    streamEncounters(position, terrain)
    {
        const cell = 23
        const cx = Math.floor(position.x / cell), cz = Math.floor(position.z / cell)
        if(cx === this.cellX && cz === this.cellZ) return
        this.cellX = cx
        this.cellZ = cz
        for(const [key, group] of this.encounters) {
            if(Math.abs(group.i - cx) <= 3 && Math.abs(group.j - cz) <= 3) continue
            this.despawn(group)
            this.encounters.delete(key)
        }
        const site = { terrain, group: this.game.scene }
        for(let i = cx - 3; i <= cx + 3; i++) {
            for(let j = cz - 3; j <= cz + 3; j++) {
                const key = i + ',' + j
                if(this.encounters.has(key)) continue
                const seed = Math.abs(Math.imul(i, 73856093) ^ Math.imul(j, 19349663))
                let x = cell * (i + .23 + (seed % 11) * .05)
                let z = cell * (j + .28 + (seed % 7) * .07)
                const road = nearestRoad(x, z)
                const tx = road?.tx ?? 1, tz = road?.tz ?? 0
                if(road && road.distance < 13) {
                    const side = (x - road.x) * -tz + (z - road.z) * tx > 0 ? 1 : -1
                    const offset = (road.road.highway ? 6.6 : 3.8) * side
                    x = road.x - tz * offset
                    z = road.z + tx * offset
                }
                if(destinationAt(x, z, -4) || gatewaySurfaceDistance(x, z) < 6 || stuntPathDistance(x, z) < 5) continue
                const homes = [[x, z], [x + tx * 2.4, z + tz * 2.4]]
                const y = terrain.triangleHeightAt(x, z)
                const dry = ([px, pz]) => {
                    const h = terrain.triangleHeightAt(px, pz)
                    return h > this.game.water.surfaceElevation + .12 && Math.abs(h - y) < .75
                }
                if(y <= this.game.water.surfaceElevation + .12 || !dry(homes[1]) || !dry([x + tx * 6, z + tz * 6])) continue
                const group = { site, homes, i, j, members: [], radius: 1.15 }
                if((i + j) % 2 === 0) {
                    group.routines = homes.map(([px, pz], index) => ({
                        role: ['walker', 'hiker', 'visitor', 'ranger'][(seed + index) % 4],
                        variant: (seed + index) % 4, pace: 1.05 + .1 * index,
                        stops: [[px, pz, 1, 'look'], [px + tx * 3.5, pz + tz * 3.5, 1.5, 'greet']]
                    }))
                } else {
                    // Mix the two axes separately so opposite roads have different herds.
                    const hash = Math.imul(seed ^ (i >>> 1) ^ (j << 13), 0x45d9f3b) >>> 0
                    group.kind = WILDLIFE_TYPES[hash % WILDLIFE_TYPES.length]
                    group.pace = SPECIES[group.kind].pace
                    group.radius = Math.min(1.6, .75 + group.pace * .52)
                }
                this.encounters.set(key, group)
            }
        }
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

    setPlanet(id, gravity)
    {
        if(id === this.planet) return
        this.planet = id
        this.gravity = gravity
        this.releaseReactions()
        this.contacts.drops.material.color.set(id === 'earth' ? '#821d26' : '#40b799')
        for(const groups of this.groupSets())
            for(const group of groups)
                if(group.members.length) this.despawn(group)
    }

    visitor(scale)
    {
        this.alienShape ??= alienGeometry()
        const model = new THREE.Group()
        const figure = new THREE.Mesh(this.alienShape, this.residentMaterial)
        figure.name = 'body'
        model.add(figure)
        model.scale.setScalar(scale)
        return model
    }

    spawn(group)
    {
        const { site, kind, homes, routines, forage } = group
        group.age = 0
        group.pending = 0
        group.shadows = null
        const alien = this.planet !== 'earth'
        group.members = routines
            ? routines.map((routine, index) => createResident(this.residentModels, routine, site.terrain, index, alien ? this.visitor(.83) : null))
            : homes.map(([x, z], index) =>
        {
            const { scale, lift } = alien ? VISITOR : WILDLIFE[kind]
            const species = alien ? null : SPECIES[kind]
            const model = alien ? this.visitor(scale) : species ? this.wildlifeModels.create(kind) : cloneSkeleton(this.assets[kind])
            model.position.set(x, site.terrain.triangleHeightAt(x, z) + lift, z)
            model.scale.setScalar(scale)
            const phase = index * 2.4 + x * 0.04
            model.rotation.y = phase
            const duration = 11 + index * 1.15
            const animal = { model, species, homeX: x, homeZ: z, radius: group.radius, lift, phase, duration, forage: forage?.[index] }
            if(species) {
                const [, a, b] = model.children
                animal.reactionPose = stride => {
                    const amplitude = Math.min(.145, species.legs * .31)
                    a.position.z = stride * amplitude
                    b.position.z = -a.position.z
                    a.position.y = species.legs + Math.max(0, stride) * amplitude * .53
                    b.position.y = species.legs + Math.max(0, -stride) * amplitude * .53
                }
            }
            return animal
        })
        for(const [index, member] of group.members.entries()) {
            const area = site.definition?.id ?? group.i + ',' + group.j
            this.contacts.track(member, [this.planet, area, kind ?? 'resident', ...homes[index], index].join(':'))
            site.group.add(member.model)
        }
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
        this.contacts.reset()
        for(const groups of this.groupSets())
        {
            for(const group of groups)
            {
                for(const member of group.members)
                {
                    if(member.hit && !member.hit.fatal) {
                        member.model.position.copy(member.hit.frames[0])
                        member.model.quaternion.copy(member.hit.start)
                        member.hit = null
                    }
                    if(member.reaction)
                        member.reaction.time = 0
                }
            }
        }
    }

    setShadows(group, detail, touch)
    {
        const mode = detail ? (touch ? 'body' : 'all') : 'none'
        if((!group.routines && !SPECIES[group.kind]) || group.shadows === mode)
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

    *groupSets()
    {
        for(const district of this.districts.values()) yield district.groups
        yield this.encounters.values()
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
        const terrain = this.game.world.floor?.streamedTerrain
        if(terrain) this.streamEncounters(position, terrain)
        const last = this.contacts.previous
        const driving = last && speed > 2.5 && !this.game.player?.respawnPending &&
            Math.hypot(position.x - last.x - velocity.x * delta, position.z - last.z - velocity.z * delta) < 1 + speed * delta * .6
        this.contacts.begin(position, delta, this.gravity, driving)
        for(const groups of this.groupSets())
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
            const ground = (x, z) => group.site.terrain.triangleHeightAt(x, z)
            for(const member of group.members)
                member.struck = this.contacts.update(member, ageStep, ground, this.onHit, this.gravity)
            if(group.routines)
            {
                for(const member of group.members)
                {
                    if(!member.struck && !updateReaction(member, group.site, approach, this.impacts, ageStep))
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
        const { lift, scale, pace: defaultPace, hop } = this.planet === 'earth' ? WILDLIFE[kind] : VISITOR
        for(const animal of members)
        {
            if(animal.struck || updateReaction(animal, site, approach, this.impacts, delta))
                continue
            const { model, homeX, homeZ, phase } = animal
            const pace = group.pace ?? defaultPace
            const heading = group.age * (animal.species ? pace / (radius * 1.25) : .5) + phase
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
            const stride = distance > .02 ? Math.sin(group.age * (4 + pace * 2) + phase) : 0
            animal.reactionPose?.(stride)
            const gait = Math.abs(stride) * hop
            const posture = distance <= 0.02 && animal.forage ? 0.85 + 0.018 * Math.sin(group.age * 2 + phase) : 1
            model.scale.y = THREE.MathUtils.damp(model.scale.y, scale * posture, 9, delta)
            model.position.y = site.terrain.triangleHeightAt(model.position.x, model.position.z) + lift + gait
        }
    }
}
