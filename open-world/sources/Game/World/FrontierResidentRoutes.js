// [world x, world z, wait in seconds, idle pose, optional facing in radians]
export const RESIDENT_GROUPS = {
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
    ]
}
