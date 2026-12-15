import * as THREE from 'three/webgpu'
import { OrbitalHazards, crossedHazard } from './OrbitalHazards.js'
import { SOLAR } from './SolarSystem.js'
import { ARCHETYPES } from './PlanetNetwork.js'
import { createHovercraft } from './Hovercraft.js'

import { TRANSFER_LENGTH, laneOffset } from './OrbitalRoutes.js'
import { TravelEffects } from './TravelEffects.js'
const CRUISE = 86
const MAX_SPEED = 500 / 3.6

export function advanceFlight(flight, input, dt)
{
    const target = input.brake ? 0 : input.boost ? MAX_SPEED : input.drive ? 111 : CRUISE
    flight.speed += THREE.MathUtils.clamp(target - flight.speed, -84 * dt, 46 * dt)
    flight.lateralSpeed = THREE.MathUtils.damp(flight.lateralSpeed, input.steer * 24, 5, dt)
    flight.x = THREE.MathUtils.clamp(flight.x + flight.lateralSpeed * dt, -34, 34)
    flight.distance = Math.min(TRANSFER_LENGTH, flight.distance + flight.speed * dt)
}

function planetMesh(shade, light, detail, type)
{
    const geo = new THREE.IcosahedronGeometry(1, detail)
    const points = geo.getAttribute('position')
    const colors = new Float32Array(points.count * 3)
    const tint = new THREE.Color()
    const dark = new THREE.Color(shade), bright = new THREE.Color(light)
    for(let i = 0; i < points.count; i++)
    {
        const y = points.getY(i), x = points.getX(i)
        const z = points.getZ(i)
        const cloud = Math.sin(x * 7 + z * 4) + Math.cos(y * 11 - x * 4) + .4 * Math.sin(z * 22 + x * 14)
        let stripe = Math.sin(22 * y + 3 * Math.sin(x * 3 + y * 8))
        if(type === 'earth') stripe = 2.8 * (cloud - .25)
        if(type === 'mercury' || type === 'mars') stripe = .52 * cloud + .2 * Math.cos(37 * (x - y))
        if(type === 'jupiter' || type === 'saturn') stripe = Math.sin(32 * y + cloud * .5) * .68 + .26 * Math.cos(63 * y)
        if(type === 'sun') stripe = cloud * .53 + .46 * Math.sin(78 * (x + y * z))
        if(type === 'uranus' || type === 'neptune') stripe = .48 + y * .44 + stripe * .16
        tint.copy(dark).lerp(bright, 0.12 + 0.85 * THREE.MathUtils.smoothstep(stripe, -1, 1))
        if(type === 'jupiter' && z > 0) {
            const spot = ((x - .3) / .24) ** 2 + ((y + .24) / .115) ** 2
            if(spot < 1) tint.set(spot < .66 ? '#ba4f35' : '#f5bc80')
        }
        if(type === 'earth' && Math.abs(y) > .86) tint.set('#d6eff5')
        tint.toArray(colors, i * 3)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
}

function planet(shade, light, type)
{
    const globe = new THREE.LOD()
    globe.addLevel(planetMesh(shade, light, type ? 22 : 5, type), 0)
    globe.addLevel(planetMesh(shade, light, type ? 5 : 2, type), 1)
    // Orbital globes change apparent size by scaling in place.
    globe.autoUpdate = false
    return globe
}

export class OrbitalFlight
{
    constructor()
    {
        this.scene = new THREE.Scene()
        this.scene.background = new THREE.Color('#101128')
        this.camera = new THREE.PerspectiveCamera(51, 1, 0.1, 3000)
        this.craft = createHovercraft()
        this.craft.rotation.set(0, 0, 0)
        this.scene.add(this.craft)
        this.effects = new TravelEffects(this.scene, '#acebff', true)
        this.scene.add(new THREE.HemisphereLight('#e5deff', '#555585', 1.8))
        const sun = new THREE.DirectionalLight('#ffdfbd', 2.8)
        sun.position.set(-80, 60, 35)
        this.scene.add(sun)
        const points = []
        for(let i = 0; i < 1800; i++)
        {
            const y = 1 - 2 * (i + 0.5) / 1800
            const r = Math.sqrt(1 - y * y), angle = i * 2.39996323
            points.push(1800 * r * Math.cos(angle), 1800 * y, 1800 * r * Math.sin(angle))
        }
        const stars = new THREE.BufferGeometry()
        stars.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
        this.scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ size: 2.9, color: '#ebe4ff' })))
        this.destination = planet('#654b85', '#dd966b')
        this.scene.add(this.destination)
        this.rings = new THREE.Mesh(new THREE.RingGeometry(1.34, 1.83, 96),
            new THREE.MeshBasicMaterial({ color: '#c4a6b0', transparent: true, opacity: .43, side: THREE.DoubleSide }))
        this.rings.rotation.set(1.23, .21, -.29)
        this.destination.add(this.rings)
        this.home = planet('#284e6e', '#92a77a')
        this.home.position.set(-168, -92, -290)
        this.scene.add(this.home)
        this.planets = { home: this.home, cinder: this.destination }
        const geo = new THREE.OctahedronGeometry(1)
        const material = new THREE.MeshBasicMaterial({ color: '#a3dedb' })
        this.buoys = Array.from({ length: 16 }, () => {
            const mesh = new THREE.Mesh(geo, material)
            mesh.scale.set(.7, 2.5, .7)
            this.scene.add(mesh)
            return mesh
        })
        this.belt = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
            new THREE.MeshStandardMaterial({ roughness: 1 }), 96)
        this.belt.frustumCulled = false
        this.scene.add(this.belt)
        this.rock = new THREE.Object3D()
        this.hazards = new OrbitalHazards(this.scene)
        this.target = new THREE.Vector3()
    }

    start(distance = 0)
    {
        this.state = { distance, speed: CRUISE, x: 0, lateralSpeed: 0, shields: 3 }
        this.hazards.reset(this.route, this.homeward, distance)
        for(const type of [this.from, this.to]) {
            if(!type || this.planets[type]) continue
            const { ground, ridges } = SOLAR[type] ?? ARCHETYPES[type]
            const globe = planet(ground, ridges, SOLAR[type] ? type : null)
            if(type === 'saturn' || type === 'uranus') {
                for(const [inner, outer, opacity] of [[1.21, 1.53, .74], [1.58, 1.78, .46], [1.8, 1.86, .32]]) {
                    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 80),
                        new THREE.MeshBasicMaterial({ color: ridges, transparent: true, opacity, side: THREE.DoubleSide }))
                    ring.rotation.set(1.16, 0, 0, 'XYZ')
                    ring.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), type === 'saturn' ? .35 : 1.38)
                    globe.add(ring)
                }
            }
            if(type === 'sun') {
                for(const level of globe.levels)
                    level.object.material.emissive.set('#ff9c31')
                for(let i = 1; i <= 3; i++)
                    globe.add(new THREE.Mesh(new THREE.SphereGeometry(1 + i * .06, 32, 16),
                        new THREE.MeshBasicMaterial({ color: '#ffac28', side: THREE.BackSide, transparent: true,
                            opacity: .31 / i, blending: THREE.AdditiveBlending, depthWrite: false })))
            }
            this.planets[type] = globe
            this.scene.add(globe)
        }
        this.scene.background.set(this.route.sky)
        this.buoys[0].material.color.set(this.route.light)
        this.belt.material.color.set(this.route.dust)
        this.camera.position.set(0, 4.5, 13)
        this.craft.rotation.set(0, 0, 0)
    }

    tick(input, dt)
    {
        const previous = { distance: this.state.distance, x: this.state.x }
        advanceFlight(this.state, input, dt)
        const hit = crossedHazard(this.hazards.field, previous, this.state)
        if(hit)
        {
            this.state.shields--
            this.state.speed *= .48
            this.state.lateralSpeed = this.state.x < hit.x ? -17 : 17
            this.hazards.hit(this.state.x)
        }
        return hit
    }

    render(renderer, aspect, input, dt)
    {
        const { distance, x, lateralSpeed } = this.state
        const fraction = distance / TRANSFER_LENGTH
        this.craft.position.set(x, 0, 0)
        this.craft.rotation.z = -lateralSpeed / 100
        this.craft.rotation.y = -lateralSpeed / 130
        this.craft.userData.brakeMaterial.color.set(input.brake ? '#ff3745' : '#9b1525')
        this.effects.update(this.craft, this.state.speed, dt)
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, x * .87, 5, dt)
        this.camera.lookAt(this.target.set(x * .95, .7, -11))
        this.camera.aspect = aspect
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, input.boost ? 63 : 51, 3, dt)
        this.camera.updateProjectionMatrix()
        const destination = this.planets[this.to]
        const departure = this.planets[this.from]
        for(const world of Object.values(this.planets))
            world.visible = world === destination || world === departure
        this.rings.rotation.z += dt * .09
        this.rings.material.opacity = .4 + .11 * Math.sin(this.effects.age)
        destination.position.set(92 * (1 - fraction), 32, -540)
        destination.scale.setScalar(26 + 156 * fraction ** 2 + 304 * fraction ** 24)
        departure.scale.setScalar(95)
        departure.position.set(-168, -92 - 200 * fraction, -290)
        for(const globe of [departure, destination]) {
            const distant = globe.scale.x / this.camera.position.distanceTo(globe.position) < .15
            globe.levels[0].object.visible = !distant
            globe.levels[1].object.visible = distant
        }
        this.buoys.forEach((mesh, i) => {
            const ahead = ((Math.floor(i / 2) * 55 - distance) % 440 + 440) % 440 - 10
            mesh.position.set((i % 2 ? 39 : -39) + laneOffset(this.route, distance, ahead, this.homeward), -3, -ahead)
        })
        for(let i = 0; i < this.belt.count; i++) {
            const side = i % 2 ? 1 : -1
            const x = side * (64 + i * 31 % 310)
            const depth = ((i * 97 - distance) % 1100 + 1100) % 1100
            this.rock.position.set(x + laneOffset(this.route, distance, depth, this.homeward),
                x * this.route.belt + 18 * Math.sin(i * 3.6), -depth)
            this.rock.rotation.set(i, i + depth * .0007, 0)
            const size = 1.4 + i * 3 % 8
            this.rock.scale.set(size, size * .72, size * 1.2)
            this.rock.updateMatrix()
            this.belt.setMatrixAt(i, this.rock.matrix)
        }
        this.belt.instanceMatrix.needsUpdate = true
        this.hazards.draw(distance, dt, this.craft)
        renderer.render(this.scene, this.camera)
    }
}
