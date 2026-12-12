import * as THREE from 'three/webgpu'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { FontLoader } from 'three/addons/loaders/FontLoader.js'
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js'
import fontData from '../../data/fonts/helvetiker-bold.json'
const signFont = new FontLoader().parse(fontData)
import { attribute, color, mix, texture, uv } from 'three/tsl'
import { InteractivePoints } from '../InteractivePoints.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { ACTIVITY_ROUTES, DESTINATIONS, GARDEN_LAYOUT, HARBOR_CROSSINGS, MEADOW_ARRIVAL, QUARRY_LAYOUT, REGIONAL_ACTIVITIES, REGIONAL_DISCOVERIES, RIDGE_LAYOUT, SOUTH_FIELD_LAYOUT, STUNT_COURSES, VILLAGE_SQUARE, stuntPoint } from './FrontierLayout.js'
import { BARRIER_HALF_WIDTH } from './BreakableScenery.js'
import { FrontierActivities } from './FrontierActivities.js'
import { FrontierPopulation } from './FrontierPopulation.js'
import { FrontierTraffic } from './FrontierTraffic.js'
import { FrontierSafety } from './FrontierSafety.js'

const HEIGHT = 0.23
const Y_AXIS = new THREE.Vector3(0, 1, 0)

export class FrontierSites
{
    constructor(game, frontier)
    {
        this.game = game
        this.frontier = frontier
        this.activities = new FrontierActivities(game)
        this.loadedSites = new Set()
        this.gateGeometry = new THREE.TorusGeometry(1, 0.036, 5, 32)
        this.gateMaterial = new THREE.MeshBasicMaterial({ color: '#ffe09c' })
        this.unitBox = new THREE.BoxGeometry(1, 1, 1)
        this.districtMaterials = {}
        for(const [key, value] of Object.entries({
            limestone: '#9f9987', quay: '#7c746c', rail: '#4a4a56', wood: '#a97854',
            trim: '#483d49', window: '#ffd59a', glass: '#49606b', canvas: '#e6c9a1',
            jade: '#55796f', rust: '#aa654b', blue: '#466377', clay: '#ac8766', soil: '#704b40', cherry: '#b1334c'
        }))
            this.districtMaterials[key] = new MeshDefaultMaterial({ colorNode: color(value) })
        this.woodMaterial = new MeshDefaultMaterial({
            colorNode: mix(color('#a87762'), color('#ffcf8b'), texture(game.resources.floorSlabsTexture, uv()).r)
        })

        const { areasModel } = game.resources
        const lookup = (root, name) =>
        {
            const normalized = name.replaceAll('.', '')
            let result
            root?.traverse(child => {
                if(child.name.replaceAll('.', '') === normalized)
                    result = child
            })
            return result
        }
        const find = (area, name) => lookup(areasModel.scene.getObjectByName(area), name)
        this.assets = {
            stall: find('cookie', 'cookiePhysicalFixed')?.clone(),
            cabin: find('toilet', 'refCabinPhysicalDynamic')?.clone(),
            jukebox: find('bowling', 'refJukeboxPhysicalDynamic')?.clone(),
            cat: find('social', 'baguiraPhysicalDynamic') ? cloneSkeleton(find('social', 'baguiraPhysicalDynamic')) : null,
            owl: find('social', 'sudoPhysicalDynamic') ? cloneSkeleton(find('social', 'sudoPhysicalDynamic')) : null,
            barrier: find('circuit', 'refObstaclesPhysicalKinematicPositionBased.001')?.clone()
        }
        for(const [key, model] of Object.entries(this.assets))
        {
            if(!model)
                continue
            const helpers = []
            model.traverse(child => {
                if(/^(cuboid|trimesh|tube|hull|ball)/i.test(child.name))
                    helpers.push(child)
                if(child.isMesh)
                    child.receiveShadow = true
            })
            for(const helper of helpers)
                helper.removeFromParent()
            model.position.set(0, 0, 0)
            model.rotation.set(0, 0, 0)
            model.updateMatrixWorld(true)
            game.materials.updateObject(model)
            // Keep authored child transforms, but establish a ground-centred pivot.
            const bounds = new THREE.Box3().setFromObject(model)
            const center = bounds.getCenter(new THREE.Vector3())
            model.position.set(-center.x, -bounds.min.y, -center.z)
            const wrapper = new THREE.Group()
            wrapper.add(model)
            wrapper.userData.size = bounds.getSize(new THREE.Vector3()).toArray()
            this.assets[key] = wrapper
        }
        this.population = new FrontierPopulation(this.assets, new MeshDefaultMaterial({ colorNode: attribute('color', 'vec3') }), game)
        this.safety = new FrontierSafety(this.loadedSites, this.activities)
        this.traffic = new FrontierTraffic(game, this.safety)
    }

