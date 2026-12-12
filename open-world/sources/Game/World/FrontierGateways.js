import * as THREE from 'three/webgpu'
import { GATEWAYS, HIGHWAY_LENGTH, nearestRoad } from './FrontierLayout.js'

const APPROACH = 228
const TURN_SPEED = 12

export function gatewaySpeedLimit(station)
{
    return Math.sqrt(TURN_SPEED ** 2 + 2 * 43 * Math.max(0, HIGHWAY_LENGTH - 18 - station))
}

export class FrontierGateways
{
    constructor(game, activities)
    {
        this.game = game
        this.activities = activities
        this.loaded = new Map()
        this.boxGeometry = new THREE.BoxGeometry(1, 1, 1)
        this.frame = new THREE.MeshStandardMaterial({ color: '#584f55' })
        this.base = new THREE.MeshStandardMaterial({ color: '#948681' })
        this.stripe = new THREE.MeshBasicMaterial({ color: '#efc080', side: THREE.DoubleSide })
    }

    populate(group, terrain, owns)
    {
        const gateway = GATEWAYS.find(item => owns(item.x, item.z))
        if(!gateway)
            return () => {}

        const { x, z, tx, tz } = gateway
        const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-tz, tx))
        const floor = (along, across) => terrain.triangleHeightAt(x + tx * along - tz * across, z + tz * along + tx * across)
        const structure = new THREE.Group()
        structure.name = gateway.name
        structure.position.set(x, 0, z)
        structure.quaternion.copy(rotation)
        group.add(structure)

        const solids = []
        const box = (material, along, y, across, length, height, width, solid = false) => {
            const mesh = new THREE.Mesh(this.boxGeometry, material)
            mesh.scale.set(length, height, width)
            mesh.position.set(along, y, across)
            mesh.receiveShadow = true
            mesh.castShadow = solid
            structure.add(mesh)
            if(solid)
                solids.push({ shape: 'cuboid', parameters: [length / 2, height / 2, width / 2],
                    position: mesh.position.clone().applyQuaternion(rotation), quaternion: rotation, category: 'object' })
        }
        const accent = new THREE.MeshBasicMaterial({ color: gateway.road.color })
        const elevation = floor(0, 0)
        for(const side of [-1, 1])
        {
            const across = side * 8.3
            const ground = floor(0, across)
            box(this.base, 0, ground + 0.46, across, 3.2, 1.1, 2.45, true)
            box(this.frame, 0, (ground + elevation) / 2 + 2.6, across, 1.75, elevation - ground + 5.2, 1.55, true)
            box(accent, -0.91, elevation + 3.3, across, 0.08, 3.1, 0.23)
            for(const along of [-29, -23, -17, -11, -5, 3])
            {
                const y = floor(along, side * 11.6)
                box(this.base, along, y + 0.37, side * 11.6, 0.28, 0.8, 0.30)
                box(accent, along, y + 0.77, side * 11.6, 0.33, 0.10, 0.35)
            }
        }
        box(this.frame, 0, elevation + 5.23, 0, 1.9, 0.78, 17.65)
        box(accent, -1.02, elevation + 4.95, 0, 0.13, 0.10, 15)
        // The rail sits beyond the turning apron and leaves the arch clear.
        box(this.frame, 7.2, floor(7.2, 0) + 0.42, 0, 0.64, 0.84, 19.0, true)
        for(let across = -8.5; across <= 8.5; across += 1.7)
            box(this.stripe, 6.85, floor(7.2, 0) + 0.61, across, 0.08, 0.16, 0.89)

        const marks = []
        const mark = (a, b, halfWidth) => {
            const dx = b[0] - a[0], dz = b[1] - a[1]
            const length = Math.hypot(dx, dz)
            const sides = [a, b].flatMap(([along, across]) => [-1, 1].map(side => {
                const px = along - dz / length * halfWidth * side
                const pz = across + dx / length * halfWidth * side
                return [px, floor(px, pz) + 0.056, pz]
            }))
            for(const index of [0, 1, 2, 2, 1, 3])
                marks.push(...sides[index])
        }
        for(const offset of [-0.95, 0, 0.95])
        {
            mark([-30 + offset, -3.4], [-28 + offset, -1.7], 0.10)
            mark([-28 + offset, -1.7], [-30 + offset, 0], 0.10)
        }
        for(const side of [-1, 1])
            for(let along = -21; along < 5; along += 2)
                mark([along, side * 10.1], [along + 0.9, side * 10.1], 0.09)
        const lines = new THREE.BufferGeometry()
        lines.setAttribute('position', new THREE.Float32BufferAttribute(marks, 3))
        structure.add(new THREE.Mesh(lines, this.stripe))

        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 92
        const context = canvas.getContext('2d')
        context.fillStyle = '#36303a'
        context.fillRect(0, 0, 512, 92)
        context.fillStyle = '#fff2df'
        context.font = 'bold 43px sans-serif'
        context.textAlign = 'center'
        context.fillText(`${gateway.name.toUpperCase()}  ·  ORBITAL LAUNCH`, 256, 63, 490)
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        const boardMaterial = new THREE.MeshBasicMaterial({ map: texture })
        const boardGeometry = new THREE.PlaneGeometry(10.3, 0.92)
        const board = new THREE.Mesh(boardGeometry, boardMaterial)
        board.position.set(-1.01, elevation + 5.22, 0)
        board.rotation.y = -Math.PI / 2
        structure.add(board)

        const physical = this.game.physics.getPhysical({ type: 'fixed', position: { x, y: 0, z }, colliders: solids })
        this.loaded.set(gateway.id, { gateway, structure, physical })
        return () => {
            this.game.physics.removePhysical(physical)
            this.loaded.delete(gateway.id)
            lines.dispose()
            accent.dispose()
            texture.dispose()
            boardMaterial.dispose()
            boardGeometry.dispose()
        }
    }

    limitApproach(body)
    {
        if(!this.game.inputs.filters.has('wandering') || !body.isEnabled())
            return
        const { x, z } = body.translation()
        const gateway = GATEWAYS.find(item => Math.abs(x - item.x) < APPROACH && Math.abs(z - item.z) < APPROACH)
        if(!gateway)
            return
        const lane = nearestRoad(x, z, true)
        if(lane?.road !== gateway.road || lane.distance > 10 || lane.station < HIGHWAY_LENGTH - APPROACH)
            return
        const velocity = body.linvel()
        const speed = Math.hypot(velocity.x, velocity.z)
        if(velocity.x * lane.tx + velocity.z * lane.tz <= 0 || speed <= gatewaySpeedLimit(lane.station))
            return
        const ratio = gatewaySpeedLimit(lane.station) / speed
        body.setLinvel({ x: velocity.x * ratio, y: velocity.y, z: velocity.z * ratio }, true)
        const now = this.game.ticker.elapsed
        if(now >= (this.warnAfter ?? -Infinity))
        {
            this.warnAfter = now + 5
            this.activities.notify(`${gateway.name} · Launch arch ahead`)
        }
    }
}
