import * as THREE from 'three/webgpu'
import { color, mix, normalWorld, texture, uniform, uv } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { DESTINATIONS, QUARRY_LAYOUT, ROADSIDE_PULLOUTS, STUNT_COURSES, WEST_QUARRY, HIGHWAY_HALF_WIDTH, destinationAt, frontageAccessDistance, gatewaySurfaceDistance, quarryCutDistance, quarryStoppingDistance, ridgeForestClearance, routeDistance, stuntPathDistance } from './FrontierLayout.js'
import { FrontierSites } from './FrontierSites.js'
import { RoadFurniture } from './RoadFurniture.js'
import { SpeedPads } from './SpeedPads.js'
import { FrontierGateways } from './FrontierGateways.js'
import { populateRoadside } from './RoadsideScenery.js'
import { setSceneryInstance } from './BreakableScenery.js'
import { FOREST_HABITAT } from './FrontierWildlife.js'

export const WORLD_SEED = 141027

export function terrainRandom(x, z, salt = 0)
{
    let hash = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ WORLD_SEED ^ salt
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
    return ((hash ^ (hash >>> 16)) >>> 0) / 4294967295
}

export function roadDistance(x, z)
{
    const authored = routeDistance(x, z)
    if(Math.max(Math.abs(x), Math.abs(z)) < 2150)
        return authored

    const roadZ = 27 * Math.sin(x / 89) + 17 * Math.sin(x / 231)
    const roadX = 31 * Math.sin(z / 107) - 14 * Math.sin(z / 181)
    const northSouth = x - roadX
    const eastWest = z - roadZ
    return Math.min(authored,
        Math.abs(eastWest - Math.round(eastWest / 78) * 78),
        Math.abs(northSouth - Math.round(northSouth / 102) * 102)
    )
}

const WARNING_COLOR = '#fff8ad'
const TRIGGER_RADIUS = 2.4
// These model pivots are above the feet of the authored props.
const GROUND_OFFSETS = { benches: 0.71, fences: 1.04, poleLights: 1.78 }

export class Frontier
{
    constructor(game)
    {
        this.game = game
        this.markerGeometry = new THREE.TorusGeometry(0.85, 0.045, 5, 24).rotateX(-Math.PI / 2)
        this.warningMaterial = new THREE.MeshBasicMaterial({ color: WARNING_COLOR })
        this.previousPosition = null
        this.sites = new FrontierSites(game, this)
        this.roads = new RoadFurniture()
        this.speedPads = new SpeedPads(game, this.sites.activities)
        this.gateways = new FrontierGateways(game, this.sites.activities)
    }

    placeProp(group, name, x, y, z, angle = 0)
    {
        const prop = this.game.world[name].instancedGroup.group.clone()
        prop.position.set(x, y + (GROUND_OFFSETS[name] ?? 0), z)
        prop.rotation.y = angle
        group.add(prop)
        if(name === 'benches')
        {
            const item = this.game.world.breakableScenery.add('bench', prop.position, prop.quaternion, prop.scale.x,
                visible => { prop.visible = visible })
            const items = group.userData.breakableScenery ??= []
            items.push(item)
        }
        return prop
    }

    fenceColliders(prop, origin)
    {
        return this.game.world.fences.colliders.map(collider => {
            const position = new THREE.Vector3().copy(collider.position).multiply(prop.scale)
                .applyQuaternion(prop.quaternion).add(prop.position).sub(origin)
            return {
                ...collider,
                position,
                quaternion: prop.quaternion.clone().multiply(collider.quaternion),
                parameters: collider.parameters.map((halfSize, axis) => halfSize * prop.scale.getComponent(axis)),
                category: 'object'
            }
        })
    }

    prepareVegetation()
    {
        const { world, resources, lighting } = this.game
        const makeMaterial = (value, extra = {}) => new MeshDefaultMaterial({
            colorNode: color(value),
            hasReveal: false,
            hasLightBounce: false,
            ...extra
        })
        const crown = world.bushes.foliage.geometry
        const leafAlpha = texture(resources.foliageTexture, uv()).r.sub(0.3)
        const palettes = [
            ['#5f7d3b', '#a8bf56', '#ffe7a1'],
            ['#ad4e2e', '#f6aa50', '#ffcaaa'],
            ['#754889', '#e993bc', '#f4d9ff']
        ]
        this.foliageTints = palettes.map(([a, b]) => [uniform(color(a)), uniform(color(b))])
        this.vegetation = [world.oakTrees, world.birchTrees, world.cherryTrees].map((tree, i) =>
        {
            const [shade, sun, flower] = palettes[i]
            const foliageMaterial = makeMaterial(shade, {
                side: THREE.DoubleSide,
                alphaNode: leafAlpha,
                colorNode: mix(...this.foliageTints[i], normalWorld.dot(lighting.directionUniform).smoothstep(0, 1))
            })
            const crowns = tree.modelParts.leaves.map((branch, index) =>
                crown.clone().rotateY(index * 1.4).applyMatrix4(branch.matrix))
            const canopy = mergeGeometries(crowns)
            for(const part of crowns)
                part.dispose()

            return [
                [crown, foliageMaterial],
                [tree.modelParts.body.geometry, tree.modelParts.body.material],
                [canopy, foliageMaterial],
                [world.flowers.geometry, makeMaterial(flower, { side: THREE.DoubleSide })]
            ]
        })
    }