    build(definition, terrain, group)
    {
        const { x, z, start, heading, id } = definition
        const site = {
            definition, group, points: [], gates: [], hazards: [], freeHazards: [], solids: [], geometries: [], ramps: [], barriers: [],
            safety: this.safety,
            batches: new Map(), terrain,
            start: new THREE.Vector3(x + start[0], terrain.triangleHeightAt(x + start[0], z + start[1]), z + start[1])
        }
        const location = (dx, dz) => new THREE.Vector3(x + dx, terrain.triangleHeightAt(x + dx, z + dz), z + dz)
        const prop = (name, dx, dz, angle = 0, lift = 0, halfSize = null, scale = 1) => {
            const point = location(dx, dz)
            point.y += lift
            let model = this.assets[name]?.clone()
            if(model)
            {
                model.scale.setScalar(scale)
                model.position.copy(point)
                model.rotation.set(0, angle, 0)
                group.add(model)
            }
            else if(this.game.world[name]?.instancedGroup)
                model = this.frontier.placeProp(group, name, point.x, point.y, point.z, angle)
            if(name === 'fences' && model)
            {
                site.solids.push(...this.frontier.fenceColliders(model, new THREE.Vector3(x, 0, z)))
                return model
            }
            if(halfSize === true && model?.userData.size)
                halfSize = this.assets[name].userData.size.map(value => value * scale / 2)
            if(Array.isArray(halfSize) && name !== 'benches')
            {
                site.solids.push({
                    shape: 'cuboid', parameters: halfSize,
                    position: { x: dx, y: point.y + halfSize[1] - lift, z: dz },
                    quaternion: new THREE.Quaternion().setFromAxisAngle(Y_AXIS, angle),
                    category: 'object'
                })
            }
            return model
        }
        const point = (dx, dz, label, action) => {
            site.points.push(this.game.interactivePoints.create(
                location(dx, dz).add(new THREE.Vector3(0, 1.75, 0)), label,
                InteractivePoints.ALIGN_LEFT, InteractivePoints.STATE_CONCEALED,
                () => {
                    if(this.game.inputs.filters.has('wandering') && !this.activities.active)
                        action()
                },
                () => this.game.inputs.interactiveButtons.addItems(['interact']),
                () => this.game.inputs.interactiveButtons.removeItems(['interact']),
                () => this.game.inputs.interactiveButtons.removeItems(['interact'])
            ))
        }

        const lampOffset = id === 'harbor' ? 7.3 : 3
        if(id !== 'market' && id !== 'grove' && id !== 'ridge' && id !== 'fields' && id !== 'quarry')
        {
            prop('poleLights', start[0] - 1.5, start[1] - lampOffset, heading)
            prop('poleLights', start[0] + 1.5, start[1] + lampOffset, heading)
        }

        const tree = (dx, dz, theme = 0, scale = 1) => this.plant(site, location(dx, dz), theme, 1, scale)
        const flowers = (dx, dz, theme = 2, scale = 1) => this.plant(site, location(dx, dz), theme, 3, scale)
        const hedge = (dx, dz, scale = 1) => this.plant(site, location(dx, dz), 0, 0, scale)
        const fenceLine = (ax, az, bx, bz) => {
            const length = Math.hypot(bx - ax, bz - az)
            const count = Math.ceil(length / 2.25)
            for(let i = 0; i <= count; i++)
                prop('fences', ax + (bx - ax) * i / count, az + (bz - az) * i / count,
                    -Math.atan2(bz - az, bx - ax))
        }
        if(!STUNT_COURSES[id] && id !== 'market' && id !== 'harbor' && id !== 'grove' && id !== 'ridge' && id !== 'fields' && id !== 'quarry')
            this.sign(site, definition.name.toUpperCase(), x + start[0], z + start[1] - 5.5, terrain)

        if(STUNT_COURSES[id])
            this.buildStuntCourse(site, STUNT_COURSES[id], prop, point)
        else if(id === 'harbor')
        {
            for(const { offset, width, label } of HARBOR_CROSSINGS)
            {
                this.buildCrossing(site, 0, offset, 22, width, offset === 0 ? 'stone' : 'timber')
                for(const side of [-1, 1])
                {
                    prop('poleLights', side * 12.7, offset + width / 2 + 0.75)
                    this.districtSign(site, label, side * 11.8, offset - width / 2 - 1.3, side * Math.PI / 2)
                }
            }

            // The west bank is for arrivals and visitors. The east bank has a freight court.
            this.buildDistrictBuilding(site, { name: 'TIDE MARKET', x: -26, z: 10, angle: Math.PI / 2, wall: 'jade', roof: 'rust', awning: true, width: 6.6, depth: 4.2 })
            this.buildDistrictBuilding(site, { name: 'LANTERN CAFE', x: -26, z: -9, angle: Math.PI / 2, wall: 'clay', roof: 'blue', awning: true, width: 5.9, depth: 4.0 })
            this.buildDistrictBuilding(site, { name: 'FREIGHT SHED', x: 28, z: -9, angle: -Math.PI / 2, wall: 'blue', roof: 'rail', awning: false, width: 7.0, depth: 5.6 })
            this.buildDistrictBuilding(site, { name: 'DOCK SUPPLY', x: 27, z: 10, angle: -Math.PI / 2, wall: 'rust', roof: 'trim', awning: false, width: 5.8, depth: 4.3 })

            for(const side of [-1, 1])
            {
                for(const offset of [-10, 10])
                {
                    this.buildCrossing(site, side * 9.1, offset, 9, 4.3, side < 0 ? 'west-dock' : 'east-dock')
                    prop('poleLights', side * 11.5, offset + 3.1)
                    prop('benches', side * 11.2, offset + 5.1, side * Math.PI / 2)
                }
                for(const startZ of [-16.3, -6.6, 6.6, 13.4])
                    this.harborQuay(site, side, startZ)
            }
            for(const [dx, dz] of [[-29, -16], [-32, 15], [25, 15], [31, 14]])
            {
                tree(dx, dz, 0, 1.03)
                flowers(dx + 1.7, dz, 1, 1.1)
            }
            for(const [dx, dz] of [[22, -13.5], [25, -13.5], [30, -14.2]])
                this.cargoCrate(site, dx, dz)

            const beacon = this.frontier.warningRing(location(-20.7, 6.6))
            beacon.scale.setScalar(1.55)
            group.add(beacon)
            point(-20.7, 6.6, 'Harbor beacon', () => {
                beacon.visible = !beacon.visible
                this.activities.notify(beacon.visible ? 'Harbor beacon lit.' : 'Harbor beacon dimmed.')
            })
            this.districtSign(site, 'HARBOR CHART', -21.5, 11.6, -Math.PI / 2, 0.88)
            point(-20.2, 10.9, 'Harbor chart', () => {
                this.activities.notify('West bank: Tide Market and Lantern Cafe. East bank: freight court and Crossroads road.')
            })
        }
        else if(id === 'market')
        {
            const houses = [
                { x: -29, z: -13, angle: 0.64, scale: 1.35 },
                { x: -20, z: -25, angle: 0.34, scale: 1.70 },
                { x: -5, z: -29, angle: 0.12, scale: 1.44 },
                { x: 9, z: -30, angle: -0.22, scale: 1.83 },
                { x: 26, z: -18, angle: -0.65, scale: 1.56 },
                { x: -29, z: 18, angle: 2.15, scale: 1.59 },
                { x: -18, z: 30, angle: 2.75, scale: 1.42 },
                { x: 17, z: 30, angle: -2.83, scale: 1.71 },
                { x: 29, z: 18, angle: -2.26, scale: 1.47 }
            ]
            const cottageColors = [['clay', 'blue'], ['jade', 'trim'], ['limestone', 'rust']]
            for(const [index, home] of houses.entries())
            {
                const [wall, roof] = cottageColors[index % cottageColors.length]
                this.buildDistrictBuilding(site, {
                    x: home.x, z: home.z, angle: home.angle, wall, roof,
                    width: 2.9 + (home.scale - 1) * 1.7, depth: 3.1 + (home.scale - 1) * 1.2,
                    door: index % 2 === 0 ? 'rust' : 'wood', rise: 0.96 + (index % 3) * 0.16
                })
                flowers(home.x + 2.9, home.z - 1, index % 3, 1.2)
                hedge(home.x - 2.8, home.z + 1.5, 0.56)
            }
            fenceLine(-25, -33, -13, -33)
            fenceLine(3, -35, 13, -35)
            fenceLine(-28, 26, -24, 31)

            // Keep the middle clear. Buildings and plantings make a square beside the through road.
            const { x: squareX, z: squareZ } = VILLAGE_SQUARE
            this.buildDistrictBuilding(site, { name: 'CROSSROADS GROCER', x: -7.8, z: 13.5, angle: Math.PI / 2, wall: 'jade', roof: 'rust', awning: true, width: 5.9, depth: 3.7 })
            this.buildDistrictBuilding(site, { name: 'CHERRY TEA ROOM', x: 6.7, z: 19.6, angle: Math.PI, wall: 'clay', roof: 'jade', awning: true, width: 5.3, depth: 3.45 })
            this.buildDistrictBuilding(site, { name: 'COTTAGE BAKERY', x: -7.2, z: -10.4, angle: Math.PI, wall: 'rust', roof: 'blue', awning: false, width: 5.2, depth: 3.45 })
            this.buildDistrictBuilding(site, { name: 'VILLAGE WORKSHOP', x: 30, z: -25, angle: Math.PI / 2, wall: 'blue', roof: 'rail', awning: false, width: 6.8, depth: 4.6 })
            this.districtSign(site, 'MARKET SQUARE', -3.7, 6.9, Math.PI, 0.92)
            this.districtSign(site, 'SERVICE YARD', 44, -8, Math.PI, 0.76)
            this.cargoCrate(site, 33, -27.6)
            prop('poleLights', 36.3, -26.2)
            prop('jukebox', squareX - 1.2, squareZ + 6.3, Math.PI, 0, true, 0.72)
            tree(squareX - 3.5, squareZ + 2.4, 2, 1.36)
            tree(squareX + 9.3, squareZ - 4.3, 0, 1.0)
            flowers(squareX - 4.5, squareZ + 3.5, 2, 1.45)
            flowers(squareX - 2.2, squareZ + 2.8, 0, 1.3)
            hedge(squareX - 5, squareZ + 2.2, 0.8)
            prop('benches', squareX - 4.4, squareZ + 6.4, Math.PI, 0, [1, 0.4, 0.3])
            prop('benches', squareX + 8, squareZ - 1.8, -Math.PI / 2, 0, [1, 0.4, 0.3])
            for(const [dx, dz] of [[-31, -6.2], [-24, -12], [0, -6.7], [11, 10], [25, -12], [26, 14]])
                prop('poleLights', dx, dz)
            for(const [dx, dz] of [[-27, -9], [-8, -13], [17, -25], [26, 12], [-16, 23], [12, 22]])
                hedge(dx, dz, 0.75)
            tree(-22, -16, 1, 1.1)
            tree(15, -11, 2, 1.15)
            tree(-20, 34, 0, 1.1)

            point(squareX - 1.2, squareZ + 3.2, 'Village jukebox', () => {
                if(this.game.audio.mute.active) this.game.audio.mute.deactivate()
                this.game.audio.playlist.next()
                this.activities.notify('Village jukebox changed the song.')
            })
            point(squareX + 6.5, squareZ - 4.5, 'Village route board', () => this.activities.notify('South: market square. North: cottage lane and bakery. East gate: workshop service yard.'))
            point(-4.9, 12.4, 'Crossroads Grocer', () => this.activities.notify('Local produce from Cherry Gardens. The orchard turnoff is east of the village.'))
            point(6.5, 16.6, 'Cherry Tea Room', () => this.activities.notify('Tea room forecourt. Rejoin the market loop past the square.'))
        }
        else if(id === 'grove')
        {
            const { westGate, orchardColumns, orchardRows, cropRows, challenge } = GARDEN_LAYOUT
            this.buildDistrictBuilding(site, {
                name: 'CHERRY PACKING BARN', x: 9, z: -16, angle: 0,
                wall: 'rust', roof: 'trim', width: 9, depth: 5.6, rise: 1.7, loading: true
            })
            this.buildDistrictBuilding(site, {
                name: 'ORCHARD TOOLS', x: 20, z: -21, angle: 0,
                wall: 'clay', roof: 'jade', width: 5.2, depth: 3.8, rise: 0.9
            })
            for(const [dx, dz] of [[13.1, -9.6], [13.1, -7.9], [5.1, -9.6]])
                this.cargoCrate(site, dx, dz)
            prop('poleLights', 14.8, -4.4)
            prop('poleLights', westGate[0] + 3.7, westGate[1] + 5.2)
            prop('poleLights', 9.3, 4.4)
            this.districtSign(site, 'PACKING YARD', 5.1, -5.3, 0)

            // The orchard lane bisects two blocks. Keep the centre and row ends clear.
            for(const [column, dx] of orchardColumns.entries())
            {
                for(const [row, dz] of orchardRows.entries())
                {
                    // Leave a view between the two middle trees from Orchard Lane.
                    if(row === 1 && (column === 1 || column === 2))
                        continue
                    tree(dx, dz, 2, 0.77 + ((column + row * 2) % 4) * 0.055)
                    flowers(dx + 1.2, dz + 0.5, 2, 0.9)
                }
            }
            for(const dz of cropRows)
            {
                const bed = location(25, dz)
                this.districtBox(group, 'soil', [23, 0.10, 1.65], [bed.x, bed.y + 0.025, bed.z])
                for(const edge of [-0.86, 0.86])
                    this.districtBox(group, 'wood', [23, 0.17, 0.14], [bed.x, bed.y + 0.063, bed.z + edge])
                for(let dx = 14.7; dx <= 35.5; dx += 2.05)
                {
                    hedge(dx, dz, 0.37)
                    const fruit = location(dx + 0.17, dz)
                    this.districtBox(group, 'cherry', [0.22, 0.19, 0.23], [fruit.x, fruit.y + 0.36, fruit.z])
                }
            }
            fenceLine(15, 26, 36, 26)
            fenceLine(38.5, 13, 38.5, 26)
            prop('benches', 11, 8, Math.PI / 2)
            prop('benches', 26, -17.5)
            tree(28, -22, 1, 1.17)
            tree(36, -21, 2, 1.08)
            tree(41, -16, 0, 1.08)
            this.districtSign(site, 'CHERRY GARDENS', westGate[0] + 3.8, westGate[1] + 3.3, Math.PI / 2, 1.05)
            this.districtSign(site, 'ORCHARD ROWS', 15, 4.3, Math.PI, 0.84)
            this.districtSign(site, 'CRATE YARD', -21.8, 12.5, 0, 0.83)
            point(5.5, -7.3, 'Packing board', () => {
                this.activities.notify('The packing barn serves Crossroads Grocer. Follow the centre lane through the orchard.')
            })

            // Practice ground west of the farm has its own entrance and activity start.
            site.start = location(...challenge.start)
            site.activityHeading = 0
            fenceLine(-35.3, -18.3, -3.2, -18.3)
            fenceLine(-26, -2.5, -3.2, -2.5)
            prop('poleLights', -36.8, -10.3)
            prop('poleLights', -30.8, -16.2)
            this.districtSign(site, 'CRATE CHAIN', -32, -16.1, 0, 0.92)
            this.districtSign(site, 'RETURN TO FARM', -31.4, -3.5, Math.PI, 0.76)
            for(const [dx, dz] of challenge.crates)
                site.hazards.push(this.frontier.createHazard(group, location(dx, dz), 0))

        }
        else if(id === 'ridge')
        {
            const { cabins, lodgeCourt, overlook } = RIDGE_LAYOUT
            this.buildDistrictBuilding(site, {
                name: 'NORTH RIDGE LODGE', x: lodgeCourt.x - x, z: lodgeCourt.z - z - 5.8, angle: 0,
                wall: 'wood', roof: 'blue', width: 12.3, depth: 7.8, rise: 2.05, foundation: 0.45
            })
            for(const cabin of cabins)
            {
                const dx = cabin.x - x
                const dz = cabin.z - z
                this.buildDistrictBuilding(site, {
                    ...cabin, x: dx, z: dz, rise: 1.3, foundation: 0.75, door: 'jade'
                })
                flowers(dx - 2.8, dz - 1.9, 0, 0.92)
                prop('poleLights', dx + 2.7, dz + 0.8)
            }
            this.districtSign(site, 'NORTH RIDGE LODGE', -19.7, -1.8, -Math.PI / 2, 1.14)
            this.districtSign(site, 'RIDGE LOOKOUT', 13.7, 1.8, Math.PI, 1.0)
            this.districtSign(site, 'CABIN LANE', 7.5, -9.5, Math.PI, 0.87)
            prop('poleLights', -17.6, -5.2)
            prop('poleLights', -4.4, -6.1)
            prop('benches', -14.2, -4.6)
            prop('benches', -6.2, -5.0)
            tree(-23.2, -6.8, 1, 1.02)
            tree(10, 4.7, 0, 1.12)
            for(const [dx, dz] of [[-18.4, -3.6], [-4.8, -4.7], [9.4, 3.7]])
                hedge(dx, dz, 0.58)

            const viewX = overlook.x - x
            const viewZ = overlook.z - z
            // Vehicles enter from the trail on the west and turn around inside the signed pullout.
            this.districtSign(site, 'RIDGE LOOKOUT', viewX - 1, viewZ + 5.2, 0, 0.91)
            fenceLine(viewX + 7.0, viewZ - 5.2, viewX + 7.0, viewZ + 5.0)
            prop('benches', viewX + 5.2, viewZ - 3.3, -Math.PI / 2)
            prop('benches', viewX + 5.2, viewZ + 2.8, -Math.PI / 2)
            prop('poleLights', viewX + 6.3, viewZ + 5.4)
            flowers(viewX + 5.8, viewZ - 5.9, 1, 0.91)
            point(-9.7, -3.2, 'Lodge trail board', () => {
                this.activities.notify('Take the rising trail east to Ridge Lookout. Cabin Lane branches north.')
            })
            point(viewX + 3.4, viewZ - 0.2, 'Lookout board', () => {
                this.activities.notify('The trail loops west to North Ridge Highway. The fenced pullout is a place to turn around.')
            })
        }
        else if(id === 'fields')
        {
            const { canal, crossings, pickup, market, plots, orchard } = SOUTH_FIELD_LAYOUT
            for(const crossing of crossings)
            {
                this.buildCrossing(site, crossing.x, canal.z, crossing.span, crossing.width, 'timber', -Math.PI / 2)
                for(const side of [-1, 1])
                    prop('poleLights', crossing.x + side * (crossing.width / 2 + 0.8), canal.z - side * 7.6)
                this.districtSign(site, crossing.label, crossing.x + 5.5, canal.z - 8.6, Math.PI, 0.92)
            }

            this.buildDistrictBuilding(site, { name: 'NORTH FARM', x: -21, z: -40, angle: Math.PI / 2,
                wall: 'clay', roof: 'jade', width: 7.5, depth: 5.2, rise: 1.7 })
            this.buildDistrictBuilding(site, { name: 'FIELD PACKING BARN', x: -1, z: -57, angle: 0,
                wall: 'rust', roof: 'trim', width: 13, depth: 7.4, rise: 2.35, loading: true })
            this.buildDistrictBuilding(site, { name: 'SOUTH BARN', x: 10, z: 46, angle: -Math.PI / 2,
                wall: 'wood', roof: 'rust', width: 10.2, depth: 6.3, rise: 1.95, loading: true })
            this.buildDistrictBuilding(site, { x: -9, z: 58, angle: Math.PI, wall: 'clay',
                roof: 'blue', width: 6.5, depth: 4.9, rise: 1.4 })
            this.buildDistrictBuilding(site, { name: 'PUMP HOUSE', x: 53, z: -16, angle: Math.PI,
                wall: 'jade', roof: 'rail', width: 4.6, depth: 3.2, rise: 1.0 })

            this.buildDistrictBuilding(site, { name: 'SOUTH FIELD MARKET', x: 20, z: -8.5, angle: 0,
                wall: 'jade', roof: 'rust', width: 10.8, depth: 4.9, rise: 1.6, awning: true })
            this.buildDistrictBuilding(site, { name: 'FARM SUPPLIES', x: 32, z: 13.5, angle: -Math.PI / 2,
                wall: 'clay', roof: 'blue', width: 7.0, depth: 4.3, rise: 1.0, awning: true })
            this.districtSign(site, 'FARM PICKUP', -10.7, -43.5, Math.PI, 0.95)
            this.districtSign(site, 'MARKET DROP-OFF', 22.8, 8, -Math.PI / 2, 0.96)
            this.districtSign(site, 'SOUTH FARM', -11.5, 51.5, Math.PI, 0.91)
            for(const pad of [pickup, market])
            {
                const center = location(pad.x, pad.z)
                for(const side of [-1, 1])
                {
                    for(const end of [-1, 1])
                    {
                        this.districtBox(group, 'canvas', [1.25, 0.012, 0.13], [center.x + side * 2.55, center.y + 0.018, center.z + end * 2.4])
                        this.districtBox(group, 'canvas', [0.13, 0.012, 0.94], [center.x + side * 3.13, center.y + 0.018, center.z + end * 1.89])
                    }
                }
            }
            for(const [dx, dz] of [[-9, -35.7], [-11.5, -38.1], [22, -2.2], [26.5, -2.4], [26.7, 14.5], [1.8, 48]])
                this.cargoCrate(site, dx, dz)
            for(const [dx, dz] of [[-12, -49], [-10.8, -34], [26.5, -5.1], [22.1, 15.7], [-12.5, 48]])
                prop('poleLights', dx, dz)
            for(const [dx, dz] of [[-16.4, -41.2], [15.8, 17.8], [25.5, 6.5], [-11.8, 54]])
                prop('benches', dx, dz, Math.PI / 2)
            fenceLine(-25, -39, -25, -33)
            fenceLine(9.8, 23, 23, 23)
            fenceLine(-13.7, 52, -20, 52)

            for(const plot of plots)
                this.plantField(site, plot, location, hedge, flowers)
            for(let row = 0; row < orchard.rows; row++)
            {
                for(let column = 0; column < orchard.columns; column++)
                {
                    const dx = orchard.x + (column - (orchard.columns - 1) / 2) * orchard.spacing
                    const dz = orchard.z + (row - (orchard.rows - 1) / 2) * orchard.spacing
                    tree(dx, dz, 0, 0.68 + ((row + column * 2) % 5) * 0.055)
                }
            }
            for(let dx = canal.minX + 6; dx < canal.maxX - 4; dx += 4.1)
            {
                if(crossings.some(crossing => Math.abs(dx - crossing.x) < 7))
                    continue
                hedge(dx, canal.z - 5.3, 0.60)
                flowers(dx + 1.1, canal.z + 5.3, 0, 1.02)
            }
            for(const [dx, dz] of [[-51, -56], [-22.8, -48], [13, -58.5], [29.5, 20], [20, -16.4], [4, 57]])
                tree(dx, dz, 0, 1.08)

            point(-7, -39, 'Farm pickup board', () => {
                this.activities.notify('Farm pickup yard. Cross Market Bridge and follow the farm lane to the market drop-off.')
            })
            point(market.x, market.z, 'Market delivery board', () => {
                this.activities.notify('Market drop-off. Follow Farm Lane south to return to South Field Highway.')
            })
        }
        else if(id === 'quarry')
        {
            const { workshop, floor, overlook, reserve } = QUARRY_LAYOUT
            this.buildDistrictBuilding(site, { name: 'WEST QUARRY WORKSHOP', x: 47.5, z: -10, angle: 0,
                wall: 'rust', roof: 'rail', width: 17, depth: 8, rise: 2.25, loading: true, foundation: 0.55 })
            this.buildDistrictBuilding(site, { name: 'PARTS AND TOOLS', x: 28.5, z: 20, angle: Math.PI,
                wall: 'limestone', roof: 'jade', width: 8.8, depth: 5.7, rise: 1.12, foundation: 0.55 })
            this.buildDistrictBuilding(site, { name: 'WEIGH STATION', x: 68, z: -19, angle: 0,
                wall: 'wood', roof: 'blue', width: 5.9, depth: 4.8, rise: 0.94, foundation: 0.42 })
            this.districtSign(site, 'WORKSHOP', 65, -1.1, Math.PI / 2, 1.08)
            this.districtSign(site, 'HAUL LOOP', 20.2, 9.5, Math.PI / 2, 1.03)
            this.districtSign(site, 'REPAIR BAY', 47.5, -3.7, 0, 0.94)
            this.districtSign(site, 'LOWER BENCH', floor.x + 0.5, floor.z + 7.6, 0, 0.96)
            this.districtSign(site, 'QUARRY OVERLOOK', overlook.x - 4.9, overlook.z - 4.1, 0, 0.96)
            this.districtSign(site, 'STUNT GROUND', reserve.x + 7, reserve.z - 12, 0, 0.88)
            for(const [dx, dz] of [[55, -3], [34, -2], [32, 14], [22, 1.5], [-39, 43], [-86, 18], [-94, -18]])
                prop('poleLights', dx, dz)
            for(const [dx, dz] of [[51, -1.3], [40.7, -1.2], [24.8, 12.4], [-24, 31], [-31.3, 32.4]])
                this.cargoCrate(site, dx, dz)
            prop('benches', 39.8, 12.4, Math.PI)
            prop('benches', overlook.x - 3.7, overlook.z + 4.1, 0)
            prop('benches', overlook.x + 2.7, overlook.z + 4.1, 0)
            fenceLine(overlook.x - 6.5, overlook.z + 6.3, overlook.x + 6.5, overlook.z + 6.3)
            fenceLine(reserve.x - 11.5, reserve.z - 16, reserve.x - 11.5, reserve.z + 15)
            for(const [dx, dz] of [[57, 24], [68, 16], [8, -20], [-107, -21], [56, -14], [43, 36]])
            {
                tree(dx, dz, 0, 1.04)
                flowers(dx + 1.4, dz - 1.3, 1, 0.90)
            }

            this.buildRetainingWall(site, [-57, 22.4], [-42, 23.2], 1.24)
            this.buildRetainingWall(site, [-54, 53.7], [-30, 55.0], 1.55)
            this.buildRetainingWall(site, [30.7, 16.4], [43, 16.4], 0.92)
            // Stockpiles are stacked on service shelves, away from the driving line.
            for(const [dx, dz] of [[-27.5, 31], [-33.1, 31.7], [-77, -12]])
            {
                const stock = location(dx, dz)
                this.districtBox(group, 'quay', [3.1, 0.65, 2.15], [stock.x, stock.y + 0.24, stock.z])
                this.districtBox(group, 'limestone', [2.5, 0.66, 1.87], [stock.x + 0.23, stock.y + 0.87, stock.z + 0.13])
                this.districtBox(group, 'quay', [1.45, 0.53, 1.33], [stock.x - 0.15, stock.y + 1.45, stock.z - 0.05])
                site.solids.push({ shape: 'cuboid', parameters: [1.48, 0.84, 1.06],
                    position: { x: dx, y: stock.y + 0.84, z: dz }, category: 'object' })
            }
            point(workshop.x + 1, workshop.z, 'Workshop route board', () => {
                this.activities.notify('Follow the haul loop through the quarry. For Meadow Stunt Park, head east on West Quarry Highway and take Meadow Bypass.')
            })
            point(floor.x, floor.z, 'Lower bench turnback', () => {
                this.activities.notify('Turn here to climb back to the workshop, or follow the upper haul road out to Shelf Road.')
            })
            point(overlook.x, overlook.z, 'Quarry overlook board', () => {
                this.activities.notify('Spectator parking. Follow Shelf Road east for the workshop or west to rejoin West Quarry Highway.')
            })
            point(47.5, 0.5, 'Workshop repair bay', () => {
                this.game.physicalVehicle.repairDamage()
                this.activities.notify('Impact damage cleared. Rejoin Shelf Road through the workshop entrance or haul loop.')
            })
        }
        else if(id === 'overlook')
        {
            prop('benches', 18, 5, Math.PI, 0, [1, 0.4, 0.3])
            fenceLine(14, 8, 23, 8)
            prop('lanterns', 21, 6, 0, 0.56)
            for(const [dx, dz] of [[-12,-3],[-5,3.5],[1,-3.5]])
                prop('barrier', dx, dz, 0, 0, true)
            this.addRamp(site, x + 5.5, z, HEIGHT)
            tree(-15, -11, 1, 1.2)
            tree(13, 12, 1, 1.1)
            point(18, 4, 'Overlook sign', () => this.activities.notify('Weave through the lit gates, then jump through the raised ring.'))
        }
        else
        {
            const { x: arrivalX, z: arrivalZ } = MEADOW_ARRIVAL
            this.districtSign(site, 'MEADOW STUNT PARK', arrivalX - 0.8, arrivalZ - 5.2, Math.PI / 2, 1.10)
            this.districtSign(site, 'TRIAL START', -27.6, 4.2, Math.PI / 2, 0.78)
            prop('poleLights', arrivalX - 2.7, arrivalZ - 4.7)
            prop('benches', arrivalX + 1.8, arrivalZ - 5.3)
            fenceLine(-38, 13.8, -29.4, 13.8)
            point(arrivalX + 1.4, arrivalZ, 'Meadow entrance board', () => {
                this.activities.notify('Spectator parking. Continue east to the time-trial start. The bypass returns to West Quarry Highway.')
            })

            // Free-play jump lanes surround the existing timed circuit.
            this.addRamp(site, x - 20, z + 21, HEIGHT, 10, 4.0, 2.8)
            this.addRamp(site, x + 4, z + 21, HEIGHT, 10, 4.0, 2.8, Math.PI)
            this.addRamp(site, x - 10, z - 30, HEIGHT, 10, 3.7, 3.5)
            this.addRamp(site, x + 23, z - 14, HEIGHT, 8, 3.2, 2.3, Math.PI / 2)
            fenceLine(-25, 28, -7, 28)
            fenceLine(8, 28, 25, 28)
            for(const [dx,dz] of [[3,-6],[7,-9],[11,-6],[15,-9]])
                prop('barrier', dx, dz, 0, 0, true, 1.2)
            for(const [dx,dz] of [[19,18],[22.5,18],[26,18],[26,22],[22.5,22],[19,22]])
                site.freeHazards.push(this.frontier.createHazard(group, location(dx,dz), 0))
            prop('cabin', -27, -12, Math.PI / 2, 0, true, 1.8)
            prop('jukebox', -24, -5, 0, 0, true)
            for(const dx of [-15, -10, -5]) prop('benches', dx, 13, 0, 0, [1,0.4,0.3])
            for(const [dx,dz] of [[-24,16],[12,17],[-13,-29],[27,-18]]) prop('poleLights',dx,dz)
            point(20, 13, 'Reset explosive yard', () => {
                for(const hazard of site.freeHazards) {
                    hazard.spent = false; hazard.delay = null; hazard.mesh.visible = true; hazard.marker.visible = false
                }
                this.activities.notify('Six explosive crates rearmed. Drive near a stack to start a chain.')
            })
        }
        const regional = REGIONAL_ACTIVITIES[id]
        if(regional)
        {
            const { position: [startX, startZ], heading } = regional.start
            site.route = regional
            site.activityHeading = heading
            site.activityStart = location(startX - x, startZ - z)
            const offset = heading + Math.PI / 2
            this.districtSign(site, regional.label.toUpperCase(), startX - x + Math.cos(offset) * 4.2,
                startZ - z - Math.sin(offset) * 4.2, heading - Math.PI / 2, 1.13)
            if(regional.delivery)
            {
                const [dropX, dropZ] = regional.gates.at(-1)
                this.districtSign(site, 'PRODUCE DROP-OFF', dropX - x + 3.2, dropZ - z + 1, 0)
            }
            const discovery = REGIONAL_DISCOVERIES[id]
            const [dx, dz] = [discovery.position[0] - x, discovery.position[1] - z]
            const beacon = this.frontier.warningRing(location(dx, dz))
            beacon.scale.setScalar(1.15)
            group.add(beacon)
            this.districtSign(site, discovery.label.toUpperCase(), dx + Math.cos(discovery.bearing) * 2.5,
                dz - Math.sin(discovery.bearing) * 2.5, discovery.bearing, 0.9)
            point(dx, dz, discovery.label, () => this.activities.discover(id))
        }
        this.flushPlants(site)
        this.flushDistrictBoxes(site.group)

        const route = regional ?? ACTIVITY_ROUTES[id]
        if(route)
        {
            const coordinates = regional ? route.gates.map(([gx, gz]) => [gx - x, gz - z]) : route.gates
            const startOffset = regional ? [site.activityStart.x - x, site.activityStart.z - z] : start
            for(const [i, [dx, dz, elevated]] of coordinates.entries())
            {
                const position = location(dx, dz)
                if(regional)
                    position.y = this.drivingSurface(site, dx, dz, position.y)
                const [px, pz] = coordinates[i - 1] ?? startOffset
                const angle = Math.atan2(dx - px, dz - pz)
                const stunt = STUNT_COURSES[id]
                const landing = id === 'ridge-drop' && i === route.gates.length - 1
                const stop = Boolean(regional?.delivery && i === route.gates.length - 1)
                const radius = landing ? 8 : stunt ? stunt.width - 0.6 : regional ? 3.15 : id === 'circuit' ? 3.8 : 2.6
                const marker = new THREE.Mesh(this.gateGeometry, this.gateMaterial)
                marker.scale.set(radius, elevated ? 1.6 : 1.05, 1)
                marker.position.copy(position)
                marker.position.y += elevated ? 2.55 : 1.05
                marker.rotation.y = angle
                marker.visible = false
                group.add(marker)
                const sideX = Math.cos(angle) * (radius + 0.4)
                const sideZ = -Math.sin(angle) * (radius + 0.4)
                if(!regional)
                {
                    prop('lanterns', dx - sideX, dz - sideZ, 0, 0.56)
                    prop('lanterns', dx + sideX, dz + sideZ, 0, 0.56)
                }
                // The dirt gates sit over the downhill face, so chassis height proves a jump.
                const height = elevated ? position.y + (stunt ? 1.75 : 1.42) : -Infinity
                site.gates.push({ position, radius, marker, height, airborne: Boolean(stunt && elevated), landing, stop })
            }
            if(id === 'meadow-dirt')
            {
                site.gates[3].barrier = site.barriers[0]
                site.gates[4].barrier = site.barriers[1]
            }
        }
        if(site.gates.length || site.hazards.length)
            this.activities.attach(site)

        site.physical = site.solids.length ? this.game.physics.getPhysical({
            type: 'fixed', position: { x, y: 0, z }, colliders: site.solids
        }) : null
        this.safety.markCourse(site)
        this.loadedSites.add(site)
        this.population.attach(site)
        site.serviceMaterial = this.districtMaterials.wood
        this.traffic.attach(site)
        return site
    }

