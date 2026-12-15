import * as THREE from 'three/webgpu'
import { pass, mrt, output, emissive, renderOutput, vec4 } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { Game } from './Game.js'
import { cheapDOF } from './Passes/cheapDOF.js'
import { Inspector } from 'three/addons/inspector/Inspector.js'

export class Rendering
{
    constructor()
    {
        this.game = Game.getInstance()
        this.renderScale = 1
        this.frameStart = 0
        this.frameCount = 0
        this.fastWindows = 0

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '📸 Rendering',
                expanded: false,
            })
        }
    }

    start()
    {
        this.setStats()

        this.game.ticker.events.on('tick', () =>
        {
            this.render()
        }, 998)

        this.game.viewport.events.on('change', () =>
        {
            this.resize()
        })
    }

    async setRenderer()
    {
        this.renderer = new THREE.WebGPURenderer({
            canvas: this.game.canvasElement,
            powerPreference: 'high-performance',
            forceWebGL: new URLSearchParams(location.search).has("webgl"),
            antialias: this.game.viewport.pixelRatio < 2
        })
        this.resize()
        this.renderer.sortObjects = false

        this.renderer.domElement.classList.add('experience')
        this.renderer.shadowMap.enabled = true
        // this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
        this.renderer.setOpaqueSort((a, b) =>
        {
            return a.renderOrder - b.renderOrder
        })
        this.renderer.setTransparentSort((a, b) =>
        {
            return a.renderOrder - b.renderOrder
        })

        if(location.hash.match(/inspector/i))
        {
            this.renderer.inspector = new Inspector()
        }

        // Make the renderer control the ticker
        this.renderer.setAnimationLoop(elapsedTime => {
            if(this.game.spaceTravel?.chart.dialog.open || document.hidden) {
                this.frameStart = 0
                return
            }
            this.adjustResolution(elapsedTime)
            if(this.game.spaceTravel?.active)
                this.game.spaceTravel.frame(elapsedTime)
            else
                this.game.ticker.update(elapsedTime)
        })

        return this.renderer
            .init()
    }

    setPostprocessing()
    {
        this.postProcessing = new THREE.RenderPipeline(this.renderer)

        const scenePass = pass(this.game.scene, this.game.view.camera)
        const scenePassColor = scenePass.getTextureNode('output')

        this.bloomPass = bloom(scenePassColor)
        this.bloomPass._nMips = this.game.quality.level === 0 ? 3 : 2
        this.bloomPass.threshold.value = 1
        this.bloomPass.strength.value = 0.25
        this.bloomPass.smoothWidth.value = 1

        this.cheapDOFPass = cheapDOF(renderOutput(scenePass))

        this.cheapDOFPass.repeats.value = 5
        this.cheapDOFPass.amount.value = .0024

        // Quality
        const qualityChange = (level) =>
        {
            this.renderScale = 1
            this.resize()
            if(level === 0)
            {
                this.postProcessing.outputNode = this.cheapDOFPass.add(this.bloomPass)
            }
            else if(level === 1)
            {
                this.postProcessing.outputNode = scenePassColor
            }

            this.postProcessing.needsUpdate = true
        }
        qualityChange(this.game.quality.level)
        this.game.quality.events.on('change', qualityChange)

        // Debug
        if(this.game.debug.active)
        {
            const bloomPanel = this.debugPanel.addFolder({
                title: 'bloom',
                expanded: false,
            })

            bloomPanel.addBinding(this.bloomPass.threshold, 'value', { label: 'threshold', min: 0, max: 2, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.strength, 'value', { label: 'strength', min: 0, max: 3, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.radius, 'value', { label: 'radius', min: 0, max: 1, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.smoothWidth, 'value', { label: 'smoothWidth', min: 0, max: 1, step: 0.01 })

            const blurPanel = this.debugPanel.addFolder({
                title: 'blur',
                expanded: true,
            })

            blurPanel.addBinding(this.cheapDOFPass.start, 'value', { label: 'start', min: 0, max: 0.5, step: 0.001 })
            blurPanel.addBinding(this.cheapDOFPass.end, 'value', { label: 'end', min: 0, max: 0.5, step: 0.001 })
            // blurPanel.addBinding(this.cheapDOFPass.size, 'value', { label: 'size', min: 1, max: 5, step: 1 })
            // blurPanel.addBinding(this.cheapDOFPass.separation, 'value', { label: 'separation', min: 0, max: 5, step: 0.001 })
            blurPanel.addBinding(this.cheapDOFPass.repeats, 'value', { label: 'repeats', min: 1, max: 100, step: 1 })
            blurPanel.addBinding(this.cheapDOFPass.amount, 'value', { label: 'amount', min: 0, max: 0.02, step: 0.0001 })
        }
    }

    setStats()
    {
        if(!location.hash.match(/stats/i))
            return
            
        this.stats = {}
        this.stats.feed = {}
        this.stats.update = () =>
        {
            this.stats.feed.drawCalls = this.renderer.info.render.drawCalls.toLocaleString()
            this.stats.feed.triangles = this.renderer.info.render.triangles.toLocaleString()
            this.stats.feed.geometries = this.renderer.info.memory.geometries.toLocaleString()
            this.stats.feed.textures = this.renderer.info.memory.textures.toLocaleString()
        }

        this.stats.update()

        // Debug
        if(this.game.debug.active)
        {
             const debugPanel = this.debugPanel.addFolder({
                title: 'Stats',
                expanded: true,
            })

            for(const feedName in this.stats.feed)
            {
                debugPanel.addBinding(this.stats.feed, feedName, { readonly: true })
            }
        }
    }

    adjustResolution(time)
    {
        // Use wall time here. The physics clock caps long frames.
        if(!this.frameStart || document.hidden || time - this.frameStart > 4000) {
            this.frameStart = time
            this.frameCount = 0
            return
        }
        this.frameCount++
        const elapsed = time - this.frameStart
        if(elapsed < 1800) return
        const frameTime = elapsed / this.frameCount
        this.frameCount = 0
        this.frameStart = time
        if(this.game.spaceTravel?.active) {
            this.fastWindows = 0
            return
        }
        this.fastWindows = frameTime < 17.8 ? this.fastWindows + 1 : 0
        let scale = this.renderScale
        if(frameTime > 23) scale = Math.max(.7, scale - .1)
        else if(this.fastWindows >= 3) {
            scale = Math.min(1, scale + .05)
            this.fastWindows = 0
        }
        scale = Math.round(scale * 100) / 100
        if(this.renderScale !== scale) {
            this.renderScale = scale
            this.resize()
        }
    }

    resize()
    {
        const { width, height, pixelRatio } = this.game.viewport
        const low = this.game.quality.level === 1
        const limit = Math.sqrt((low ? 1100000 : 2100000) / Math.max(1, width * height))
        const ratio = Math.min(pixelRatio, low ? 1 : 1.5, limit) * this.renderScale
        this.game.lighting?.setResolution(this.renderScale)
        this.renderer.setDrawingBufferSize(width, height, ratio)
        this.renderer.domElement.style.width = width + 'px'
        this.renderer.domElement.style.height = height + 'px'
    }

    async render()
    {
        // Avoid the full-screen render targets and bloom pyramid on constrained
        // devices. The direct scene path is also used during ascent and descent.
        if(this.game.quality.level === 1 || this.renderScale <= .8)
            this.renderer.render(this.game.scene, this.game.view.camera)
        else
            this.postProcessing.render()

        if(this.stats)
            this.stats.update()

        if(this.game.monitoring?.stats)
        {
            this.game.rendering.renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER)
            this.game.monitoring.stats.update()
        }
    }
}