    makeFallenTree(theme)
    {
        if(!this.vegetation)
            this.prepareVegetation()

        const [, trunk, canopy] = this.vegetation[theme]
        const model = new THREE.Group()
        for(const [geometry, material] of [trunk, canopy])
        {
            const mesh = new THREE.Mesh(geometry, material)
            mesh.castShadow = mesh.receiveShadow = true
            model.add(mesh)
        }
        if(!trunk[0].boundingBox)
            trunk[0].computeBoundingBox()
        return { model, height: trunk[0].boundingBox.max.y }
    }

    registerTrees(group, theme, trunk, canopy, matrices)
    {
        if(!trunk || !canopy)
            return
        const items = group.userData.breakableScenery ??= []
        const manager = this.game.world.breakableScenery
        const position = new THREE.Vector3()
        const quaternion = new THREE.Quaternion()
        const scale = new THREE.Vector3()
        for(const [index, matrix] of matrices.entries())
        {
            matrix.decompose(position, quaternion, scale)
            const item = manager.add('tree', position, quaternion, scale.x, visible => {
                setSceneryInstance(trunk, index, matrix, visible)
                setSceneryInstance(canopy, index, matrix, visible)
            }, () => this.makeFallenTree(theme))
            items.push(item)
        }
    }

    removeBreakables(group)
    {
        for(const item of group.userData.breakableScenery ?? [])
            this.game.world.breakableScenery.remove(item)
    }

    addScenery(group, terrain, chunkX, chunkZ, size)
    {
        if(!this.vegetation)
            this.prepareVegetation()

        const zoneX = Math.floor(chunkX / 4)
        const zoneZ = Math.floor(chunkZ / 4)
        const xCenter = (chunkX + 0.5) * size
        const zCenter = (chunkZ + 0.5) * size
        const east = xCenter > 96 && xCenter > Math.abs(zCenter)
        const north = zCenter < -96 && -zCenter > Math.abs(xCenter)
        const south = zCenter > 96 && zCenter > Math.abs(xCenter)
        const theme = east ? 2 : north ? 1 : south ? 0 : Math.floor(terrainRandom(zoneX, zoneZ, 891) * 3) % 3
        const species = this.vegetation[theme]
        const ridgeWoodland = north && xCenter >= 55 && xCenter < 255 && zCenter < -300 && zCenter > -665
        const keepClear = (x, z, margin) => {
            if(frontageAccessDistance(x, z) < 1.8 || stuntPathDistance(x, z) < 4 || gatewaySurfaceDistance(x, z) < 4)
                return true
            if(Math.hypot(x - FOREST_HABITAT.x, z - FOREST_HABITAT.z) < 9)
                return true
            if(x > 139 && x < 272 && z > -630 && z < -480 && ridgeForestClearance(x, z))
                return true
            const district = destinationAt(x, z, margin)
            if(district?.id === 'quarry')
            {
                const { reserve } = QUARRY_LAYOUT
                return quarryCutDistance(x, z) < 1.16 || quarryStoppingDistance(x, z) < 6 ||
                    (Math.abs(x - WEST_QUARRY.x - reserve.x) < reserve.halfWidth &&
                    Math.abs(z - WEST_QUARRY.z - reserve.z) < reserve.halfDepth)
            }
            return district !== undefined && district.id !== 'ridge' && !STUNT_COURSES[district.id]
        }
        const batches = species.map(() => [])
        const transform = new THREE.Object3D()
        const put = (batch, x, y, z, width, height, depth, angle) =>
        {
            transform.position.set(x, y, z)
            transform.scale.set(width, height, depth)
            transform.rotation.set(0, angle, 0)
            transform.updateMatrix()
            batches[batch].push(transform.matrix.clone())
        }
        const random = (index, salt) => terrainRandom(chunkX, chunkZ, index * 2389 + salt)
        const place = (index, divisions, salt) => ({
            x: (chunkX + (index % divisions + random(index, salt)) / divisions) * size,
            z: (chunkZ + (Math.floor(index / divisions) + random(index, salt + 311)) / divisions) * size
        })
        const dryGround = y => y > this.game.water.surfaceElevation + 0.18
        const groveX = (chunkX + random(0, 965)) * size
        const groveZ = (chunkZ + random(0, 527)) * size

        for(let i = 0; i < 144; i++)
        {
            const { x, z } = place(i, 12, 819)
            const y = terrain.triangleHeightAt(x, z)
            if(!dryGround(y) || roadDistance(x, z) < HIGHWAY_HALF_WIDTH + 1.0 || keepClear(x, z, -4))
                continue
            if(Math.hypot(x - groveX, z - groveZ) > 18 && random(i, 662) < 0.55)
                continue

            const scale = 0.55 + random(i, 119) * 0.6
            put(3, x, y, z, scale, scale, scale, random(i, 208) * Math.PI * 2)
        }

        for(let i = 0; i < 64; i++)
        {
            const { x, z } = place(i, 8, 413)
            const y = terrain.triangleHeightAt(x, z)
            if(!dryGround(y))
                continue
            const distance = roadDistance(x, z)
            if(distance < HIGHWAY_HALF_WIDTH + 2.4 || keepClear(x, z, -2))
                continue

            const scale = 0.65 + random(i, 781) * 0.7
            const angle = random(i, 626) * Math.PI * 2
            const grove = Math.hypot(x - groveX, z - groveZ) < 23
            if(distance > 11 && (i % 7 === 0 || (grove && i % 3 === 0) || (ridgeWoodland && i % 3 === 0)))
            {
                put(1, x, y, z, scale, scale, scale, angle)
                put(2, x, y, z, scale, scale, scale, angle)
            }
            else if(i % 3 !== 0)
            {
                put(0, x, y + scale * 0.53, z, 1.35 * scale, 0.8 * scale, 1.3 * scale, angle)
            }
        }

        const meshes = []
        for(const [index, batch] of batches.entries())
        {
            if(!batch.length)
                continue
            const [geometry, material] = species[index]
            const mesh = new THREE.InstancedMesh(geometry, material, batch.length)
            mesh.receiveShadow = true
            mesh.castShadow = index === 1
            for(const [i, matrix] of batch.entries())
                mesh.setMatrixAt(i, matrix)
            group.add(mesh)
            meshes[index] = mesh
        }
        this.registerTrees(group, theme, meshes[1], meshes[2], batches[1])
    }