    drivingSurface(site, x, z, ground)
    {
        for(const solid of site.solids)
        {
            if(solid.shape !== 'cuboid' || solid.category !== 'floor')
                continue
            const local = new THREE.Vector3(x - solid.position.x, 0, z - solid.position.z)
            if(solid.quaternion)
                local.applyQuaternion(solid.quaternion.clone().invert())
            if(Math.abs(local.x) <= solid.parameters[0] && Math.abs(local.z) <= solid.parameters[2])
                ground = Math.max(ground, solid.position.y + solid.parameters[1])
        }
        return ground
    }

    buildStuntCourse(site, { width, profile, barriers, markers }, prop, point)
    {
        const { definition, group, terrain } = site
        const { heading, x, z } = definition
        const position = (along, across) => {
            const [px, pz] = stuntPoint(definition, along, across)
            return new THREE.Vector3(px, terrain.triangleHeightAt(px, pz), pz)
        }
        const frame = new THREE.Group()
        frame.position.copy(position(1, 0))
        frame.rotation.y = heading - Math.PI / 2
        group.add(frame)
        this.districtBox(frame, 'trim', [width * 2 + 1.4, 0.63, 0.28], [0, 4.65, 0])
        this.districtText(site, frame, definition.name.toUpperCase(), 0, 4.53, 0.15, width * 2, 0.34)
        for(const side of [-1, 1])
        {
            this.districtBox(frame, 'wood', [0.26, 4.82, 0.30], [side * (width + 0.65), 2.31, 0])
            const start = position(1.2, side * (width + 1.65))
            prop('poleLights', start.x - x, start.z - z, heading)
            const bench = position(-2.8, side * (width + 1.7))
            prop('benches', bench.x - x, bench.z - z, heading - Math.PI / 2)
            for(let along = 9; along < profile.at(-1)[0] - 4; along += 6)
            {
                const p = position(along, side * (width + 0.5))
                this.districtBox(group, 'rail', [0.13, 0.94, 0.13], [p.x, p.y + 0.43, p.z])
                this.districtBox(group, along % 12 === 3 ? 'canvas' : 'blue', [0.25, 0.20, 0.25], [p.x, p.y + 0.92, p.z])
            }
        }
        for(const [along, label] of markers)
        {
            const p = position(along, width + 1.6)
            this.districtSign(site, label, p.x - x, p.z - z, heading - Math.PI / 2, 1.12)
        }
        for(const along of barriers)
        {
            const panel = new THREE.Group()
            panel.position.copy(position(along, 0))
            panel.rotation.y = heading
            group.add(panel)
            const layers = [new THREE.Group(), new THREE.Group()]
            for(const [stage, layer] of layers.entries())
            {
                layer.visible = stage === 0
                panel.add(layer)
                for(const side of [-1, 1])
                {
                    for(let row = 0; row < 2; row++)
                    {
                        const plank = new THREE.Mesh(this.unitBox, this.districtMaterials[row ? 'wood' : 'canvas'])
                        plank.scale.set(0.19, 0.42, BARRIER_HALF_WIDTH - (stage ? 0.1 : 0))
                        plank.position.set(row * stage * 0.1, 0.34 + row * 0.46, side * BARRIER_HALF_WIDTH * 0.5)
                        plank.rotation.x = stage * side * (row ? 0.13 : -0.07)
                        plank.castShadow = plank.receiveShadow = true
                        layer.add(plank)
                    }
                }
                for(let stripe = -3; stripe <= 3; stripe++)
                {
                    const mark = new THREE.Mesh(this.unitBox, this.districtMaterials.trim)
                    mark.scale.set(0.015, 0.32, 0.12)
                    mark.position.set(-0.104, 0.35, stripe * 0.54)
                    mark.rotation.x = -0.46
                    layer.add(mark)
                }
            }
            site.barriers.push(this.game.world.breakableScenery.add('barrier', panel.position, panel.quaternion, 1, (visible, cracked) => {
                panel.visible = visible
                layers[0].visible = !cracked
                layers[1].visible = Boolean(cracked)
            }))
        }
        const guide = position(0, -width - 1)
        point(guide.x - x, guide.z - z, 'Course board', () => this.activities.notify(ACTIVITY_ROUTES[definition.id].hint))
    }

