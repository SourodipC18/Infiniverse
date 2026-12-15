import * as THREE from 'three/webgpu'
import { ORBITAL_ROUTES, TRANSFER_LENGTH, laneCenter } from './OrbitalRoutes.js'
import { OrbitalFlight } from './OrbitalFlight.js'
import { CinderSurface, prepareGround, BASIN_RADIUS } from './CinderSurface.js'
import { SurveySurface, surveyProfile } from './FrostSurface.js'
import { planetChildren, planetNode, planetRoute } from './PlanetNetwork.js'
import { GATEWAYS } from './FrontierLayout.js'

import { SOLAR } from './SolarSystem.js'
import { SolarIsland } from './SolarIsland.js'
import { SolarChart } from './SolarChart.js'
import { PlanetLife } from './PlanetLife.js'

const ASCENT_SECONDS = 4

export function launchGateway(x, z)
{
    return GATEWAYS.find(gate => {
        const dx = x - gate.x, dz = z - gate.z
        const along = dx * gate.tx + dz * gate.tz
        const across = dz * gate.tx - dx * gate.tz
        return along >= -32 && along <= 5 && Math.abs(across) < 7
    })
}

export class SpaceTravel
{
    constructor(game)
    {
        this.game = game
        this.mode = 'home'
        this.island = new SolarIsland(game)
        this.chart = new SolarChart(this)
        this.departureSound = game.audio.register({ path: 'sounds/swoosh/Swoosh 05.mp3', volume: .28, antiSpam: 0 })
        this.arrivalSound = game.audio.register({ path: 'sounds/reveal/reveal-1.mp3', volume: .2, antiSpam: 0 })
        this.impactSound = game.audio.register({ path: 'sounds/hits/defaults/Impact Soft 03.mp3', volume: .32, antiSpam: 0 })
        this.panel = game.domElement.querySelector('.orbital-panel')
        this.label = this.panel.querySelector('span')
        this.button = this.panel.querySelector('button')
        this.onward = [...this.panel.querySelectorAll('.orbital-onward')]
        this.surveys = new Map()
        this.alienDeaths = new Map()
        this.cached = null
        this.onward.forEach((button, branch) => {
            button.addEventListener('keydown', event => {
                if(event.key === 'Enter') event.stopPropagation()
            })
            button.onclick = () => this.departSurface(branch)
        })
        this.button.addEventListener('keydown', event => {
            if(event.key === 'Enter') event.preventDefault()
        })
        this.button.onclick = () => this.act()
        game.inputs.addActions([{ name: 'orbitalAction', categories: ['wandering', 'orbital'],
            keys: ['Keyboard.KeyE', 'Keyboard.Enter', 'Gamepad.cross'] }])
        game.inputs.events.on('orbitalAction', action => { if(action.active) this.act() })
        for(const [branch, key] of ['F', 'G'].entries()) {
            const name = 'onwardLaunch' + key
            game.inputs.addActions([{ name, categories: ['orbital'], keys: ['Keyboard.Key' + key] }])
            game.inputs.events.on(name, action => { if(action.active) this.departSurface(branch) })
        }
        game.ticker.events.on('tick', () => this.groundPrompt(), 15)
        for(const name of ['left', 'right', 'forward', 'backward', 'boost', 'brake'])
            game.inputs.actions.get(name).categories.push('orbital')
        this.mapButton = game.domElement.querySelector('.js-mini-map')
        this.map = this.mapButton.querySelector('canvas').getContext('2d')
        this.mapPlace = this.mapButton.querySelector('.js-mini-map-place')
        this.mapDistance = this.mapButton.querySelector('.js-mini-map-distance')
        this.speedometer = game.domElement.querySelector('.js-speedometer-value')
        this.camera = new THREE.PerspectiveCamera()
        this.focus = new THREE.Vector3()
        this.eye = new THREE.Vector3()
        this.origin = new THREE.Vector3()
        this.startCamera = new THREE.Vector3()
        this.startRotation = new THREE.Quaternion()
        this.corridorRotation = new THREE.Quaternion()
        this.attitude = new THREE.Euler(0, 0, 0, 'YXZ')
    }

    get active() { return this.mode !== 'home' }

    canLaunch()
    {
        const { inputs, player, world } = this.game
        if(!inputs.filters.has('wandering') || player.state !== 1 || player.respawnPending || world.floor.streamedTerrain.frontier.sites.activities.active)
            return false
        return !this.active
    }

