import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Game } from '../Game.js'
import { InstancedGroup } from '../InstancedGroup.js'
import { HIGHWAY_HALF_WIDTH, nearestRoad, quarryStoppingDistance, ridgePulloutDistance, southFieldYardDistance } from './FrontierLayout.js'

const EXTRA_CRATES = 80
const METEOR_FALL_TIME = 1.25
const EXTRA_CRATE_RESPAWN_DELAY = 20

function flatDistance(a, b)
{
    return Math.hypot(a.x - b.x, a.z - b.z)
}

export class ExplosiveCrates
{
    constructor()
    {
        this.game = Game.getInstance()

        // Base and references
        const [ base, references ] = InstancedGroup.getBaseAndReferencesFromInstances(this.game.resources.explosiveCratesModel.scene.children)
        this.originalCount = references.length
        this.blastPoints = this.sampleBlastPoints(references)
        this.references = [...references, ...this.blastPoints.map(point =>
        {
            const reference = new THREE.Object3D()
            reference.position.copy(point).add(new THREE.Vector3(0, .54, 0))
            reference.rotation.y = Math.random() * Math.PI * 2
            reference.needsUpdate = true
            return reference
        })]
        this.meteorDelay = 3
        
        // Setup base
        base.castShadow = true
        base.receiveShadow = true

        // Update materials 
        this.game.materials.updateObject(base)

        // Create instanced group
        this.instancedGroup = new InstancedGroup(this.references, base)

        this.items = []
        
        let i = 0
        for(const reference of this.references)
        {
            const crate = {}
            crate.id = i
            crate.exploded = false
            crate.respawnDelay = 0
            crate.reference = reference.clone()
            crate.object = this.game.objects.add(
                {
                    model: reference,
                },
                {
                    type: 'dynamic',
                    position: reference.position.clone(),
                    rotation: reference.quaternion.clone(),
                    friction: 0.7,
                    mass: 0.02,
                    sleeping: true,
                    colliders: [ { shape: 'cuboid', parameters: [ 0.5, 0.5, 0.5 ], category: 'object' } ],
                    waterGravityMultiplier: - 1,
                    contactThreshold: 0,
                    onCollision: () =>
                    {
                        this.explode(crate)
                    }
                },
            )

            this.items.push(crate)

            i++
        }

        this.setSounds()

        // Tick update
        this.game.ticker.events.on('tick', () =>
        {
            for(const crate of this.items)
            {
                if(!crate.object.physical.body.isSleeping() && crate.object.physical.body.isEnabled())
                    crate.object.visual.object3D.needsUpdate = true
            }
            this.updateCrateRespawns()
            this.updateMeteors()
        }, 10)
    }

    sampleBlastPoints(references)
    {
        const terrain = this.game.resources.terrainModel.scene.children[0].geometry.attributes.position
        const respawns = [...this.game.respawns.items.values()].map(item => item.position)
        const points = []
        const candidates = []
        const boundary = this.game.terrain.size / 2 - 8
        for(let index = 0; index < terrain.count; index++)
        {
            const point = new THREE.Vector3().fromBufferAttribute(terrain, index)
            if(point.y < .35 || Math.max(Math.abs(point.x), Math.abs(point.z)) > boundary)
                continue
            if(respawns.some(position => flatDistance(position, point) < 10))
                continue
            candidates.push(point)
        }

        // Shuffle once so placement stays varied without repeated random misses.
        for(let i = candidates.length - 1; i > 0; i--)
        {
            const j = Math.floor(Math.random() * (i + 1))
            ;[candidates[i], candidates[j]] = [candidates[j], candidates[i]]
        }
        for(const point of candidates)
        {
            if(points.length >= EXTRA_CRATES) break
            if(references.some(reference => flatDistance(reference.position, point) < 3) ||
                points.some(previous => flatDistance(previous, point) < 5))
                continue
            points.push(point)
        }
        return points
    }

    updateCrateRespawns()
    {
        if(!this.game.player || !this.game.inputs.filters.has('wandering'))
            return

        for(const crate of this.items)
        {
            if(crate.id < this.originalCount || !crate.exploded || crate.pendingBlast)
                continue

            crate.respawnDelay -= this.game.ticker.deltaScaled
            if(crate.respawnDelay > 0 || flatDistance(crate.reference.position, this.game.player.position) < 10)
                continue

            this.game.objects.resetObject(crate.object)
            crate.object.visual.object3D.needsUpdate = true
            crate.exploded = false
            this.game.ticker.wait(2, () => this.game.objects.enable(crate.object))
        }
    }

