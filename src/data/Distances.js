// Distances and real sizes of deep sky objects, for flying to them. Rounded, commonly quoted values.
import { DEEP_SKY_OBJECTS } from './ConstellationData.js';

/** Start of the name: [distance, radius], both in light years */
const TABLE = {
    M31: [2.5e6, 76000], M33: [2.73e6, 30000], M81: [1.18e7, 45000], M82: [1.2e7, 18500], M51: [3.1e7, 38000],
    M104: [3.1e7, 25000],
    M1: [6500, 5.5], M42: [1344, 12], M43: [1344, 1.5], M57: [2570, 1.3], M27: [1360, 1.4], M97: [2030, 0.9],
    M76: [2500, 0.6], M8: [4100, 55], M20: [4100, 21], M16: [5700, 35], M17: [5500, 20],
    M13: [22200, 84], M22: [10600, 50], M4: [6000, 35], M5: [24500, 80], M15: [33600, 88], M92: [26700, 54],
    M3: [33900, 90],
    M45: [444, 9], M44: [610, 8], M67: [2700, 10], M35: [2800, 12], M37: [4500, 12], M36: [4300, 7], M38: [3480, 10],
    M6: [1590, 6], M7: [980, 12], M11: [6200, 95], M50: [2900, 10], M52: [4600, 9.5],
    'NGC 7000': [2590, 45], 'NGC 6960': [2400, 65], 'NGC 7293': [650, 1.4], 'NGC 2237': [5000, 65],
    'NGC 281': [9200, 48], 'Double Cluster': [7500, 35], 'Coal Sack': [600, 30], Hyades: [153, 9],
    'Alpha Persei': [570, 10],
    'Centaurus A': [1.2e7, 30000],
    Homunculus: [7500, 0.35], 'WR 104': [8400, 0.013], 'SN 1987A': [168000, 1.9], 'Cassiopeia A': [11000, 5], 'NGC 6543': [4700, 0.36],
    'HH 212': [1300, 0.004]
};

/** Deep sky objects with lightYears (distance) and span (radius in light years) */
export const PLACED_DEEP_SKY = DEEP_SKY_OBJECTS.map((object) => {
    if (object.span) return object; // brings its own, see Wonders.js
    const key = Object.keys(TABLE).find(name => object.name === name || object.name.startsWith(`${name} `));
    const [lightYears, span] = TABLE[key];
    return { ...object, lightYears, span };
});
