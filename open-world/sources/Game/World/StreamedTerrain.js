import * as THREE from 'three/webgpu'
import { positionWorld } from 'three/tsl'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

import { Frontier, roadDistance, terrainRandom } from './Frontier.js'
import { districtPathDistance, DESTINATIONS, QUARRY_LAYOUT, RIDGE_LAYOUT, ROADSIDE_PULLOUTS, SOUTH_FIELDS, SOUTH_FIELD_LAYOUT, WEST_QUARRY, HIGHWAY_HALF_WIDTH, STUNT_COURSES, destinationAt, frontageAccessDistance, gardenBedDistance, gatewaySurfaceDistance, highwayWidthAt, nearestRoad, quarryCutDistance, quarryRoadHeight, routeDistance, southFieldBedDistance, stuntHeight, stuntPathDistance, villageRoadBlend } from './FrontierLayout.js'
import { SURFACE_GRID_SIZE, SURFACE_CELL_SIZE, SURFACE_MIN_HEIGHT, SURFACE_HEIGHT_RANGE } from '../Terrain.js'
import { wildlifeGrassFactor } from './FrontierWildlife.js'

const CHUNK_SIZE = 48
const CELLS = 32
const CELL_SIZE = SURFACE_CELL_SIZE
const SHORE_WIDTH = 44
const PRELOAD_DISTANCE = CHUNK_SIZE + 12

function smooth(value)
{
    const t = THREE.MathUtils.clamp(value, 0, 1)
    return t * t * (3 - 2 * t)
}

function noise(x, z, scale)
{
    const gx = Math.floor(x / scale)
    const gz = Math.floor(z / scale)
    const tx = smooth(x / scale - gx)
    const tz = smooth(z / scale - gz)
    return THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(terrainRandom(gx, gz), terrainRandom(gx + 1, gz), tx),
        THREE.MathUtils.lerp(terrainRandom(gx, gz + 1), terrainRandom(gx + 1, gz + 1), tx),
        tz
    )
}

export class StreamedTerrain
{
    constructor(game, hubHeights, hubCells, surfaceColor)
    {
        this.game = game
        this.hubHeights = hubHeights
        this.hubCells = hubCells
        this.halfHub = game.terrain.size / 2
        this.chunks = new Map()
        // Mesh vertices, texture samples and actor feet use the same immutable grid.
        // Tags prevent stale hits when a far-away coordinate wraps into this slot.
        this.gridX = new Float64Array(256 * 256).fill(NaN)
        this.gridZ = new Float64Array(256 * 256)
        this.gridHeight = new Float64Array(256 * 256)
        this.loadedBounds = ''

        this.frontier = new Frontier(game)
        this.frontier.roads.buildIslandApproaches(game)
        this.surfaceChunks = new Set()
        const terrainData = game.terrain.terrainNode(positionWorld.xz)
        this.material = new MeshDefaultMaterial({
            colorNode: surfaceColor,
            shadowNode: terrainData.g,
            hasWater: false,
            hasLightBounce: false
        })

        // Load collision before the vehicle controller and physics step.
        game.ticker.events.on('tick', () => this.update(), 1)
        game.ticker.events.on('tick', () => this.frontier.update(this.chunks), 11)
    }

    isOutside(x, z)
    {
        return Math.max(Math.abs(x), Math.abs(z)) > this.halfHub
    }

    hubEdgeHeight(x, z)
    {
        const toGrid = value =>
            (THREE.MathUtils.clamp(value / this.halfHub, -1, 1) + 1) * this.hubCells / 2
        const gx = toGrid(x)
        const gz = toGrid(z)
        const ix = Math.min(this.hubCells - 1, Math.floor(gx))
        const iz = Math.min(this.hubCells - 1, Math.floor(gz))
        const stride = this.hubCells + 1
        const offset = ix * stride + iz
        const left = THREE.MathUtils.lerp(this.hubHeights[offset], this.hubHeights[offset + 1], gz - iz)
        const right = THREE.MathUtils.lerp(this.hubHeights[offset + stride], this.hubHeights[offset + stride + 1], gz - iz)
        return THREE.MathUtils.lerp(left, right, gx - ix)
    }

