import * as THREE from 'three/webgpu'

import { ORBITAL_ROUTES, TRANSFER_LENGTH, laneOffset } from './OrbitalRoutes.js'

// Stations leave room to identify each field, change lanes and recover between hits.
export function debrisField(route = ORBITAL_ROUTES.east, homeward = false)
{
    const field = route.lanes.map((x, i) => {
        const station = 340 + i * (TRANSFER_LENGTH - 690) / (route.lanes.length - 1)
        const meteor = i % route.meteorEvery === 1
        return { x: homeward ? -x : x, station: homeward ? TRANSFER_LENGTH - station : station,
            meteor, radius: meteor ? 4.5 : 6, spent: false }
    })
    return homeward ? field.reverse() : field
}

export function hazardPosition(hazard, distance)
{
    const ahead = hazard.station - distance
    const fall = hazard.meteor ? THREE.MathUtils.clamp(ahead * .15, -22, 38) : 0
    return { x: hazard.x - fall * .38, y: fall, z: -ahead }
}

export function crossedHazard(hazards, previous, flight)
{
    for(const hazard of hazards)
    {
        if(hazard.spent || previous.distance > hazard.station || flight.distance < hazard.station) continue
        hazard.spent = true
        const span = flight.distance - previous.distance
        const t = span ? (hazard.station - previous.distance) / span : 1
        const x = THREE.MathUtils.lerp(previous.x, flight.x, t)
        if(Math.abs(x - hazard.x) <= hazard.radius + 1.15) return hazard
    }
    return null
}

export class OrbitalHazards
{
    constructor(scene)
    {
        const poolSize = Math.max(...Object.values(ORBITAL_ROUTES).map(route => route.lanes.length))
        const rock = new THREE.IcosahedronGeometry(1, 0)
        const stone = new THREE.MeshStandardMaterial({ color: '#b997a7', flatShading: true })
        const ember = new THREE.MeshStandardMaterial({ color: '#ffd392', emissive: '#ff5a26', emissiveIntensity: .85 })
        const tail = new THREE.ConeGeometry(1.7, 13, 7)
        tail.translate(0, 6, 0)
        const halo = new THREE.TorusGeometry(1, .035, 6, 44)
        const warning = new THREE.MeshBasicMaterial({ color: '#ffbd79', transparent: true, opacity: .8 })
        this.stone = stone
        this.ember = ember
        this.meshes = Array.from({ length: poolSize }, () => {
            const body = new THREE.Mesh(rock, stone)
            scene.add(body)
            const trail = new THREE.Mesh(tail, ember)
            trail.rotation.z = .36
            scene.add(trail)
            const ring = new THREE.Mesh(halo, warning)
            scene.add(ring)
            return { body, trail, ring }
        })
        this.burst = new THREE.InstancedMesh(rock, ember, 26)
        this.burst.frustumCulled = false
        scene.add(this.burst)
        this.transform = new THREE.Object3D()
        this.burst.visible = false
    }

    reset(route, homeward, distance)
    {
        this.route = route
        this.homeward = homeward
        this.field = debrisField(route, homeward)
        this.meshes.forEach(({ body, trail, ring }, i) => {
            body.visible = trail.visible = ring.visible = false
            const h = this.field[i]
            if(!h) return
            h.spent = h.station < distance
            body.material = h.meteor ? this.ember : this.stone
            body.scale.set(h.radius, h.radius * .9, h.radius)
        })
        this.hitTime = 0
        this.burst.visible = false
    }

    hit(x)
    {
        this.hitX = x
        this.hitTime = 3
    }

    draw(distance, dt, craft)
    {
        this.field.forEach((h, i) => {
            const { body, trail, ring } = this.meshes[i]
            const p = hazardPosition(h, distance)
            body.visible = ring.visible = !h.spent && p.z > -560 && p.z < 12
            trail.visible = body.visible && h.meteor
            if(!body.visible) return
            const offset = laneOffset(this.route, distance, -p.z, this.homeward)
            body.position.set(p.x + offset, p.y, p.z)
            body.rotation.x += dt * (.21 + i * .013)
            body.rotation.y += dt * .34
            if(trail.visible) trail.position.copy(body.position)
            ring.position.set(h.x + offset, 0, p.z)
            ring.scale.setScalar(h.radius + 2.4)
        })
        this.hitTime = Math.max(0, this.hitTime - dt)
        for(const lamp of craft.userData.blinkers) lamp.visible = this.hitTime > 0 && Math.floor(this.hitTime * 8) % 2 === 0
        const age = 3 - this.hitTime
        this.burst.visible = age < .9
        if(!this.burst.visible) return
        for(let i = 0; i < this.burst.count; i++) {
            const angle = i * 2.39996, spread = 1 + age * (9 + i % 6)
            this.transform.position.set(this.hitX + Math.cos(angle) * spread, Math.sin(angle) * spread, age * 10 - 2)
            this.transform.scale.setScalar(.14 + (.9 - age) * .44)
            this.transform.updateMatrix()
            this.burst.setMatrixAt(i, this.transform.matrix)
        }
        this.burst.instanceMatrix.needsUpdate = true
    }
}