    departSolar(target, express = false, gateway = this.eligibleGate())
    {
        if(!this.canLaunch() || !Object.hasOwn(SOLAR, target) || target === this.island.id) return
        const departure = this.island.id
        const heading = this.game.physicalVehicle.yRotation
        const gate = gateway ?? {
            name: SOLAR[departure].name, road: { id: SOLAR[target].route },
            heading, tx: Math.cos(heading), tz: -Math.sin(heading)
        }
        // Both endpoints are instances of the streamed island. "home" keeps
        // the legacy survey generator out of these transfers.
        this.solarTrip = { target, express }
        this.launch(gate)
        this.to = 'home'
        this.route = ORBITAL_ROUTES[SOLAR[target].route]
        this.message('Leaving ' + SOLAR[departure].name + ' for ' + SOLAR[target].name, 'Abort · E')
    }

    eligibleGate()
    {
        if(!this.canLaunch()) return null
        const { x, z } = this.game.physicalVehicle.position
        return launchGateway(x, z)
    }

    groundPrompt()
    {
        if(this.active) return
        this.chart.trigger.hidden = !this.canLaunch()
        const gate = this.eligibleGate()
        this.panel.hidden = !gate
        if(!gate) {
            this.approachGate = null
            return
        }
        const { x, z } = this.game.player.position
        const along = (x - gate.x) * gate.tx + (z - gate.z) * gate.tz
        const crossed = this.approachGate === gate && this.previousAlong < 0 && along >= 0
        this.approachGate = gate
        this.previousAlong = along
        const next = this.island.nextDestination
        if(crossed) this.departSolar(next, false, gate)
        else this.message(gate.name + ' · Drive through to ' + SOLAR[next].name, 'Cinder Basin · E')
    }

    message(status, action)
    {
        if(this.label.textContent !== status) this.label.textContent = status
        if(this.button.textContent !== action) this.button.textContent = action
        this.button.hidden = !action
        const showRoutes = this.mode === 'surface' && this.atPad()
        this.onward.forEach((button, branch) => {
            button.hidden = !showRoutes
            if(!showRoutes) return
            const child = this.children[branch]
            const text = (this.surveys.has(child.id) ? 'Revisit ' : 'Launch to ') + child.name + (branch ? ' · G' : ' · F')
            if(button.textContent !== text) button.textContent = text
        })
        this.panel.hidden = false
    }

    act()
    {
        if(this.chart?.dialog.open) return
        if(!this.active)
        {
            const gate = this.eligibleGate()
            if(gate) this.launch(gate)
        }
        else if(this.mode === 'disabled')
        {
            const checkpoint = this.flight.state.distance >= TRANSFER_LENGTH / 2 ? TRANSFER_LENGTH / 2 : 0
            this.flight.start(checkpoint)
            this.mode = 'orbit'
            this.message('Transfer resumed · Shields restored', 'Abort · E')
        }
        else if(this.mode === 'surface')
            this.departSurface()
        else if(this.mode === 'planetAscent' || this.mode === 'orbit' || this.mode === 'ascent')
        {
            if(this.from === 'home') this.beginDescent()
            else this.landOnSurface(this.from, this.mode === 'orbit')
        }
    }

    worldName(id)
    {
        if(this.solarTrip) return SOLAR[this.solarTrip.target].name
        return id === 'home' ? this.gate.name : planetNode(id).name
    }

    departSurface(branch)
    {
        if(this.mode !== 'surface' || !this.atPad()) return
        const destination = this.children[branch]
        this.from = this.surfaceId
        this.to = destination?.id ?? this.node.parentId
        this.homeward = !destination
        this.route = this.to === 'home' ? ORBITAL_ROUTES[this.gate.road.id] : planetRoute(destination ?? this.node)
        this.mode = 'planetAscent'
        this.lift = 0
        this.surface.state.speed = 0
        this.departureSound.play()
        this.message('Leaving ' + this.surface.name, 'Abort · E')
    }