    populate(terrain, chunkX, chunkZ, size)
    {
        const group = new THREE.Group()
        const hazards = []
        this.addScenery(group, terrain, chunkX, chunkZ, size)
        this.game.scene.add(group)
        const ownedByChunk = (x, z) => Math.floor(x / size) === chunkX && Math.floor(z / size) === chunkZ
        const disposeRoadFurniture = this.roads.populate(group, terrain, ownedByChunk)
        const disposeSpeedPads = this.speedPads.populate(group, terrain, ownedByChunk)
        const disposeGateway = this.gateways.populate(group, terrain, ownedByChunk)
        const roadside = populateRoadside(this, terrain, group, ownedByChunk)
        const chunk = { group, hazards, disposeRoadFurniture, disposeSpeedPads, disposeGateway, roadside, physical: null }
        if(ownedByChunk(FOREST_HABITAT.x, FOREST_HABITAT.z))
        {
            const habitat = { definition: FOREST_HABITAT, group, terrain, batches: new Map() }
            for(const [x, z, scale] of [[85, -350, 1.2], [91, -353.6, 1], [97, -354.5, 1.2], [103.9, -351.1, 0.9]])
                this.sites.plant(habitat, new THREE.Vector3(x, terrain.triangleHeightAt(x, z), z), 1, 1, scale)
            this.sites.flushPlants(habitat)
            this.sites.population.attach(habitat)
            chunk.habitat = habitat
        }
        for(const pullout of ROADSIDE_PULLOUTS)
        {
            if(!ownedByChunk(pullout.x, pullout.z))
                continue

            const { x, z, angle } = pullout
            this.placeProp(group, 'poleLights', x, terrain.triangleHeightAt(x, z), z, angle)
            this.placeProp(group, 'benches', x + 2, terrain.triangleHeightAt(x + 2, z), z, angle)
            this.placeProp(group, 'fences', x + 1, terrain.triangleHeightAt(x + 1, z + 2), z + 2, angle)
        }
        const definition = DESTINATIONS.find(site => Math.floor(site.x / size) === chunkX && Math.floor(site.z / size) === chunkZ)
        if(definition)
        {
            chunk.site = this.sites.build(definition, terrain, group)
            return chunk
        }
        // Reserve the immediate shoreline and keep roadside obstacles out of the lanes.
        const x = (chunkX + 0.28 + terrainRandom(chunkX, chunkZ, 31) * 0.44) * size
        const z = (chunkZ + 0.28 + terrainRandom(chunkX, chunkZ, 83) * 0.44) * size
        const y = terrain.triangleHeightAt(x, z)
        if(Math.max(Math.abs(x), Math.abs(z)) < terrain.halfHub + 48 || roadDistance(x, z) < 11 || destinationAt(x, z, 13)
            || gatewaySurfaceDistance(x, z) < 17)
            return chunk

        const pattern = ((chunkX + chunkZ * 2) % 3 + 3) % 3
        const solids = []
        const angle = Math.floor(terrainRandom(chunkX, chunkZ, 421) * 4) * Math.PI / 2
        const addProp = (name, tangent, depth, elevation, halfExtents) =>
        {
            const dx = Math.cos(angle) * tangent + Math.sin(angle) * depth
            const dz = -Math.sin(angle) * tangent + Math.cos(angle) * depth
            const ground = terrain.triangleHeightAt(x + dx, z + dz)
            const prop = this.placeProp(group, name, x + dx, ground + elevation, z + dz, angle)
            if(name === 'fences')
                solids.push(...this.fenceColliders(prop, new THREE.Vector3(x, y, z)))
            else if(halfExtents && name !== 'benches')
            {
                solids.push({
                    shape: 'cuboid',
                    parameters: halfExtents,
                    position: { x: dx, y: ground + halfExtents[1] - y, z: dz },
                    quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle)
                })
            }
        }

