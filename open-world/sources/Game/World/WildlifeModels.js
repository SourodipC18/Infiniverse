import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Dimensions in world metres. Body length excludes the head and tail.
function species(coat, markings, length, width, legs, depth, pace, mass, hop = .035)
{
    return { coat, markings, length, width, legs, depth, pace, mass, hop, scale: 1, lift: 0 }
}

export const SPECIES = {
    deer: species('#b87340', '#ffe4ba', 1.28, .53, .78, .65, 1.4, 90),
    fox: species('#de6129', '#fff1cb', .89, .36, .34, .41, 1.22, 8),
    rabbit: species('#c2a48f', '#fff3de', .56, .37, .16, .43, .9, 3, .19),
    goat: species('#c7a576', '#463332', 1.04, .52, .47, .61, .94, 43),
    sheep: species('#f0e2c5', '#493e41', 1.16, .79, .37, .81, .67, 65),
    cow: species('#fff1d2', '#453735', 1.85, .89, .58, 1.04, .68, 490),
    horse: species('#995234', '#382a31', 1.83, .72, .89, .92, 1.6, 430),
    pig: species('#eb9c91', '#ba5c69', 1.16, .7, .26, .67, .78, 105),
    boar: species('#65493e', '#322832', 1.24, .65, .35, .76, 1.04, 112),
    dog: species('#d39a55', '#5a3931', .89, .42, .41, .5, 1.26, 22),
    raccoon: species('#847f7d', '#2c2a32', .75, .39, .21, .46, .84, 9),
    skunk: species('#292630', '#fff6e3', .69, .36, .19, .41, .74, 5),
    duck: species('#88684b', '#26705a', .75, .45, .16, .42, .8, 2, .055),
    chicken: species('#f8dfb2', '#bb4133', .57, .41, .23, .53, .77, 3, .06),
    tortoise: species('#538559', '#a4ba61', .82, .68, .12, .43, .29, 15, .012)
}

export const WILDLIFE_TYPES = Object.keys(SPECIES)

const dark = '#251f29', cream = '#fff2d5', orange = '#f6a442'