    heightAt(x, z)
    {
        const outsideDistance = Math.max(Math.abs(x), Math.abs(z)) - this.halfHub
        const flatland = 0.12 + noise(x, z, 87) * 0.62 + noise(x + 71, z - 17, 31) * 0.28
        const authored = nearestRoad(x, z)
        const highway = nearestRoad(x, z, true)
        const distance = authored?.distance ?? roadDistance(x, z)
        const east = smooth(x / 220)
        const north = smooth(-z / 220)
        const west = smooth(-x / 220)
        const south = smooth(z / 220)
        const relief = (east * 3 + north * 10 + west * 7 + south * 2) / Math.max(1, east + north + west + south)
        const riseIn = smooth((Math.max(Math.abs(x), Math.abs(z)) - 350) / 245)
        const ridge = noise(x, z, 235)
        const terrainHeight = flatland + relief * riseIn * (ridge * 0.8 + noise(x, z, 94) * 0.2)
        // A broad transition keeps the cross slope low without cutting a trench at the shoulder.
        const flatWidth = 5 - 3 * smooth(((highway?.distance ?? Infinity) - 5) / 12)
        const roadGrade = 0.23 + relief * riseIn * ridge * 0.66
        let graded = THREE.MathUtils.lerp(roadGrade, terrainHeight, smooth((distance - flatWidth) / 18))
        const site = destinationAt(x, z, 4)
        if(x > 131 && x < 295 && z > -660 && z < -473)
        {
            const { crest, lodgeCourt, overlook } = RIDGE_LAYOUT
            const crestDistance = Math.hypot((x - crest.x) / 72, (z - crest.z) / 92)
            graded = THREE.MathUtils.lerp(graded, crest.height, 1 - smooth(crestDistance))
            for(const pad of [lodgeCourt, overlook])
            {
                const distance = Math.hypot(Math.max(0, Math.abs(x - pad.x) - pad.halfWidth),
                    Math.max(0, Math.abs(z - pad.z) - pad.halfDepth))
                graded = THREE.MathUtils.lerp(pad.height, graded, smooth(distance / (pad === lodgeCourt ? 19 : 14)))
            }
        }
        const fieldX = x - SOUTH_FIELDS.x
        const fieldZ = z - SOUTH_FIELDS.z
        const fieldEdge = SOUTH_FIELDS.radius + 30
        if(Math.abs(fieldX) < fieldEdge && Math.abs(fieldZ) < fieldEdge)
        {
            const fieldDistance = Math.hypot(fieldX, fieldZ)
            graded = THREE.MathUtils.lerp(0.23, graded, smooth((fieldDistance - SOUTH_FIELDS.radius + 2) / 32))
            const { z: canalZ, minX, maxX, halfWidth, shoulder } = SOUTH_FIELD_LAYOUT.canal
            const across = 1 - smooth((Math.abs(fieldZ - canalZ) - halfWidth) / shoulder)
            const ends = smooth((fieldX - minX) / 5) * smooth((maxX - fieldX) / 5)
            graded = THREE.MathUtils.lerp(graded, -1.12, across * ends)
        }
        if(x > WEST_QUARRY.x - 127 && x < WEST_QUARRY.x + 110 && z > 24 && z < 170)
        {
            const { workshop, floor, overlook } = QUARRY_LAYOUT
            const cutDistance = quarryCutDistance(x, z)
            const edge = cutDistance + (noise(x, z, 24) - 0.5) * 0.046
            const terraces = 1.15 + 2.1 * smooth((edge - 0.43) / 0.10)
                + 2.70 * smooth((edge - 0.60) / 0.09) + 2.30 * smooth((edge - 0.77) / 0.09)
            graded = THREE.MathUtils.lerp(graded, terraces, 1 - smooth((cutDistance - 0.97) / 0.26))
            for(const pad of [workshop, floor, overlook])
            {
                const dx = Math.max(0, Math.abs(x - WEST_QUARRY.x - pad.x) - pad.halfWidth)
                const dz = Math.max(0, Math.abs(z - WEST_QUARRY.z - pad.z) - pad.halfDepth)
                graded = THREE.MathUtils.lerp(pad.height, graded, smooth(Math.hypot(dx, dz) / 10))
            }
            const grade = authored && (authored.road.id === 'west-shelf' ? roadGrade : quarryRoadHeight(authored.road, authored.station))
            if(grade !== null)
                graded = THREE.MathUtils.lerp(grade, graded, smooth((distance - 4.2) / 9))
        }
        if(site && !STUNT_COURSES[site.id] && site.id !== 'ridge' && site.id !== 'fields' && site.id !== 'quarry')
        {
            const distance = Math.hypot(x - site.x, z - site.z)
            graded = THREE.MathUtils.lerp(0.23, graded, smooth((distance - site.radius + 2) / 6))
            if(site.id === 'harbor')
            {
                const channel = (1 - smooth((Math.abs(x - site.x) - 7) / 3))
                    * (1 - smooth((Math.abs(z - site.z) - 25) / 5))
                graded = THREE.MathUtils.lerp(graded, -1.04, channel)
            }
            else if(site.id === 'overlook')
            {
                const knoll = Math.hypot(x - site.x - 18, z - site.z - 9)
                graded += 0.82 * (1 - smooth(knoll / 8))
            }
        }
        graded = stuntHeight(x, z, graded)
        const gatewayDistance = gatewaySurfaceDistance(x, z)
        if(gatewayDistance < 8)
            graded = THREE.MathUtils.lerp(roadGrade, graded, smooth(gatewayDistance / 8))
        if(outsideDistance >= SHORE_WIDTH)
            return graded

        const width = THREE.MathUtils.lerp(30, SHORE_WIDTH, smooth((routeDistance(x, z) - 3) / 6))
        return THREE.MathUtils.lerp(this.hubEdgeHeight(x, z), graded, smooth(outsideDistance / width))
    }