        // Keep the geometry from the authored island props and vary the grouping.
        if(pattern === 0)
        {
            addProp('benches', 0, 0, 0, [1, 0.45, 0.38])
            addProp('poleLights', -2.1, -0.4, 0)
            addProp('fences', 0, -1.6, 0, [1.15, 0.44, 0.15])
        }
        else if(pattern === 1)
        {
            addProp('fences', -1.2, -1, 0, [1.15, 0.44, 0.15])
            addProp('fences', 1.2, -1, 0, [1.15, 0.44, 0.15])
            addProp('lanterns', 0, 1, 0.5)
        }
        else
        {
            addProp('benches', -1.5, -0.9, 0, [1, 0.45, 0.38])
            addProp('benches', 1.5, -0.9, 0, [1, 0.45, 0.38])
            addProp('lanterns', 0, 0.9, 0.5)
        }

        chunk.physical = this.game.physics.getPhysical({
            type: 'fixed',
            position: { x, y, z },
            colliders: solids
        })
        return chunk
    }

    warningRing(point)
    {
        const marker = new THREE.Mesh(this.markerGeometry, this.warningMaterial)
        marker.position.copy(point)
        marker.position.y += 0.13
        return marker
    }

    createHazard(group, point, angle)
    {
        const mesh = this.placeProp(group, 'explosiveCrates', point.x, point.y + 0.62, point.z, angle)
        const marker = this.warningRing(point)
        marker.visible = false
        group.add(marker)
        return { mesh, marker, delay: null, spent: false }
    }

    update(chunks)
    {
        const position = this.game.player.position
        const previous = this.previousPosition ?? position
        const dx = position.x - previous.x
        const dz = position.z - previous.z
        const distanceSquared = dx * dx + dz * dz
        const wandering = this.game.inputs.filters.has('wandering')
        const delta = this.game.ticker.deltaScaled
        for(const chunk of chunks.values())
        {
            const { site, hazards } = chunk.frontier
            const currentHazards = site ? (this.sites.activities.active?.site === site ? site.hazards : site.freeHazards) : hazards
            for(const hazard of currentHazards)
            {
                if(hazard.spent || !wandering)
                    continue
                const point = hazard.mesh.position
                // Sweep between updates so boost can't skip an encounter. Ignore respawn jumps.
                const fraction = distanceSquared > 0 && distanceSquared < 400
                    ? THREE.MathUtils.clamp(((point.x - previous.x) * dx + (point.z - previous.z) * dz) / distanceSquared, 0, 1)
                    : 1
                const distance = Math.hypot(point.x - previous.x - dx * fraction, point.z - previous.z - dz * fraction)
                if(hazard.delay === null && distance < TRIGGER_RADIUS && Math.abs(point.y - position.y) < 2.5)
                    hazard.delay = 0.36

                if(hazard.delay === null)
                    continue
                hazard.delay -= delta
                hazard.marker.visible = Math.floor(hazard.delay * 22) % 2 === 0
                if(hazard.delay > 0)
                    continue

                hazard.spent = true
                hazard.mesh.visible = false
                hazard.marker.visible = false
                this.game.world.explosiveCrates.playExplosionSound(point)
                this.game.world.fireballs.create(point)
                for(const nearby of currentHazards)
                {
                    if(!nearby.spent && nearby.delay === null && nearby.mesh.position.distanceTo(point) < 5)
                        nearby.delay = 0.22
                }
            }
        }
        this.previousPosition ??= new THREE.Vector3()
        this.previousPosition.copy(position)
        this.sites.update(position)
    }
}
