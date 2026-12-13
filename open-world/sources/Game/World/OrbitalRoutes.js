export const TRANSFER_LENGTH = 4140

// Each departure has its own marked lane, lighting and debris chart.
export const ORBITAL_ROUTES = {
    east: { name: 'Lantern Passage', sky: '#101128', light: '#a3dedb', dust: '#698da3', bend: 32, waves: 2, phase: .3, belt: .18,
        lanes: [0,-19,16,0,24,-23,0,15,-12,0,18,-17], meteorEvery: 3 },
    north: { name: 'Polar Arc', sky: '#0d2330', light: '#9afae2', dust: '#77a5aa', bend: 62, waves: 3, phase: .9, belt: -.58,
        lanes: [-14,3,21,-4,-23,15,0,-18,11,0], meteorEvery: 2 },
    west: { name: 'Quarry Belt', sky: '#251824', light: '#ffc097', dust: '#b48075', bend: 44, waves: 4, phase: -.4, belt: .41,
        lanes: [0,20,-21,4,19,-9,-18,7,23,-4,18,-22,0,14], meteorEvery: 4 },
    south: { name: 'Solar Reach', sky: '#201630', light: '#d8b8ff', dust: '#9578ad', bend: 76, waves: 2, phase: 1.6, belt: -.22,
        lanes: [16,-15,2,23,-18,0,17,-23,4,20,-8], meteorEvery: 3 }
}

export const FROST_ROUTE = {
    name: 'Glacier Passage', sky: '#0d192e', light: '#b5ebff', dust: '#7295bd',
    bend: 56, waves: 3, phase: .7, belt: -.37,
    lanes: [12, -14, 0, 17, -19, 3, 21, -16, -3, 19, 0], meteorEvery: 4
}

export function laneCenter(route, station)
{
    return route.bend * Math.sin(station / TRANSFER_LENGTH * Math.PI * 2 * route.waves + route.phase)
}

export function laneOffset(route, distance, ahead, homeward)
{
    const origin = homeward ? TRANSFER_LENGTH - distance : distance
    const direction = homeward ? -1 : 1
    return direction * (laneCenter(route, origin + direction * ahead) - laneCenter(route, origin))
}
