export const FOREST_HABITAT = { id: 'forest-pullout', x: 95.2, z: -346.5 }

// Coordinates and forage offsets keep each animal on its own patch of ground.
export const WILDLIFE_HABITATS = {
    harbor: [
        { kind: 'cat', homes: [[136.4, 51.7], [137.4, 55.1], [138, 59.7]], radius: 0.65 },
        {
            kind: 'cat', homes: [[126.8, 53], [128.4, 56.9], [129.8, 60.9]], radius: 0.5,
            pace: 0.52, forage: [[0.35, 0.8], [-0.5, 0.7], [0.85, -0.5]]
        }
    ],
    market: [
        { kind: 'cat', homes: [[233.8, 56.9], [235.4, 60.1], [237.8, 55.8]], radius: 0.85 }
    ],
    grove: [
        {
            kind: 'cat', homes: [[329, 9.3], [333.2, 8], [337.3, 9], [341, 6.8]], radius: 1.1,
            forage: [[1.6, -0.3], [1.5, 0.4], [1.6, -0.3], [1.75, -0.6]]
        },
        { kind: 'owl', homes: [[347.8, -7.2], [351.5, -6.8], [348.5, -3.3]], radius: 0.8 }
    ],
    fields: [
        {
            kind: 'cat', homes: [[114.7, 829.6], [119, 830], [114.8, 834.4], [119, 835.1]], radius: 1.15,
            forage: [[0.8, 1.15], [1.2, -0.8], [0.8, 1.4], [1.2, 0.75]]
        }
    ],
    'forest-pullout': [
        {
            kind: 'owl', homes: [[90.6, -345.4], [94.7, -346.1], [98.6, -345.2]], radius: 1.05,
            forage: [[-0.8, -1.6], [0.6, -1.45], [1.1, -1.2]]
        }
    ],
    overlook: [
        {
            kind: 'owl', homes: [[296.7, -51.4], [301.1, -50.2], [305.4, -51.0]], radius: 1,
            forage: [[0.35, -1.35], [0.5, 1.45], [0.95, 1.2]]
        }
    ]
}

const CLEARINGS = [
    { x: 335, z: 8.5, width: 10.4, depth: 3.8 },
    { x: 117.3, z: 832.8, width: 5.7, depth: 6.6 },
    { x: 128.3, z: 57, width: 3.7, depth: 5.7 },
    { x: FOREST_HABITAT.x, z: FOREST_HABITAT.z, width: 8.5, depth: 5.7 },
    { x: 301, z: -50.2, width: 7.5, depth: 4.1 }
]

// Keep short grass in observation areas without straight mowing edges.
export function wildlifeGrassFactor(x, z)
{
    for(const { x: centerX, z: centerZ, width, depth } of CLEARINGS)
    {
        const dx = (x - centerX) / width
        const dz = (z - centerZ) / depth
        const distanceSquared = dx * dx + dz * dz
        if(distanceSquared < 1)
            return 0.25 + 0.75 * distanceSquared ** 2
    }
    return 1
}
