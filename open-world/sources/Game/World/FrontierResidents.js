import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const SKIN = ['#dcb08f', '#9d6247', '#b88062', '#e4bc9b']
const HAIR = ['#473237', '#322a2b', '#664538', '#73564b']
const OUTFITS = {
    grocer: { coat: '#507d68', pants: '#464759', apron: '#e5c4a0' },
    tea: { coat: '#b66b59', pants: '#553d51', apron: '#efcc9a' },
    shopper: { coat: '#be8954', pants: '#535872', bag: '#8c5139' },
    walker: { coat: '#5e8190', pants: '#555361' },
    customer: { coat: '#966287', pants: '#4c4a62', bag: '#8c5139' },
    dockhand: { coat: '#496f83', pants: '#484657', hat: '#d5a155', crate: '#9e7051' },
    grower: { coat: '#758c58', pants: '#5d4b44', hat: '#be985d', crate: '#985a46' },
    hiker: { coat: '#ae6c55', pants: '#4b5360', pack: '#e3b169' },
    ranger: { coat: '#52786b', pants: '#574d44', hat: '#625641', pack: '#9d6c48' },
    mechanic: { coat: '#596981', pants: '#4e4b59', hat: '#c88d55', stripe: '#ddb888' },
    visitor: { coat: '#a66f86', pants: '#4d5460', pack: '#788f88' },
    marshal: { coat: '#cc8054', pants: '#555265', hat: '#c98b62', stripe: '#f5cb91' }
}

// Each pose is built from the same five meshes. Model variants share their
// geometry and material across streamed copies.
function colored(geometry, tint, x, y, z)
{
    const color = new THREE.Color(tint)
    const colors = new Float32Array(geometry.attributes.position.count * 3)
    for(let i = 0; i < colors.length; i += 3)
        color.toArray(colors, i)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geometry.translate(x, y, z)
}

const box = (tint, x, y, z, width, height, depth) =>
    colored(new THREE.BoxGeometry(width, height, depth), tint, x, y, z)
const taper = (tint, x, y, z, top, bottom, height, depth = 1) =>
    colored(new THREE.CylinderGeometry(top, bottom, height, 8).scale(1, 1, depth), tint, x, y, z)
const sphere = (tint, x, y, z, width, height, depth) =>
    colored(new THREE.SphereGeometry(1, 8, 6).scale(width, height, depth), tint, x, y, z)

export class ResidentModels
{
    constructor(material)
    {
        this.material = material
        this.templates = new Map()
    }

    create(role, variant)
    {
        const key = `${role}:${variant}`
        if(!this.templates.has(key))
            this.templates.set(key, this.build(role, variant))
        return this.templates.get(key).clone()
    }

    build(role, variant)
    {
        const outfit = OUTFITS[role]
        const skin = SKIN[variant % SKIN.length]
        const hair = HAIR[variant % HAIR.length]
        const resident = new THREE.Group()
        const figure = new THREE.Group()
        figure.name = 'figure'
        resident.add(figure)

        const part = (name, pieces, x = 0, y = 0) =>
        {
            const mesh = new THREE.Mesh(mergeGeometries(pieces), this.material)
            for(const geometry of pieces)
                geometry.dispose()
            mesh.name = name
            mesh.position.set(x, y, 0)
            mesh.castShadow = true
            mesh.receiveShadow = true
            figure.add(mesh)
        }

        const body = [
            taper(outfit.pants, 0, 0.76, 0, 0.19, 0.19, 0.18, 0.70),
            taper(outfit.coat, 0, 1.04, 0, 0.23, 0.18, 0.45, 0.69),
            taper(skin, 0, 1.30, 0, 0.069, 0.081, 0.12),
            sphere(skin, 0, 1.48, 0, 0.134, 0.167, 0.126),
            sphere(hair, 0, 1.55, -0.024, 0.140, 0.125, 0.131),
            box(hair, -0.046, 1.498, 0.117, 0.022, 0.017, 0.017),
            box(hair, 0.046, 1.498, 0.117, 0.022, 0.017, 0.017),
            box(skin, 0, 1.468, 0.121, 0.036, 0.040, 0.032)
        ]
        if(outfit.apron)
        {
            body.push(box(outfit.apron, 0, 1.08, 0.147, 0.23, 0.21, 0.035))
            body.push(box(outfit.apron, 0, 0.87, 0.121, 0.30, 0.25, 0.045))
        }
        if(outfit.hat)
        {
            body.push(taper(outfit.hat, 0, 1.601, 0.008, 0.115, 0.145, 0.16))
            body.push(taper(outfit.hat, 0, 1.54, 0.025, 0.191, 0.193, 0.028))
        }
        if(outfit.pack)
            body.push(box(outfit.pack, 0, 1.078, -0.168, 0.27, 0.33, 0.15))
        if(outfit.stripe)
            body.push(box(outfit.stripe, 0, 1.15, 0.146, 0.31, 0.045, 0.025))
        part('body', body)

        for(const [side, name] of [[-1, 'left'], [1, 'right']])
        {
            const arm = [
                taper(outfit.coat, 0, -0.17, 0, 0.078, 0.057, 0.40, 0.87),
                sphere(skin, 0, -0.407, 0.015, 0.052, 0.068, 0.049)
            ]
            if(side === 1 && outfit.bag)
            {
                arm.push(box('#e7c89e', 0, -0.46, 0.021, 0.066, 0.12, 0.059))
                arm.push(box(outfit.bag, 0, -0.58, 0.021, 0.18, 0.20, 0.12))
            }
            if(side === 1 && outfit.crate)
            {
                arm.push(box(outfit.crate, 0, -0.426, 0.115, 0.21, 0.15, 0.15))
                arm.push(box('#d1ae79', 0, -0.420, 0.193, 0.18, 0.023, 0.014))
            }
            part(`${name}Arm`, arm, side * 0.226, 1.22)
            part(`${name}Leg`, [
                taper(outfit.pants, 0, -0.31, 0, 0.093, 0.068, 0.61, 0.90),
                box('#41383c', 0, -0.62, 0.04, 0.15, 0.13, 0.23)
            ], side * 0.099, 0.69)
        }
        return resident
    }
}