    addRamp(site, x, z, baseline, length = 6.7, width = 2.35, rise = 1.65, angle = 0)
    {
        site.ramps.push({ x, z, length, width, angle })
        const ground = (along, across) => site.terrain.triangleHeightAt(
            x + along * Math.cos(angle) + across * Math.sin(angle),
            z - along * Math.sin(angle) + across * Math.cos(angle)
        ) - baseline
        const toeLeft = ground(0, -width)
        const toeRight = ground(0, width)
        const heelLeft = ground(length, -width)
        const heelRight = ground(length, width)
        const crest = Math.max(heelLeft, heelRight) + rise
        const positions = new Float32Array([
            0, toeLeft, -width, 0, toeRight, width, length, crest, -width, length, crest, width,
            length, heelLeft, -width, length, heelRight, width
        ])
        const indices = new Uint32Array([0, 1, 2, 2, 1, 3, 0, 2, 4, 1, 5, 3, 2, 3, 4, 4, 3, 5])
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0,0, 0,1, 1,0, 1,1, 1,0, 1,1], 2))
        geometry.setIndex(new THREE.BufferAttribute(indices, 1))
        geometry.computeVertexNormals()
        const mesh = new THREE.Mesh(geometry, this.woodMaterial)
        mesh.position.set(x, baseline, z)
        mesh.rotation.y = angle
        mesh.receiveShadow = true
        site.group.add(mesh)
        site.geometries.push(geometry)
        site.solids.push({
            shape: 'trimesh', parameters: [positions, indices, this.game.RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES],
            position: { x: x - site.definition.x, y: baseline, z: z - site.definition.z },
            quaternion: new THREE.Quaternion().setFromAxisAngle(Y_AXIS, angle), category: 'floor'
        })
    }

    sign(site, text, x, z, terrain)
    {
        const geometry = new TextGeometry(text, { font: signFont, size: 0.62, depth: 0.07, curveSegments: 3 })
        geometry.computeBoundingBox()
        geometry.translate(-geometry.boundingBox.max.x / 2, 0, 0)
        const sign = new THREE.Mesh(geometry, this.gateMaterial)
        sign.position.set(x, terrain.triangleHeightAt(x, z) + 3.3, z)
        site.group.add(sign)
        site.geometries.push(geometry)
        const halfWidth = geometry.boundingBox.max.x / 2 + 0.5
        for(const side of [-1, 1])
            this.frontier.placeProp(site.group, 'poleLights', x + side * halfWidth, terrain.triangleHeightAt(x, z), z)
    }

    districtBox(parent, material, size, position)
    {
        const mesh = new THREE.Mesh(this.unitBox, this.districtMaterials[material])
        mesh.position.set(...position)
        mesh.scale.set(...size)
        mesh.userData.districtMaterial = material
        parent.add(mesh)
        return mesh
    }

    flushDistrictBoxes(group)
    {
        // Houses, signs and railings share a small number of instanced draw calls.
        group.updateWorldMatrix(true, true)
        const inverse = group.matrixWorld.clone().invert()
        const batches = new Map()
        group.traverse(child => {
            const material = child.userData.districtMaterial
            if(!material)
                return
            if(!batches.has(material))
                batches.set(material, [])
            batches.get(material).push(child)
        })
        for(const [material, boxes] of batches)
        {
            const mesh = new THREE.InstancedMesh(this.unitBox, this.districtMaterials[material], boxes.length)
            mesh.castShadow = mesh.receiveShadow = true
            const matrix = new THREE.Matrix4()
            for(const [index, box] of boxes.entries())
            {
                mesh.setMatrixAt(index, matrix.multiplyMatrices(inverse, box.matrixWorld))
                box.removeFromParent()
            }
            group.add(mesh)
        }
    }

    districtText(site, parent, label, x, y, z, maxWidth, size)
    {
        const geometry = new TextGeometry(label, { font: signFont, size, depth: 0.018, curveSegments: 3 })
        geometry.computeBoundingBox()
        const width = geometry.boundingBox.max.x - geometry.boundingBox.min.x
        geometry.translate(-(geometry.boundingBox.max.x + geometry.boundingBox.min.x) * 0.5, 0, 0)
        const text = new THREE.Mesh(geometry, this.gateMaterial)
        text.scale.x = Math.min(1, maxWidth / width)
        text.position.set(x, y, z)
        parent.add(text)
        site.geometries.push(geometry)
    }

    districtSign(site, label, dx, dz, angle, scale = 1)
    {
        const x = site.definition.x + dx
        const z = site.definition.z + dz
        const sign = new THREE.Group()
        sign.position.set(x, site.terrain.triangleHeightAt(x, z), z)
        sign.rotation.y = angle
        sign.scale.setScalar(scale)
        site.group.add(sign)
        this.districtBox(sign, 'trim', [3.5, 0.64, 0.11], [0, 1.28, 0])
        for(const side of [-1, 1])
            this.districtBox(sign, 'wood', [0.13, 1.48, 0.16], [side * 1.42, 0.73, -0.07])
        this.districtText(site, sign, label, 0, 1.17, 0.063, 3.2, 0.27)
        const back = new THREE.Group()
        back.rotation.y = Math.PI
        sign.add(back)
        this.districtText(site, back, label, 0, 1.17, 0.063, 3.2, 0.27)
    }

    buildDistrictBuilding(site, { name, x, z, angle, wall, roof, awning = false, width, depth, door = 'wood', rise = awning ? 1.14 : 0.57, loading = false, foundation = 0.20 })
    {
        const worldX = site.definition.x + x
        const worldZ = site.definition.z + z
        const y = site.terrain.triangleHeightAt(worldX, worldZ)
        const building = new THREE.Group()
        building.position.set(worldX, y, worldZ)
        building.rotation.y = angle
        site.group.add(building)

        const edge = depth / 2
        let foundationDepth = foundation
        for(const side of [-1, 1])
        {
            for(const end of [-1, 1])
            {
                const cornerX = side * (width + 0.3) / 2
                const cornerZ = end * (depth + 0.29) / 2
                const ground = site.terrain.triangleHeightAt(worldX + cornerX * Math.cos(angle) + cornerZ * Math.sin(angle),
                    worldZ - cornerX * Math.sin(angle) + cornerZ * Math.cos(angle))
                foundationDepth = Math.max(foundationDepth, y - ground + 0.2)
            }
        }
        this.districtBox(building, 'quay', [width + 0.3, foundationDepth, depth + 0.29], [0, 0.14 - foundationDepth / 2, 0])
        this.districtBox(building, wall, [width, 2.60, depth], [0, 1.39, 0])
        this.districtBox(building, 'trim', [width + 0.10, 0.22, depth + 0.12], [0, 2.44, 0])

        // A pitched or shallow workshop roof gives each frontage a distinct profile.
        const shape = new THREE.Shape()
        shape.moveTo(-width / 2 - 0.27, 0)
        shape.lineTo(width / 2 + 0.27, 0)
        shape.lineTo(0, rise)
        shape.closePath()
        const roofGeometry = new THREE.ExtrudeGeometry(shape, { depth: depth + 0.54, bevelEnabled: false })
        const roofMesh = new THREE.Mesh(roofGeometry, this.districtMaterials[roof])
        roofMesh.position.set(0, 2.65, -edge - 0.27)
        roofMesh.castShadow = roofMesh.receiveShadow = true
        building.add(roofMesh)
        site.geometries.push(roofGeometry)

        const doorWidth = loading ? 3.25 : 1.23
        const frontage = [
            { material: 'trim', size: [doorWidth, 1.99, 0.14], at: [0, 1.04, edge + 0.032] },
            { material: door, size: [doorWidth - 0.25, 1.83, 0.12], at: [0, 1.02, edge + 0.115] },
            { material: 'window', size: [0.10, 0.11, 0.07], at: [doorWidth / 2 - 0.3, 0.93, edge + 0.185] }
        ]
        if(loading)
        {
            frontage.push({ material: 'trim', size: [0.07, 1.83, 0.07], at: [0, 1.02, edge + 0.176] })
            for(const height of [0.53, 1.45])
                frontage.push({ material: 'trim', size: [doorWidth - 0.26, 0.09, 0.085], at: [0, height, edge + 0.179] })
        }
        const windowWidth = name ? 1.15 : 0.72
        for(const side of [-1, 1])
        {
            const dx = side * width * 0.297
            frontage.push(
                { material: 'trim', size: [windowWidth, 0.87, 0.12], at: [dx, 1.29, edge + 0.035] },
                { material: 'glass', size: [windowWidth - 0.18, 0.69, 0.08], at: [dx, 1.29, edge + 0.11] },
                { material: 'window', size: [0.038, 0.70, 0.05], at: [dx, 1.29, edge + 0.16] },
                { material: 'wood', size: [windowWidth + 0.11, 0.11, 0.30], at: [dx, 0.85, edge + 0.16] }
            )
        }
        for(const { material, size, at } of frontage)
            this.districtBox(building, material, size, at)
        if(name)
        {
            this.districtBox(building, 'trim', [width - 0.28, 0.49, 0.13], [0, 2.37, edge + 0.08])
            this.districtText(site, building, name, 0, 2.25, edge + 0.154, width - 0.52, 0.27)
        }
        else
        {
            this.districtBox(building, 'limestone', [1.39, 0.13, 0.37], [0, 0.04, edge + 0.16])
            this.districtBox(building, 'trim', [0.43, 1.02, 0.44], [-width * 0.27, 3.16, -0.32])
        }

        if(awning)
        {
            const stripes = 8
            const stripeWidth = (width - 0.13) / stripes
            for(let i = 0; i < stripes; i++)
            {
                const panel = this.districtBox(building, i % 2 === 0 ? roof : 'canvas', [stripeWidth, 0.10, 0.93],
                    [(i + 0.5 - stripes / 2) * stripeWidth, 1.99, edge + 0.48])
                panel.rotation.x = 0.21
            }
        }
        else if(name)
        {
            this.districtBox(building, 'trim', [1.75, 1.9, 0.15], [0, 1.04, -edge - 0.04])
            this.districtBox(building, 'wood', [1.54, 1.68, 0.18], [0, 1.01, -edge - 0.12])
        }

        const roofWidth = width / 2 + 0.27
        const roofDepth = depth / 2 + 0.27
        const roofVertices = new Float32Array([
            -roofWidth, 0, -roofDepth, roofWidth, 0, -roofDepth, 0, rise, -roofDepth,
            -roofWidth, 0, roofDepth, roofWidth, 0, roofDepth, 0, rise, roofDepth
        ])
        const rotation = building.quaternion.clone()
        site.solids.push(
            { shape: 'cuboid', parameters: [width / 2, (2.7 + foundationDepth - 0.14) / 2, depth / 2],
                position: { x, y: y + (2.7 - foundationDepth + 0.14) / 2, z }, quaternion: rotation, category: 'object' },
            { shape: 'hull', parameters: [roofVertices],
                position: { x, y: y + 2.65, z }, quaternion: rotation, category: 'object' }
        )
    }

    plantField(site, plot, location, hedge, flowers)
    {
        const horizontal = plot.angle === 0
        for(let row = 0; row < plot.rows; row++)
        {
            const across = (row - (plot.rows - 1) / 2) * plot.spacing
            const x = plot.x + (horizontal ? 0 : across)
            const z = plot.z + (horizontal ? across : 0)
            const bed = location(x, z)
            const soil = row % 3 === 1 ? 'wood' : 'soil'
            this.districtBox(site.group, soil, [horizontal ? plot.length : 1.22, 0.09, horizontal ? 1.22 : plot.length],
                [bed.x, bed.y + 0.007, bed.z])
            for(let station = -plot.length / 2 + 0.9; station < plot.length / 2 - 0.5; station += 1.82)
            {
                const dx = x + (horizontal ? station : 0)
                const dz = z + (horizontal ? 0 : station)
                hedge(dx, dz, plot.crop === 'greens' ? 0.34 : 0.46)
                if(plot.crop === 'blossom')
                    flowers(dx + 0.27, dz, 0, 0.78)
                else if(plot.crop === 'strawberries')
                {
                    const plant = location(dx + 0.23, dz)
                    this.districtBox(site.group, 'cherry', [0.19, 0.19, 0.22], [plant.x, plant.y + 0.33, plant.z])
                }
            }
        }
    }

    buildCrossing(site, dx, dz, span, width, kind, angle = 0)
    {
        const deck = new THREE.Group()
        // Raise the visual and collision surface together to clear overlapping shore triangles.
        const deckHeight = HEIGHT + 0.028
        deck.position.set(site.definition.x + dx, deckHeight, site.definition.z + dz)
        deck.rotation.y = angle
        site.group.add(deck)
        const solid = (parameters, x, y, z, category) => {
            const position = new THREE.Vector3(x, y, z).applyQuaternion(deck.quaternion)
            position.add(new THREE.Vector3(dx, deckHeight, dz))
            site.solids.push({ shape: 'cuboid', parameters, position, quaternion: deck.quaternion.clone(), category })
        }
        const timber = kind !== 'stone'
        const dock = kind.endsWith('dock')
        const deckMaterial = timber ? 'wood' : 'limestone'
        this.districtBox(deck, deckMaterial, [span, 0.24, width], [0, -0.12, 0])
        solid([span / 2, 0.12, width / 2], 0, -0.12, 0, 'floor')
        for(const side of [-1, 1])
        {
            const edge = side * (width / 2 - 0.14)
            const railLength = dock ? span - 2.1 : span
            const railX = dock ? -Math.sign(dx) * 1.05 : 0
            this.districtBox(deck, timber ? 'wood' : 'quay', [railLength, 0.20, 0.22], [railX, 0.59, edge])
            if(timber)
                this.districtBox(deck, 'trim', [railLength, 0.11, 0.12], [railX, 0.29, edge])
            for(let station = 0.24; station < railLength; station += (dock ? 2.75 : 3.55))
                this.districtBox(deck, 'trim', [0.23, 0.83, 0.24], [railX + station - railLength / 2, 0.40, edge])

            solid([railLength / 2, 0.395, 0.12], railX, 0.395, edge, 'object')
        }
        if(dock)
        {
            const end = -Math.sign(dx) * (span / 2 - 0.14)
            this.districtBox(deck, 'wood', [0.24, 0.42, width], [end, 0.21, 0])
            solid([0.12, 0.21, width / 2], end, 0.21, 0, 'object')
        }
        for(const station of [-span * 0.28, span * 0.28])
        {
            for(const side of [-1, 1])
                this.districtBox(deck, timber ? 'trim' : 'quay', [timber ? 0.26 : 0.65, 1.45, 0.65],
                    [station, -0.94, side * (width * 0.35)])
        }
        if(timber)
        {
            // Inlaid seams follow the top of the timber deck.
            for(let station = -span / 2 + 0.62; station < span / 2; station += 0.62)
                this.districtBox(deck, 'trim', [0.035, 0.016, width - 0.38], [station, -0.003, 0])
        }
        else
        {
            for(const station of [-7.5, -3.75, 0, 3.75, 7.5])
                this.districtBox(deck, 'quay', [0.028, 0.012, width - 0.48], [station, 0, 0])
        }
    }

    harborQuay(site, side, startZ)
    {
        const length = 2.65
        const dx = side * 9.65
        const dz = startZ + length / 2
        this.districtBox(site.group, 'quay', [0.6, 0.89, length],
            [site.definition.x + dx, -0.26, site.definition.z + dz])
        this.districtBox(site.group, 'limestone', [0.75, 0.11, length],
            [site.definition.x + dx, 0.23, site.definition.z + dz])
    }

    buildRetainingWall(site, [ax, az], [bx, bz], height)
    {
        const length = Math.hypot(bx - ax, bz - az)
        const sections = Math.ceil(length / 3)
        const width = length / sections
        const angle = -Math.atan2(bz - az, bx - ax)
        const rotation = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, angle)
        for(let i = 0; i < sections; i++)
        {
            const t = (i + 0.5) / sections
            const x = ax + (bx - ax) * t
            const z = az + (bz - az) * t
            const worldX = x + site.definition.x
            const worldZ = z + site.definition.z
            const ground = site.terrain.triangleHeightAt(worldX, worldZ)
            const dx = (bx - ax) / (2 * sections)
            const dz = (bz - az) / (2 * sections)
            const base = Math.min(ground, site.terrain.triangleHeightAt(worldX - dx, worldZ - dz),
                site.terrain.triangleHeightAt(worldX + dx, worldZ + dz)) - 0.38
            const top = ground + height
            const face = this.districtBox(site.group, 'quay', [width + 0.025, top - base, 0.83],
                [worldX, (base + top) / 2, worldZ])
            face.rotation.y = angle
            const cap = this.districtBox(site.group, 'limestone', [width + 0.035, 0.17, 0.92], [worldX, top + 0.085, worldZ])
            cap.rotation.y = angle
            site.solids.push({ shape: 'cuboid', parameters: [(width + 0.035) / 2, (top + 0.17 - base) / 2, 0.46],
                position: { x, y: (base + top + 0.17) / 2, z }, quaternion: rotation, category: 'object' })
        }
    }

    cargoCrate(site, dx, dz)
    {
        const x = site.definition.x + dx
        const z = site.definition.z + dz
        const y = site.terrain.triangleHeightAt(x, z)
        this.districtBox(site.group, 'wood', [1.45, 0.64, 1.18], [x, y + 0.32, z])
        this.districtBox(site.group, 'trim', [1.47, 0.075, 1.20], [x, y + 0.51, z])
        site.solids.push({ shape: 'cuboid', parameters: [0.74, 0.32, 0.60],
            position: { x: dx, y: y + 0.32, z: dz }, category: 'object' })
    }

    plant(site, position, theme, part, scale)
    {
        const put = (index, height = 0) => {
            const key = `${theme}:${index}`
            if(!site.batches.has(key)) site.batches.set(key, [])
            const transform = new THREE.Object3D()
            transform.position.copy(position)
            transform.position.y += height
            transform.scale.setScalar(scale)
            transform.rotation.y = position.x * 1.7 + position.z * 0.7
            transform.updateMatrix()
            site.batches.get(key).push(transform.matrix.clone())
        }
        put(part, part === 0 ? scale * 0.6 : 0)
        if(part === 1) put(2)
    }

    flushPlants(site)
    {
        const meshes = new Map()
        for(const [key, matrices] of site.batches) {
            const [theme, part] = key.split(':').map(Number)
            const [geometry, material] = this.frontier.vegetation[theme][part]
            const mesh = new THREE.InstancedMesh(geometry, material, matrices.length)
            matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
            mesh.receiveShadow = true
            mesh.castShadow = part === 1
            site.group.add(mesh)
            meshes.set(key, mesh)
        }
        for(let theme = 0; theme < 3; theme++)
        {
            const trunks = site.batches.get(`${theme}:1`)
            if(trunks)
                this.frontier.registerTrees(site.group, theme, meshes.get(`${theme}:1`), meshes.get(`${theme}:2`), trunks)
        }
        site.batches.clear()
    }

    travel(definition, terrain)
    {
        this.activities.stop('')
        const [dx, dz] = definition.start
        const x = definition.x + dx
        const z = definition.z + dz
        this.game.player.respawn({
            position: new THREE.Vector3(x, terrain.triangleHeightAt(x, z) + 1.4, z), rotation: definition.heading
        })
    }

    update(position)
    {
        const site = DESTINATIONS.find(definition => Math.hypot(position.x - definition.x, position.z - definition.z) < definition.radius)
        if(site && site !== this.lastSite && !this.activities.active && !this.activities.resultSite && this.game.inputs.filters.has('wandering'))
            this.activities.notify(site.name)
        if(this.game.inputs.filters.has('wandering'))
            this.lastSite = site
        const velocity = this.game.physicalVehicle.chassis?.physical.body.linvel() ?? { x: 0, z: 0 }
        this.activities.update(position)
        this.population.update(position, this.game.ticker.deltaScaled, velocity, this.activities.active?.site)
        const activeSite = this.activities.active?.site
        this.traffic.update(position, velocity, Math.min(this.game.ticker.deltaScaled, 0.05), activeSite?.route ? activeSite : null)
    }

    onRespawn()
    {
        if(this.activities.active)
            this.activities.stop('Run ended. Return to the start to retry.')
        for(const site of this.loadedSites)
        {
            for(const item of site.barriers)
                this.game.world.breakableScenery.resetItem(item)
        }
        this.population.releaseReactions()
    }

    unload(site)
    {
        this.loadedSites.delete(site)
        this.activities.unload(site)
        this.population.detach(site)
        this.traffic.detach(site)
        for(const item of site.barriers)
            this.game.world.breakableScenery.remove(item)
        for(const point of site.points)
            this.game.interactivePoints.remove(point)
        if(site.physical)
            this.game.physics.removePhysical(site.physical)
        for(const geometry of site.geometries)
            geometry.dispose()
    }
}
