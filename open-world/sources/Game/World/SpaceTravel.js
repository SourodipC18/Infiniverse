import * as THREE from 'three/webgpu'
import { OrbitalFlight, TRANSFER_LENGTH } from './OrbitalFlight.js'
import { GATEWAYS } from './FrontierLayout.js'

const ASCENT_SECONDS = 4

export function launchGateway(x, z)
{
    return GATEWAYS.find(gate => {
        if(gate.road.id !== 'east') return false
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
    }

    get active() { return this.mode !== 'home' }

    eligibleGate()
    {
        const { inputs, player, world } = this.game
        if(!inputs.filters.has('wandering') || player.state !== 1 || world.floor.streamedTerrain.frontier.sites.activities.active)
            return null
        return launchGateway(player.position.x, player.position.z)
    }

    groundPrompt()
    {
        if(this.active) return
        const gate = this.eligibleGate()
        this.panel.hidden = !gate
        if(gate) this.message(gate.name, 'Launch · E')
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
        else if(this.mode !== 'descent')
            this.beginDescent()
    }

    launch(gate)
    {
        const { world, inputs, physicalVehicle, view } = this.game
        this.gate = gate
        this.mode = 'ascent'
        this.lift = 0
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
        this.mode = 'descent'
        this.message('Returning to ' + this.gate.name, '')
    }

    finishLanding()
    {
        const { physicalVehicle, inputs } = this.game
        this.chassis.position.copy(this.origin)
        this.chassis.quaternion.copy(this.originalRotation)
        physicalVehicle.moveTo(this.origin, this.gate.heading + Math.PI)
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
        if(this.mode === 'descent')
        {
            this.lift = Math.max(0, this.lift - dt / ASCENT_SECONDS)
            if(this.lift === 0) { this.finishLanding(); return }
        }
        if(this.mode === 'ascent')
        {
            this.lift = Math.min(1, this.lift + dt / ASCENT_SECONDS)
            if(this.lift === 1) this.enterOrbit()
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
        ctx.strokeStyle = '#a4b9d1'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(start, mid)
        ctx.lineTo(start + span, mid)
        ctx.stroke()
        for(const [x, r, color] of [[start, 14, '#82af99'], [start + span, 20, '#d39681'], [start + span * progress, 7, '#fff3b7']])
        {
            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(x, mid, r, 0, 2 * Math.PI)
            ctx.fill()
        }
        this.mapPlace.textContent = 'Orbital transfer'
        this.mapDistance.hidden = false
        this.mapDistance.textContent = ((1 - progress) * TRANSFER_LENGTH / 1000).toFixed(2) + ' km to orbit'
    }

    arrive()
    {
        this.beginDescent()
    }

    enterOrbit()
    {
        this.mode = 'orbit'
        this.flight ??= new OrbitalFlight()
        this.flight.start()
        this.message('Orbital transfer · Steer, brake or boost', 'Abort · E')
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
        this.chassis.rotation.y = this.gate.heading
        this.chassis.rotation.z = t * 0.28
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
