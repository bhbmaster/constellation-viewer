// Orbits of the planets as ellipses, and the angles that describe where everything is.
// Ephemeris.js adds what the planets do to each other.
const RAD = Math.PI / 180;

// Keplerian elements at J2000 and their change per century, from NASA JPL,
// "Approximate Positions of the Planets", table 1 (fitted to 1800-2050):
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
// a: semi-major axis (AU), e: eccentricity, i: inclination, L: mean longitude,
// peri: longitude of perihelion, node: longitude of ascending node (degrees)
export const ORBITS = {
    Mercury: {
        a: [0.38709927, 0.00000037], e: [0.20563593, 0.00001906], i: [7.00497902, -0.00594749],
        L: [252.25032350, 149472.67411175], peri: [77.45779628, 0.16047689], node: [48.33076593, -0.12534081]
    },
    Venus: {
        a: [0.72333566, 0.00000390], e: [0.00677672, -0.00004107], i: [3.39467605, -0.00078890],
        L: [181.97909950, 58517.81538729], peri: [131.60246718, 0.00268329], node: [76.67984255, -0.27769418]
    },
    Earth: {
        a: [1.00000261, 0.00000562], e: [0.01671123, -0.00004392], i: [-0.00001531, -0.01294668],
        L: [100.46457166, 35999.37244981], peri: [102.93768193, 0.32327364], node: [0, 0]
    },
    Mars: {
        a: [1.52371034, 0.00001847], e: [0.09339410, 0.00007882], i: [1.84969142, -0.00813131],
        L: [-4.55343205, 19140.30268499], peri: [-23.94362959, 0.44441088], node: [49.55953891, -0.29257343]
    },
    Jupiter: {
        a: [5.20288700, -0.00011607], e: [0.04838624, -0.00013253], i: [1.30439695, -0.00183714],
        L: [34.39644051, 3034.74612775], peri: [14.72847983, 0.21252668], node: [100.47390909, 0.20469106]
    },
    Saturn: {
        a: [9.53667594, -0.00125060], e: [0.05386179, -0.00050991], i: [2.48599187, 0.00193609],
        L: [49.95424423, 1222.49362201], peri: [92.59887831, -0.41897216], node: [113.66242448, -0.28867794]
    },
    Uranus: {
        a: [19.18916464, -0.00196176], e: [0.04725744, -0.00004397], i: [0.77263783, -0.00242939],
        L: [313.23810451, 428.48202785], peri: [170.95427630, 0.40805281], node: [74.01692503, 0.04240589]
    },
    Neptune: {
        a: [30.06992276, 0.00026291], e: [0.00859048, 0.00005105], i: [1.77004347, 0.00035372],
        L: [-55.12002969, 218.45945325], peri: [44.96476227, -0.32241464], node: [131.78422574, -0.00508664]
    }
};

// The same from tables 2a and 2b, fitted to 3000 BC - 3000 AD: not as exact today, but good in other centuries.
// sway: [b, c, s, f], what the large planets do to each other over centuries, added to the mean anomaly
// as b T² + c cos(f T) + s sin(f T)
export const LONG_ORBITS = {
    Mercury: {
        a: [0.38709843, 0], e: [0.20563661, 0.00002123], i: [7.00559432, -0.00590158],
        L: [252.25166724, 149472.67486623], peri: [77.45771895, 0.15940013], node: [48.33961819, -0.12214182]
    },
    Venus: {
        a: [0.72332102, -0.00000026], e: [0.00676399, -0.00005107], i: [3.39777545, 0.00043494],
        L: [181.97970850, 58517.81560260], peri: [131.76755713, 0.05679648], node: [76.67261496, -0.27274174]
    },
    Earth: {
        a: [1.00000018, -0.00000003], e: [0.01673163, -0.00003661], i: [-0.00054346, -0.01337178],
        L: [100.46691572, 35999.37306329], peri: [102.93005885, 0.31795260], node: [-5.11260389, -0.24123856]
    },
    Mars: {
        a: [1.52371243, 0.00000097], e: [0.09336511, 0.00009149], i: [1.85181869, -0.00724757],
        L: [-4.56813164, 19140.29934243], peri: [-23.91744784, 0.45223625], node: [49.71320984, -0.26852431]
    },
    Jupiter: {
        a: [5.20248019, -0.00002864], e: [0.04853590, 0.00018026], i: [1.29861416, -0.00322699],
        L: [34.33479152, 3034.90371757], peri: [14.27495244, 0.18199196], node: [100.29282654, 0.13024619],
        sway: [-0.00012452, 0.06064060, -0.35635438, 38.35125]
    },
    Saturn: {
        a: [9.54149883, -0.00003065], e: [0.05550825, -0.00032044], i: [2.49424102, 0.00451969],
        L: [50.07571329, 1222.11494724], peri: [92.86136063, 0.54179478], node: [113.63998702, -0.25015002],
        sway: [0.00025899, -0.13434469, 0.87320147, 38.35125]
    },
    Uranus: {
        a: [19.18797948, -0.00020455], e: [0.04685740, -0.00001550], i: [0.77298127, -0.00180155],
        L: [314.20276625, 428.49512595], peri: [172.43404441, 0.09266985], node: [73.96250215, 0.05739699],
        sway: [0.00058331, -0.97731848, 0.17689245, 7.67025]
    },
    Neptune: {
        a: [30.06952752, 0.00006447], e: [0.00895439, 0.00000818], i: [1.77005520, 0.00022400],
        L: [304.22289287, 218.46515314], peri: [46.68158724, 0.01009938], node: [131.78635853, -0.00606302],
        sway: [-0.00041348, 0.68346318, -0.10162547, 7.67025]
    }
};