    gridSample(x, z)
    {
        const index = ((x / CELL_SIZE & 255) << 8) | (z / CELL_SIZE & 255)
        if(this.gridX[index] !== x || this.gridZ[index] !== z) {
            this.gridX[index] = x
            this.gridZ[index] = z
            this.gridHeight[index] = this.heightAt(x, z)
        }
        return this.gridHeight[index]
    }

    triangleHeightAt(x, z)
    {
        const originX = Math.floor(x / CELL_SIZE) * CELL_SIZE
        const originZ = Math.floor(z / CELL_SIZE) * CELL_SIZE
        const u = (x - originX) / CELL_SIZE
        const v = (z - originZ) / CELL_SIZE
        const b = this.gridSample(originX + CELL_SIZE, originZ)
        const c = this.gridSample(originX, originZ + CELL_SIZE)
        if(u + v <= 1)
            return this.gridSample(originX, originZ) * (1 - u - v) + b * u + c * v
        return this.gridSample(originX + CELL_SIZE, originZ + CELL_SIZE) * (u + v - 1) + b * (1 - v) + c * (1 - u)
    }

    updateSurface(minX, maxX, minZ, maxZ)
    {
        const surface = this.game.terrain.frontierSurface
        const samples = surface.image.data
        const next = new Set()
        let changed = false
        const wrap = index => THREE.MathUtils.euclideanModulo(index, SURFACE_GRID_SIZE)
        for(let z = minZ; z <= maxZ; z++)
        {
            for(let x = minX; x <= maxX; x++)
            {
                const key = `${x}:${z}`
                next.add(key)
                if(this.surfaceChunks.has(key))
                    continue

                changed = true
                for(let row = z * CELLS; row < (z + 1) * CELLS; row++)
                {
                    for(let column = x * CELLS; column < (x + 1) * CELLS; column++)
                    {
                        const worldX = column * CELL_SIZE
                        const worldZ = row * CELL_SIZE
                        const height = this.gridSample(worldX, worldZ)
                        const offset = (wrap(row) * SURFACE_GRID_SIZE + wrap(column)) * 4
                        const site = destinationAt(worldX, worldZ, 3)
                        const districtPath = site ? districtPathDistance(site, worldX, worldZ) : Infinity
                        const stuntPath = stuntPathDistance(worldX, worldZ)
                        const gatewayDistance = gatewaySurfaceDistance(worldX, worldZ)
                        let path = Math.min(roadDistance(worldX, worldZ), districtPath, frontageAccessDistance(worldX, worldZ), stuntPath, gatewayDistance)
                        for(const pullout of ROADSIDE_PULLOUTS)
                            path = Math.min(path, Math.max(0, Math.hypot(worldX - pullout.x, worldZ - pullout.z) - 3.2))
                        const highwayDistance = nearestRoad(worldX, worldZ, true)?.distance ?? Infinity
                        const highwayWidth = highwayWidthAt(worldX, worldZ)
                        const dry = smooth((height + 0.24) / 0.32)
                        const patch = noise(worldX, worldZ, 18) * 0.6 + noise(worldX + 23, worldZ - 54, 42) * 0.4
                        const edge = (patch - 0.5) * 1.35
                        const verge = 1 - smooth((highwayDistance - highwayWidth - 0.3 - edge) / 2.9)
                        const carriageway = 1 - smooth((highwayDistance - highwayWidth + 0.7 - edge * 0.24) / 1.45)
                        const quarry = site?.id === 'quarry'
                        const bypass = !site && nearestRoad(worldX, worldZ)?.road.id === 'park-bypass'
                        const sidePath = 1 - smooth((path - (quarry || bypass ? 3.15 : 1.9) - edge) / 2.15)
                        const village = villageRoadBlend(worldX, worldZ)
                        const clearing = smooth((patch - 0.25) / 0.32)

                        // Low values are gravel, the middle range is stone, and the upper range is sealed road.
                        const gravelLanes = site?.id === 'ridge' || site?.id === 'fields' || quarry
                        const stoneCourts = gravelLanes ? 0.54 * (1 - smooth((districtPath - 1.9 - edge) / 2.15)) : 0
                        const dirtCourse = 0.4 * (1 - smooth((stuntPath - edge) / 2))
                        const local = Math.max(verge * 0.27, sidePath * (site && !gravelLanes ? 0.54 : 0.31), stoneCourts, dirtCourse)
                        const apron = 0.88 * (1 - smooth((gatewayDistance - edge) / 2))
                        const paved = Math.max(apron, THREE.MathUtils.lerp(local, THREE.MathUtils.lerp(0.96, 0.54, village), carriageway))
                        samples[offset] = Math.round(255 * dry * paved)
                        const cropDistance = site?.id === 'fields' ? southFieldBedDistance(worldX, worldZ)
                            : site?.id === 'grove' ? gardenBedDistance(worldX, worldZ) : Infinity
                        const cropClearance = smooth(cropDistance / 0.95)
                        const quarryGrass = quarry ? smooth((quarryCutDistance(worldX, worldZ) - 0.94) / 0.26) : 1
                        samples[offset + 1] = Math.round(255 * dry * clearing * cropClearance * smooth((path - 2.8 - edge) / 2.8)
                            * smooth((highwayDistance - highwayWidth - edge) / 3.1) * quarryGrass * wildlifeGrassFactor(worldX, worldZ))
                        samples[offset + 2] = Math.round(255 * THREE.MathUtils.clamp(-height / 1.5, 0, 1))
                        samples[offset + 3] = Math.round(255 * THREE.MathUtils.clamp((height - SURFACE_MIN_HEIGHT) / SURFACE_HEIGHT_RANGE, 0, 1))
                    }
                }
            }
        }
        this.surfaceChunks = next
        if(changed)
            surface.needsUpdate = true
    }