    launch(gate)
    {
        const { world, inputs, physicalVehicle, view } = this.game
        if(this.cached && this.cachedLevel !== this.game.quality.level) {
            this.cached.surface.dispose()
            this.cached = null
        }
        this.approachGate = null
        this.gate = gate
        this.route = ORBITAL_ROUTES[gate.road.id]
        this.from = 'home'
        this.to = 'cinder'
        this.homeward = false
        this.mode = 'ascent'
        this.lift = 0
        this.landingHeading = gate.heading
        this.previousTime = null
        this.chassis = world.visualVehicle.parts.chassis
        this.origin.copy(this.chassis.position)
        this.originalRotation = this.chassis.quaternion.clone()
        this.startCamera.copy(view.camera.position)
        this.startRotation.copy(view.camera.quaternion)
        this.camera.copy(view.camera, false)
        this.camera.far = 600
        this.camera.updateProjectionMatrix()
        this.mapButton.disabled = true
        physicalVehicle.deactivate()
        world.explosiveCrates.clearMeteor()
        inputs.filters.delete('wandering')
        inputs.filters.add('orbital')
        this.departureSound.play()
        this.message('Leaving ' + gate.name, 'Abort · E')
    }

    beginDescent(arrived = false)
    {
        this.discardDestination()
        const fromOrbit = this.mode === 'orbit'
        if(fromOrbit) this.blendView()
        this.landingHeading = fromOrbit ? this.gate.heading + Math.PI : this.game.physicalVehicle.yRotation
        this.route = ORBITAL_ROUTES[this.gate.road.id]
        this.mode = 'descent'
        if(this.solarTrip) {
            if(arrived) {
                // Always descend into the populated hub, even after a highway launch.
                // Move both streaming windows together before drawing the landing.
                const { view, physicalVehicle, player, respawns, world } = this.game
                const spawn = respawns.getDefault()
                this.landingHeading = spawn.rotation
                this.startCamera.sub(this.origin)
                this.origin.copy(spawn.position)
                this.origin.y = world.floor.streamedTerrain.triangleHeightAt(this.origin.x, this.origin.z) + 1
                this.startCamera.add(this.origin)
                physicalVehicle.moveTo(this.origin, this.landingHeading)
                player.position.copy(this.origin)
                view.focusPoint.isTracking = true
                view.focusPoint.trackedPosition.copy(this.origin)
                view.focusPoint.position.copy(this.origin)
                view.focusPoint.smoothedPosition.copy(this.origin)
                view.optimalArea.position.copy(this.origin)
                world.floor.streamedTerrain.update()
                const wasComplete = this.island.complete
                this.island.apply(this.solarTrip.target)
                this.solarTrip.completedTour = !wasComplete && this.island.complete
                this.chart.refresh()
            }
            else this.landingHeading = this.game.physicalVehicle.yRotation
            this.message((arrived ? 'Landing on ' : 'Returning to ') + SOLAR[this.island.id].name, '')
        } else this.message('Returning to ' + this.gate.name, '')
    }

    finishLanding()
    {
        const { physicalVehicle, inputs } = this.game
        this.chassis.position.copy(this.origin)
        this.chassis.quaternion.setFromEuler(this.attitude.set(0, this.landingHeading, 0))
        physicalVehicle.moveTo(this.origin, this.landingHeading)
        physicalVehicle.activate()
        this.mapButton.disabled = false
        this.speedometer.textContent = '0'
        this.game.world.visualVehicle.displayedSpeed = 0
        inputs.filters.delete('orbital')
        inputs.filters.add('wandering')
        this.mode = 'home'
        if(this.solarTrip) this.arrivalSound.play()
        if(this.solarTrip?.completedTour) {
            // Wait for the ground clock to resume before starting the notification.
            this.game.ticker.wait(1, () => {
                this.island.frontier.sites.activities.notify('Solar tour complete · All 8 planets and the Sun visited!')
                this.game.world.confetti.pop()
            })
        }
        this.solarTrip = null
        this.panel.hidden = true
        if(this.surface) this.cacheSurface()
        this.surface = null
    }

