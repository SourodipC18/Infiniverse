import { SOLAR } from './SolarSystem.js'

export class SolarChart
{
    constructor(travel)
    {
        this.travel = travel
        const root = travel.game.domElement
        this.trigger = root.querySelector('.solar-trigger')
        this.dialog = root.querySelector('.solar-chart')
        this.grid = this.dialog.querySelector('.solar-grid')
        this.trigger.onclick = () => {
            this.trigger.blur()
            this.open()
        }
        this.dialog.querySelector('.solar-close').onclick = () => this.dialog.close()
        this.dialog.onclick = e => {
            if(e.target === this.dialog) this.dialog.close()
        }
        for(const [id, world] of Object.entries(SOLAR)) {
            const tile = document.createElement('button')
            tile.type = 'button'
            tile.dataset.planet = id
            tile.style.setProperty('--base', world.ground)
            tile.style.setProperty('--lit', world.ridges)
            tile.innerHTML = '<i aria-hidden="true"></i><span>' + world.name + '<small></small></span>'
            tile.onclick = () => this.select(id)
            this.grid.append(tile)
        }
        for(const button of this.dialog.querySelectorAll('[data-flight]')) {
            button.onclick = () => {
                this.dialog.close()
                this.travel.departSolar(this.selected, button.dataset.flight === 'express')
            }
        }
        // Keep keystrokes inside the native dialog, including Space/Enter on buttons.
        window.addEventListener('keydown', e => {
            if(this.dialog.open) {
                e.stopImmediatePropagation()
                if(e.code === 'KeyP' && !e.repeat) this.dialog.close()
            } else if(e.code === 'KeyP' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
                this.open()
            }
        }, true)
        this.refresh()
    }

    refresh()
    {
        const { id } = this.travel.island
        const world = SOLAR[id]
        this.trigger.dataset.world = id
        this.trigger.style.setProperty('--base', world.ground)
        this.trigger.style.setProperty('--lit', world.ridges)
        this.trigger.querySelector('span').textContent = world.name
        this.trigger.setAttribute('aria-label', 'Open solar system from ' + world.name + ' (P)')
    }

    open()
    {
        if(this.dialog.open || !this.travel.canLaunch()) return
        const { id, visited } = this.travel.island
        this.dialog.querySelector('.solar-progress').textContent = this.travel.island.complete
            ? '✓ Tour complete' : visited.size + ' / ' + Object.keys(SOLAR).length + ' visited'
        for(const tile of this.grid.children) {
            const key = tile.dataset.planet
            tile.disabled = key === id
            tile.querySelector('small').textContent = key === id ? 'You are here' : SOLAR[key].region
            tile.classList.toggle('visited', visited.has(key))
        }
        this.select(this.travel.island.nextDestination)
        this.dialog.showModal()
        this.grid.querySelector('[aria-pressed=true]').focus({ preventScroll: true })
    }

    select(id)
    {
        this.selected = id
        for(const tile of this.grid.children)
            tile.setAttribute('aria-pressed', String(tile.dataset.planet === id))
        this.dialog.querySelector('.solar-target').textContent = SOLAR[this.travel.island.id].name +
            ' → ' + SOLAR[id].name + '  ·  ' + SOLAR[id].gravity.toFixed(2) + '× gravity'
    }
}
