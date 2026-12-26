// Positions of the Sun, Moon and planets as seen from Earth
import { TimeUtils } from '../utils/TimeUtils.js';
import { add, cross, dot, length, normalize, scale, subtract, toSky } from '../utils/Vector.js';
import { MOON_ORBITS } from '../data/MoonOrbits.js';
import { dynamicalCenturies, moonPosition, planetPosition } from '../utils/Ephemeris.js';
import { ORBITS } from '../utils/Orbits.js';

const RAD = Math.PI / 180;
const OBLIQUITY = 23.43928 * RAD; // tilt of Earth's axis at J2000
const DAYS_PER_CENTURY = 36525;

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
    Earth: { km: 6378.137, flat: 0.00335 }, // see axesOfEarth
    Moon: { km: 1737.4, flat: 0 },
    Mars: { km: 3396.2, flat: 0.00589, pole: [317.68143, 52.8865], turn: [176.63, 350.89198226] },
    Jupiter: { km: 71492, flat: 0.06487, pole: [268.056595, 64.495303], turn: [284.95, 870.536] },
    Saturn: { km: 60268, flat: 0.09796, pole: [40.589, 83.537], turn: [38.9, 810.7939024] },
    Uranus: { km: 25559, flat: 0.02293, pole: [257.311, -15.175], turn: [203.81, -501.1600928] },
    Neptune: { km: 24764, flat: 0.01708, pole: [299.36, 43.46], turn: [249.978, 541.1397757] }
};
const MOONLIGHT = 1.28 / 86400; // days that light takes from the Moon to us
const LIGHT_PER_AU = 499.004784 / 86400; // days that light takes for the distance from the Sun to Earth
const EARTH_SHARE = 1 / 82.3006; // the Moon's part of the mass of Earth and Moon together
const ORBIT_POINTS = 256;

/** Moons of the other planets, for search and labels. Magnitudes are typical values. */
export const MOONS = Object.fromEntries(Object.entries({
    Phobos: 11.4, Deimos: 12.5, Io: 5.0, Europa: 5.3, Ganymede: 4.6, Callisto: 5.7, Mimas: 12.9,
    Enceladus: 11.7, Tethys: 10.2, Dione: 10.4, Rhea: 9.7, Titan: 8.5, Iapetus: 11.0, Miranda: 15.8,
    Ariel: 14.4, Umbriel: 15.0, Titania: 13.9, Oberon: 14.1, Triton: 13.5
}).map(([name, mag]) => [name, { type: 'moon', mag, color: '#C8C4BC', parent: MOON_ORBITS[name].parent }]));

/** Turn an ecliptic vector into equatorial axes */
function rotateToEquator({ x, y, z }) {
    return [
        x,
        y * Math.cos(OBLIQUITY) - z * Math.sin(OBLIQUITY),
        y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY)
    ];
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

/** Direction along the J2000 ecliptic as a vector along the equator. Longitude and latitude in radians. */
const fromEcliptic = (longitude, latitude) => rotateToEquator({
    x: Math.cos(latitude) * Math.cos(longitude), y: Math.cos(latitude) * Math.sin(longitude), z: Math.sin(latitude)
});

// The small second terms were fitted to a few thousand years
const slowCenturies = days => Math.max(-30, Math.min(30, days / DAYS_PER_CENTURY));

/** Axes that do not turn with Earth but follow its pole: x to the equinox of the day, z through the north pole */
export function frameOfDate(days) {
    const shift = (1.396971 * days / DAYS_PER_CENTURY + 0.0003086 * slowCenturies(days) ** 2) * RAD;
    const equinox = fromEcliptic(-shift, 0);
    const pole = fromEcliptic(Math.PI / 2 - shift, Math.PI / 2 - OBLIQUITY);
    return [equinox, cross(pole, equinox), pole];
}

/**
 * Axes of Earth: x through Greenwich, z through the north pole. The pole circles once in about 26,000 years.
 * @param {number} days - Days since J2000 on ordinary clocks
 */
