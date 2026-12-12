import * as THREE from 'three/webgpu'
import { InteractivePoints } from '../InteractivePoints.js'
import { ACTIVITY_ROUTES, REGIONAL_DISCOVERIES } from './FrontierLayout.js'

export function passedGate(previous, current, gate, radius, height = -Infinity)
{
    const dx = current.x - previous.x
    const dz = current.z - previous.z
    const length = dx * dx + dz * dz
    // Ignore discontinuities from fast travel or a reset.
    const t = length > 0 && length < 400
        ? THREE.MathUtils.clamp(((gate.x - previous.x) * dx + (gate.z - previous.z) * dz) / length, 0, 1)
        : 1
    return Math.hypot(previous.x + t * dx - gate.x, previous.z + t * dz - gate.z) <= radius
        && THREE.MathUtils.lerp(previous.y, current.y, t) >= height
}

export class FrontierActivities
{
    constructor(game)
    {
        this.game = game
        this.active = null
        this.best = new Map()
        this.discoveries = new Set()
        try
        {
            const saved = JSON.parse(globalThis.localStorage?.getItem('infiniverse-regional-discoveries') ?? '[]')
            if(Array.isArray(saved))
                this.discoveries = new Set(saved.filter(id => Object.hasOwn(REGIONAL_DISCOVERIES, id)))
        }
        catch {}
        this.previous = new THREE.Vector3()
        this.panel = game.domElement.querySelector('.js-frontier-activity')
        this.text = this.panel.querySelector('span')
        this.retry = this.panel.querySelector('button')
        this.retry.addEventListener('click', () => {
            if(this.resultSite && this.game.inputs.filters.has('wandering'))
                this.start(this.resultSite)
        })
        game.inputs.events.on('respawn', action => {
            if(action.active && this.active)
                this.stop('Run ended. Return to the start to retry.')
        })
    }

    notify(message, site = null)
    {
        this.text.textContent = message
        this.panel.hidden = false
        this.resultSite = site
        this.retry.hidden = !site
        this.visibleUntil = this.game.ticker.elapsed + 9
    }

    attach(site)
    {
        const { definition, start } = site
        const route = site.route ?? ACTIVITY_ROUTES[definition.id]
        site.points.push(this.game.interactivePoints.create(
            (site.activityStart ?? start).clone().add(new THREE.Vector3(0, 1.7, 0)),
            route?.label ?? 'Crate chain challenge',
            InteractivePoints.ALIGN_LEFT,
            InteractivePoints.STATE_CONCEALED,
            () => {
                if(this.game.inputs.filters.has('wandering') && !this.active)
                    this.start(site)
            },
            () => this.game.inputs.interactiveButtons.addItems(['interact']),
            () => this.game.inputs.interactiveButtons.removeItems(['interact']),
            () => this.game.inputs.interactiveButtons.removeItems(['interact'])
        ))
    }

    discover(id)
    {
        const discovery = REGIONAL_DISCOVERIES[id]
        if(!this.discoveries.has(id))
        {
            this.discoveries.add(id)
            try
            {
                globalThis.localStorage?.setItem('infiniverse-regional-discoveries', JSON.stringify([...this.discoveries]))
            }
            catch {}
            this.notify(`Discovered ${discovery.label} · ${this.discoveries.size}/${Object.keys(REGIONAL_DISCOVERIES).length} found`)
        }
        else
            this.notify(discovery.description)
    }

    start(site)
    {
        if(this.active)
            this.stop('')
        const { definition, start } = site
        this.disarmPending(site.freeHazards)
        for(const item of site.barriers ?? [])
            this.game.world.breakableScenery.resetItem(item)
        for(const hazard of site.hazards)
        {
            hazard.spent = false
            hazard.delay = null
            hazard.mesh.visible = true
            hazard.marker.visible = false
        }
        const launch = site.activityStart ?? start
        this.game.physicalVehicle.moveTo(launch.clone().add(new THREE.Vector3(0, 1.05, 0)), site.activityHeading ?? definition.heading)
        this.previous.copy(launch)
        const route = site.route ?? ACTIVITY_ROUTES[definition.id]
        this.active = { site, time: 0, limit: route?.limit ?? 35, index: 0, intro: 2.5 }
        this.resultSite = null
        this.retry.hidden = true
        for(const [i, gate] of site.gates.entries())
            gate.marker.visible = i === 0
        this.notify(route?.hint ?? 'Follow the two rows of crates across the yard. Get close, then keep moving to start each chain.')
    }

    stop(message, retry = false)
    {
        const site = this.active?.site
        for(const gate of site?.gates ?? [])
            gate.marker.visible = false
        this.disarmPending(site?.hazards)
        this.active = null
        if(message)
            this.notify(message, retry ? site : null)
        else
            this.panel.hidden = true
    }

    disarmPending(hazards = [])
    {
        for(const hazard of hazards)
        {
            hazard.delay = null
            hazard.marker.visible = false
        }
    }

    unload(site)
    {
        if(this.active?.site === site)
            this.stop('Run ended. Return to the start to retry.')
        if(this.resultSite === site)
        {
            this.resultSite = null
            this.retry.hidden = true
        }
    }

    update(position)
    {
        const run = this.active
        if(!run)
        {
            if(this.game.ticker.elapsed > this.visibleUntil)
            {
                this.panel.hidden = true
                this.resultSite = null
            }
            this.previous.copy(position)
            return
        }

        if(!this.game.inputs.filters.has('wandering'))
        {
            this.previous.copy(position)
            return
        }
        const { site } = run
        const { definition, gates, hazards } = site
        run.time += this.game.ticker.delta
        const total = gates.length || hazards.length
        if(Math.hypot(position.x - definition.x, position.z - definition.z) > definition.radius + 19)
        {
            this.stop('You left the course.', true)
        }
        else if(run.time >= run.limit)
        {
            this.stop('Time’s up.', true)
        }
        else
        {
            const gate = gates[run.index]
            const contacts = this.game.physicalVehicle.wheels?.inContactCount
            const previous = gate?.stop ? position : this.previous
            const stopped = !gate?.stop || (contacts > 0 && this.game.physicalVehicle.xzSpeed < 1)
            if(gate && stopped && (!gate.barrier || gate.barrier.broken) && (!gate.airborne || contacts === 0)
                && (!gate.landing || contacts > 0) && passedGate(previous, position, gate.position, gate.radius, gate.height))
            {
                gate.marker.visible = false
                run.index++
                if(gates[run.index])
                    gates[run.index].marker.visible = true
            }
            if(hazards.length)
                run.index = hazards.reduce((count, hazard) => count + Number(hazard.spent), 0)

            if(run.index === total)
            {
                const best = Math.min(this.best.get(definition.id) ?? Infinity, run.time)
                this.best.set(definition.id, best)
                const result = site.route?.delivery ? 'Delivered' : 'Complete'
                this.stop(`${result} in ${run.time.toFixed(1)}s · Best ${best.toFixed(1)}s`, true)
            }
            else if(run.time > run.intro)
            {
                const remaining = Math.ceil(run.limit - run.time)
                const objective = hazards.length ? 'Crates' : 'Gates'
                const next = gates[run.index]
                const hint = next?.stop ? ' · Stop to unload' : next?.barrier && !next.barrier.broken ? ' · Break through the barrier'
                    : next?.height > -Infinity ? ' · Jump the crest' : next?.landing ? ' · Land at the finish' : ''
                this.text.textContent = `${objective} ${run.index}/${total} · ${remaining}s left${hint}`
            }
        }
        this.previous.copy(position)
    }
}