/** Solve Kepler's equation M = E - e sin E for E (radians) by Newton's method */
function solveKepler(meanAnomaly, eccentricity) {
    let E = meanAnomaly + eccentricity * Math.sin(meanAnomaly);
    for (let step = 0; step < 10; step++) {
        const delta = (E - eccentricity * Math.sin(E) - meanAnomaly) / (1 - eccentricity * Math.cos(E));
        E -= delta;
        if (Math.abs(delta) < 1e-10) break;
    }
    return E;
}

/** Position relative to the Sun in AU, in J2000 ecliptic coordinates, as if there were no other planets */
export function onEllipse(orbit, centuries) {
    // The slow changes were fitted to a few centuries and would run away over thousands of years
    const slow = Math.max(-30, Math.min(30, centuries));
    const at = ([start, rate]) => start + rate * slow;
    const longitude = orbit.L[0] + orbit.L[1] * centuries;
    const a = at(orbit.a);
    const e = at(orbit.e);
    const inclination = at(orbit.i) * RAD;
    const node = at(orbit.node) * RAD;
    const argument = at(orbit.peri) * RAD - node;
    const [b, c, s, f] = orbit.sway ?? [0, 0, 0, 0];
    const wave = (f * centuries % 360) * RAD;
    const sway = b * slow * slow + c * Math.cos(wave) + s * Math.sin(wave);
    const meanAnomaly = ((longitude - at(orbit.peri) + sway) % 360) * RAD;

    // Position inside the orbit's own plane
    const E = solveKepler(meanAnomaly, e);
    const px = a * (Math.cos(E) - e);
    const py = a * Math.sqrt(1 - e * e) * Math.sin(E);

    // Rotate that plane into the ecliptic
    const u = px * Math.cos(argument) - py * Math.sin(argument);
    const v = px * Math.sin(argument) + py * Math.cos(argument);
    return {
        x: u * Math.cos(node) - v * Math.sin(node) * Math.cos(inclination),
        y: u * Math.sin(node) + v * Math.cos(node) * Math.cos(inclination),
        z: v * Math.sin(inclination)
    };
}

/** Mean longitude of a planet (radians) */
export const meanLongitude = (name, centuries) => ((ORBITS[name].L[0] + ORBITS[name].L[1] * centuries) % 360) * RAD;

/** Angle of a planet from its closest point to the Sun if it moved evenly (radians) */
export const meanAnomaly = (name, centuries) => meanLongitude(name, centuries) - (ORBITS[name].peri[0] + ORBITS[name].peri[1] * centuries) * RAD;

/**
 * The angles that the motion of the Moon depends on (radians), from Meeus, "Astronomical Algorithms", chapter 47:
 * elongation from the Sun, anomaly of the Sun, anomaly of the Moon, distance from the node, a slow wave from Venus,
 * then Venus and Jupiter as seen from the Sun relative to Earth, and the longitude of the Moon
 */
export function moonAngles(T) {
    const earth = meanLongitude('Earth', T);
    return [
        ...[
            297.8501921 + 445267.1114034 * T - 0.0018819 * T * T,
            357.5291092 + 35999.0502909 * T - 0.0001536 * T * T,
            134.9633964 + 477198.8675055 * T + 0.0087414 * T * T,
            93.2720950 + 483202.0175233 * T - 0.0036539 * T * T,
            119.75 + 131.849 * T
        ].map(degrees => (degrees % 360) * RAD),
        meanLongitude('Venus', T) - earth, meanLongitude('Jupiter', T) - earth, moonLongitude(T)
    ];
}

/** Mean longitude of the Moon from the equinox of J2000 (radians), before the corrections */
export const moonLongitude = T => (218.3164477 + (481267.88123421 - 1.396971) * T) * RAD;
