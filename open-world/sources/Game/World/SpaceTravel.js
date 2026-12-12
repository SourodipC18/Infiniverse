import * as THREE from 'three/webgpu'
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
        this.renderCorridor()
    }

    enterOrbit()
    {
        this.mode = 'orbit'
        this.message('Upper atmosphere', 'Return · E')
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
