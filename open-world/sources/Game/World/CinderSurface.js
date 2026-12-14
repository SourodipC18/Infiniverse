import * as THREE from 'three/webgpu'
import { createHovercraft } from './Hovercraft.js'

import { trailDistance } from './PlanetLife.js'
import { TravelEffects } from './TravelEffects.js'

export const CINDER_GRAVITY = 3.7
export const BASIN_RADIUS = 275
export const LANDMARKS = [
    { name: 'Return pad', x: 0, z: 0, color: '#b3ebe4' },
    { name: 'Survey domes', x: -47, z: -64, color: '#f0d7a9' },
    { name: 'Relay spire', x: 62, z: -122, color: '#ead0ff' },
    { name: 'Impact basin', x: 57, z: 72, color: '#ffb58d' }
]

export function cinderHeight(x, z)
{
    const radius = Math.hypot(x, z)
    const flat = THREE.MathUtils.smoothstep(radius, 12, 38)
    const crater = Math.hypot(x - 57, z - 72)
    const lip = 6 * Math.exp(-((crater - 24) ** 2) / 63) - 5 * Math.exp(-(crater ** 2) / 370)
    return flat * (2.8 * Math.sin(x * .046 + z * .024) + 2.3 * Math.sin(z * .082)
        + 1.4 * Math.cos(x * .094 - z * .04) + lip) + 26 * THREE.MathUtils.smoothstep(radius, 222, 295)
}

export function newSurfaceState()
{
    return { x: 0, z: 0, y: .68, vy: 0, heading: 0, speed: 0, grounded: true }
}

export function driveCinder(s, input, dt, heightAt = cinderHeight, gravity = CINDER_GRAVITY, traction = 1)
{
    if(dt <= 0) return
    const target = input.brake ? (input.reverse ? -12 : 0) : input.boost ? 500 / 3.6 : input.drive ? 38 : 0
    const acceleration = input.brake ? 42 : input.boost ? 44 : input.drive ? 17 : 8
    s.speed += THREE.MathUtils.clamp(target - s.speed, -acceleration * traction * dt, acceleration * traction * dt)
    s.heading -= input.steer * Math.sign(s.speed) * Math.min(1, Math.abs(s.speed) / 4) * dt * 1.4 * traction
    const dx = -Math.sin(s.heading) * s.speed * dt, dz = -Math.cos(s.heading) * s.speed * dt
    s.x += dx
    s.z += dz
    const r = Math.hypot(s.x, s.z)
    if(r > BASIN_RADIUS)
    {
        s.x *= BASIN_RADIUS / r
        s.z *= BASIN_RADIUS / r
        s.heading = Math.atan2(s.x, s.z)
        s.speed = 4
    }
    const floor = heightAt(s.x, s.z) + .68
    if(s.grounded) {
        const rise = (floor - s.y) / dt
        if(rise < s.vy - gravity * dt - .12) s.grounded = false
        else s.vy = rise
    }
    s.vy -= gravity * dt
    s.y += s.vy * dt
    if(s.grounded || s.y <= floor) {
        s.y = floor
        if(!s.grounded) s.vy = 0
        s.grounded = true
    }
}

// Yield between terrain batches so the transfer can keep accepting input.
export function* prepareGround(profile, lowDetail = false)
{
    const heightAt = profile.heightAt ?? cinderHeight
    const segments = lowDetail ? 128 : 208
    const geo = new THREE.PlaneGeometry(680, 680, segments, segments).rotateX(-Math.PI / 2)
    const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3)
    const rust = new THREE.Color(profile.ground ?? '#aa6459'), ochre = new THREE.Color(profile.ridges ?? '#e0b48d')
    const tint = new THREE.Color()
    const path = new THREE.Color('#dfb784').lerp(ochre, .26)
    for(let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z)
        pos.setY(i, h)
        const strata = Math.sin(h * .83 + z * .014 + .9 * Math.sin(x * .1))
        tint.copy(rust).lerp(ochre, .18 + .6 * THREE.MathUtils.smoothstep(strata, -.9, .8))
        const distance = trailDistance(x, z)
        tint.lerp(path, .85 * (1 - THREE.MathUtils.smoothstep(distance, 2.1, 4.7)))
        tint.toArray(colors, i * 3)
        if((i + 1) % 1024 === 0) yield
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    yield
    geo.computeVertexNormals()
    return geo
}

