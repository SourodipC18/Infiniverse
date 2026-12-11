import * as THREE from 'three/webgpu'
import { color } from 'three/tsl'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { DESTINATIONS, HIGHWAYS, HIGHWAY_HALF_WIDTH, ROAD_SIGNS, ROADSIDE_FRONTAGES, SIDE_ROADS, nearestRoad, pointAlongRoad, villageRoadBlend } from './FrontierLayout.js'

export class RoadFurniture
{
    constructor()
    {
        this.markingMaterial = new MeshDefaultMaterial({
            colorNode: color('#d0b89c'), side: THREE.DoubleSide,
            hasLightBounce: false, hasWater: false
        })
        this.postMaterial = new THREE.MeshStandardMaterial({ color: '#4d3933' })
        this.postGeometry = new THREE.BoxGeometry(0.15, 1, 0.15)
        this.boardGeometry = new THREE.PlaneGeometry(5.5, 1.75)
        this.signs = [
            ...ROAD_SIGNS,
            ...ROADSIDE_FRONTAGES.filter(frontage => frontage.name).flatMap(frontage => [-1, 1].map(direction => ({
                road: frontage.road,
                point: pointAlongRoad(frontage.road, frontage.station - direction * 15),
                side: frontage.side,
                reverse: direction < 0,
                label: frontage.name.toUpperCase(),
                detail: frontage.side === direction ? 'PULLOUT ON THE RIGHT' : 'PULLOUT ON THE LEFT'
            })))
        ]
        // Leave junction mouths unmarked so paint does not continue through side roads.
        const junctions = SIDE_ROADS.flatMap(road => [pointAlongRoad(road, 0), pointAlongRoad(road, road.length)])
            .map(point => nearestRoad(point.x, point.z, true))
            .filter(point => point && point.distance < 6)
        this.markings = HIGHWAYS.flatMap(road => {
            const items = []
            for(let station = 145; station < road.length - 5; station += 13)
            {
                const point = pointAlongRoad(road, station)
                const harbor = DESTINATIONS[0]
                if(Math.abs(point.x - harbor.x) < 13 && Math.abs(point.z - harbor.z) < 5)
                    continue
                if(road.id === 'east' && villageRoadBlend(point.x, point.z) > 0)
                    continue
                if(junctions.some(junction => junction.road === road && Math.abs(station - junction.station) < 12))
                    continue
                items.push({ road, station, point })
            }
            return items
        })
    }

    buildIslandApproaches(game)
    {
        const deck = new MeshDefaultMaterial({ colorNode: color('#605362'), hasWater: false })
        const starts = { east: 81, north: 75, west: 62, south: 73 }
        const ends = { east: 143, north: 133, west: 134, south: 137 }
        for(const road of HIGHWAYS)
        {
            const positions = []
            const faces = []
            const skirtFaces = []
            const start = starts[road.id]
            const length = ends[road.id] - start
            const crossSection = 4
            for(let i = 0; i <= length; i++)
            {
                const { x, z, tx, tz } = pointAlongRoad(road, start + i)
                const flare = THREE.MathUtils.smoothstep(i, 2, 27)
                const halfWidth = THREE.MathUtils.lerp(2.7, HIGHWAY_HALF_WIDTH, flare)
                const y = THREE.MathUtils.lerp(0.02, 0.235, THREE.MathUtils.smoothstep(i, 0, 18))
                positions.push(
                    x + tz * halfWidth, y, z - tx * halfWidth,
                    x - tz * halfWidth, y, z + tx * halfWidth,
                    x + tz * halfWidth, -1.66, z - tx * halfWidth,
                    x - tz * halfWidth, -1.66, z + tx * halfWidth
                )
                if(i > 0)
                {
                    const a = (i - 1) * crossSection
                    const b = i * crossSection
                    faces.push(a, a + 1, b, b, a + 1, b + 1)
                    skirtFaces.push(a, b, a + 2, b, b + 2, a + 2, a + 1, a + 3, b + 1, b + 1, a + 3, b + 3)
                }
            }
            const vertices = new Float32Array(positions)
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3))
            geometry.setIndex([...faces, ...skirtFaces])
            geometry.computeVertexNormals()
            const mesh = new THREE.Mesh(geometry, deck)
            mesh.receiveShadow = true
            game.scene.add(mesh)
            game.physics.getPhysical({
                type: 'fixed',
                colliders: [{
                    shape: 'trimesh',
                    parameters: [vertices, Uint32Array.from([...faces, ...skirtFaces]), game.RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES],
                    category: 'floor'
                }]
            })
        }
    }

    populate(group, terrain, owns)
    {
        const disposables = []
        const positions = []
        const faces = []
        for(const { road, station, point } of this.markings)
        {
            if(!owns(point.x, point.z))
                continue

            const start = positions.length / 3
            for(let i = 0; i <= 4; i++)
            {
                const { x, z, tx, tz } = pointAlongRoad(road, station + (i / 4 - 0.5) * 3.2)
                for(const side of [-1, 1])
                {
                    const px = x - tz * side * 0.065
                    const pz = z + tx * side * 0.065
                    positions.push(px, terrain.triangleHeightAt(px, pz) + 0.045, pz)
                }
                if(i > 0)
                {
                    const a = start + (i - 1) * 2
                    faces.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
                }
            }
        }
        if(positions.length)
        {
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
            geometry.setIndex(faces)
            group.add(new THREE.Mesh(geometry, this.markingMaterial))
            disposables.push(geometry)
        }

        for(const sign of this.signs)
        {
            if(owns(sign.point.x, sign.point.z))
                this.addSign(group, terrain, sign, disposables)
        }
        return () => disposables.forEach(item => item.dispose())
    }

    addSign(group, terrain, sign, disposables)
    {
        const { x, z, tx, tz } = sign.point
        const offset = (HIGHWAY_HALF_WIDTH + 3.8) * sign.side
        const px = x - tz * offset
        const pz = z + tx * offset
        const y = terrain.triangleHeightAt(px, pz)

        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 164
        const context = canvas.getContext('2d')
        context.fillStyle = '#29232e'
        context.fillRect(0, 0, 512, 164)
        context.strokeStyle = sign.road.color
        context.lineWidth = 6
        context.strokeRect(9, 9, 494, 146)
        context.fillStyle = '#fff2df'
        context.textAlign = 'center'
        context.font = '700 39px sans-serif'
        context.fillText(sign.label, 256, 70, 468)
        context.fillStyle = sign.road.color
        context.font = '700 25px sans-serif'
        context.fillText(sign.detail, 256, 117, 468)
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        const material = new THREE.MeshBasicMaterial({ map })
        const board = new THREE.Mesh(this.boardGeometry, material)
        board.position.set(px, y + 2.5, pz)
        const facing = sign.reverse ? 1 : -1
        board.rotation.y = Math.atan2(facing * tx, facing * tz)
        group.add(board)
        for(const side of [-1, 1])
        {
            const post = new THREE.Mesh(this.postGeometry, this.postMaterial)
            const x = px - side * tz * 2
            const z = pz + side * tx * 2
            const ground = terrain.triangleHeightAt(x, z)
            const top = y + 2.1
            post.scale.y = Math.max(0.1, top - ground)
            post.position.set(x, ground + post.scale.y / 2, z)
            group.add(post)
        }
        disposables.push(map, material)
    }
}
