import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { color, float, Fn, materialNormal, min, mix, mul, normalWorld, positionLocal, positionWorld, texture, uniform, uv, vec3, vec4 } from 'three/tsl'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { StreamedTerrain } from './StreamedTerrain.js'
import { QUARRY_LAYOUT, WEST_QUARRY } from './FrontierLayout.js'

export class Floor
{
    constructor()
    {
        this.game = Game.getInstance()

        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '⏥ Floor',
                expanded: false,
            })
        }
        this.geometry = this.game.resources.terrainModel.scene.children[0].geometry
        this.subdivision = this.game.terrain.subdivision

        this.setVisual()
        this.setPhysical()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)
    }

    setVisual()
    {
        this.size = Math.round(this.game.view.optimalArea.radius * 2) + 1
        this.halfSize = this.size * 0.5
        this.cellSize = 1.5
        this.subdivisions = this.size / this.cellSize

        // Geometry
        let geometry = new THREE.PlaneGeometry(this.size, this.size, this.subdivisions, this.subdivisions)
        geometry.rotateX(-Math.PI * 0.5)
        geometry.deleteAttribute('normal')

        // Terrain data
        const terrainData = this.game.terrain.terrainNode(positionWorld.xz)
        const slabHighColor = uniform(color('#ffcf8b'))
        const slabLowColor = uniform(color('#a87762'))
        const slabTextureFrequency = uniform(0.175)
        const slabNoiseFrequency = uniform(0.03)
        this.surfaceColor = Fn(() =>
        {
            const baseColor = this.game.terrain.colorNode(terrainData)
            
            const isFrontier = this.game.terrain.isFrontierNode(positionWorld.xz)
            const slabTerrain = terrainData.r
            const slabNoiseUv = positionWorld.xz.mul(slabNoiseFrequency)
            const slabNoise = texture(this.game.noises.perlin, slabNoiseUv).r
            const slabsTexture = texture(this.game.resources.floorSlabsTexture, positionWorld.xz.mul(slabTextureFrequency)).r
            const slabColor = mix(slabLowColor, slabHighColor, slabsTexture)
            // return vec3(slabsTexture.mul(slabStrength))

            const slab = slabTerrain.mul(slabNoise)
            // return vec3(slab)
            
            const finalColor = mix(baseColor, slabColor, slab)
            const grain = texture(this.game.noises.hash, positionWorld.xz.mul(2.75)).r
            const gravel = mix(color('#aa8168'), color('#836959'), grain.mul(0.48).add(slabNoise.mul(0.52)))
            const stone = mix(color('#967b70'), color('#c8a78a'), slabsTexture)
            const asphalt = mix(color('#6d6464'), color('#91817b'), slabNoise.mul(0.77).add(grain.mul(0.23)))
            const verge = mix(baseColor, gravel, terrainData.r.smoothstep(0.04, 0.31))
            const paved = mix(verge, stone, terrainData.r.smoothstep(0.30, 0.55))
            const frontierColor = mix(paved, asphalt, terrainData.r.smoothstep(0.56, 0.89))
            const { cut } = QUARRY_LAYOUT
            const quarryX = positionWorld.x.sub(WEST_QUARRY.x + cut.x).div(cut.halfWidth)
            const quarryZ = positionWorld.z.sub(WEST_QUARRY.z + cut.z).div(cut.halfDepth)
            const quarryDistance = quarryX.mul(quarryX).pow(2).add(quarryZ.mul(quarryZ).pow(2)).sqrt().sqrt()
            const strata = positionWorld.y.mul(0.72).add(grain.mul(0.18)).fract().smoothstep(0.14, 0.60)
            const shale = mix(color('#655a62'), color('#ad998b'), strata)
            const cliff = normalWorld.y.oneMinus().smoothstep(0.12, 0.56)
            const exposed = quarryDistance.smoothstep(0.96, 1.19).oneMinus()
            const quarryColor = mix(frontierColor, shale, exposed.mul(cliff.mul(0.70).add(0.25)))
            return isFrontier.select(quarryColor, finalColor)
        })()

        // Material
        const material = new MeshDefaultMaterial({
            colorNode: this.surfaceColor,
            normalNode: vec3(0, 1, 0),
            shadowNode: terrainData.g,
            alphaNode: positionWorld.x.abs().max(positionWorld.z.abs())
                .lessThanEqual(this.game.terrain.size / 2).select(1, 0),
            hasWater: false,
            hasLightBounce: false,
            wireframe: false
        })
        // Displacement
        material.positionNode = Fn(() =>
        {
            const uvDim = min(min(uv().x, uv().y).mul(20), 1)

            const newPosition = positionLocal
            newPosition.y.addAssign(terrainData.b.mul(-1.5).mul(uvDim))

            return newPosition
        })()

        // Mesh
        this.mesh = new THREE.Mesh(geometry, material)
        this.mesh.receiveShadow = true
        // this.mesh.castShadow = true
        this.game.scene.add(this.mesh)

        // Resize
        this.game.viewport.events.on('throttleChange', () =>
        {
            this.size = Math.round(this.game.view.optimalArea.radius * 2) + 1
            this.halfSize = this.size * 0.5
            this.subdivisions = this.size
            
            geometry.dispose()
            
            geometry = new THREE.PlaneGeometry(this.size, this.size, this.subdivisions, this.subdivisions)
            geometry.rotateX(-Math.PI * 0.5)
            geometry.deleteAttribute('normal')

            this.mesh.geometry = geometry
        }, 2)

        if(this.game.debug.active)
        {
            this.debugPanel.addBinding(slabTextureFrequency, 'value', { label: 'slabTextureFrequency', min: 0, max: 1, step: 0.001 })
            this.debugPanel.addBinding(slabNoiseFrequency, 'value', { label: 'slabNoiseFrequency', min: 0, max: 0.1, step: 0.001 })
            this.game.debug.addThreeColorBinding(this.debugPanel, slabHighColor.value, 'slabHighColor')
            this.game.debug.addThreeColorBinding(this.debugPanel, slabLowColor.value, 'slabLowColor')
        }
    }

    setPhysical()
    {
        // Extract heights from geometry
        const positionAttribute = this.geometry.attributes.position
        const totalCount = positionAttribute.count
        const rowsCount = Math.sqrt(totalCount)
        const heights = new Float32Array(totalCount)
        const halfExtent = this.game.terrain.size / 2

        for(let i = 0; i < totalCount; i++)
        {
            const x = positionAttribute.array[i * 3 + 0]
            const y = positionAttribute.array[i * 3 + 1]
            const z = positionAttribute.array[i * 3 + 2]
            const indexX = Math.round(((x / (halfExtent * 2)) + 0.5) * (rowsCount - 1))
            const indexZ = Math.round(((z / (halfExtent * 2)) + 0.5) * (rowsCount - 1))
            const index = indexZ + indexX * rowsCount

            heights[index] = y
        }

        const object = this.game.objects.add(
            null,
            {
                type: 'fixed',
                friction: 0.2,
                restitution: 0.15,
                colliders: [
                    { shape: 'heightfield', parameters: [ rowsCount - 1, rowsCount - 1, heights, { x: this.game.terrain.size, y: 1, z: this.game.terrain.size } ], category: 'floor' }
                ]
            }
        )
        this.physical = object.physical
        this.streamedTerrain = new StreamedTerrain(this.game, heights, rowsCount - 1, this.surfaceColor)
    }

    update()
    {
        this.mesh.position.x = Math.round(this.game.view.optimalArea.position.x / this.cellSize) * this.cellSize
        this.mesh.position.z = Math.round(this.game.view.optimalArea.position.z / this.cellSize) * this.cellSize
    }
}