    update()
    {
        const body = this.game.physicalVehicle.chassis.physical.body
        const { x, z } = body.translation()
        const velocity = body.linvel()
        const aheadX = x + velocity.x * 0.35
        const aheadZ = z + velocity.z * 0.35
        const view = this.game.view.optimalArea
        const toChunk = worldPosition => Math.floor(worldPosition / CHUNK_SIZE)
        const collisionBounds = [
            toChunk(Math.min(x, aheadX) - PRELOAD_DISTANCE),
            toChunk(Math.max(x, aheadX) + PRELOAD_DISTANCE),
            toChunk(Math.min(z, aheadZ) - PRELOAD_DISTANCE),
            toChunk(Math.max(z, aheadZ) + PRELOAD_DISTANCE)
        ]
        const viewRadius = view.radius + 12
        const viewBounds = [
            toChunk(view.position.x - viewRadius),
            toChunk(view.position.x + viewRadius),
            toChunk(view.position.z - viewRadius),
            toChunk(view.position.z + viewRadius)
        ]
        const bounds = [...collisionBounds, ...viewBounds].join(':')
        if(bounds === this.loadedBounds)
            return

        this.loadedBounds = bounds
        this.updateSurface(...viewBounds)
        const wanted = new Map()
        // Separate windows prevent filling the distance between the player and the camera on respawn.
        for(const [minX, maxX, minZ, maxZ] of [collisionBounds, viewBounds])
        {
            for(let z = minZ; z <= maxZ; z++)
            {
                for(let x = minX; x <= maxX; x++)
                {
                    if(this.isOutside((x + 0.5) * CHUNK_SIZE, (z + 0.5) * CHUNK_SIZE))
                        wanted.set(`${x}:${z}`, { x, z })
                }
            }
        }

        // Test the same two chunk windows used for the bounds cache. This keeps the
        // owner alive when any part of the district can be seen or reached next.
        for(const site of DESTINATIONS)
        {
            const reachesSite = ([minX, maxX, minZ, maxZ]) => {
                const dx = Math.max(0, minX * CHUNK_SIZE - site.x, site.x - (maxX + 1) * CHUNK_SIZE)
                const dz = Math.max(0, minZ * CHUNK_SIZE - site.z, site.z - (maxZ + 1) * CHUNK_SIZE)
                return dx * dx + dz * dz <= site.radius * site.radius
            }
            if(reachesSite(collisionBounds) || reachesSite(viewBounds))
            {
                const sx = toChunk(site.x), sz = toChunk(site.z)
                wanted.set(`${sx}:${sz}`, { x: sx, z: sz })
            }
        }

        for(const [key, chunk] of this.chunks)
        {
            if(wanted.has(key))
                continue

            this.game.physics.removePhysical(chunk.physical)
            if(chunk.frontier.site)
                this.frontier.sites.unload(chunk.frontier.site)
            if(chunk.frontier.habitat)
                this.frontier.sites.population.detach(chunk.frontier.habitat)
            if(chunk.frontier.physical)
                this.game.physics.removePhysical(chunk.frontier.physical)
            if(chunk.frontier.roadside)
                this.game.physics.removePhysical(chunk.frontier.roadside)
            this.frontier.removeBreakables(chunk.frontier.group)
            chunk.frontier.disposeRoadFurniture()
            chunk.frontier.disposeSpeedPads()
            chunk.frontier.disposeGateway()
            chunk.frontier.group.removeFromParent()
            for(const mesh of chunk.frontier.group.children)
            {
                if(mesh.isInstancedMesh)
                    mesh.dispose()
            }
            chunk.mesh.removeFromParent()
            chunk.mesh.geometry.dispose()
            this.chunks.delete(key)
        }

        for(const [key, { x, z }] of wanted)
        {
            if(!this.chunks.has(key))
                this.chunks.set(key, this.createChunk(x, z))
        }
    }