    frame(time)
    {
        const dt = this.previousTime === null ? 0 : Math.min(0.1, (time - this.previousTime) / 1000)
        this.previousTime = time
        this.game.inputs.gamepad.update()
        const duration = this.solarTrip?.express ? 1.65 : ASCENT_SECONDS
        if(this.mode === 'ascent' || this.mode === 'descent') {
            this.drawTransferMap(this.mode === 'descent' ? 1 : 0)
            this.mapPlace.textContent = this.solarTrip ? SOLAR[this.island.id].name : this.gate.name
            const t = THREE.MathUtils.smoothstep(this.lift, 0, 1)
            this.mapDistance.textContent = Math.round(62 * t * t) + ' m above launch'
            const rate = 6 * this.lift * (1 - this.lift) / duration
            this.speedometer.textContent = String(Math.round(3.6 * Math.hypot(40, 124 * t) * rate))
        }
        if(this.mode === 'surface' || this.mode === 'planetLanding' || this.mode === 'planetAscent')
        {
            this.surfaceFrame(dt)
            return
        }
        if(this.mode === 'descent')
        {
            this.lift = Math.max(0, this.lift - dt / duration)
            if(this.lift === 0) { this.finishLanding(); return }
        }
        if(this.mode === 'ascent')
        {
            this.lift = Math.min(1, this.lift + dt / duration)
            if(this.lift === 1) { this.renderCorridor(); this.enterOrbit() }
        }
        if(this.mode === 'disabled')
        {
            this.flight.render(this.game.rendering.renderer, this.game.viewport.ratio, {}, dt)
            return
        }
        if(this.mode === 'orbit')
        {
            this.fly(dt)
            return
        }
        this.renderCorridor()
    }

    controls()
    {
        const { inputs, player } = this.game
        const down = name => inputs.actions.get(name).active
        const touch = new Set(player.hovercraftTouch.values())
        const steer = Number(down('right') || touch.has('right')) - Number(down('left') || touch.has('left'))
        return { steer: steer || inputs.gamepad.joysticks.left.safeX || 0,
            boost: down('boost') || touch.has('boost'), drive: down('forward') || touch.has('drive'),
            reverse: down('backward') || touch.has('reverse'),
            brake: down('backward') || down('brake') || touch.has('reverse') }
    }

    fly(dt)
    {
        const input = this.controls()
        this.prepareDestination()
        const express = this.solarTrip?.express
        const hit = express ? null : this.flight.tick(input, dt)
        if(express) {
            const state = this.flight.state
            state.speed = TRANSFER_LENGTH / 3.7
            state.distance = Math.min(TRANSFER_LENGTH, state.distance + dt * state.speed)
        }
        if(hit) {
            this.impactSound.play()
            this.message((hit.meteor ? 'Meteor strike' : 'Asteroid impact') + ' · Shields ' + this.flight.state.shields + '/3', 'Abort · E')
        }
        if(this.flight.state.shields === 0)
        {
            this.mode = 'disabled'
            this.flight.state.speed = 0
            this.message('Hull disabled', 'Retry from checkpoint · E')
        }
        this.flight.render(this.game.rendering.renderer, this.game.viewport.ratio, input, dt)
        const { distance, speed } = this.flight.state
        this.speedometer.textContent = express ? '—' : String(Math.round(speed * 3.6))
        this.drawTransferMap(distance / TRANSFER_LENGTH)
        if(distance >= TRANSFER_LENGTH) this.arrive()
    }

    drawTransferMap(progress)
    {
        if(this.previousTime - this.lastMapDraw < 50 && this.lastMapMode === this.mode) return
        this.lastMapDraw = this.previousTime
        this.lastMapMode = this.mode
        const ctx = this.map, size = ctx.canvas.width
        ctx.fillStyle = '#17172d'
        ctx.fillRect(0, 0, size, size)
        const start = size * .14, span = size * .72, mid = size / 2
        ctx.strokeStyle = this.route.light
        ctx.lineWidth = 3
        ctx.beginPath()
        const pathY = t => mid + (laneCenter(this.route, TRANSFER_LENGTH * t) - laneCenter(this.route, 0)) * size / 1300
        for(let i = 0; i <= 64; i++) {
            const t = i / 64
            if(i === 0) ctx.moveTo(start, pathY(0))
            else ctx.lineTo(start + span * t, pathY(t))
        }
        ctx.stroke()
        for(const [x, r, color] of [[start, 14, '#82af99'], [start + span, 20, '#d39681'], [start + span * (this.homeward ? 1 - progress : progress), 7, '#fff3b7']])
        {
            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(x, pathY((x - start) / span), r, 0, 2 * Math.PI)
            ctx.fill()
        }
        this.mapPlace.textContent = this.route.name
        this.mapDistance.hidden = false
        this.mapDistance.textContent = ((1 - progress) * TRANSFER_LENGTH / 1000).toFixed(2) + ' km to ' + this.worldName(this.to)
    }

