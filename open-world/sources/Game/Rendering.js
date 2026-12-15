import * as THREE from 'three/webgpu'
import { pass } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { Game } from './Game.js'
import { Inspector } from 'three/addons/inspector/Inspector.js'

export class Rendering
{
    constructor()
    {
        this.game = Game.getInstance()
        this.renderScale = 1
        this.reducedEffects = false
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
            // Keep the direct path single-sampled. High quality resolves its
            // antialiasing in the scene pass, before bloom is composited.
            antialias: false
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

        const scenePass = pass(this.game.scene, this.game.view.camera, {
            samples: this.game.viewport.pixelRatio < 2 ? 4 : 0
        })
        const scenePassColor = scenePass.getTextureNode('output')

        this.bloomPass = bloom(scenePassColor)
        this.bloomPass._nMips = this.game.quality.level === 0 ? 3 : 2
        this.bloomPass.threshold.value = 1
        this.bloomPass.strength.value = 0.17
        this.bloomPass.smoothWidth.value = 1

        // Preserve the original pixels across the entire view, including the
        // road ahead. Only bright highlights contribute a glow.
        this.postProcessing.outputNode = scenePassColor.add(this.bloomPass)
        this.game.quality.events.on('change', () => {
            this.renderScale = 1
            this.reducedEffects = false
            this.frameStart = this.fastWindows = 0
            this.resize()
        })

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
        // Loading, fast travel and orbital scenes are not representative of
        // the driving workload. Start a fresh sample when driving resumes.
        if(!this.game.spaceTravel || this.game.spaceTravel.active || this.game.player.respawnPending ||
            !this.frameStart || time - this.frameStart > 4000) {
            this.frameStart = time
            this.frameCount = this.fastWindows = 0
            return
        }
        this.frameCount++
        const elapsed = time - this.frameStart
        if(elapsed < 1800) return
        const frameTime = elapsed / this.frameCount
        this.frameCount = 0
        this.frameStart = time
        this.fastWindows = frameTime < 17.8 ? this.fastWindows + 1 : 0

        // Spend the first step on cheaper effects instead of stretching a
        // smaller image. Keep the existing safety floor for slow devices.
        const low = this.game.quality.level === 1
        let scale = this.renderScale
        let reduced = this.reducedEffects
        if(frameTime > 23) {
            if(low || reduced || frameTime > 33) scale = Math.max(.7, scale - .1)
            reduced = true
        } else if(this.fastWindows >= 3) {
            if(scale < 1) scale = Math.min(1, scale + .05)
            else reduced = false
            this.fastWindows = 0
        }
        scale = Math.round(scale * 100) / 100
        if(this.renderScale !== scale || this.reducedEffects !== reduced) {
            this.renderScale = scale
            this.reducedEffects = reduced
            this.resize()
        }
    }

    resize()
    {
        const { width, height, pixelRatio } = this.game.viewport
        const low = this.game.quality.level === 1
        const limit = Math.sqrt((low ? 1100000 : 2100000) / Math.max(1, width * height))
        const ratio = Math.min(pixelRatio, low ? 1 : 1.5, limit) * this.renderScale
        this.game.lighting?.setResolution(this.reducedEffects)
        this.renderer.setDrawingBufferSize(width, height, ratio)
        this.renderer.domElement.style.width = width + 'px'
        this.renderer.domElement.style.height = height + 'px'
    }

    async render()
    {
        // Avoid the full-screen render targets and bloom pyramid on constrained
        // devices. The direct scene path is also used during ascent and descent.
        if(this.game.quality.level === 1 || this.reducedEffects)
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