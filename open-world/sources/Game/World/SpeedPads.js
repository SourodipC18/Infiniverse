import * as THREE from 'three/webgpu'
import { SPEED_PADS, SPEED_PAD_HALF_WIDTH, SPEED_PAD_KMH, SPEED_PAD_LENGTH } from './FrontierLayout.js'

const Y_AXIS = new THREE.Vector3(0, 1, 0)
const SPEED = SPEED_PAD_KMH / 3.6

export function crossesSpeedPad(pad, previous, current)
{
    const along = point => (point.x - pad.x) * pad.tx + (point.z - pad.z) * pad.tz
    const before = along(previous)
    const after = along(current)
    const step = after - before
    if(before >= 0 || after < 0 || step > SPEED_PAD_LENGTH * 2)
        return false

    const t = -before / step
    const x = THREE.MathUtils.lerp(previous.x, current.x, t) - pad.x
    const z = THREE.MathUtils.lerp(previous.z, current.z, t) - pad.z
    const height = THREE.MathUtils.lerp(previous.y, current.y, t) - pad.y
    return Math.abs(z * pad.tx - x * pad.tz) <= SPEED_PAD_HALF_WIDTH && height >= 0.24 && height <= 2.2
}

export class SpeedPads
{
    constructor(game, activities)
    {
        this.game = game
        this.activities = activities
        this.loaded = new Set()
        this.deck = new THREE.MeshBasicMaterial({ color: '#236e87', side: THREE.DoubleSide })
        this.chevrons = new THREE.MeshBasicMaterial({ color: '#b7f5ff', side: THREE.DoubleSide })
    }

    populate(group, terrain, owns)
    {
        const pads = []
        for(const definition of SPEED_PADS)
        {
            if(!owns(definition.x, definition.z))
                continue
            const pad = { ...definition, y: terrain.triangleHeightAt(definition.x, definition.z) }
            const vertex = (along, across, lift) => {
                const x = pad.x + pad.tx * along - pad.tz * across
                const z = pad.z + pad.tz * along + pad.tx * across
                return [x, terrain.triangleHeightAt(x, z) + lift, z]
            }
            const geometry = (vertices, indices) => {
                const shape = new THREE.BufferGeometry()
                shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
                shape.setIndex(indices)
                return shape
            }
            const lane = [], laneIndices = []
            for(let i = 0; i <= 14; i++)
            {
                const along = SPEED_PAD_LENGTH * (i / 14 - 0.5)
                lane.push(...vertex(along, -SPEED_PAD_HALF_WIDTH, 0.044), ...vertex(along, SPEED_PAD_HALF_WIDTH, 0.044))
                if(i > 0)
                {
                    const a = i * 2 - 2
                    laneIndices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
                }
            }
            const arrows = [], arrowIndices = []
            for(const start of [-2.7, -0.75, 1.20])
            {
                const a = arrows.length / 3
                for(const [along, across] of [[0, -1.42], [0.48, -1.42], [1.50, 0], [1.02, 0], [0, 1.42], [0.48, 1.42]])
                    arrows.push(...vertex(start + along, across, 0.058))
                arrowIndices.push(a, a + 1, a + 2, a, a + 2, a + 3, a + 3, a + 2, a + 5, a + 3, a + 5, a + 4)
            }
            const deck = new THREE.Mesh(geometry(lane, laneIndices), this.deck)
            const chevrons = new THREE.Mesh(geometry(arrows, arrowIndices), this.chevrons)
            group.add(deck, chevrons)
            pads.push({ pad, deck, chevrons })
            this.loaded.add(pad)
        }
        return () => {
            for(const { pad, deck, chevrons } of pads)
            {
                this.loaded.delete(pad)
                deck.geometry.dispose()
                chevrons.geometry.dispose()
            }
        }
    }

    launch(vehicle, previous)
    {
        const body = vehicle.chassis.physical.body
        const { inputs, player } = this.game
        if(!inputs.filters.has('wandering') || this.activities.active || player.braking || !body.isEnabled())
            return

        const current = body.translation()
        let pad
        for(const candidate of this.loaded)
        {
            if(crossesSpeedPad(candidate, previous, current))
            {
                pad = candidate
                break
            }
        }
        if(!pad)
            return
        const velocity = body.linvel()
        if(velocity.x * pad.tx + velocity.z * pad.tz < 1.7)
            return
        let contacts = 0
        for(let i = 0; i < 4; i++)
            contacts += Number(vehicle.controller.wheelIsInContact(i))
        if(contacts < 2)
            return

        const rotation = new THREE.Quaternion().copy(body.rotation())
        const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation)
        if(forward.x * pad.tx + forward.z * pad.tz < 0.85)
            return
        const yaw = Math.atan2(-pad.tz, pad.tx) - Math.atan2(-forward.z, forward.x)
        rotation.premultiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, yaw))
        body.setRotation(rotation, true)
        const spin = body.angvel()
        body.setAngvel({ x: spin.x, y: 0, z: spin.z }, true)
        body.setLinvel({ x: pad.tx * SPEED, y: velocity.y, z: pad.tz * SPEED }, true)
        this.activities.notify(`Speed pad · ${SPEED_PAD_KMH} km/h`)
    }
}