    prepareDestination()
    {
        if(this.to === 'home' || this.cached?.id === this.to || this.pending?.surface) return
        if(!this.pending) {
            this.cached?.surface.dispose()
            this.cached = null
            const node = planetNode(this.to)
            const profile = this.to === 'cinder' ? {} : surveyProfile(node)
            this.pending = { node, work: prepareGround(profile, this.game.quality.level === 1), scanned: this.surveys.get(this.to) ?? new Set() }
        }
        const pending = this.pending
        const batch = pending.work.next()
        if(batch.done) {
            pending.surface = pending.node.id === 'cinder' ? new CinderSurface({}, batch.value)
                : new SurveySurface(pending.node, pending.scanned, batch.value)
            this.populate(pending.surface, pending.node)
            pending.work = null
        }
    }

    populate(surface, node)
    {
        const frontier = this.game.world?.floor?.streamedTerrain?.frontier
        surface.life = new PlanetLife(surface, node, frontier, this.game.quality.level === 1, this.alienDeaths)
    }

    discardDestination()
    {
        this.pending?.work?.return()
        this.pending?.surface?.dispose()
        this.pending = null
    }

    cacheSurface()
    {
        this.cached?.surface.dispose()
        this.cachedLevel = this.game.quality.level
        this.cached = { id: this.surfaceId, surface: this.surface }
    }

    arrive()
    {
        if(this.to === 'home') this.beginDescent(true)
        else this.landOnSurface(this.to, true)
    }

    landOnSurface(id, fromOrbit)
    {
        if(fromOrbit) this.blendView()
        const prepared = this.pending?.node.id === id && this.pending.surface ? this.pending : null
        if(prepared) this.pending = null
        else this.discardDestination()
        if(!this.surface || id !== this.surfaceId) {
            const cached = this.cached?.id === id ? this.cached.surface : null
            if(cached) this.cached = null
            if(this.surface) this.cacheSurface()
            this.node = planetNode(id)
            this.children = planetChildren(id)
            if(!this.surveys.has(id)) this.surveys.set(id, prepared?.scanned ?? new Set())
            const lowDetail = this.game.quality.level === 1
            this.surface = cached ?? prepared?.surface ?? (id === 'cinder' ? new CinderSurface({ lowDetail })
                : new SurveySurface(this.node, this.surveys.get(id), undefined, lowDetail))
            if(!this.surface.life) this.populate(this.surface, this.node)
            this.surfaceId = id
        }
        this.noticeUntil = 0
        if(fromOrbit) {
            this.surface.reset()
            this.lift = 1
        }
        this.mode = 'planetLanding'
        this.message('Descending to ' + this.surface.name, '')
    }

    atPad()
    {
        const s = this.surface.state
        return Math.hypot(s.x, s.z) < 11 && Math.abs(s.speed) < 5 && s.grounded
    }

    surfaceFrame(dt)
    {
        const input = this.controls()
        let status
        if(this.mode === 'surface')
        {
            // A held flight boost should not fling the craft off the landing pad.
            if(!input.boost) this.releaseBoost = false
            if(this.releaseBoost) input.boost = false
            const oldHit = this.surface.hitTime
            const scanned = this.surface.scanned?.size
            status = this.surface.tick(input, dt)
            if(this.surface.hitTime > oldHit) this.impactSound.play()
            if(this.surface.scanned?.size > scanned) this.arrivalSound.play()
            if(status) { this.surfaceNotice = status; this.noticeUntil = this.previousTime + 2200 }
            const pad = this.atPad()
            const returnLabel = this.node.parentId === 'home' ? 'Launch home · E' : 'Return to ' + this.worldName(this.node.parentId) + ' · E'
            this.message(this.surface.name + ' · ' + (pad ? 'Return pad' : this.previousTime < this.noticeUntil
                ? this.surfaceNotice : this.surface.hint), pad ? returnLabel : '')
        }
        else if(this.mode === 'planetLanding')
        {
            this.lift = Math.max(0, this.lift - dt / ASCENT_SECONDS)
            if(!this.lift) {
                this.mode = 'surface'
                this.releaseBoost = input.boost
                this.arrivalSound.play()
            }
        }
        else this.lift = Math.min(1, this.lift + dt / ASCENT_SECONDS)
        this.surface.render(this.game.rendering.renderer, this.game.viewport.ratio, dt, this.lift, input.brake)
        this.speedometer.textContent = String(Math.round(Math.abs(this.surface.state.speed) * 3.6))
        this.drawSurfaceMap()
        if(this.mode === 'planetAscent' && this.lift === 1) this.enterOrbit()
    }

