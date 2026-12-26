// Positions of the Sun, Moon and planets as seen from Earth
import { TimeUtils } from '../utils/TimeUtils.js';
import { add, cross, direction, dot, normalize, scale, subtract, toSky } from '../utils/Vector.js';
import { MOON_ORBITS } from '../data/MoonOrbits.js';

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

const AU = 149597870.7; // km
const SPIN = 2 * Math.PI;

// Radius (km), how much the poles are flattened, and orientation: RA and Dec of the north pole,
// then the angle of the prime meridian at J2000 and its change per day (degrees), as published by the IAU
const SHAPES = {
    Sun: { km: 695700, flat: 0, pole: [286.13, 63.87], turn: [84.176, 14.1844] },
    Mercury: { km: 2439.7, flat: 0, pole: [281.0103, 61.4155], turn: [329.5988, 6.1385108] },
    Venus: { km: 6051.8, flat: 0, pole: [272.76, 67.16], turn: [160.2, -1.4813688] },
    Earth: { km: 6378.1, flat: 0.00335, pole: [0, 90], turn: [190.147, 360.9856235] },
    Moon: { km: 1737.4, flat: 0 },
    Mars: { km: 3396.2, flat: 0.00589, pole: [317.68143, 52.8865], turn: [176.63, 350.89198226] },
    Jupiter: { km: 71492, flat: 0.06487, pole: [268.056595, 64.495303], turn: [284.95, 870.536] },
    Saturn: { km: 60268, flat: 0.09796, pole: [40.589, 83.537], turn: [38.9, 810.7939024] },
    Uranus: { km: 25559, flat: 0.02293, pole: [257.311, -15.175], turn: [203.81, -501.1600928] },
    Neptune: { km: 24764, flat: 0.01708, pole: [299.36, 43.46], turn: [249.978, 541.1397757] }
};
const EARTH_SHARE = 1 / 82.3; // the Moon's part of the mass of Earth and Moon together
const ORBIT_POINTS = 256;

/** Moons of the other planets, for search and labels. Magnitudes are typical values. */
export const MOONS = Object.fromEntries(Object.entries({
    Phobos: 11.4, Deimos: 12.5, Io: 5.0, Europa: 5.3, Ganymede: 4.6, Callisto: 5.7, Mimas: 12.9,
    Enceladus: 11.7, Tethys: 10.2, Dione: 10.4, Rhea: 9.7, Titan: 8.5, Iapetus: 11.0, Miranda: 15.8,
    Ariel: 14.4, Umbriel: 15.0, Titania: 13.9, Oberon: 14.1, Triton: 13.5
}).map(([name, mag]) => [name, { type: 'moon', mag, color: '#C8C4BC', parent: MOON_ORBITS[name].parent }]));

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
    // The slow changes were fitted to a few centuries and would run away over thousands of years
    const slow = Math.max(-30, Math.min(30, centuries));
    const at = ([start, rate]) => start + rate * slow;
    const longitude = orbit.L[0] + orbit.L[1] * centuries;
    const a = at(orbit.a);
    const e = at(orbit.e);
    const inclination = at(orbit.i) * RAD;
    const node = at(orbit.node) * RAD;
    const argument = at(orbit.peri) * RAD - node;
    const meanAnomaly = ((longitude - at(orbit.peri)) % 360) * RAD;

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

/** Unit vector toward a sky position */
const directionOf = ({ ra, dec }) => direction(ra, dec);

/** Turn an ecliptic direction into RA (hours) and Dec (degrees) */
function toEquatorial(vector) {
    const [x, yEq, zEq] = rotateToEquator(vector);
    return {
        ra: ((Math.atan2(yEq, x) / RAD + 360) % 360) / 15,
        dec: Math.atan2(zEq, Math.hypot(x, yEq)) / RAD
    };
}

/** Axes of a turning body: x through the prime meridian, z through the north pole */
function axesFromPole([poleRa, poleDec], [start, rate], days) {
    const { ra, dec } = { ra: poleRa * RAD, dec: poleDec * RAD };
    const z = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
    const node = [-Math.sin(ra), Math.cos(ra), 0];
    const angle = ((start + rate * days) % 360) * RAD;
    const x = add(scale(node, Math.cos(angle)), scale(cross(z, node), Math.sin(angle)));
    return [x, cross(z, x), z];
}

/** Axes of a moon that always shows its planet the same side */
function axesFacing(towardParent, pole) {
    const x = normalize(subtract(towardParent, scale(pole, dot(towardParent, pole))));
    return [x, cross(pole, x), pole];
}