// Bake per-part colours once. Each animal draws a body and two diagonal leg pairs.
function buildAnimal(kind, material)
{
    const { coat, markings, length, width, legs, depth } = SPECIES[kind]
    const bird = kind === 'duck' || kind === 'chicken'
    const shell = kind === 'tortoise'
    const longNeck = kind === 'horse' || kind === 'deer'
    const snout = kind === 'boar' || kind === 'pig'
    const masked = kind === 'raccoon' || kind === 'skunk'
    const group = new THREE.Group()
    group.name = kind
    const pieces = []
    const oval = (tint, x, y, z, rx, ry, rz, tilt = 0, roll = 0) => {
        const part = new THREE.SphereGeometry(1, 8, 6).scale(rx, ry, rz)
            .rotateX(tilt).rotateZ(roll).translate(x, y, z)
        const colors = new Float32Array(part.attributes.position.count * 3)
        const color = new THREE.Color(tint)
        for(let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
        part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        pieces.push(part)
    }
    const finish = name => {
        const mesh = new THREE.Mesh(mergeGeometries(pieces), material)
        mesh.name = name
        mesh.receiveShadow = true
        for(const piece of pieces) piece.dispose()
        pieces.length = 0
        group.add(mesh)
        return mesh
    }
    const body = legs + depth * .47
    const head = shell ? body - .07 : body + depth * (longNeck ? 1.06 : bird ? .93 : snout ? .09 : .45)
    const nose = length * (longNeck ? .57 : .49)
    const size = width * (shell ? .17 : bird ? .32 : kind === 'sheep' ? .28 : .41)
    const face = kind === 'duck' || kind === 'sheep' ? markings : coat
    oval(coat, 0, body, 0, width * .54, depth * .54, length * .59)
    oval(face, 0, (head + body) / 2, nose * .78, size * .82, (head - body) / 2 + size * .77, size, .38)
    oval(face, 0, head, nose, size, size * 1.04, size * 1.13)
    if(bird) {
        oval(orange, 0, head - .016, nose + size, .1, .045, .15)
        oval(kind === 'duck' ? dark : coat, 0, body + .11, -length * .5, .15, .23, .085, -.7)
        if(kind === 'chicken') {
            for(let i = 0; i < 3; i++) oval(markings, 0, head + size, nose + i * .06 - .06, .04, .08, .05)
            oval(markings, 0, head - size, nose + size, .046, .075, .047)
        } else oval(cream, 0, head - .144, nose * .9, .133, .036, .135)
    } else if(!shell) {
        const muzzle = snout || kind === 'cow' ? '#e89487' : longNeck ? markings : cream
        oval(muzzle, 0, head - size * .37, nose + size, size * .7, size * .53, size * .71)
        if(!snout) oval(dark, 0, head - size * .21, nose + size * 1.57, size * .32, size * .22, size * .2)
    }
    for(const side of [-1, 1]) {
        if(bird) oval(kind === 'duck' ? '#546376' : '#cc9150', side * .2, body, -.03, .08, .17, length * .43)
        if(masked) oval(markings, side * size * .5, head + size * .1, nose + size * .84, size * .55, size * .34, size * .26)
        oval(dark, side * size * .62, head + size * .14, nose + size * .9, .031, .036, .034)
        if(bird || shell) continue
        if(snout) oval('#733f44', side * size * .29, head - size * .34, nose + size * 1.65, .026, .035, .02)
        const ear = kind === 'rabbit' ? .27 : size * .67
        const floppy = kind === 'dog' || kind === 'sheep'
        oval(floppy || longNeck ? markings : coat, side * size * .78, head + (floppy ? 0 : size * .84 + ear * .36),
            nose - .03, size * .35, ear, size * .32, -.18, -side * .33)
        if(kind === 'rabbit') oval('#ea9995', side * .15, head + .25, nose + .02, .032, .18, .025, -.18, -side * .33)
        if(kind === 'deer' || kind === 'goat' || kind === 'cow') {
            const h = kind === 'deer' ? .34 : .18
            oval(kind === 'deer' ? '#624432' : cream, side * size * .74, head + size + h * .53, nose - .05, .044, h, .046, -.32, -side * .5)
            if(kind === 'deer') {
                for(let i = 0; i < 2; i++) oval('#624432', side * (.18 + .09 * i), head + .47 + i * .13, nose - .1, .034, .16, .032, .27, side * .24)
            }
        }
        if(kind === 'boar') oval(cream, side * size * .67, head - .045, nose + size * 1.26, .035, .13, .04, .33, -side * .24)
        if(kind === 'cow') {
            oval(markings, side * .39, body + .1, -.28, .12, .35, .38)
            oval(markings, side * .36, body - .09, .45, .12, .24, .2)
        }
    }
    if(kind === 'sheep') {
        for(let i = 0; i < 10; i++) oval(coat, Math.sin(i * 2.4) * .27, body + .23, (i - 5) * .095, .25, .26, .24)
    }
    if(kind === 'horse' || kind === 'boar') oval(markings, 0, (head + body) * .5 + depth * .25, nose * .58, .11, depth * .52, .17, .45)
    if(kind === 'skunk') {
        oval(cream, 0, body + depth * .45, -.02, .055, .061, length * .48)
        oval(cream, 0, head + .116, nose, .038, .064, .14)
    }
    if(kind === 'fox' || masked) {
        for(let i = 0; i < 6; i++) {
            const tint = kind === 'raccoon' ? (i % 2 ? dark : coat) : i > 3 ? cream : coat
            oval(tint, 0, body + i * (kind === 'skunk' ? .135 : .042), -length * .5 - i * .103, .12, .14, .126)
        }
    } else if(!bird && !shell) {
        const up = kind === 'dog' || kind === 'goat'
        oval(kind === 'rabbit' ? cream : markings, 0, body + (longNeck ? -.22 : .12), -length * .57,
            .08, longNeck ? .42 : up ? .22 : .105, .092, up ? -.7 : .23)
    }
    if(shell) {
        for(let i = -1; i <= 1; i++) oval(markings, 0, body + .192 - Math.abs(i) * .04, i * .21, .14, .061, .12)
    }
    finish('body')
    for(const side of [-1, 1]) {
        for(const end of bird ? [1] : [-1, 1]) {
            const x = side * end * width * .31, z = bird ? 0 : end * length * .31
            const thickness = bird ? .031 : Math.min(.115, width * .137)
            // Extend the hip above the moving leg so the stride stays connected to the torso.
            const hip = bird ? .11 : depth * .38
            oval(bird ? orange : coat, x, (hip - legs) * .5, z, thickness, (hip + legs) * .53, thickness)
            if(!bird) oval(coat, x, hip * .33, z, thickness * 1.18, hip * .79, thickness * 1.38)
            oval(bird ? orange : shell ? markings : dark, x, -legs + .047, z + .032, thickness * 1.2, .062, bird ? .112 : thickness * 1.45)
        }
        finish(side < 0 ? 'strideA' : 'strideB').position.y = legs
    }
    return group
}

export class WildlifeModels
{
    constructor(material)
    {
        this.material = material
        this.templates = new Map()
    }

    create(kind)
    {
        if(!this.templates.has(kind)) this.templates.set(kind, buildAnimal(kind, this.material))
        return this.templates.get(kind).clone()
    }
}
