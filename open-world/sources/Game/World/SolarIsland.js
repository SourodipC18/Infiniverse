import * as THREE from 'three/webgpu'
import { SOLAR } from './SolarSystem.js'

// Keep the streamed island, its collisions and its gameplay systems resident once.
// All terrain chunks (including ones streamed later) use the same material uniforms.
export class SolarIsland
{
    constructor(game)
    {
        this.game = game
        this.id = 'earth'
        this.visited = new Set([this.id])
        this.earthShore = game.terrain.colors.map(stop => stop.value)
        this.earthGrass = game.terrain.grassColorUniform.value.clone()
        this.frontier = game.world.floor.streamedTerrain.frontier
        const { bushes, oakTrees, birchTrees, cherryTrees } = game.world
        this.foliage = [bushes, oakTrees, birchTrees, cherryTrees].map(tree => {
            const { colorANode, colorBNode } = tree.foliage ?? tree.leaves
            return [colorANode, colorBNode]
        })
        this.earthTints = new Map()
        game.ticker.events.on('tick', () => this.updateDrift(), 11)
    }

    get complete()
    {
        return this.visited.size === Object.keys(SOLAR).length
    }

    get nextDestination()
    {
        const ids = Object.keys(SOLAR)
        const start = ids.indexOf(this.id)
        for(let step = 1; step < ids.length; step++) {
            const id = ids[(start + step) % ids.length]
            if(!this.visited.has(id)) return id
        }
        return ids[(start + 1) % ids.length]
    }

    apply(id)
    {
        const profile = SOLAR[id]
        const { terrain, world, physics, dayCycles, lighting, fog } = this.game
        this.id = id
        this.visited.add(id)
        physics.world.gravity.y = -9.81 * profile.gravity
        this.frontier.sites.population.setPlanet(id, -physics.world.gravity.y)
        world.breakableScenery.reset()
        world.explosiveCrates.reset()
        // Reset moveable props without resetting the disabled flight chassis.
        for(const object of this.game.objects.list.values())
            if(object.visual && object.physical?.type === 'dynamic')
                this.game.objects.resetObject(object)
        this.frontier.sites.onRespawn()
        terrain.grassColorUniform.value.set(profile.grass ?? this.earthGrass)
        terrain.colors.forEach((c, i) => { c.value = (profile.shore ?? this.earthShore)[i] })
        terrain.updateGradient()
        if(!this.frontier.vegetation) this.frontier.prepareVegetation()
        const palettes = [...this.foliage, ...this.frontier.foliageTints]
        palettes.forEach((nodes, i) => nodes.forEach(({ value }, j) => {
            if(!this.earthTints.has(value)) this.earthTints.set(value, value.clone())
            if(!profile.canopy) value.copy(this.earthTints.get(value))
            else {
                const variant = i === 0 ? 0 : (i - 1) % 3
                value.set(profile.canopy[variant]).lerp(new THREE.Color(profile.canopy[(variant + 1) % 3]), j ? .64 : .1)
            }
        }))
        dayCycles.solarLight = profile.light ? {
            lightColor: new THREE.Color(profile.light), shadowColor: new THREE.Color(profile.shadow),
            fogColorA: new THREE.Color(profile.haze), fogColorB: new THREE.Color(profile.sky)
        } : null
        dayCycles.update()
        lighting.update()
        fog.update()
        if(profile.drift) {
            if(!this.dust) this.makeDrift()
            this.dust.material.color.set(profile.ridges)
        }
        if(this.dust) this.dust.visible = !!profile.drift
        this.updateDrift()
    }

    makeDrift()
    {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(180 * 3), 3).setUsage(THREE.DynamicDrawUsage))
        this.dust = new THREE.Points(geometry, new THREE.PointsMaterial({
            size: .064, transparent: true, opacity: .78, depthWrite: false, blending: THREE.AdditiveBlending
        }))
        this.dust.frustumCulled = false
        this.game.scene.add(this.dust)
    }

    updateDrift()
    {
        if(!this.dust?.visible) return
        const { player, ticker, quality } = this.game
        const { x, y, z } = player.position
        const [wind, rise] = SOLAR[this.id].drift
        const t = ticker.elapsedScaled
        const positions = this.dust.geometry.attributes.position
        const count = quality.level === 1 ? 80 : positions.count
        const wrap = THREE.MathUtils.euclideanModulo
        this.dust.geometry.setDrawRange(0, count)
        for(let i = 0; i < count; i++) {
            const a = i * 7.187
            positions.setXYZ(i,
                x + wrap(a + wind * t - x, 30) - 15,
                y + wrap(i * 3.149 + rise * t - y, 10) - 2,
                z + wrap(i * 13.29 + Math.sin(a + t) - z, 30) - 15)
        }
        positions.needsUpdate = true
    }
}