    drawSurfaceMap()
    {
        const ctx = this.map, size = ctx.canvas.width, mid = size / 2, scale = mid / BASIN_RADIUS
        const s = this.surface.state
        ctx.fillStyle = '#382c3b'
        ctx.fillRect(0, 0, size, size)
        ctx.strokeStyle = '#986d79'
        ctx.beginPath()
        ctx.arc(mid, mid, mid - 1, 0, Math.PI * 2)
        ctx.stroke()
        ctx.font = '15px sans-serif'
        for(const place of this.surface.landmarks)
        {
            const x = mid + place.x * scale, y = mid + place.z * scale
            ctx.fillStyle = place.color
            ctx.fillRect(x - 3, y - 3, 6, 6)
            ctx.fillText(place.name, x + 7, y + 4)
        }
        ctx.save()
        ctx.translate(mid + s.x * scale, mid + s.z * scale)
        ctx.rotate(-s.heading)
        ctx.fillStyle = '#fff3b7'
        ctx.beginPath()
        ctx.moveTo(0, -9); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill()
        ctx.restore()
        this.mapPlace.textContent = this.surface.name
        this.mapDistance.hidden = false
        this.mapDistance.textContent = Math.round(Math.hypot(s.x, s.z)) + ' m to pad' +
            (this.node.depth ? ' · Depth ' + this.node.depth : '')
    }

    // Keep the outgoing camera view visible over the first frames in the next local coordinate system.
    blendView()
    {
        if(!this.blend) {
            this.blend = document.createElement('canvas')
            this.blend.className = 'orbital-blend'
            this.game.canvasElement.after(this.blend)
        }
        const src = this.game.canvasElement
        this.blend.width = Math.min(1440, src.width)
        this.blend.height = Math.round(src.height * this.blend.width / src.width)
        this.blend.getContext('2d').drawImage(src, 0, 0, this.blend.width, this.blend.height)
        this.fade?.cancel()
        const climbing = this.mode === 'planetAscent' || this.mode === 'ascent'
        const scale = climbing ? .89 : 1.18
        this.fade = this.blend.animate([
            { opacity: 1, transform: 'scale(1)' },
            { opacity: .8, offset: .32 },
            { opacity: 0, transform: 'scale(' + scale + ')' }
        ], { duration: 1050, easing: 'ease-in-out' })
    }

    enterOrbit()
    {
        this.blendView()
        this.mode = 'orbit'
        this.flight ??= new OrbitalFlight()
        this.flight.route = this.route
        this.flight.homeward = this.homeward
        const home = this.island?.id ?? 'home'
        this.flight.from = this.from === 'home' ? home : planetNode(this.from).type
        this.flight.to = this.solarTrip?.target ?? (this.to === 'home' ? home : planetNode(this.to).type)
        if(this.solarTrip?.express) this.flight.route = { ...this.route, lanes: [] }
        this.flight.start()
        this.departureSound.play()
        this.message(this.worldName(this.to) + (this.solarTrip?.express ? ' · Autopilot' : ' · Steer clear of debris'), 'Abort · E')
    }

    renderCorridor()
    {
        const { tx, tz } = this.gate
        const t = THREE.MathUtils.smoothstep(this.lift, 0, 1)
        this.focus.copy(this.origin)
        this.focus.x += tx * 40 * t
        this.focus.z += tz * 40 * t
        this.focus.y += 62 * t * t
        this.chassis.position.copy(this.focus)
        this.corridorRotation.setFromEuler(this.attitude.set(0, this.gate.heading, t * .28))
        if(this.mode === 'descent')
            this.chassis.quaternion.setFromEuler(this.attitude.set(0, this.landingHeading, 0))
        else this.chassis.quaternion.copy(this.originalRotation)
        this.chassis.quaternion.slerp(this.corridorRotation, t)
        this.eye.copy(this.focus)
        this.eye.x -= tx * 13
        this.eye.z -= tz * 13
        this.eye.y += 4.5
        this.camera.position.lerpVectors(this.startCamera, this.eye, t)
        this.camera.lookAt(this.focus)
        this.camera.quaternion.slerp(this.startRotation, 1 - t)
        this.camera.aspect = this.game.viewport.ratio
        this.camera.updateProjectionMatrix()
        this.game.rendering.renderer.render(this.game.scene, this.camera)
    }
}