    createChunk(x, z)
    {
        const geometry = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, CELLS, CELLS)
        geometry.rotateX(-Math.PI / 2)
        const vertices = geometry.attributes.position
        const originX = (x + 0.5) * CHUNK_SIZE
        const originZ = (z + 0.5) * CHUNK_SIZE

        for(let row = 0; row <= CELLS; row++)
        {
            for(let column = 0; column <= CELLS; column++)
            {
                const localX = column * CELL_SIZE - CHUNK_SIZE / 2
                const localZ = row * CELL_SIZE - CHUNK_SIZE / 2
                const worldX = originX + localX
                const worldZ = originZ + localZ
                const height = this.gridSample(worldX, worldZ)
                const index = row * (CELLS + 1) + column
                vertices.setXYZ(index, localX, height, localZ)
            }
        }

        geometry.computeVertexNormals()
        const mesh = new THREE.Mesh(geometry, this.material)
        mesh.position.set(originX, 0, originZ)
        mesh.receiveShadow = true
        this.game.scene.add(mesh)

        // Use the rendered triangles for collision, including at the shore.
        const physical = this.game.physics.getPhysical({
            type: 'fixed',
            position: mesh.position,
            friction: 0.2,
            restitution: 0.15,
            colliders: [{
                shape: 'trimesh',
                parameters: [
                    vertices.array,
                    Uint32Array.from(geometry.index.array),
                    this.game.RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES
                ],
                category: 'floor'
            }]
        })

        return { mesh, physical, frontier: this.frontier.populate(this, x, z, CHUNK_SIZE) }
    }
}
