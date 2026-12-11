// Coordinates and forage offsets keep each animal on its own patch of ground.
export const WILDLIFE_HABITATS = {
    harbor: [
        { kind: 'cat', homes: [[136.4, 51.7], [137.4, 55.1], [138, 59.7]], radius: 0.65 }
    ],
    market: [
        { kind: 'cat', homes: [[233.8, 56.9], [235.4, 60.1], [237.8, 55.8]], radius: 0.85 }
    ],
    grove: [
        {
            kind: 'cat', homes: [[327.4, 4.7], [331.8, 5.25], [336.4, 4.8], [341, 5.2]], radius: 1.15,
            forage: [[1.8, 0.2], [1.6, -0.25], [1.7, 0.3], [1.5, -0.35]]
        },
        { kind: 'owl', homes: [[347.8, -7.2], [351.5, -6.8], [348.5, -3.3]], radius: 0.8 }
    ],
    fields: [
        {
            kind: 'cat', homes: [[114.5, 827.2], [116.2, 831], [114.9, 835.3], [116.5, 839.4]], radius: 1.15,
            forage: [[1.5, 1.15], [1.7, -0.8], [1.45, 0.9], [1.5, 0.75]]
        }
    ]
}

const CLEARINGS = [
    { x: 335, z: 5, width: 10.4, depth: 2.5 },
    { x: 116.1, z: 834, width: 3.8, depth: 9.2 }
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
