import * as THREE from 'three/webgpu'
import { ORBITAL_ROUTES, TRANSFER_LENGTH, laneCenter } from './OrbitalRoutes.js'
import { OrbitalFlight } from './OrbitalFlight.js'
import { CinderSurface, BASIN_RADIUS, LANDMARKS } from './CinderSurface.js'
import { GATEWAYS } from './FrontierLayout.js'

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
        this.panel = game.domElement.querySelector('.orbital-panel')
        this.label = this.panel.querySelector('span')
        this.button = this.panel.querySelector('button')
        this.button.addEventListener('keydown', event => {
            if(event.key === 'Enter') event.preventDefault()
        })
        this.button.onclick = () => this.act()
        game.inputs.addActions([{ name: 'orbitalAction', categories: ['wandering', 'orbital'],
            keys: ['Keyboard.KeyE', 'Keyboard.Enter', 'Gamepad.cross'] }])
        game.inputs.events.on('orbitalAction', action => { if(action.active) this.act() })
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

    eligibleGate()
    {
        const { inputs, player, world } = this.game
        if(!inputs.filters.has('wandering') || player.state !== 1 || player.respawnPending || world.floor.streamedTerrain.frontier.sites.activities.active)
            return null
        const { x, z } = this.game.physicalVehicle.position
        return launchGateway(x, z)
    }

    groundPrompt()
    {
        if(this.active) return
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
        if(crossed) this.launch(gate)
        else this.message(gate.name + ' · ' + ORBITAL_ROUTES[gate.road.id].name, 'Launch · E')
    }

    message(status, action)
    {
        if(this.label.textContent !== status) this.label.textContent = status
        if(this.button.textContent !== action) this.button.textContent = action
        this.button.hidden = !action
        this.panel.hidden = false
    }

    act()
    {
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
        {
            if(this.atPad()) {
                this.homeward = true
                this.mode = 'planetAscent'
                this.lift = 0
                this.surface.state.speed = 0
                this.message('Leaving Cinder Basin', 'Abort · E')
            }
        }
        else if(this.mode === 'planetAscent' || (this.mode === 'orbit' && this.homeward))
            this.landOnCinder(this.mode === 'orbit')
        else if(this.mode === 'ascent' || this.mode === 'orbit')
            this.beginDescent()
    }

    launch(gate)
    {
        const { world, inputs, physicalVehicle, view } = this.game
        this.approachGate = null
        this.gate = gate
        this.route = ORBITAL_ROUTES[gate.road.id]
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
        this.message('Leaving ' + gate.name, 'Abort · E')
    }

    beginDescent()
    {
        const fromOrbit = this.mode === 'orbit'
        if(fromOrbit) this.blendView()
        this.landingHeading = fromOrbit ? this.gate.heading + Math.PI : this.game.physicalVehicle.yRotation
        this.mode = 'descent'
        this.message('Returning to ' + this.gate.name, '')
    }

    finishLanding()
    {
        const { physicalVehicle, inputs } = this.game
        this.chassis.position.copy(this.origin)
        this.chassis.quaternion.copy(this.originalRotation)
        physicalVehicle.moveTo(this.origin, this.landingHeading)
        physicalVehicle.activate()
        this.mapButton.disabled = false
        this.speedometer.textContent = '0'
        this.game.world.visualVehicle.displayedSpeed = 0
        inputs.filters.delete('orbital')
        inputs.filters.add('wandering')
        this.mode = 'home'
        this.panel.hidden = true
    }

    frame(time)
    {
        const dt = this.previousTime === null ? 0 : Math.min(0.1, (time - this.previousTime) / 1000)
        this.previousTime = time
        this.game.inputs.gamepad.update()
        if(this.mode === 'ascent' || this.mode === 'descent') {
            this.drawTransferMap(this.homeward ? 1 : 0)
            this.mapPlace.textContent = this.gate.name
            const t = THREE.MathUtils.smoothstep(this.lift, 0, 1)
            this.mapDistance.textContent = Math.round(62 * t * t) + ' m above launch'
            const rate = 6 * this.lift * (1 - this.lift) / ASCENT_SECONDS
            this.speedometer.textContent = String(Math.round(3.6 * Math.hypot(40, 124 * t) * rate))
        }
        if(this.mode === 'surface' || this.mode === 'planetLanding' || this.mode === 'planetAscent')
        {
            this.surfaceFrame(dt)
            return
        }
        if(this.mode === 'descent')
        {
            this.lift = Math.max(0, this.lift - dt / ASCENT_SECONDS)
            if(this.lift === 0) { this.finishLanding(); return }
        }
        if(this.mode === 'ascent')
        {
            this.lift = Math.min(1, this.lift + dt / ASCENT_SECONDS)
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
        const hit = this.flight.tick(input, dt)
        if(hit)
            this.message((hit.meteor ? 'Meteor strike' : 'Asteroid impact') + ' · Shields ' + this.flight.state.shields + '/3', 'Abort · E')
        if(this.flight.state.shields === 0)
        {
            this.mode = 'disabled'
            this.flight.state.speed = 0
            this.message('Hull disabled', 'Retry from checkpoint · E')
        }
        this.flight.render(this.game.rendering.renderer, this.game.viewport.ratio, input, dt)
        const { distance, speed } = this.flight.state
        this.speedometer.textContent = String(Math.round(speed * 3.6))
        this.drawTransferMap(distance / TRANSFER_LENGTH)
        if(distance >= TRANSFER_LENGTH) this.arrive()
    }

    drawTransferMap(progress)
    {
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
        this.mapDistance.textContent = ((1 - progress) * TRANSFER_LENGTH / 1000).toFixed(2) + ' km to ' + (this.homeward ? this.gate.name : 'Cinder')
    }

    arrive()
    {
        if(this.homeward) this.beginDescent()
        else this.landOnCinder(true)
    }

    landOnCinder(fromOrbit)
    {
        this.surface ??= new CinderSurface()
        if(fromOrbit) {
            this.blendView()
            this.surface.reset()
            this.lift = 1
        }
        this.mode = 'planetLanding'
        this.message('Descending to Cinder Basin', '')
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
            status = this.surface.tick(input, dt)
            if(status) { this.surfaceNotice = status; this.noticeUntil = this.previousTime + 2200 }
            this.message(this.atPad() ? 'Cinder Basin · Return pad' : this.previousTime < this.noticeUntil
                ? this.surfaceNotice : 'Cinder Basin · Follow the lamps to the survey domes', this.atPad() ? 'Launch home · E' : '')
        }
        else if(this.mode === 'planetLanding')
        {
            this.lift = Math.max(0, this.lift - dt / ASCENT_SECONDS)
            if(!this.lift) this.mode = 'surface'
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
        for(const place of LANDMARKS)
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
        this.mapPlace.textContent = 'Cinder Basin'
        this.mapDistance.hidden = false
        this.mapDistance.textContent = Math.round(Math.hypot(s.x, s.z)) + ' m to return pad'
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
        this.blend.width = Math.min(960, src.width)
        this.blend.height = Math.round(src.height * this.blend.width / src.width)
        this.blend.getContext('2d').drawImage(src, 0, 0, this.blend.width, this.blend.height)
        this.fade?.cancel()
        this.fade = this.blend.animate([{opacity: 1}, {opacity: 0}], { duration: 650, easing: 'ease-out' })
    }

    enterOrbit()
    {
        this.blendView()
        this.mode = 'orbit'
        this.flight ??= new OrbitalFlight()
        this.flight.route = this.route
        this.flight.homeward = this.homeward
        this.flight.start()
        this.message((this.homeward ? this.gate.name : 'Cinder Basin') + ' · Steer clear of debris', 'Abort · E')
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
