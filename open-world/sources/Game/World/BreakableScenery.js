import * as THREE from 'three/webgpu'
import { color } from 'three/tsl'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

const IMPACT = {
    bench: { speed: 4.5, force: 25 },
    tree: { speed: 1.8, force: 12 },
    barrier: { speed: 7.5, force: 28, crackSpeed: 2.8, crackForce: 14 }
}
export const BARRIER_HALF_WIDTH = 2.15
const HIDDEN_INSTANCE = new THREE.Matrix4().makeTranslation(0, -10000, 0)

export function setSceneryInstance(mesh, index, matrix, visible)
{
    mesh.setMatrixAt(index, visible ? matrix : HIDDEN_INSTANCE)
    mesh.instanceMatrix.needsUpdate = true
}

export class BreakableScenery
{
    constructor(game)
    {
        this.game = game
        this.items = new Set()
        this.pending = new Map()
        this.debris = new Set()
        this.wood = new MeshDefaultMaterial({ colorNode: color('#b8805a') })
        this.frame = new MeshDefaultMaterial({ colorNode: color('#65505a') })
        game.ticker.events.on('tick', () => this.update(), 7)
    }

    add(kind, position, quaternion, scale, setVisible, makeTree)
    {
        const item = { kind, position: position.clone(), quaternion: quaternion.clone(), scale, setVisible, makeTree, pieces: [] }
        const colliders = kind === 'barrier'
            ? [{ shape: 'cuboid', parameters: [0.14, 0.53, BARRIER_HALF_WIDTH],
                position: { x: 0, y: 0.57, z: 0 }, category: 'object' }]
            : kind === 'tree'
            ? [{ shape: 'cylinder', parameters: [2.5 * scale, 0.24 * scale],
                position: { x: 0, y: 2.5 * scale, z: 0 }, category: 'object' }]
            : [
                { shape: 'cuboid', parameters: [1.05 * scale, 0.30 * scale, 0.59 * scale],
                    position: { x: 0, y: -0.40 * scale, z: 0 }, category: 'object' },
                { shape: 'cuboid', parameters: [1.05 * scale, 0.37 * scale, 0.15 * scale],
                    position: { x: 0, y: 0.27 * scale, z: -0.43 * scale }, category: 'object' }
            ]
        item.intact = this.game.physics.getPhysical({
            type: 'fixed', position, rotation: quaternion, colliders,
            friction: 0.65, restitution: 0.09, contactThreshold: kind === 'barrier' ? 8 : 15,
            onCollision: (force, _position, otherBody, velocity, normal) => {
                const chassis = this.game.physicalVehicle.chassis.physical.body
                if(item.broken || otherBody.handle !== chassis.handle)
                    return

                const speed = Math.abs(velocity.x * normal.x + velocity.z * normal.z)
                const threshold = IMPACT[kind]
                const hitsHard = speed >= threshold.speed && force >= threshold.force
                const cracks = kind === 'barrier' && !item.cracked && speed >= threshold.crackSpeed && force >= threshold.crackForce
                if(hitsHard)
                    this.pending.set(item, new THREE.Vector3(velocity.x, kind === 'tree' ? velocity.y : 0, velocity.z))
                else if(cracks && !this.pending.has(item))
                    this.pending.set(item, null)
            }
        })
        item.intact.body.userData.sceneryKind = kind
        this.items.add(item)
        return item
    }

    addPiece(item, mesh, localPosition, shape, parameters, speed, rotationSpeed, ownsGeometry = false)
    {
        const position = localPosition.applyQuaternion(item.quaternion).add(item.position)
        const physical = this.game.physics.getPhysical({
            type: 'dynamic', position, rotation: item.quaternion, ccd: true,
            friction: 0.75, restitution: 0.18, linearDamping: 0.36, angularDamping: 0.50,
            colliders: [{ shape, parameters, category: item.kind === 'bench' ? 'object' : 'stuntDebris' }]
        })
        physical.body.userData = { sceneryKind: item.kind }
        physical.body.setLinvel(speed, true)
        physical.body.setAngvel(rotationSpeed, true)
        mesh.position.copy(position)
        mesh.quaternion.copy(item.quaternion)
        this.game.scene.add(mesh)
        const piece = { physical, mesh, ownsGeometry }
        item.pieces.push(piece)
        this.debris.add(piece)
    }