export function createResident(models, { role, variant, pace, stops }, terrain, index, alien = null)
{
    const model = alien ?? models.create(role, variant)
    const figure = alien ? model.children[0] : model.getObjectByName('figure')
    const leftArm = model.getObjectByName('leftArm')
    const rightArm = model.getObjectByName('rightArm')
    const leftLeg = model.getObjectByName('leftLeg')
    const rightLeg = model.getObjectByName('rightLeg')
    const route = [...stops, ...stops.slice(1, -1).reverse()]
    let duration = 0
    const segments = route.map(([x, z, wait, action, facing], i) =>
    {
        const [toX, toZ] = route[(i + 1) % route.length]
        const dx = toX - x
        const dz = toZ - z
        const start = duration
        const depart = start + wait
        duration = depart + Math.hypot(dx, dz) / pace
        const heading = Math.atan2(dx, dz)
        return { x, z, dx, dz, start, depart, end: duration, heading, facing: facing ?? heading, action }
    })
    const phase = index * 2.71 + variant * 0.43
    const carrying = Boolean(OUTFITS[role].crate)
    model.rotation.y = segments[0].facing

    const update = (age, delta) =>
    {
        const time = (age + phase) % duration
        const segment = segments.find(({ end }) => time < end)
        const { x, z, dx, dz, start, depart, end, heading, facing, action } = segment
        const walking = time >= depart
        const progress = walking ? (time - depart) / (end - depart) : 0
        const worldX = x + dx * progress
        const worldZ = z + dz * progress
        if(age === 0 || model.position.x !== worldX || model.position.z !== worldZ)
            model.position.set(worldX, terrain.triangleHeightAt(worldX, worldZ), worldZ)
        const glance = !walking && action === 'look' ? Math.sin((time - start) * 0.9) * 0.28 : 0
        const turn = (walking ? heading : facing + glance) - model.rotation.y
        model.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-delta * 9))

        const stride = walking ? Math.sin((time - depart) * Math.PI * 3.6 * pace) : 0
        const breath = Math.sin(age * 2 + phase) * 0.012
        const gesture = Math.sin((time - start) * 3 + phase) * 0.18
        figure.position.y = walking ? Math.abs(stride) * 0.035 : breath
        if(alien) {
            figure.rotation.z = walking ? stride * .09 : action === 'greet' ? gesture : 0
            return
        }
        leftLeg.rotation.x = stride * 0.53
        rightLeg.rotation.x = -stride * 0.53
        leftArm.rotation.x = walking ? -stride * 0.39 : action === 'work' ? -0.62 + gesture : breath
        rightArm.rotation.x = carrying ? -0.55 + stride * 0.10
            : walking ? stride * 0.39 : action === 'greet' ? -0.85 + gesture : breath
    }
    update(0, 1)
    const reactionPose = (stride, startled) =>
    {
        figure.position.y = Math.abs(stride) * 0.04
        if(alien) { figure.rotation.z = stride * .18; return }
        leftLeg.rotation.x = stride * 0.65
        rightLeg.rotation.x = -stride * 0.65
        leftArm.rotation.x = -stride * 0.48 - (startled ? 0.24 : 0)
        rightArm.rotation.x = carrying ? -0.55 : stride * 0.48 - (startled ? 0.31 : 0)
    }
    const watch = (position, delta) =>
    {
        reactionPose(0, false)
        const turn = Math.atan2(position.x - model.position.x, position.z - model.position.z) - model.rotation.y
        model.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-delta * 5))
    }
    return { model, update, reactionPose, watch, routineAge: 0 }
}
