import * as THREE from 'three/webgpu'
import { CinderSurface } from './CinderSurface.js'

export const FROST_SEED = 71403

export function frostProfile(seed)
{
    let state = seed >>> 0
    const random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0
        return state / 4294967296
    }
    const phase = random() * Math.PI * 2
    const angle = random() * .45 - .225
    const landmarks = [{ name: 'Return pad', x: 0, z: 0, color: '#b3ebe4' }]
    for(const [index, distance] of [44, 91, 143].entries()) {
        const heading = angle + (index % 2 ? -.52 : .16)
        landmarks.push({ name: 'Beacon ' + (index + 1), x: Math.sin(heading) * distance,
            z: -Math.cos(heading) * distance, color: '#ffe9ab' })
    }
    const heightAt = (x, z) => {
        const radius = Math.hypot(x, z)
        const shelf = 5 * Math.sin(x * .042 + phase) + 3 * Math.cos(z * .058 - phase)
        const ridge = 3.8 * Math.cos(x * .08 - z * .024 + phase)
        return THREE.MathUtils.smoothstep(radius, 12, 46) * (shelf + ridge)
            + 30 * THREE.MathUtils.smoothstep(radius, 217, 300)
    }
    return { name: 'Frostglass Reach', heightAt, landmarks, gravity: 7.8, traction: .74,
        sky: '#537b93', fog: '#9ebed6', light: '#d8fcff', shade: '#536eaf',
        ground: '#426491', ridges: '#c4ecf8', cliffs: '#496384',
        hint: 'Drive near the three amber survey beacons' }
}

export class FrostSurface extends CinderSurface
{
    constructor(seed = FROST_SEED)
    {
        super(frostProfile(seed))
    }

    buildOutpost()
    {
        this.solids = []
        this.pods = []
        this.beacons = []
        this.scanned = new Set()
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(11, 12, .48, 48),
            new THREE.MeshStandardMaterial({ color: '#263b58', metalness: .4, roughness: .6 }))
        pad.position.y = -.12
        this.scene.add(pad)
        const rim = new THREE.Mesh(new THREE.TorusGeometry(9.8, .2, 8, 64),
            new THREE.MeshBasicMaterial({ color: '#b2f3ff' }))
        rim.rotation.x = Math.PI / 2
        rim.position.y = .18
        this.scene.add(rim)
        const metal = new THREE.MeshStandardMaterial({ color: '#485778', metalness: .5, roughness: .58 })
        for(const [index, site] of this.landmarks.slice(1).entries()) {
            const tower = new THREE.Group()
            tower.position.set(site.x, this.heightAt(site.x, site.z), site.z)
            const pillar = new THREE.Mesh(new THREE.CylinderGeometry(.8, 2.3, 5 + index, 6), metal)
            pillar.position.y = 2.5 + index * .5
            const signal = new THREE.Mesh(new THREE.OctahedronGeometry(1.7 + index * .25),
                new THREE.MeshBasicMaterial({ color: site.color }))
            signal.position.y = 6 + index
            const halo = new THREE.Mesh(new THREE.TorusGeometry(5, .15, 8, 48), signal.material)
            halo.rotation.x = Math.PI / 2
            halo.position.y = 1.2
            tower.add(pillar, signal, halo)
            this.scene.add(tower)
            this.beacons.push({ site, signal })
            this.solids.push({ x: site.x, z: site.z, radius: 2.3, top: tower.position.y + 6 + index })
        }
        const spires = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 5, 1),
            new THREE.MeshStandardMaterial({ color: '#8bc5df', flatShading: true }), 48)
        const transform = new THREE.Object3D()
        for(let i = 0; i < spires.count; i++) {
            const angle = i * 2.39996
            const distance = 172 + (i * 13 % 87)
            const x = Math.cos(angle) * distance, z = Math.sin(angle) * distance
            const height = 4 + i * 11 % 19
            transform.position.set(x, this.heightAt(x, z) + height * .37, z)
            transform.rotation.set(.16 * Math.sin(i), angle, .25 * Math.cos(i))
            transform.scale.set(1.8 + i % 4, height, 2 + i % 3)
            transform.updateMatrix()
            spires.setMatrixAt(i, transform.matrix)
            this.solids.push({ x, z, radius: 2 + i % 3, top: this.heightAt(x, z) + height })
        }
        this.scene.add(spires)
    }

    tick(input, dt)
    {
        super.tick(input, dt)
        const { x, y, z } = this.state
        for(const { site, signal } of this.beacons) {
            if(this.scanned.has(site) || Math.hypot(x - site.x, z - site.z) > 10 || y > this.heightAt(x, z) + 5)
                continue
            this.scanned.add(site)
            signal.material.color.set('#81ffdb')
            site.color = '#81ffdb'
        }
        this.hint = this.scanned.size === 3 ? 'Survey complete · Return to the launch pad'
            : `Survey ${this.scanned.size}/3 · Drive near the amber beacons`
    }
}