    break(item, velocity)
    {
        // Defer changes until after Rapier has finished dispatching contact events.
        item.broken = true
        item.intact.body.setEnabled(false)
        item.setVisible(false)
        const direction = velocity.clone().setY(0).normalize()
        const strength = Math.min(velocity.length(), 32)
        const scale = item.scale
        if(item.kind === 'tree')
        {
            this.game.physicalVehicle.steadyTreeImpact(velocity)
            const { model, height } = item.makeTree()
            const halfLength = height * scale * 0.5
            const fallen = new THREE.Group()
            model.position.y = -halfLength
            model.scale.setScalar(scale)
            fallen.add(model)
            this.addPiece(item, fallen, new THREE.Vector3(0, halfLength + 0.16, 0), 'cylinder',
                [halfLength, 0.29 * scale],
                direction.clone().multiplyScalar(Math.max(1.4, strength * 0.11)).setY(0.55),
                new THREE.Vector3(direction.z, 0, -direction.x).multiplyScalar(2.6))
        }
        else if(item.kind === 'barrier')
        {
            this.game.physicalVehicle.steadyBarrierImpact(velocity, item.quaternion)
            for(let i = 0; i < 6; i++)
            {
                const across = (i % 3 - 1) * 1.41
                const height = i < 3 ? 0.38 : 0.82
                const size = [0.19, 0.36, 1.37]
                const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), i < 3 ? this.wood : this.frame)
                mesh.castShadow = mesh.receiveShadow = true
                const speed = direction.clone().multiplyScalar(2 + strength * 0.22)
                    .add(new THREE.Vector3(-direction.z * across, 1.6 + i * 0.2, direction.x * across))
                this.addPiece(item, mesh, new THREE.Vector3(0, height, across),
                    'cuboid', size.map(value => value / 2), speed, new THREE.Vector3(1.37 * across, 2.2, i - 2), true)
            }
        }
        else
        {
            const sections = [
                { x: -0.52, y: -0.12, z: 0.13, size: [1.04, 0.16, 0.86], wood: true },
                { x: 0.52, y: -0.12, z: 0.13, size: [1.04, 0.16, 0.86], wood: true },
                { x: 0, y: 0.37, z: -0.43, size: [2.08, 0.42, 0.13], wood: true },
                { x: -0.78, y: -0.44, z: -0.08, size: [0.19, 0.46, 0.66], wood: false },
                { x: 0.78, y: -0.44, z: -0.08, size: [0.19, 0.46, 0.66], wood: false }
            ]
            for(const [i, section] of sections.entries())
            {
                const size = section.size.map(value => value * scale)
                const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), section.wood ? this.wood : this.frame)
                mesh.castShadow = mesh.receiveShadow = true
                const side = i % 2 === 0 ? -1 : 1
                const speed = direction.clone().multiplyScalar(1.35 + strength * 0.19)
                    .add(new THREE.Vector3(-direction.z * side, 1.8 + i * 0.28, direction.x * side))
                this.addPiece(item, mesh, new THREE.Vector3(section.x, section.y, section.z).multiplyScalar(scale),
                    'cuboid', size.map(value => value / 2), speed, new THREE.Vector3(side * 2.1, 1.4, i - 2), true)
            }
        }
    }

    resolveImpact(item, velocity)
    {
        this.pending.delete(item)
        if(velocity)
            this.break(item, velocity)
        else
        {
            item.cracked = true
            item.setVisible(true, true)
        }
    }

    resolveBarrierImpacts()
    {
        // Release broken scenery before the next physics substep can push on it again.
        for(const [item, velocity] of this.pending)
        {
            if(item.kind === 'barrier' || item.kind === 'tree')
                this.resolveImpact(item, velocity)
        }
    }

    update()
    {
        for(const [item, velocity] of this.pending)
            this.resolveImpact(item, velocity)

        for(const { physical, mesh } of this.debris)
        {
            mesh.position.copy(physical.body.translation())
            mesh.quaternion.copy(physical.body.rotation())
        }
    }

    clearPieces(item)
    {
        for(const piece of item.pieces)
        {
            this.game.physics.removePhysical(piece.physical)
            piece.mesh.removeFromParent()
            if(piece.ownsGeometry)
                piece.mesh.geometry.dispose()
            this.debris.delete(piece)
        }
        item.pieces.length = 0
    }

    remove(item)
    {
        this.pending.delete(item)
        this.clearPieces(item)
        this.game.physics.removePhysical(item.intact)
        this.items.delete(item)
    }

    resetItem(item)
    {
        this.pending.delete(item)
        if(!item.broken && !item.cracked)
            return
        this.clearPieces(item)
        item.broken = item.cracked = false
        item.intact.body.setEnabled(true)
        item.setVisible(true, false)
    }

    reset()
    {
        for(const item of this.items)
            this.resetItem(item)
    }
}
