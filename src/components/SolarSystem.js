// Positions of the Sun, Moon and planets as seen from Earth
import { TimeUtils } from '../utils/TimeUtils.js';

const RAD = Math.PI / 180;
const OBLIQUITY = 23.43928 * RAD; // tilt of Earth's axis at J2000
const DAYS_PER_CENTURY = 36525;

// Keplerian elements at J2000 and their change per century, from NASA JPL,
// "Approximate Positions of the Planets", table 1 (fitted to 1800-2050):
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
// a: semi-major axis (AU), e: eccentricity, i: inclination, L: mean longitude,
// peri: longitude of perihelion, node: longitude of ascending node (degrees)
const ORBITS = {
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

/** How each body is drawn. Magnitudes are typical values, used only to order search results. */
export const BODIES = {
    Sun: { type: 'sun', color: '#FFFF00', size: 8, symbol: '☉', mag: -26.7 },
    Moon: { type: 'moon', color: '#CCCCCC', size: 6, symbol: '☽', mag: -12.7 },
    Mercury: { type: 'planet', color: '#B8A088', size: 3, symbol: '☿', mag: 0.2 },
    Venus: { type: 'planet', color: '#FFC649', size: 5, symbol: '♀', mag: -4.1 },
    Mars: { type: 'planet', color: '#FF6F50', size: 4, symbol: '♂', mag: 0.7 },
    Jupiter: { type: 'planet', color: '#D8CA9D', size: 5, symbol: '♃', mag: -2.2 },
    Saturn: { type: 'planet', color: '#FFF8DC', size: 4, symbol: '♄', mag: 0.5 },
    Uranus: { type: 'planet', color: '#4FD0E3', size: 3, symbol: '♅', mag: 5.7 },
    Neptune: { type: 'planet', color: '#7090FF', size: 3, symbol: '♆', mag: 7.8 }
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

/** Position relative to the Sun in AU, in J2000 ecliptic coordinates */
function heliocentric(orbit, centuries) {
    const at = ([start, rate]) => start + rate * centuries;
    const a = at(orbit.a);
    const e = at(orbit.e);
    const inclination = at(orbit.i) * RAD;
    const node = at(orbit.node) * RAD;
    const argument = at(orbit.peri) * RAD - node;
    const meanAnomaly = ((at(orbit.L) - at(orbit.peri)) % 360) * RAD;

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

/** Turn an ecliptic vector into equatorial axes */
function rotateToEquator({ x, y, z }) {
    return [
        x,
        y * Math.cos(OBLIQUITY) - z * Math.sin(OBLIQUITY),
        y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY)
    ];
}

/** Turn an ecliptic direction into RA (hours) and Dec (degrees) */
function toEquatorial(vector) {
    const [x, yEq, zEq] = rotateToEquator(vector);
    return {
        ra: ((Math.atan2(yEq, x) / RAD + 360) % 360) / 15,
        dec: Math.atan2(zEq, Math.hypot(x, yEq)) / RAD
    };
}

export class SolarSystem {
    /**
     * Position of any body
     * @param {string} name - 'Sun', 'Moon' or a planet name
     * @param {Date} date - Date for calculation
     * @returns {Object|null} {ra, dec, name}, or null for an unknown body or invalid date
     */
    getPosition(name, date) {
        if (!TimeUtils.isValidDate(date)) return null;
        if (name === 'Moon') return this.getMoonPosition(date);
        if (name === 'Sun') return this.getSunPosition(date);
        return this.getPlanetPosition(name, date);
    }

    /**
     * Calculate Sun's position
     * @param {Date} date - Date for calculation
     * @returns {Object|null} Position object with ra, dec, and name
     */
    getSunPosition(date) {
        if (!TimeUtils.isValidDate(date)) return null;
        const earth = heliocentric(ORBITS.Earth, TimeUtils.getDaysSinceJ2000(date) / DAYS_PER_CENTURY);
        // Seen from Earth, the Sun is in the opposite direction to Earth seen from the Sun
        return { ...toEquatorial({ x: -earth.x, y: -earth.y, z: -earth.z }), name: 'Sun' };
    }

    /**
     * Calculate Moon's position from the largest terms of the lunar theory
     * (Meeus, "Astronomical Algorithms", chapter 47)
     * @param {Date} date - Date for calculation
     * @returns {Object|null} Position object with ra, dec, and name
     */
    getMoonPosition(date) {
        if (!TimeUtils.isValidDate(date)) return null;

        const d = TimeUtils.getDaysSinceJ2000(date);
        const T = d / DAYS_PER_CENTURY;

        const L = 218.3165 + 13.17639648 * d; // mean longitude
        const D = (297.8502 + 12.19074912 * d) * RAD; // elongation from the Sun
        const M = (357.5291 + 0.98560028 * d) * RAD; // Sun's mean anomaly
        const Mm = (134.9634 + 13.06499295 * d) * RAD; // Moon's mean anomaly
        const F = (93.2721 + 13.22935024 * d) * RAD; // argument of latitude

        const longitude = L +
            6.289 * Math.sin(Mm) + 1.274 * Math.sin(2 * D - Mm) + 0.658 * Math.sin(2 * D) +
            0.214 * Math.sin(2 * Mm) - 0.185 * Math.sin(M) - 0.114 * Math.sin(2 * F) +
            0.059 * Math.sin(2 * D - 2 * Mm) + 0.057 * Math.sin(2 * D - M - Mm) +
            0.053 * Math.sin(2 * D + Mm) + 0.046 * Math.sin(2 * D - M) -
            0.041 * Math.sin(M - Mm) - 0.035 * Math.sin(D) - 0.030 * Math.sin(M + Mm);
        const latitude = 5.128 * Math.sin(F) + 0.281 * Math.sin(Mm + F) + 0.278 * Math.sin(Mm - F) +
            0.173 * Math.sin(2 * D - F) + 0.055 * Math.sin(2 * D - Mm + F) + 0.046 * Math.sin(2 * D - Mm - F);

        // The series gives longitude from the equinox of date; the star map uses J2000
        const lon = (longitude - 1.397 * T) * RAD;
        const lat = latitude * RAD;

        return {
            ...toEquatorial({
                x: Math.cos(lat) * Math.cos(lon),
                y: Math.cos(lat) * Math.sin(lon),
                z: Math.sin(lat)
            }),
            name: 'Moon'
        };
    }

    /**
     * Calculate planet position
     * @param {string} planetName - Name of the planet
     * @param {Date} date - Date for calculation
     * @returns {Object|null} Position object with ra, dec, and name, or null if unknown or invalid
     */
    getPlanetPosition(planetName, date) {
        if (BODIES[planetName]?.type !== 'planet' || !TimeUtils.isValidDate(date)) return null;

        const T = TimeUtils.getDaysSinceJ2000(date) / DAYS_PER_CENTURY;
        const planet = heliocentric(ORBITS[planetName], T);
        const earth = heliocentric(ORBITS.Earth, T);

        return {
            ...toEquatorial({ x: planet.x - earth.x, y: planet.y - earth.y, z: planet.z - earth.z }),
            name: planetName
        };
    }

    /**
     * Direction from which sunlight reaches a body, which gives the Moon and planets their phases
     * @param {string} name - 'Moon' or a planet name
     * @param {Date} date - Date for calculation
     * @returns {Array} Unit vector [x, y, z] in equatorial axes
     */
    getLightDirection(name, date) {
        const T = TimeUtils.getDaysSinceJ2000(date) / DAYS_PER_CENTURY;
        // The Moon is so close that the Sun is in the same direction as from Earth
        const [x, y, z] = rotateToEquator(heliocentric(ORBITS[name] ?? ORBITS.Earth, T));
        const length = Math.hypot(x, y, z);
        return [-x / length, -y / length, -z / length];
    }

    /**
     * Get all solar system objects for a given date
     * @param {Date} date - Date for calculation
     * @returns {Array} Array of solar system objects, empty if the date is invalid
     */
    getAllObjects(date) {
        if (!TimeUtils.isValidDate(date)) return [];
        return Object.entries(BODIES).map(([name, body]) => ({
            ...body, ...this.getPosition(name, date), light: this.getLightDirection(name, date)
        }));
    }
}