    updateMeteors()
    {
        const terrain = this.game.world.floor.streamedTerrain
        if(!this.game.inputs.filters.has('wandering') || terrain.frontier.sites.activities.active)
        {
            this.clearMeteor()
            return
        }

        const vehicle = this.game.physicalVehicle
        const body = vehicle.chassis.physical.body
        const delta = this.game.ticker.deltaScaled
        if(!this.meteor)
        {
            this.meteorDelay -= delta
            if(this.meteorDelay <= 0)
                this.spawnMeteor(terrain, body)
            return
        }

        const meteor = this.meteor
        const population = terrain.frontier.sites.population
        population.addImpact(meteor.target)
        meteor.age += delta
        const progress = Math.min(1, meteor.age / METEOR_FALL_TIME)
        meteor.path.start.copy(meteor.group.position)
        meteor.group.position.lerpVectors(meteor.origin, meteor.target, progress * progress)
        meteor.path.end.copy(meteor.group.position)

        // Test the entire movement segment so a direct strike cannot pass through the craft.
        const chassis = body.translation()
        meteor.path.closestPointToPoint(chassis, true, meteor.contact)
        const directHit = body.isEnabled() && meteor.contact.distanceTo(chassis) < 1.35
            && this.allowsMeteor(terrain, meteor.contact.x, meteor.contact.z)
        if(!directHit && progress < 1)
            return

        const impact = directHit ? meteor.contact : meteor.target
        if(directHit)
        {
            const impulse = meteor.target.clone().sub(meteor.origin).normalize().multiplyScalar(body.mass() * 7)
            body.applyImpulseAtPoint(impulse, impact, true)
        }
        if(directHit)
            vehicle.registerImpact(2)
        this.playExplosionSound(impact)
        this.game.world.fireballs.create(impact, 4, 4)
        population.addImpact(impact)
        this.clearMeteor()
    }

    allowsMeteor(terrain, x, z)
    {
        const highway = terrain.isOutside(x, z) ? nearestRoad(x, z, true) : null
        return !(highway && highway.distance < HIGHWAY_HALF_WIDTH + 5) &&
            ridgePulloutDistance(x, z) >= 5 && southFieldYardDistance(x, z) >= 5 && quarryStoppingDistance(x, z) >= 5 &&
            !terrain.frontier.sites.safety.blocksMeteor(x, z)
    }

