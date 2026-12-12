import { clamp } from 'three/src/math/MathUtils.js'
import { Game } from './Game.js'
import { DESTINATIONS, DRIVING_ROUTES, GATEWAYS, nearestRoad } from './World/FrontierLayout.js'
import { HighwayMap } from './World/HighwayMap.js'
import { MiniMap } from './World/MiniMap.js'

export class Map
{
    constructor()
    {
        this.game = Game.getInstance()

        this.initiated = false
        this.modal = this.game.modals.items.get('map')
        this.element = this.modal.element.querySelector('.js-map-container')

        this.setTrigger()
        this.setInputs()
        this.miniMap = new MiniMap(this.game, () => this.game.modals.open('map'))

        this.modal.events.on('open', () =>
        {
            if(!this.initiated)
                this.init()

            const { x, z } = this.game.player.position
            const outside = this.game.world.floor.streamedTerrain.isOutside(x, z)
            this.setMapView(outside)
            this.texture.update()
        })
    }

    init()
    {
        this.initiated = true
        
        this.setLocations()
        this.setDestinations()
        this.setPlayer()
        this.setTexture()
        this.highwayMap = new HighwayMap(this.element)
        this.mapViewButton = this.modal.element.querySelector('.js-highway-map-toggle')
        this.mapViewButton.addEventListener('click', () => this.setMapView(!this.showHighways))
        this.driveButton = this.element.querySelector('.js-drive-route-toggle')
        this.driveButton.addEventListener('click', () => {
            if(this.driveDestination)
                this.driveDestination = null
            else
                this.pickingRoute = !this.pickingRoute
            this.updateDriveControls()
            this.setMapView(true)
        })

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 14)
    }

    setMapView(showHighways)
    {
        this.showHighways = showHighways
        this.element.classList.toggle('shows-highways', showHighways)
        this.highwayMap.canvas.hidden = !showHighways
        this.mapViewButton.textContent = showHighways ? 'Island map' : 'Highway map'
        this.update()
    }

    setLocations()
    {
        this.locations = {}
        this.locations.items = [
            { name: 'Achievements', respawnName: 'achievements', offset: { x: 0, y: -0.01 } },
            { name: 'Altar', respawnName: 'altar', offset: { x: 0, y: -0.05 } },
            { name: 'Behind<br /> the scene', respawnName: 'behindTheScene', offset: { x: 0.01, y: 0 } },
            { name: 'Bowling', respawnName: 'bowling', offset: { x: -0.08, y: 0.03 } },
            { name: 'Circuit', respawnName: 'circuit', offset: { x: -0.08, y: -0.05 } },
            { name: 'Cookie', respawnName: 'cookie', offset: { x: -0.02, y: -0.01 } },
            { name: 'Landing', respawnName: 'landing', offset: { x: 0.02, y: 0 } },
        ]

        for(const item of this.locations.items)
        {
            const respawn = this.game.respawns.getByName(item.respawnName)
            const mapPosition = this.worldToMap(respawn.position)

            // HTML
            const html = /* html */`
                <div class="pin"></div>
                <div class="name-container">
                    <div class="name">${item.name}</div>
                </div>
            `

            const element = document.createElement('div')
            element.classList.add('location')
            element.innerHTML = html
            element.style.left = `${(mapPosition.x + item.offset.x)* 100}%`
            element.style.top = `${(mapPosition.y + item.offset.y)* 100}%`
            element.style.zIndex = Math.round(mapPosition.y * 1000)
            
            this.element.append(element)

            element.addEventListener('click', () =>
            {
                this.game.player.respawn(item.respawnName, () =>
                {
                    this.game.view.focusPoint.isTracking = true
                })
                this.game.modals.close()
            })
        }
    }
    
    setDestinations()
    {
        const list = this.element.querySelector('.js-destination-list')
        for(const definition of [...DESTINATIONS, ...GATEWAYS])
        {
            const button = document.createElement('button')
            button.type = 'button'
            button.textContent = definition.road ? `${definition.name} · 2.00 km` : definition.name
            button.dataset.destination = definition.id
            button.addEventListener('click', () =>
            {
                if(this.pickingRoute)
                {
                    this.driveDestination = definition
                    this.pickingRoute = false
                    this.updateDriveControls()
                    this.setMapView(true)
                    return
                }
                const terrain = this.game.world.floor.streamedTerrain
                this.game.modals.close()
                terrain.frontier.sites.travel(definition, terrain)
                this.game.view.focusPoint.isTracking = true
            })
            list.append(button)
        }
    }

    updateDriveControls()
    {
        this.driveButton.textContent = this.pickingRoute ? 'Cancel drive plan' : this.driveDestination ? 'Clear drive route' : 'Plan a drive'
        this.driveButton.setAttribute('aria-pressed', String(Boolean(this.pickingRoute || this.driveDestination)))
        for(const button of this.element.querySelectorAll('[data-destination]'))
        {
            button.classList.toggle('is-route-target', button.dataset.destination === this.driveDestination?.id)
            button.setAttribute('aria-label', this.pickingRoute ? 'Plan drive to ' + button.textContent : button.textContent)
        }
    }

    setPlayer()
    {
        this.player = {}
        this.player.element = this.element.querySelector('.js-player')
        this.player.roundedPosition = { x: 0, y: 0 }
        this.player.outsideStatus = this.element.querySelector('.js-outside-status')
    }
    
    setTexture()
    {
        this.texture = {}
        this.texture.element = this.element.querySelector('.js-texture')
        this.texture.previousUrl = null

        this.texture.element.addEventListener('load', () =>
        {
            this.texture.element.classList.add('is-visible')
        })
        
        this.texture.update = () =>
        {
            const url = this.game.dayCycles.intervalEvents.get('night').inInterval ? 'ui/map/map-night.webp' : 'ui/map/map-day.webp'

            if(url !== this.texture.previousUrl)
            {
                this.texture.element.classList.remove('is-visible')
                this.texture.previousUrl = url
                this.texture.element.src = url
            }
        }
    }

    setTrigger()
    {
        const element = this.game.domElement.querySelector('.js-map-trigger')
        
        element.addEventListener('click', (event) =>
        {
            this.game.modals.open('map')
        })
        element.addEventListener('keydown', (event) =>
        {
            event.preventDefault()
        })
    }

    setInputs()
    {
        // Inputs keyboard
        this.game.inputs.addActions([
            { name: 'map', categories: [ 'modal', 'menu', 'wandering' ], keys: [ 'Keyboard.m', 'Keyboard.KeyM' ] },
        ])
        this.game.inputs.events.on('map', (action) =>
        {
            if(action.active)
            {
                if(!this.modal.isOpen)
                    this.game.modals.open('map')
                else
                    this.game.modals.close()
            }
        })
    }

    worldToMap(coordinates)
    {
        let x = coordinates.x
        let y = typeof coordinates.z !== 'undefined' ? coordinates.z : coordinates.y

        x /= this.game.terrain.size
        y /= this.game.terrain.size

        x += 0.5
        y += 0.5

        x = clamp(x, 0, 1)
        y = clamp(y, 0, 1)

        return { x, y }
    }

    update()
    {
        if(!this.modal.isOpen)
            return

        const { x, z } = this.game.player.position
        const outside = this.game.world.floor.streamedTerrain.isOutside(x, z)
        this.player.outsideStatus.hidden = !this.showHighways && !outside
        if(this.showHighways)
        {
            const route = this.driveDestination && DRIVING_ROUTES[this.driveDestination.id]
            const roadStatus = this.highwayMap.update(x, z, this.game.physicalVehicle.forward, route)
            const { driveDestination: destination } = this
            const highway = destination?.road && nearestRoad(x, z, true)
            const remaining = highway?.road === destination?.road && highway?.distance < 18
                ? ` · ${((destination.distance - highway.station) / 1000).toFixed(2)} km to go` : ''
            this.player.outsideStatus.textContent = this.pickingRoute ? 'Select a destination to show the route from the island.'
                : route ? destination.name + ' · ' + route.approach + remaining : roadStatus
            this.player.element.hidden = true
            return
        }

        this.player.outsideStatus.textContent = 'Beyond the island · Open the highway map to see your position'
        this.player.element.hidden = outside

        const playerRoundedX = Math.round(this.game.player.position.x)
        const playerRoundedY = Math.round(this.game.player.position.z)

        if(playerRoundedX !== this.player.roundedPosition.x || playerRoundedY !== this.player.roundedPosition.y)
        {
            this.player.roundedPosition.x = playerRoundedX
            this.player.roundedPosition.y = playerRoundedY

            const playerCoordinates = this.worldToMap(this.player.roundedPosition)
            const x = Math.round(playerCoordinates.x * 1000) / 10
            const y = Math.round(playerCoordinates.y * 1000) / 10

            this.player.element.style.left = `${x}%`
            this.player.element.style.top = `${y}%`
            this.player.element.style.transform = `rotate(${-this.game.physicalVehicle.yRotation}rad)`
        }
    }
}