export function axesOfEarth(days) {
    const slow = slowCenturies(days);
    const [equinox, , pole] = frameOfDate(days);
    const angle = ((280.46061837 + 360.98564736629 * days + 0.000387933 * slow * slow) % 360) * RAD;
    const x = add(scale(equinox, Math.cos(angle)), scale(cross(pole, equinox), Math.sin(angle)));
    return [x, cross(pole, x), pole];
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
            const { parent } = MOONS[name];
            const then = this.whenLightLeft(parent, days);
            const moon = add(this.getHeliocentric(parent, then), moonOffset(MOON_ORBITS[name], then));
            return { ...toSky(subtract(moon, this.getEarth(days))), name };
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
        return { ...toSky(scale(this.getEarth(TimeUtils.getDaysSinceJ2000(date)), -1)), name: 'Sun' };
    }

    /**
     * Calculate Moon's position as seen from the center of Earth
     * @param {Date} date - Date for calculation
     * @returns {Object|null} Position object with ra, dec, name and distance (AU)
     */
    getMoonPosition(date) {
        if (!TimeUtils.isValidDate(date)) return null;
        const vector = this.getMoonVector(TimeUtils.getDaysSinceJ2000(date));
        return { ...toSky(vector), name: 'Moon', distance: length(vector) };
    }

    /** From the center of Earth to the Moon in AU, J2000 equatorial axes. days: since J2000 on ordinary clocks */
    getMoonVector(days) {
        return rotateToEquator(moonPosition(dynamicalCenturies(days)));
    }

    /** The center of Earth relative to the Sun in AU. The table has the balance point of Earth and Moon. */
    getEarth(days, moon = this.getMoonVector(days)) {
        return subtract(this.getHeliocentric('Earth', days), scale(moon, EARTH_SHARE));
    }

    /**
     * Where the Moon appears, from the center of Earth (AU). Earth and Moon rush around the Sun while the light is on
     * its way between them, which moves shadows by the width of a small city. When the Sun is eclipsed, the light
     * passes the Moon first, so the Moon is seen slightly behind. When the Moon is eclipsed, the light passes
     * Earth first, so the Moon meets the shadow slightly ahead.
     */
    getSeenMoon(days, moon = this.getMoonVector(days), earth = this.getEarth(days, moon)) {
        const speed = scale(subtract(this.getEarth(days + 0.01), earth), 1 / 0.01);
        const towardSun = -dot(normalize(moon), normalize(earth)); // 1 at new Moon, -1 at full Moon
        return subtract(moon, scale(speed, MOONLIGHT * towardSun));
    }

    /** Moment (days since J2000) at which the light left a planet that reaches Earth now */
    whenLightLeft(planet, days, earth = this.getEarth(days)) {
        if (planet === 'Earth') return days;
        return days - length(subtract(this.getHeliocentric(planet, days), earth)) * LIGHT_PER_AU;
    }

    /** Position of a planet from the Sun (AU) as it is seen from Earth now, up to a few hours old */
    getSeenPlanet(planet, days, earth = this.getEarth(days)) {
        return this.getHeliocentric(planet, this.whenLightLeft(planet, days, earth));
    }

    /**
     * Position relative to the Sun
     * @param {string} name - Planet name. 'Earth' gives the balance point of Earth and Moon
     * @param {number} days - Days since J2000 on ordinary clocks
     * @returns {Array} [x, y, z] in AU, J2000 equatorial axes
     */
    getHeliocentric(name, days) {
        return rotateToEquator(planetPosition(name, dynamicalCenturies(days)));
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
        const spin = (name, then = days) => (name === 'Earth' ? axesOfEarth(days) : axesFromPole(SHAPES[name].pole, SHAPES[name].turn, then));

        include('Sun', 'sun', null, [0, 0, 0], BODIES.Sun.color, spin('Sun'));
        const moonVector = this.getMoonVector(days);
        const earth = this.getEarth(days, moonVector);
        for (const name of Object.keys(ORBITS)) {
            const then = this.whenLightLeft(name, days, earth);
            const position = name === 'Earth' ? earth : this.getHeliocentric(name, then);
            include(name, 'planet', 'Sun', position, BODIES[name]?.color ?? '#7DB4FF', spin(name, then));
            if (name === 'Earth') {
                const pole = normalize([0, -Math.sin(OBLIQUITY), Math.cos(OBLIQUITY)]);
                const seen = this.getSeenMoon(days, moonVector, position);
                include('Moon', 'moon', 'Earth', add(position, seen), BODIES.Moon.color,
                    axesFacing(scale(moonVector, -1), pole));
            }
            for (const [moonName, orbit] of Object.entries(MOON_ORBITS)) {
                if (orbit.parent !== name) continue;
                const offset = moonOffset(orbit, then);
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
        const now = TimeUtils.getDaysSinceJ2000(date);
        const days = name === 'Moon' ? now : this.whenLightLeft(MOONS[name]?.parent ?? name, now);
        const period = name === 'Moon' ? 27.321582 : null;
        return Array.from({ length: ORBIT_POINTS + 1 }, (_, i) => {
            const u = i / ORBIT_POINTS * 2 - 1;
            // Runs from half a turn behind to half a turn ahead
            const share = 0.5 * (0.35 * u + 0.65 * u * u * u) * (Math.abs(u) < 0.25 ? Math.abs(u) * 4 : 1);
            if (period) {
                return this.getMoonVector(days + share * period);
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

        const days = TimeUtils.getDaysSinceJ2000(date);
        return { ...toSky(subtract(this.getSeenPlanet(planetName, days), this.getEarth(days))), name: planetName };
    }

    /**
     * Direction from which sunlight reaches a body, which gives the Moon and planets their phases
     * @param {string} name - 'Moon' or a planet name
     * @param {Date} date - Date for calculation
     * @returns {Array} Unit vector [x, y, z] in equatorial axes
     */
    getLightDirection(name, date) {
        // The Moon is so close that the Sun is in the same direction as from Earth
        return normalize(scale(this.getHeliocentric(ORBITS[name] ? name : 'Earth', TimeUtils.getDaysSinceJ2000(date)), -1));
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