    spawnMeteor(terrain, body)
    {
        const velocity = body.linvel()
        const lead = new THREE.Vector3(velocity.x, 0, velocity.z).multiplyScalar(METEOR_FALL_TIME).clampLength(0, 20)
        const center = new THREE.Vector3().copy(body.translation()).add(lead)
        const target = center.clone()
        let angle = Math.random() * Math.PI * 2
        let found = false
        for(let attempt = 0; attempt < 5; attempt++)
        {
            const radius = attempt === 0 && Math.random() < 0.3 ? 0 : 7 + Math.random() * 11 + attempt * 2
            target.x = center.x + Math.cos(angle) * radius
            target.z = center.z + Math.sin(angle) * radius
            if(this.allowsMeteor(terrain, target.x, target.z))
            {
                found = true
                break
            }
            angle += Math.PI * 0.76
        }
        if(!found)
        {
            this.meteorDelay = 0.65
            return
        }

        const height = terrain.isOutside(target.x, target.z)
            ? terrain.heightAt(target.x, target.z)
            : terrain.hubEdgeHeight(target.x, target.z)
        target.y = Math.max(height, this.game.water.surfaceElevation) + 0.35
        const origin = target.clone().add(new THREE.Vector3(Math.cos(angle) * 9, 25, Math.sin(angle) * 9))

        const group = new THREE.Group()
        const rock = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.8, 0),
            new THREE.MeshBasicMaterial({ color: '#ff7027' })
        )
        const trail = new THREE.Mesh(
            new THREE.ConeGeometry(0.72, 6, 8),
            new THREE.MeshBasicMaterial({ color: '#ffbd65', transparent: true, opacity: 0.55, depthWrite: false })
        )
        trail.position.y = 3
        group.add(rock, trail)
        group.position.copy(origin)
        group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), origin.clone().sub(target).normalize())
        const marker = terrain.frontier.warningRing(target.clone().add(new THREE.Vector3(0, -0.3, 0)))
        marker.scale.setScalar(2.5)
        this.game.scene.add(group, marker)
        this.meteor = { age: 0, group, marker, origin, target, path: new THREE.Line3(), contact: new THREE.Vector3() }
        this.meteorDelay = 3 + Math.random() * 2
    }

    clearMeteor()
    {
        if(!this.meteor)
            return
        const { group, marker } = this.meteor
        for(const mesh of group.children)
        {
            mesh.geometry.dispose()
            mesh.material.dispose()
        }
        group.removeFromParent()
        marker.removeFromParent()
        this.meteor = null
    }

    playExplosionSound(position)
    {
        this.sounds.explosions[Math.floor(Math.random() * this.sounds.explosions.length)].play(position)
    }

    setSounds()
    {
        this.sounds = {}

        // Click sound
        this.sounds.triggerClick = this.game.audio.register({
            path: 'sounds/clicks/Source Metal Clicks Delicate Light Sharp Clip Mid 07.mp3',
            autoplay: false,
            loop: false,
            volume: 0.4,
            antiSpam: 0.1,
            positions: new THREE.Vector3(),
            onPlay: (item, coordinates) =>
            {
                item.positions[0].copy(coordinates)
                item.volume = 1
                item.rate = 0.7 + Math.random() * 1.3
            }
        })

        const paths = [
            'sounds/explosions/SmallImpactMediumE PE281202.mp3',
            'sounds/explosions/SmallImpactMediumE PE281203.mp3'
        ]

        this.sounds.explosions = []

        for(const path of paths)
        {
            this.sounds.explosions.push(
                this.game.audio.register({
                    path: path,
                    autoplay: false,
                    loop: false,
                    volume: 0.4,
                    antiSpam: 0.2,
                    positions: new THREE.Vector3(),
                    distanceFade: 25,
                    onPlay: (item, coordinates) =>
                    {
                        item.positions[0].copy(coordinates)
                        item.volume = 1
                        item.rate = 0.9 + Math.random() * 0.3
                    }
                })
            )
        }
    }

    explode(crate)
    {
        if(crate.exploded || crate.object.reseting)
            return

        crate.exploded = true

        this.sounds.triggerClick.play(crate.reference.position)

        crate.pendingBlast = gsap.delayedCall(0.4, () =>
        {
            crate.pendingBlast = null
            crate.respawnDelay = EXTRA_CRATE_RESPAWN_DELAY
            const center = crate.object.physical.body.translation()
            this.playExplosionSound(center)

            // Explode
            this.game.world.fireballs.create(center)

            // Disable
            this.game.objects.disable(crate.object)
            crate.object.visual.object3D.position.y += 100 // Hide the instance reference
            crate.object.visual.object3D.needsUpdate = true

            // Achievements
            if(crate.id < this.originalCount)
                this.game.achievements.setProgress('explosiveCrates', crate.id)
        })
    }

    reset()
    {
        this.meteorDelay = 3
        this.clearMeteor()
        for(const crate of this.items)
        {
            crate.pendingBlast?.kill()
            crate.pendingBlast = null
            this.game.objects.resetObject(crate.object)
            crate.exploded = false
            crate.respawnDelay = 0

            this.game.ticker.wait(2, () =>
            {
                crate.object.physical.body.setEnabled(true)
            })
        }
        
        this.instancedGroup.needsUpdate = true

        // Disable every other object to prevent explosion trigger
        this.game.objects.list.forEach((object) =>
        {
            // console.log(this.game.objects)
            if(
                object.physical &&
                (object.physical.type === 'dynamic' || object.physical.type === 'kinematicPositionBased') &&
                object.physical.body.isEnabled()
            )
            {
                object.physical.body.setEnabled(false)

                // Wait a second and reactivate
                this.game.ticker.wait(1, () =>
                {
                    object.physical.body.setEnabled(true)

                    // Sleep
                    if(object.physical.initialState.sleeping)
                        object.physical.body.sleep()

                })
            }
        })
    }
}
