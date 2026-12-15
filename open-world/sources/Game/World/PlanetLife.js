import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ActorImpacts } from './ActorImpacts.js'
import { seededRandom } from './PlanetNetwork.js'

export function trailDistance(x, z)
{
    return Math.min(Math.abs(x - 3 * Math.sin(z * .058)), Math.abs(z + 4 * Math.sin(x * .05)),
        Math.abs(Math.hypot(x, z) - 74), Math.abs(Math.hypot(x, z) - 151))
}

export function alienGeometry()
{
    const pieces = []
    function bulb(x, y, z, width, height, depth, tint) {
        const part = new THREE.SphereGeometry(1, 10, 7).scale(width, height, depth).translate(x, y, z)
        const colors = new Float32Array(part.attributes.position.count * 3)
        const color = new THREE.Color(tint)
        for(let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
        part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        pieces.push(part)
    }
    bulb(0, .79, 0, .34, .55, .28, '#3a3960')
    bulb(0, 1.15, 0, .41, .105, .35, '#ffd181')
    bulb(0, 1.59, 0, .54, .52, .45, '#70dbba')
    for(const side of [-1, 1]) {
        bulb(side * .19, 1.59, .39, .142, .185, .091, '#151632')
        bulb(side * .19, 1.66, .48, .034, .04, .02, '#ffffff')
        bulb(side * .43, .81, 0, .095, .32, .12, '#64bdad')
        bulb(side * .17, .18, .04, .14, .21, .19, '#40384e')
        bulb(side * .32, 2, 0, .036, .27, .036, '#62bca9')
        bulb(side * .32, 2.26, 0, .083, .085, .083, '#ffbe66')
    }
    const geometry = mergeGeometries(pieces)
    for(const part of pieces) part.dispose()
    return geometry
}

export class PlanetLife
{
    constructor(surface, node, frontier, low, deaths)
    {
        const { scene, heightAt, solids, landmarks } = surface
        this.surface = surface
        this.trees = []
        const random = seededRandom(node.seed)
        const inhabitants = seededRandom(node.seed ^ 4171)
        const foliage = new THREE.Color(surface.ridgeColor).lerp(new THREE.Color('#62ac8b'), .45)
        const transform = new THREE.Object3D()
        const batch = (geometry, color, matrices) => {
            const material = new THREE.MeshLambertMaterial({ color, flatShading: true })
            const mesh = new THREE.InstancedMesh(geometry, material, matrices.length)
            matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
            scene.add(mesh)
            return mesh
        }
        const put = (list, x, y, z, w, h, d, angle = 0) => {
            transform.position.set(x, y, z)
            transform.rotation.set(0, angle, 0)
            transform.scale.set(w, h, d)
            transform.updateMatrix()
            list.push(transform.matrix.clone())
        }
        const clear = (x, z, margin) => solids.every(s => Math.hypot(s.x - x, s.z - z) > s.radius + margin)
            && landmarks.every(site => Math.hypot(site.x - x, site.z - z) > margin + 6)
        const gardens = [], trunks = [], crowns = [], lamps = [], lights = [], grass = []
        const villages = [[0, 0], [0, -74], [74, 0], [-74, 0], [0, 151], [-151, 0], [151, 0], [0, -151]]
        // Use the island's house builder with scene-owned resources and a local palette.
        if(frontier) {
            const builder = Object.create(frontier.sites)
            builder.unitBox = new THREE.BoxGeometry()
            builder.districtMaterials = {}
            for(const [key, color] of Object.entries({
                quay: '#867574', trim: '#44364a', wood: '#a16b46', glass: '#527283', canvas: '#f5daa2',
                window: '#ffcb75', jade: '#479b8c', clay: '#c68b6f', blue: '#405679', rust: '#ae5045',
                limestone: '#e5c4a0', local: surface.ridgeColor
            })) builder.districtMaterials[key] = new THREE.MeshLambertMaterial({ color })
            builder.gateMaterial = new THREE.MeshBasicMaterial({ color: '#ffe6ad' })
            const site = { group: new THREE.Group(), definition: { x: 0, z: 0 }, geometries: [], solids: [],
                terrain: { triangleHeightAt: heightAt } }
            scene.add(site.group)
            for(const [cx, cz] of villages) {
                for(const side of [-1, 1]) {
                    for(const row of [-1, 1]) {
                        const x = cx + side * (11 + random() * 2), z = cz + row * (8 + random() * 2)
                        if(!clear(x, z, 5) || trailDistance(x, z) < 5) continue
                        builder.buildDistrictBuilding(site, { x, z, angle: -side * Math.PI / 2,
                            name: row < 0 ? (side > 0 ? 'ORBIT' : 'DEPOT') : null, awning: row < 0,
                            width: 5.5, depth: 4.5, wall: side > 0 ? 'limestone' : 'clay',
                            roof: row < 0 ? 'jade' : 'rust', door: 'blue', rise: 1.3 })
                        solids.push({ x, z, top: heightAt(x, z) + 4, radius: 3.1 })
                    }
                }
            }
            builder.flushDistrictBoxes(site.group)
        }
        for(const [cx, cz] of villages) {
            for(const side of [-1, 1]) {
                for(const row of [-1, 1]) {
                    const x = cx + side * 6.6, z = cz + row * 10
                    const y = heightAt(x, z)
                    put(lamps, x, y + 1.45, z, .14, 3, .14)
                    put(lights, x, y + 3.05, z, .28, .4, .28)
                }
            }
        }
        for(let i = 0; i < (low ? 420 : 720); i++) {
            const angle = random() * Math.PI * 2, radius = 14 + random() * 247
            const x = Math.sin(angle) * radius, z = Math.cos(angle) * radius
            if(trailDistance(x, z) < 5 || !clear(x, z, 2)) continue
            const y = heightAt(x, z), scale = .65 + random() * .66
            if(i % 3) {
                put(gardens, x, y + .36, z, scale, scale * .85, scale, angle)
                continue
            }
            put(trunks, x, y + 1.45 * scale, z, .26 * scale, 3.6 * scale, .26 * scale)
            for(let k = 0; k < 3; k++) {
                put(crowns, x + Math.sin(k * 2.1) * scale, y + (3 + k * .57) * scale,
                    z + Math.cos(k * 2.1) * scale, 1.63 * scale, 1.32 * scale, 1.6 * scale, angle)
            }
            const tree = { x, z, radius: .26 * scale, top: y + 3 * scale, yielding: true, index: trunks.length - 1 }
            this.trees.push(tree)
            solids.push(tree)
        }
        for(let i = 0; i < (low ? 2400 : 5500); i++) {
            const a = random() * Math.PI * 2, r = 11 + random() ** 1.6 * 210
            const x = r * Math.cos(a), z = r * Math.sin(a)
            if(trailDistance(x, z) < 3.4) continue
            const y = heightAt(x, z)
            for(let j = 0; j < 3; j++)
                put(grass, x + j * .13, y + .11, z + Math.sin(j) * .2, .085, .19 + random() * .47, .09, a)
        }
        this.trunkMesh = batch(new THREE.CylinderGeometry(.7, 1, 1, 7), '#6b4644', trunks)
        this.crownMesh = batch(new THREE.IcosahedronGeometry(1, 1), foliage, crowns)
        const shrubs = batch(new THREE.IcosahedronGeometry(1, 0), foliage.clone().multiplyScalar(.73), gardens)
        batch(new THREE.ConeGeometry(1, 1, 3), foliage, grass)
        batch(new THREE.BoxGeometry(), '#514257', lamps)
        this.lanterns = batch(new THREE.OctahedronGeometry(), '#ffd691', lights)
        this.lanterns.material.emissive.set('#ffb755')
        const bush = frontier?.game.world.bushes?.foliage.geometry
        if(bush) {
            for(const mesh of [this.crownMesh, shrubs]) {
                mesh.geometry.dispose()
                mesh.geometry = bush.clone().rotateY(.7)
                mesh.material.alphaMap = frontier.game.resources.foliageTexture
                mesh.material.side = THREE.DoubleSide
                mesh.material.alphaTest = .36
                mesh.material.flatShading = false
            }
        }
        this.contacts = new ActorImpacts(scene, '#73f4bd', deaths)
        this.aliens = []
        const geometry = alienGeometry()
        const material = new THREE.MeshLambertMaterial({ vertexColors: true })
        for(const [cx, cz] of [...villages, ...landmarks.slice(1).map(p => [p.x, p.z])]) {
            for(let i = 0; i < 5; i++) {
                const x = cx + (i % 2 ? -1 : 1) * (4.3 + inhabitants() * 2)
                const z = cz + (i - 2) * 3.2
                const model = new THREE.Mesh(geometry, material)
                model.position.set(x, heightAt(x, z), z)
                scene.add(model)
                const actor = { model, x, z, phase: inhabitants() * 6.28 }
                this.contacts.track(actor, node.id + ':' + this.aliens.length)
                this.aliens.push(actor)
            }
        }
        surface.sun.castShadow = true
        surface.sun.shadow.mapSize.setScalar(low ? 512 : 1024)
        Object.assign(surface.sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, far: 180 })
        surface.sun.shadow.camera.updateProjectionMatrix()
        surface.sun.shadow.normalBias = .045
        surface.sun.shadow.bias = -.0004
        scene.add(surface.sun.target)
        scene.traverse(object => {
            if(!object.isMesh || object.material.transparent) return
            object.receiveShadow = true
            object.castShadow = object.geometry.type !== 'PlaneGeometry' && object.geometry.type !== 'ConeGeometry'
        })
        this.trunks = trunks
        this.crowns = crowns
        this.age = 0
        this.onHit = () => {
            surface.state.speed *= .975
            surface.hitTime = 3
        }
    }

    fellTree(tree)
    {
        tree.fallen = true
        const state = this.surface.state
        const base = new THREE.Vector3(tree.x, this.surface.heightAt(tree.x, tree.z), tree.z)
        const rotation = new THREE.Matrix4().makeRotationAxis(
            new THREE.Vector3(-Math.cos(state.heading), 0, Math.sin(state.heading)), 1.48)
        const fall = new THREE.Matrix4().makeTranslation(base).multiply(rotation)
            .multiply(new THREE.Matrix4().makeTranslation(base.negate()))
        this.trunkMesh.setMatrixAt(tree.index, this.trunks[tree.index].clone().premultiply(fall))
        for(let i = tree.index * 3; i < tree.index * 3 + 3; i++)
            this.crownMesh.setMatrixAt(i, this.crowns[i].clone().premultiply(fall))
        this.trunkMesh.instanceMatrix.needsUpdate = this.crownMesh.instanceMatrix.needsUpdate = true
    }

    reset()
    {
        this.contacts.reset()
        for(const tree of this.trees) {
            if(!tree.fallen) continue
            tree.fallen = false
            this.trunkMesh.setMatrixAt(tree.index, this.trunks[tree.index])
            for(let i = tree.index * 3; i < tree.index * 3 + 3; i++)
                this.crownMesh.setMatrixAt(i, this.crowns[i])
            this.trunkMesh.instanceMatrix.needsUpdate = this.crownMesh.instanceMatrix.needsUpdate = true
        }
        for(const actor of this.aliens) {
            if(actor.dead || actor.hit) continue
            actor.model.rotation.set(0, 0, 0)
        }
    }

    update(dt, driving)
    {
        const { state, heightAt, gravity, sun } = this.surface
        sun.target.position.set(state.x, state.y, state.z)
        sun.position.set(state.x - 42 + Math.sin(this.age * .09) * 9, state.y + 52, state.z + 24)
        this.age += dt
        this.lanterns.material.emissiveIntensity = 1.4 + .45 * Math.sin(this.age * 2)
        const floor = (x, z) => heightAt(x, z) + (Math.hypot(x, z) < 11 ? .12 : 0)
        this.contacts.begin(state, dt, gravity, driving)
        for(const actor of this.aliens) {
            const { x, z, model, phase } = actor
            const location = actor.dead || actor.hit ? model.position : actor
            model.visible = Math.hypot(state.x - location.x, state.z - location.z) < 88
            if(!model.visible && !actor.hit) continue
            if(this.contacts.update(actor, dt, floor, this.onHit, gravity)) continue
            const t = this.age * .54 + phase
            const px = x + 1.7 * Math.sin(t), pz = z + 1.7 * Math.cos(t)
            model.position.set(px, floor(px, pz) + .13 + .09 * Math.sin(4 * t), pz)
            model.rotation.y = Math.hypot(state.x - px, state.z - pz) < 7
                ? Math.atan2(state.x - px, state.z - pz) : t + Math.PI / 2
        }
    }
}
