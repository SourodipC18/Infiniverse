import * as THREE from 'three/webgpu'

// One-way service loops. The first point on each route is a stopping bay.
export const SERVICE_ROUTES = {
    fields: {
        speed: 4.1, pause: 3.8, points: [[158, 755], [160, 750], [155, 746], [150, 744],
            [145, 739], [140, 736], [137, 740], [141, 748], [144, 754], [151, 758]]
    },
    quarry: {
        speed: 4.4, pause: 4.5, points: [[-858, 98.9], [-846, 99.8], [-839, 97.7], [-838, 94.2],
            [-849, 94.3], [-864, 94.7], [-873.5, 95.2], [-876.2, 98.6], [-872, 101]]
    }
}

export function serviceCurve({ points })
{
    return new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), true)
}

const Y_AXIS = new THREE.Vector3(0, 1, 0)
const VEHICLE_SCALE = 0.8

export class FrontierTraffic
{
    constructor(game, safety)
    {
        this.game = game
        this.safety = safety
        this.sites = new Map()
    }

    attach(site)
    {
        const definition = SERVICE_ROUTES[site.definition.id]
        if(!definition || !this.game.resources.serviceVehicle)
            return
        const curve = serviceCurve(definition)
        this.sites.set(site, { site, definition, curve, length: curve.getLength(), station: 0 })
    }

    detach(site)
    {
        const car = this.sites.get(site)
        if(car)
            this.retire(car)
        this.sites.delete(site)
    }

    spawn(car)
    {
        const source = this.game.resources.serviceVehicle.scene
        const body = source.getObjectByName('chassis').clone()
        this.game.materials.updateObject(body)
        body.scale.setScalar(VEHICLE_SCALE)
        body.position.y *= VEHICLE_SCALE

        const model = new THREE.Group()
        model.add(body)
        const wheelSource = source.getObjectByName('wheelContainer')
        car.wheels = []
        for(const xSign of [-1, 1])
        {
            for(const zSign of [-1, 1])
            {
                const wheel = wheelSource.clone()
                this.game.materials.updateObject(wheel)
                wheel.scale.setScalar(VEHICLE_SCALE)
                wheel.position.set(Math.abs(wheelSource.position.x) * xSign * VEHICLE_SCALE, 0.28,
                    Math.abs(wheelSource.position.z) * zSign * VEHICLE_SCALE)
                car.wheels.push(wheel.children[0])
                model.add(wheel)
            }
        }

        // A small cargo box and roof marker distinguish the service runabouts.
        const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.46, 0.89), car.site.serviceMaterial)
        cargo.position.set(-0.74, 0.96, 0)
        model.add(cargo)
        const marker = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.5), new THREE.MeshBasicMaterial({ color: '#ffc447' }))
        marker.position.set(0.04, 1.24, 0)
        model.add(marker)
        const rear = body.children.find(mesh => mesh.name.startsWith('backLights'))
        car.brake = new THREE.MeshBasicMaterial({ color: '#6f242b' })
        if(rear?.isMesh)
            rear.material = car.brake
        car.ownedMeshes = [cargo, marker]
        car.model = model
        car.station = 0
        car.speed = 0
        car.pause = car.definition.pause
        car.yielding = false
        this.place(car)
        car.site.group.add(model)
        car.physical = this.game.physics.getPhysical({
            type: 'kinematicPositionBased',
            position: model.position,
            rotation: model.quaternion,
            friction: 0.3,
            restitution: 0,
            colliders: [{ shape: 'cuboid', parameters: [1.32, 0.39, 0.68], position: { x: 0, y: 0.56, z: 0 } }]
        })
    }

    retire(car)
    {
        if(!car.model)
            return
        this.game.physics.removePhysical(car.physical)
        car.model.removeFromParent()
        const [cargo, marker] = car.ownedMeshes
        cargo.geometry.dispose()
        marker.geometry.dispose()
        marker.material.dispose()
        car.brake.dispose()
        car.wheels.length = 0
        car.model = null
        car.physical = null
    }

    place(car)
    {
        const ratio = car.station / car.length
        const position = car.curve.getPointAt(ratio)
        const tangent = car.curve.getTangentAt(ratio)
        position.y = car.site.terrain.triangleHeightAt(position.x, position.z)
        car.model.position.copy(position)
        car.model.quaternion.setFromAxisAngle(Y_AXIS, Math.atan2(-tangent.z, tangent.x))
        car.physical?.body.setNextKinematicTranslation(position)
        car.physical?.body.setNextKinematicRotation(car.model.quaternion)
    }

    mustYield(car, actors)
    {
        const origin = car.model.position
        for(const { position, velocity } of actors)
        {
            if(Math.abs(position.y - origin.y) > 3 || Math.hypot(position.x - origin.x, position.z - origin.z) > 42)
                continue
            // Check the same future moment for both vehicles, including a
            // crossing vehicle and a stopped craft blocking the lane.
            for(const seconds of [0, 0.3, 0.6, 0.95, 1.3, 1.7])
            {
                const ratio = ((car.station + Math.max(2.6, car.speed) * seconds) % car.length) / car.length
                const point = car.curve.getPointAt(ratio)
                const tangent = car.curve.getTangentAt(ratio)
                const x = position.x + velocity.x * seconds - point.x
                const z = position.z + velocity.z * seconds - point.z
                const forward = x * tangent.x + z * tangent.z
                const side = z * tangent.x - x * tangent.z
                if(Math.abs(forward) < 3.05 && Math.abs(side) < 1.62)
                    return true
            }
        }
        return false
    }

    update(position, velocity, delta, exclusiveSite)
    {
        const active = []
        for(const car of this.sites.values())
        {
            const distance = Math.min(...car.definition.points.map(([x, z]) => Math.hypot(x - position.x, z - position.z)))
            if(exclusiveSite === car.site || distance > (car.model ? 78 : 58))
                this.retire(car)
            else
            {
                if(!car.model)
                {
                    // Spawn into the bay after the player has cleared it.
                    const [x, z] = car.definition.points[0]
                    if(Math.hypot(x - position.x, z - position.z) < 6)
                        continue
                    this.spawn(car)
                }
                active.push(car)
            }
        }
        const vehicles = active.map(car => ({
            car, position: car.model.position.clone(),
            velocity: car.curve.getTangentAt(car.station / car.length).multiplyScalar(car.speed)
        }))
        for(const car of active)
        {
            const actors = [{ position, velocity }, ...vehicles.filter(actor => actor.car !== car)]
            const next = car.curve.getPointAt(((car.station + 3.5) % car.length) / car.length)
            car.yielding = this.safety?.blocksLane(next.x, next.z, 1.2) || this.mustYield(car, actors)
            car.pause = Math.max(0, car.pause - delta)
            const desired = car.yielding || car.pause > 0 ? 0 : car.definition.speed
            const acceleration = desired < car.speed ? 8 : 2.2
            car.speed += THREE.MathUtils.clamp(desired - car.speed, -acceleration * delta, acceleration * delta)
            const distance = car.speed * delta
            car.station += distance
            if(car.station >= car.length)
            {
                car.station = 0
                car.speed = 0
                car.pause = car.definition.pause
            }
            this.place(car)
            car.brake.color.set(car.yielding || car.pause > 0 ? '#ff4b3b' : '#6f242b')
            for(const wheel of car.wheels)
                wheel.rotation.z -= distance / 0.28
        }
    }
}
