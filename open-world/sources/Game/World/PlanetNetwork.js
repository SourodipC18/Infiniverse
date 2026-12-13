import { FROST_ROUTE } from './OrbitalRoutes.js'

export const FROST_SEED = 71403

export const ARCHETYPES = {
    ice: { title: 'Ice Shelf', gravity: 7.8, traction: .74,
        sky: '#537b93', fog: '#9ebed6', light: '#d8fcff', ground: '#426491', ridges: '#c4ecf8', cliffs: '#496384',
        terrain: (x, z, p) => 5 * Math.sin(x * .042 + p) + 3 * Math.cos(z * .058 - p) + 3.8 * Math.cos(x * .08 - z * .024 + p),
        formation: [0, 5, 1, 1], hazard: null },
    basalt: { title: 'Basalt Highlands', gravity: 10.4, traction: .96,
        sky: '#534953', fog: '#ab8481', light: '#ffd7a3', ground: '#3e3442', ridges: '#9a6b60', cliffs: '#544154',
        terrain: (x, z, p) => 10 * Math.tanh(2 * Math.sin(x * .028 + z * .031 + p)) + 2.8 * Math.sin(z * .112),
        formation: [.82, 6, 1.35, 1.4], survey: 'park', hazard: { name: 'Pressure vent', impulse: 9, color: '#ff9467' } },
    salt: { title: 'Salt Flats', gravity: 9.1, traction: .82,
        sky: '#5d8e94', fog: '#d8d2b0', light: '#fbf4d0', ground: '#808882', ridges: '#e8dcb9', cliffs: '#879c91',
        terrain: (x, z, p) => .9 * Math.sin(x * .043 + p) + 4 * Math.max(0, Math.sin(z * .036 + p)) ** 5,
        formation: [.52, 4, 2, .4], survey: 'ordered', hazard: null },
    volcanic: { title: 'Volcanic Rifts', gravity: 5.6, traction: .87,
        sky: '#542536', fog: '#b05847', light: '#ffb17a', ground: '#482a38', ridges: '#ae5940', cliffs: '#673041',
        terrain: (x, z, p) => 6 * Math.cos(z * .06 + p) - 13 * Math.max(0, Math.cos(x * .045 + z * .021 + p)) ** 8,
        formation: [.12, 4, 1, 1.55], hazard: { name: 'Volatile magma', impulse: 13, color: '#ff6333' } },
    dunes: { title: 'Dune Sea', gravity: 4.8, traction: .66,
        sky: '#aa7960', fog: '#c99574', light: '#fff0bd', ground: '#9e5337', ridges: '#f1bb79', cliffs: '#ae6e55',
        terrain: (x, z, p) => 8 * Math.sin(x * .035 + z * .029 + p + .8 * Math.sin(z * .021)) + Math.sin(x * .17 - z * .07),
        formation: [.25, 7, 2.1, .6], hazard: null },
    crystal: { title: 'Crystal Hollow', gravity: 2.9, traction: .91,
        sky: '#272b53', fog: '#786898', light: '#b6e8ff', ground: '#403458', ridges: '#a779c3', cliffs: '#574073',
        terrain: (x, z, p) => 7 * Math.abs(Math.sin(x * .052 + p) * Math.cos(z * .048 - p)) - 4,
        formation: [.18, 5, .65, 1.8], survey: 'ordered', hazard: { name: 'Resonant crystal', impulse: 7, color: '#e78cff' } }
}

const types = Object.keys(ARCHETYPES)
const names = { 'cinder/0': 'Frostglass Reach', 'cinder/1': 'Obsidian Steppe' }
const root = { id: 'cinder', name: 'Cinder Basin', seed: 29317, depth: 0, parentId: 'home', type: 'cinder' }

export function seededRandom(seed)
{
    let state = seed >>> 0
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0
        return state / 4294967296
    }
}

export function planetNode(id)
{
    if(id === 'cinder') return root
    if(!/^cinder(?:\/[01])+$/.test(id)) throw new Error('Invalid planet address')
    let seed = root.seed
    let typeIndex = -1
    const steps = id.slice(7).split('/')
    for(const [depth, step] of steps.entries()) {
        const branch = Number(step)
        typeIndex = depth === 0 ? branch : (typeIndex + 1 + branch) % types.length
        seed = depth === 0 && branch === 0 ? FROST_SEED : Math.imul(seed ^ (0x9e3779b9 + branch), 2246822519) >>> 0
    }
    const type = types[typeIndex]
    return { id, seed, type, depth: steps.length, parentId: id.slice(0, id.lastIndexOf('/')),
        name: names[id] ?? ARCHETYPES[type].title + ' ' + seed.toString(36).toUpperCase() }
}

export function planetChildren(id)
{
    return [planetNode(id + '/0'), planetNode(id + '/1')]
}

export function planetRoute(child)
{
    if(child.id === 'cinder/0') return FROST_ROUTE
    const palette = ARCHETYPES[child.type]
    const random = seededRandom(child.seed ^ 0x7ab319)
    return { name: child.id === 'cinder/1' ? 'Ember Corridor' : child.name + ' Approach',
        sky: palette.sky, dust: palette.cliffs, light: palette.light, bend: 35 + random() * 40,
        waves: 2 + Math.floor(random() * 3), phase: random() * 6.28, belt: random() - .5,
        meteorEvery: palette.hazard ? 3 : 5, lanes: Array.from({ length: 11 }, () => Math.round(random() * 44 - 22)) }
}
