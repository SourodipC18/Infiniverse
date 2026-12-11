// [world x, world z, wait in seconds, idle pose, optional facing in radians]
export const RESIDENT_GROUPS = {
    harbor: [
        [
            { role: 'dockhand', variant: 0, pace: 0.94, stops: [[181.5, 37, 3.2, 'work'], [180.8, 35.1, 1.8], [180.9, 33.2, 4.3, 'work']] },
            { role: 'dockhand', variant: 2, pace: 0.78, stops: [[190.4, 34.3, 2.8], [192, 36.4, 5.2, 'work']] },
            { role: 'mechanic', variant: 1, pace: 0.88, stops: [[186.3, 30.7, 4.8, 'work'], [184.7, 31.0, 3.9, 'look']] }
        ],
        [
            { role: 'tea', variant: 2, pace: 0.80, stops: [[136, 35.6, 4, 'work', -1.5], [137, 37.4, 3.8, 'greet', 1.3]] },
            { role: 'visitor', variant: 3, pace: 0.91, stops: [[136.8, 33.3, 2.2, 'look'], [136.3, 31.7, 4.7, 'look']] }
        ]
    ],
    market: [
        [
            { role: 'grocer', variant: 1, pace: 0.84, stops: [[229.1, 55.8, 4.7, 'work', 1.1], [229.2, 59, 2.6, 'greet', 1.5]] },
            { role: 'tea', variant: 0, pace: 0.79, stops: [[241.5, 58.2, 5.3, 'work', Math.PI], [244.2, 58.9, 2.7, 'work', -1.7]] },
            { role: 'shopper', variant: 2, pace: 1.06, stops: [[233, 52.3, 1.5], [232.4, 54.5, 2.8, 'greet', -1.5], [231.3, 56.9, 4.1, 'look', -1.4]] },
            { role: 'customer', variant: 3, pace: 0.93, stops: [[241.3, 53.1, 3.2], [240.7, 55.7, 4.7, 'greet', 0.2]] },
            { role: 'walker', variant: 0, pace: 0.99, stops: [[236.3, 64.2, 2.8, 'look', -1.4], [237.1, 65.8, 1.8], [239.5, 67, 3.1]] },
            { role: 'shopper', variant: 1, pace: 0.90, stops: [[230.5, 63.6, 3.6, 'look', 1.1], [230.6, 66.6, 3.9, 'greet', 1.2]] },
            { role: 'customer', variant: 2, pace: 0.91, stops: [[239.5, 55.1, 3.1], [239.5, 58.3, 4.4, 'look', 1.5]] },
            { role: 'walker', variant: 3, pace: 1.10, stops: [[236.1, 51.8, 1.4], [236.9, 53.8, 2.5], [235.1, 54.9, 2.9, 'look', -1.1]] }
        ],
        [
            { role: 'walker', variant: 2, pace: 1.08, stops: [[217, 25.9, 2.7], [219.5, 26.4, 3.5, 'look', -1.8]] },
            { role: 'shopper', variant: 0, pace: 0.87, stops: [[221.8, 36.6, 3.9, 'look', -1.4], [224.6, 36.3, 2.2]] }
        ]
    ],
    grove: [
        [
            { role: 'grower', variant: 2, pace: 0.86, stops: [[316, 2.4, 4.5, 'work'], [315, 2.7, 2], [313.8, 2.2, 4, 'work']] },
            { role: 'grower', variant: 0, pace: 0.98, stops: [[320.4, 2.4, 2.8, 'work'], [324, 3.0, 3.6, 'work']] },
            { role: 'walker', variant: 3, pace: 1.03, stops: [[312, 0.3, 3], [312.3, -2.6, 4.7, 'look']] }
        ],
        [
            { role: 'grower', variant: 1, pace: 0.81, stops: [[333.4, -3.2, 4.2, 'work'], [334.3, -0.7, 3.1, 'work']] }
        ]
    ],
    ridge: [
        [
            { role: 'ranger', variant: 1, pace: 0.82, stops: [[154, -522.3, 3.8, 'greet'], [155.8, -523.1, 6, 'look']] },
            { role: 'hiker', variant: 0, pace: 1.04, stops: [[163.4, -522.1, 4, 'look'], [166.3, -521.5, 2.8], [169.7, -523.9, 3.6, 'look']] },
            { role: 'visitor', variant: 3, pace: 0.86, stops: [[161, -521.4, 4.1], [158.2, -522.4, 5.2, 'greet']] }
        ],
        [
            { role: 'hiker', variant: 2, pace: 0.79, stops: [[228.1, -569, 6, 'look', 1.5], [228.2, -567.5, 4.2, 'look', 1.5]] },
            { role: 'visitor', variant: 1, pace: 0.88, stops: [[227.9, -572, 5.4, 'look', 1.5], [227.4, -571.3, 3.4]] }
        ]
    ],
    fields: [
        [
            { role: 'grower', variant: 0, pace: 0.82, stops: [[176.1, 787.1, 5.3, 'work'], [177.9, 788.8, 3.5, 'work']] },
            { role: 'tea', variant: 1, pace: 0.87, stops: [[181.1, 787.1, 4.1, 'work'], [183, 787.8, 2.6, 'greet']] },
            { role: 'shopper', variant: 3, pace: 0.95, stops: [[185.8, 791.1, 3.5], [183.2, 790.6, 5.1, 'look']] },
            { role: 'customer', variant: 2, pace: 0.84, stops: [[191.4, 799.5, 3.4], [190.1, 800.2, 4.8, 'look']] }
        ],
        [
            { role: 'grower', variant: 3, pace: 0.90, stops: [[143.5, 743.9, 4.4, 'work'], [146.7, 744.3, 3.7, 'work']] },
            { role: 'grower', variant: 2, pace: 0.88, stops: [[151.8, 740.6, 4, 'work'], [153.5, 741.8, 3.4, 'work']] }
        ]
    ],
    quarry: [
        [
            { role: 'mechanic', variant: 1, pace: 0.82, stops: [[-856.7, 87.6, 5.4, 'work'], [-855, 89.7, 2.2, 'work']] },
            { role: 'mechanic', variant: 3, pace: 0.97, stops: [[-845, 86.9, 3.3, 'work'], [-843.2, 89.9, 4.6, 'work']] },
            { role: 'dockhand', variant: 0, pace: 0.87, stops: [[-859.8, 101.9, 5.6, 'work'], [-857.3, 103.5, 3.2]] }
        ],
        [
            { role: 'visitor', variant: 2, pace: 0.77, stops: [[-991, 70.7, 5.8, 'look', 0], [-990, 71.8, 3.1, 'look', 0]] },
            { role: 'hiker', variant: 1, pace: 0.85, stops: [[-987.1, 69.8, 3.8, 'look', 0], [-988.9, 69.1, 5.1, 'look', 0]] }
        ]
    ],
    circuit: [
        [
            { role: 'marshal', variant: 0, pace: 0.82, stops: [[154.2, -59.2, 4.9, 'greet', 0], [156.2, -59.7, 2.5, 'greet', 0]] },
            { role: 'visitor', variant: 3, pace: 0.86, stops: [[158.4, -59.4, 4.2, 'look'], [161.1, -58.3, 3, 'greet']] },
            { role: 'hiker', variant: 2, pace: 0.92, stops: [[159.7, -57.7, 3.6], [161.9, -56.7, 5, 'look']] }
        ]
    ],
    overlook: [
        [
            { role: 'hiker', variant: 1, pace: 0.76, stops: [[300, -58.7, 4.7, 'look', 0], [298.2, -58.4, 2.6, 'look', 0]] },
            { role: 'visitor', variant: 0, pace: 0.82, stops: [[303.5, -58.6, 5.6, 'look', 0], [302.2, -58.8, 2.2]] }
        ]
    ]
}
