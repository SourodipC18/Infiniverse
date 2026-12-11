import * as THREE from 'three/webgpu'

export function createHovercraft() {
    const craft = new THREE.Group()
    // This body is drawn facing -Z. The upstream physics chassis faces +X.
    craft.rotation.y = -Math.PI / 2

    const metal = new THREE.MeshStandardMaterial({ color: '#848c80', metalness: .42, roughness: .36 })
    const trim = new THREE.MeshStandardMaterial({ color: '#26333a', metalness: .55, roughness: .45 })
    const glass = new THREE.MeshPhysicalMaterial({ color: '#283f50', metalness: .2, roughness: .2, clearcoat: .8 })
    const thruster = new THREE.MeshBasicMaterial({ color: '#a4f6e9' })
    const headlightMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff' })
    const brakeMaterial = new THREE.MeshBasicMaterial({ color: '#9b1525', toneMapped: false })
    const hazardMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb329').multiplyScalar(9), toneMapped: false })
    const light = new THREE.MeshBasicMaterial({ color: '#f6b280' })

    const add = (geometry, material, x, y, z) => {
        const mesh = new THREE.Mesh(geometry, material)
        mesh.position.set(x, y, z)
        mesh.castShadow = true
        mesh.receiveShadow = true
        craft.add(mesh)
        return mesh
    }
    const panel = (points, depth) => {
        const outline = new THREE.Shape()
        points.forEach(([x,z], i) => i ? outline.lineTo(x,-z) : outline.moveTo(x,-z))
        outline.closePath()
        return new THREE.ExtrudeGeometry(outline, {
            depth, bevelSize: .09, bevelThickness: .08, bevelSegments: 2,
        }).rotateX(-Math.PI / 2)
    }

    const outline = [[-.65,-2.37],[.65,-2.37],[1.24,-1.35],[1.4,.68],[1.04,1.85],[-1.04,1.85],[-1.4,.68],[-1.24,-1.35]]
    const hull = panel(outline, .25)
    add(hull, metal, 0, .11, 0)
    add(hull, trim, 0, -.12, 0).scale.set(.95,.7,.96)
    add(panel([[-.36,-1.42],[.36,-1.42],[.67,-.57],[.67,.38],[.42,.9],[-.42,.9],[-.67,.38],[-.67,-.57]], .28), glass, 0, .39, 0)

    for (const side of [-1, 1]) {
        add(new THREE.CylinderGeometry(.3,.43,1.65,12), trim, side*1.1,.12,.72).rotation.x = Math.PI/2
        add(new THREE.TorusGeometry(.28,.052,8,20), metal, side*1.1,.12,1.56)
        add(new THREE.CircleGeometry(.225,20), thruster, side*1.1,.12,1.57)
        add(new THREE.BoxGeometry(.12,.085,.34), light, side*.82,.25,-1.65)
        for (const z of [.28,.45,.62])
            add(new THREE.BoxGeometry(.22,.035,.055), trim, side*.85,.375,z)
    }

    // The nose narrows toward the centre. Sweep the strip around its two corners.
    const headlightPath = new THREE.CurvePath()
    const curve = (start, control, end) => new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(...start), new THREE.Vector3(...control), new THREE.Vector3(...end)
    )
    headlightPath.add(curve([-1.11, 0, 0.71], [-0.96, 0, 0.44], [-0.75, 0, 0.12]))
    headlightPath.add(curve([-0.75, 0, 0.12], [-0.68, 0, 0], [-0.55, 0, 0]))
    headlightPath.add(new THREE.LineCurve3(new THREE.Vector3(-0.55, 0, 0), new THREE.Vector3(0.55, 0, 0)))
    headlightPath.add(curve([0.55, 0, 0], [0.68, 0, 0], [0.75, 0, 0.12]))
    headlightPath.add(curve([0.75, 0, 0.12], [0.96, 0, 0.44], [1.11, 0, 0.71]))
    const headlight = add(new THREE.TubeGeometry(headlightPath, 40, .065, 8), headlightMaterial, 0, .26, -2.45)
    headlight.castShadow = false
    add(new THREE.BoxGeometry(2.16, .18, .15), brakeMaterial, 0, .36, 1.96).castShadow = false

    // Follow the tapered side panels near the front and rear.
    const blinkerGeometry = new THREE.BoxGeometry(.045, .16, .24)
    const blinkers = [-1, 1].flatMap(side => {
        const front = add(blinkerGeometry, hazardMaterial, side * 1.27, .27, -1.48)
        front.rotation.y = side * Math.atan(0.59 / 1.02)
        const rear = add(blinkerGeometry, hazardMaterial, side * 1.18, .27, 1.73)
        rear.rotation.y = -side * Math.atan(0.36 / 1.17)
        return [front, rear]
    })
    for(const blinker of blinkers)
    {
        blinker.castShadow = false
        blinker.visible = false
    }
    craft.userData.blinkers = blinkers

    craft.userData.headlight = headlight
    craft.userData.brakeMaterial = brakeMaterial
    craft.scale.setScalar(.9)
    return craft
}