/** Position of a moon relative to its planet in AU. `ahead` moves it along its orbit (radians). */
function moonOffset(orbit, days, ahead = 0) {
    const [start, rate, curve] = orbit.angle;
    let angle = start + (rate * days) % SPIN + ahead;
    // The curve term was fitted to 1950-2050 only
    if (Math.abs(days) < 36525) angle += curve * days * days;
    if (orbit.libration) {
        const [speed, sine, cosine] = orbit.libration;
        angle += sine * Math.sin(speed * days) + cosine * Math.cos(speed * days);
    }
    const anomaly = orbit.anomaly[0] + (orbit.anomaly[1] * days) % SPIN + ahead;
    angle += 2 * orbit.e * Math.sin(anomaly);
    const radius = orbit.a * (1 - orbit.e * Math.cos(anomaly));

    const x = normalize(cross([0, 0, 1], orbit.pole));
    const y = cross(orbit.pole, x);
    return add(scale(x, radius * Math.cos(angle)), scale(y, radius * Math.sin(angle)));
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
        if (MOONS[name]) {
            const days = TimeUtils.getDaysSinceJ2000(date);
            const planet = this.getHeliocentric(MOONS[name].parent, days);
            const moon = add(planet, moonOffset(MOON_ORBITS[name], days));
            return { ...toSky(subtract(moon, this.getHeliocentric('Earth', days))), name };
        }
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
     * @returns {Object|null} Position object with ra, dec, name and distance (AU)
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

        const distance = 385001 - 20905 * Math.cos(Mm) - 3699 * Math.cos(2 * D - Mm) -
            2956 * Math.cos(2 * D) - 570 * Math.cos(2 * Mm) + 246 * Math.cos(2 * D - 2 * Mm) -
            205 * Math.cos(2 * D - M) - 171 * Math.cos(2 * D + Mm) - 152 * Math.cos(2 * D - M - Mm);

        // The series gives longitude from the equinox of date; the star map uses J2000
        const lon = (longitude - 1.397 * T) * RAD;
        const lat = latitude * RAD;

        return {
            ...toEquatorial({
                x: Math.cos(lat) * Math.cos(lon),
                y: Math.cos(lat) * Math.sin(lon),
                z: Math.sin(lat)
            }),
            name: 'Moon',
            distance: distance / AU
        };
    }

    /**
     * Position relative to the Sun
     * @param {string} name - Planet name
     * @param {number} days - Days since J2000
     * @returns {Array} [x, y, z] in AU, J2000 equatorial axes
     */
    getHeliocentric(name, days) {
        return rotateToEquator(heliocentric(ORBITS[name], days / DAYS_PER_CENTURY));
    }

    /**
     * The whole solar system in three dimensions
     * @param {Date} date - Date for calculation
     * @returns {Array} {name, type, parent, position (AU from the Sun), radius (AU), flat,
     *   axes ([x, y, z] of the turning body), color}, the Sun first and planets before their moons
     */
    getSystem(date) {
        if (!TimeUtils.isValidDate(date)) return [];
        const days = TimeUtils.getDaysSinceJ2000(date);
        const bodies = [];
        const include = (name, type, parent, position, color, axes) => {
            const { km, flat } = SHAPES[name] ?? { km: MOON_ORBITS[name].radius * AU, flat: 0 };
            bodies.push({ name, type, parent, position, radius: km / AU, flat, axes, color });
        };
        const spin = name => axesFromPole(SHAPES[name].pole, SHAPES[name].turn, days);

        include('Sun', 'sun', null, [0, 0, 0], BODIES.Sun.color, spin('Sun'));
        const moon = this.getMoonPosition(date);
        const moonVector = scale(directionOf(moon), moon.distance);
        for (const name of Object.keys(ORBITS)) {
            let position = this.getHeliocentric(name, days);
            // The table gives the balance point of Earth and Moon
            if (name === 'Earth') position = subtract(position, scale(moonVector, EARTH_SHARE));
            include(name, 'planet', 'Sun', position, BODIES[name]?.color ?? '#7DB4FF', spin(name));
            if (name === 'Earth') {
                const pole = normalize([0, -Math.sin(OBLIQUITY), Math.cos(OBLIQUITY)]);
                include('Moon', 'moon', 'Earth', add(position, moonVector), BODIES.Moon.color,
                    axesFacing(scale(moonVector, -1), pole));
            }
            for (const [moonName, orbit] of Object.entries(MOON_ORBITS)) {
                if (orbit.parent !== name) continue;
                const offset = moonOffset(orbit, days);
                include(moonName, 'moon', name, add(position, offset), MOONS[moonName].color,
                    axesFacing(scale(offset, -1), orbit.pole));
            }
        }
        return bodies;
    }

    /**
     * Shape of an orbit, starting and ending at the body, with more points close to it
     * @param {string} name - Planet or moon
     * @param {Date} date - Date for calculation
     * @returns {Array} Points [x, y, z] in AU relative to the Sun, or to the planet for a moon
     */
    getOrbit(name, date) {
        const days = TimeUtils.getDaysSinceJ2000(date);
        const period = name === 'Moon' ? 27.321582 : null;
        return Array.from({ length: ORBIT_POINTS + 1 }, (_, i) => {
            const u = i / ORBIT_POINTS * 2 - 1;
            // Runs from half a turn behind to half a turn ahead
            const share = 0.5 * (0.35 * u + 0.65 * u * u * u) * (Math.abs(u) < 0.25 ? Math.abs(u) * 4 : 1);
            if (period) {
                const moon = this.getMoonPosition(new Date(date.getTime() + share * period * 86400000));
                return scale(directionOf(moon), moon.distance);
            }
            if (MOON_ORBITS[name]) return moonOffset(MOON_ORBITS[name], days, share * SPIN);
            const orbit = ORBITS[name];
            return this.getHeliocentric(name, days + share * 360 / orbit.L[1] * DAYS_PER_CENTURY);
        });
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
