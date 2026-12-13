import * as THREE from 'three/webgpu'
import { CinderSurface } from './CinderSurface.js'

import { ARCHETYPES, FROST_SEED, planetNode, seededRandom } from './PlanetNetwork.js'

export { FROST_SEED }

export function frostProfile(seed)
{
    return surveyProfile({ ...planetNode('cinder/0'), seed })
}

export function surveyProfile(node)
{
    const palette = ARCHETYPES[node.type]
    const random = seededRandom(node.seed)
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
        return THREE.MathUtils.smoothstep(radius, 12, 46) * palette.terrain(x, z, phase)
            + 30 * THREE.MathUtils.smoothstep(radius, 217, 300)
    }
    return { ...palette, name: node.name, heightAt, landmarks, phase,
        hint: 'Drive near the three amber survey beacons' }
}

export class SurveySurface extends CinderSurface
{
    constructor(node, scanned = new Set(), preparedGround, lowDetail = false)
    {
        super({ ...surveyProfile(node), lowDetail }, preparedGround)
        this.scanned = scanned
        this.surveyRule = ARCHETYPES[node.type].survey
        this.surveyInstruction = this.surveyRule === 'park' ? 'Stop near each beacon'
            : this.surveyRule === 'ordered' ? 'Visit beacons in number order' : 'Drive near the amber beacons'
        for(const beacon of this.beacons)
            if(scanned.has(beacon.index)) this.markScanned(beacon)
    }

    buildOutpost(profile)
    {
        this.solids = []
        this.pods = []
        this.beacons = []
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
            this.beacons.push({ index, site, signal })
            this.solids.push({ x: site.x, z: site.z, radius: 2.3, top: tower.position.y + 6 + index })
        }
        const [top, sides, width, vertical] = profile.formation
        const spires = new THREE.InstancedMesh(new THREE.CylinderGeometry(top, 1, 1, sides),
            new THREE.MeshStandardMaterial({ color: profile.ridges, flatShading: true }), 48)
        const transform = new THREE.Object3D()
        for(let i = 0; i < spires.count; i++) {
            const angle = i * 2.39996 + profile.phase
            const distance = 172 + (i * 13 % 87)
            const x = Math.cos(angle) * distance, z = Math.sin(angle) * distance
            const height = (4 + i * 11 % 19) * vertical
            transform.position.set(x, this.heightAt(x, z) + height * .37, z)
            transform.rotation.set(.16 * Math.sin(i), angle, .25 * Math.cos(i))
            transform.scale.set((1.8 + i % 4) * width, height, (2 + i % 3) * width)
            transform.updateMatrix()
            spires.setMatrixAt(i, transform.matrix)
            this.solids.push({ x, z, radius: (2 + i % 3) * width, top: this.heightAt(x, z) + height })
        }
        this.scene.add(spires)
        if(profile.hazard) {
            const locations = this.landmarks.slice(1).map(({ x, z }, i) => [x * .66 + (i % 2 ? 10 : -10), z * .66])
            this.addVolatilePods(locations, profile.hazard)
        }
    }

    tick(input, dt)
    {
        const event = super.tick(input, dt)
        const { x, y, z } = this.state
        for(const beacon of this.beacons) {
            const { index, site } = beacon
            if(this.scanned.has(index) || Math.hypot(x - site.x, z - site.z) > 10 || y > this.heightAt(x, z) + 5)
                continue
            if(this.surveyRule === 'park' && (Math.abs(this.state.speed) > 2 || !this.state.grounded)) continue
            if(this.surveyRule === 'ordered' && index !== this.scanned.size) continue
            this.markScanned(beacon)
        }
        this.hint = this.scanned.size === 3 ? 'Survey complete · Return to the launch pad'
            : `Survey ${this.scanned.size}/3 · ${this.surveyInstruction}`
        return event
    }

    markScanned({ index, site, signal })
    {
        this.scanned.add(index)
        signal.material.color.set('#81ffdb')
        site.color = '#81ffdb'
    }
}

export class FrostSurface extends SurveySurface
{
    constructor(seed = FROST_SEED)
    {
        super({ ...planetNode('cinder/0'), seed })
    }
}