export class CinderSurface
{
    constructor(profile = {}, preparedGround)
    {
        this.name = profile.name ?? 'Cinder Basin'
        this.landmarks = profile.landmarks ?? LANDMARKS
        this.heightAt = profile.heightAt ?? cinderHeight
        this.gravity = profile.gravity ?? CINDER_GRAVITY
        this.traction = profile.traction ?? 1
        this.hint = profile.hint ?? 'Follow the lamps to the survey domes'
        this.scene = new THREE.Scene()
        this.scene.background = new THREE.Color(profile.sky ?? '#a87c9b')
        this.scene.fog = new THREE.FogExp2(profile.fog ?? '#bd8d9d', .0036)
        this.camera = new THREE.PerspectiveCamera(54, 1, .1, 1500)
        this.scene.add(new THREE.HemisphereLight(profile.light ?? '#fff0da', profile.shade ?? '#9c789e', 2))
        const sun = new THREE.DirectionalLight(profile.light ?? '#ffdaac', 2.3)
        sun.position.set(-80, 55, 16)
        this.scene.add(sun)
        this.sun = sun
        this.ridgeColor = profile.ridges ?? '#e0b48d'
        this.effects = new TravelEffects(this.scene, '#67eeff')
        this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 28),
            new THREE.MeshBasicMaterial({ color: '#23182a', transparent: true, depthWrite: false, opacity: .38 }))
        this.shadow.rotation.x = -Math.PI / 2
        this.scene.add(this.shadow)
        this.clock = 0
        this.craft = createHovercraft()
        this.scene.add(this.craft)
        this.eye = new THREE.Vector3()
        this.focus = new THREE.Vector3()
        this.buildGround(profile, preparedGround)
        this.buildOutpost(profile)
        this.reset()
    }

    buildGround(profile, preparedGround)
    {
        let geo = preparedGround
        if(!geo) {
            const work = prepareGround(profile, profile.lowDetail)
            let result = work.next()
            while(!result.done) result = work.next()
            geo = result.value
        }
        this.scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })))
        // A common mesh for the mesas keeps the skyline cheap on mobile GPUs.
        const mesas = new THREE.InstancedMesh(new THREE.CylinderGeometry(.56, 1, 1, 7),
            new THREE.MeshStandardMaterial({ color: profile.cliffs ?? '#925c68', flatShading: true }), 65)
        const o = new THREE.Object3D()
        for(let i = 0; i < mesas.count; i++) {
            const a = i * 2.39996, r = 295 + 34 * Math.sin(i * 3.2)
            const x = Math.cos(a) * r, z = Math.sin(a) * r
            const height = 17 + 32 * (.5 + .5 * Math.cos(i * 1.3))
            o.position.set(x, this.heightAt(x, z) + height * .37, z)
            o.rotation.y = a
            o.scale.set(18 + i % 23, height, 17 + i % 13)
            o.updateMatrix()
            mesas.setMatrixAt(i, o.matrix)
        }
        this.scene.add(mesas)
    }

    buildOutpost()
    {
        this.solids = []
        const basalt = new THREE.MeshStandardMaterial({ color: '#504858', flatShading: true })
        const shell = new THREE.MeshStandardMaterial({ color: '#c6b8aa', metalness: .28, roughness: .62 })
        const beacon = new THREE.MeshBasicMaterial({ color: '#a5f2e7' })
        const place = (geo, material, x, height, z, radius = 0) => {
            const mesh = new THREE.Mesh(geo, material)
            mesh.position.set(x, this.heightAt(x, z) + height, z)
            this.scene.add(mesh)
            if(radius) this.solids.push({ x, z, radius, top: mesh.position.y + radius, mesh })
            return mesh
        }
        place(new THREE.CylinderGeometry(11, 12, .48, 48), basalt, 0, -.12, 0)
        const pad = place(new THREE.TorusGeometry(9.8, .18, 8, 64), beacon, 0, .18, 0)
        pad.rotation.x = Math.PI / 2
        for(const [x,z,r] of [[-47,-64,6],[-60,-58,4.7],[-52,-78,5]]) {
            place(new THREE.CylinderGeometry(r, r + .6, 2.4, 12), basalt, x, 1, z, r)
            const dome = place(new THREE.IcosahedronGeometry(r, 2), shell, x, 1.8, z)
            dome.scale.y = .74
            const band = place(new THREE.TorusGeometry(r, .15, 5, 24), beacon, x, 2.1, z)
            band.rotation.x = Math.PI / 2
        }
        place(new THREE.CylinderGeometry(.8, 3.8, 20, 6), basalt, 62, 9.5, -122, 3.8)
        place(new THREE.OctahedronGeometry(3.2), beacon, 62, 22, -122)
        for(let i = 1; i < 10; i++) {
            const x = -6 - i * 3.8, z = -i * 6
            place(new THREE.CylinderGeometry(.22,.38,1.8,6), shell, x, .85, z)
            place(new THREE.OctahedronGeometry(.4), beacon, x, 2, z)
        }
        this.addVolatilePods([[2,-37],[-20,-44],[44,64],[64,84],[55,-103]],
            { name: 'Volatile ore · Low-gravity blast', impulse: 6, color: '#ff935c' })
    }

    addVolatilePods(locations, hazard)
    {
        this.hazard = hazard
        const ore = new THREE.MeshStandardMaterial({ color: hazard.color, emissive: hazard.color, emissiveIntensity: .63 })
        const geometry = new THREE.DodecahedronGeometry(1.7)
        this.pods = locations.map(([x, z]) => {
            const mesh = new THREE.Mesh(geometry, ore)
            mesh.position.set(x, this.heightAt(x, z) + 1.15, z)
            this.scene.add(mesh)
            return { x, z, mesh, cooldown: 0 }
        })
        this.debris = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.35,0), ore, 24)
        this.debris.frustumCulled = false
        this.debris.visible = false
        this.scene.add(this.debris)
        this.particle = new THREE.Object3D()
    }

    reset()
    {
        this.life?.reset()
        this.state = newSurfaceState()
        this.hitTime = 0
        this.burst = null
        if(this.debris) this.debris.visible = false
        for(const p of this.pods) { p.cooldown = 0; p.mesh.visible = true }
        this.camera.position.set(0, 7, 15)
    }

    tick(input, dt)
    {
        // Substeps keep small crystals and dome walls solid at full boost.
        const steps = Math.max(1, Math.ceil(dt * 90))
        let event = ''
        for(let i = 0; i < steps; i++) {
            const s = this.state, prevX = s.x, prevZ = s.z
            driveCinder(s, input, dt / steps, this.heightAt, this.gravity, this.traction)
            for(const solid of this.solids) {
                if(s.y > solid.top + 1 || Math.hypot(s.x - solid.x, s.z - solid.z) > solid.radius + 1.4) continue
                if(solid.yielding) {
                    if(!solid.fallen) {
                        this.life.fellTree(solid)
                        s.speed *= .96
                        this.hitTime = 3
                    }
                    continue
                }
                s.x = prevX; s.z = prevZ; s.speed *= -.3
                this.hitTime = 3
            }
            for(const p of this.pods) {
                if(p.cooldown || Math.hypot(s.x - p.x, s.z - p.z, s.y - p.mesh.position.y) > 3.5) continue
                p.cooldown = 15
                p.mesh.visible = false
                s.grounded = false
                s.vy = Math.max(this.hazard.impulse, s.vy + 4)
                s.speed *= .65
                this.hitTime = 3
                this.burst = { x: p.x, z: p.z, y: p.mesh.position.y, age: 0 }
                event = this.hazard.name
            }
        }
        for(const p of this.pods) {
            p.cooldown = Math.max(0, p.cooldown - dt)
            p.mesh.visible = p.cooldown === 0
        }
        this.hitTime = Math.max(0, this.hitTime - dt)
        return event
    }

    dispose()
    {
        const resources = new Set()
        this.scene.traverse(object => {
            if(object.isInstancedMesh) object.dispose()
            if(object.geometry) resources.add(object.geometry)
            if(object.material) resources.add(object.material)
        })
        for(const resource of resources) resource.dispose()
        this.sun.dispose()
        this.scene.clear()
    }

    render(renderer, aspect, dt, altitude = 0, braking = false)
    {
        const s = this.state
        this.clock += dt
        const lift = THREE.MathUtils.smoothstep(altitude, 0, 1)
        const rise = 70 * lift
        this.life?.update(dt, altitude === 0)
        this.sun.intensity = 2 + .25 * Math.sin(this.clock * .22)
        const floor = this.heightAt(s.x, s.z)
        this.shadow.position.set(s.x, floor + .09 + (Math.hypot(s.x, s.z) < 11 ? .13 : 0), s.z)
        this.shadow.scale.set(1.63, 2.5, 1)
        this.shadow.rotation.z = s.heading
        this.shadow.material.opacity = .39 / (1 + Math.max(0, s.y - floor - .7 + rise) * .32)
        this.craft.position.set(s.x, s.y + rise, s.z)
        this.craft.rotation.y = s.heading
        this.craft.userData.brakeMaterial.color.set(braking ? '#ff3745' : '#9b1525')
        for(const lamp of this.craft.userData.blinkers) lamp.visible = this.hitTime > 0 && Math.floor(this.hitTime * 8) % 2 === 0
        this.effects.update(this.craft, s.speed + rise, dt)
        const speed = Math.abs(s.speed) / 139
        const distance = 19 + speed * 7 + lift * 8
        const angle = s.heading + .68 * (1 - lift)
        this.eye.set(s.x + distance * Math.sin(angle), s.y + 15 + speed * 5 + rise + lift * 5,
            s.z + distance * Math.cos(angle))
        this.eye.y = Math.max(this.eye.y, this.heightAt(this.eye.x, this.eye.z) + 4)
        this.camera.position.lerp(this.eye, altitude ? 1 : 1 - Math.exp(-10 * dt))
        this.camera.fov = 37 + 8 * speed + 15 * lift
        this.camera.lookAt(this.focus.set(s.x - Math.sin(s.heading) * speed * 5,
            s.y + .7 + rise * .92, s.z - Math.cos(s.heading) * speed * 5))
        this.camera.aspect = aspect
        this.camera.updateProjectionMatrix()
        if(this.burst) {
            const b = this.burst
            b.age += dt
            this.debris.visible = b.age < 2.6
            for(let i = 0; i < this.debris.count && this.debris.visible; i++) {
                const a = i * 2.4, t = b.age
                this.particle.position.set(b.x + Math.cos(a) * t * (4 + i % 4),
                    b.y + (4 + i % 5) * t - .5 * this.gravity * t * t, b.z + Math.sin(a) * t * (4 + i % 4))
                this.particle.scale.setScalar(Math.max(.05, 1 - t / 2.6))
                this.particle.updateMatrix()
                this.debris.setMatrixAt(i, this.particle.matrix)
            }
            this.debris.instanceMatrix.needsUpdate = true
            if(!this.debris.visible) this.burst = null
        }
        renderer.render(this.scene, this.camera)
    }
}
