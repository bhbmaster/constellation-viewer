// Where the planets and the Moon are, to within a few arcseconds of NASA JPL Horizons between 1800 and 2100.
// In other centuries the planets are within about half a degree.
import { TERMS } from '../data/EphemerisTerms.js';
import { LONG_ORBITS, ORBITS, meanAnomaly, meanLongitude, moonAngles, moonLongitude, onEllipse } from './Orbits.js';
import { smoothstep } from './Vector.js';

const MOON_DISTANCE = 385000.56; // km
const AU = 149597870.7;
const NAMES = Object.keys(ORBITS);

// Far outside the fitted years, growing terms would run away
const early = centuries => Math.max(-3, Math.min(2, centuries));

// The corrections of the planets only add up in the fitted years, 1800 to 2100. A century outside, Uranus would be 20 degrees
// off. So they fade out within ten years, and simpler orbits that hold for thousands of years take over.
const trust = centuries => 1 - smoothstep(0, 0.1, Math.max(-2 - centuries, centuries - 1));

/** Sum of the corrections. angleOf: angle of a wave from its first numbers. */
function correction({ powers, waves }, centuries, angleOf) {
    const T = early(centuries);
    let total = powers.reduceRight((sum, value) => sum * T + value, 0);
    for (const wave of waves) {
        const [power, sine, cosine] = wave.slice(-3);
        const angle = angleOf(wave);
        total += (sine * Math.sin(angle) + cosine * Math.cos(angle)) * (power ? T : 1);
    }
    return total * 1e-6;
}

const toVector = (longitude, latitude, distance) => ({
    x: distance * Math.cos(latitude) * Math.cos(longitude),
    y: distance * Math.cos(latitude) * Math.sin(longitude),
    z: distance * Math.sin(latitude)
});

/**
 * Position of a planet relative to the Sun in AU, along the J2000 ecliptic. 'Earth' gives the balance point of Earth and Moon.
 * @param {number} centuries - Centuries since J2000, in dynamical time
 */
export function planetPosition(name, centuries) {
    const share = trust(centuries);
    if (share === 1) return exactPosition(name, centuries);
    const simple = onEllipse(LONG_ORBITS[name], centuries);
    if (share === 0) return simple;
    const exact = exactPosition(name, centuries);
    const blend = axis => simple[axis] + (exact[axis] - simple[axis]) * share;
    return { x: blend('x'), y: blend('y'), z: blend('z') };
}

function exactPosition(name, centuries) {
    const { x, y, z } = onEllipse(ORBITS[name], centuries);
    const longitudes = NAMES.map(other => meanLongitude(other, centuries));
    const own = longitudes[NAMES.indexOf(name)];
    const anomaly = meanAnomaly(name, centuries);
    const [longitude, latitude, stretch] = TERMS[name].map(part => correction(part, centuries,
        ([other, i, j]) => (other < 0 ? i * anomaly : i * longitudes[other] + j * own)));
    const distance = Math.hypot(x, y, z);
    return toVector(Math.atan2(y, x) + longitude, Math.asin(z / distance) + latitude, distance * (1 + stretch));
}

/**
 * Position of the Moon relative to the center of Earth in AU, along the J2000 ecliptic
 * @param {number} centuries - Centuries since J2000, in dynamical time
 */
export function moonPosition(centuries) {
    const angles = moonAngles(centuries);
    const base = moonLongitude(centuries);
    const [longitude, latitude, stretch] = TERMS.Moon.map(part => correction(part, centuries,
        wave => angles.reduce((sum, angle, i) => sum + (wave[i] ? wave[i] * angle : 0), 0)));
    return toVector(base + longitude, latitude, MOON_DISTANCE / AU * (1 + stretch));
}

// Seconds that clocks of uniform time are ahead of clocks that follow the turning Earth. The Earth slows down unevenly.
const DELTA_T = [
    [1600, 120], [1700, 9], [1750, 13], [1800, 13.7], [1850, 7.1], [1870, 1], [1900, -2.8], [1910, 10.4], [1920, 21.2], [1930, 24], [1940, 24.3],
    [1950, 29.1], [1960, 33.2], [1970, 40.2], [1980, 50.5], [1990, 56.9], [2000, 63.8], [2005, 64.7], [2010, 66.1], [2015, 67.6],
    [2020, 69.4], [2026, 69.1], [2050, 78], [2100, 125]
];

/** Dynamical time minus universal time in seconds. After today it is a guess. */
export function deltaT(year) {
    const last = DELTA_T.length - 1;
    const parabola = y => -20 + 32 * ((y - 1820) / 100) ** 2;
    if (year <= DELTA_T[0][0]) return parabola(year) + DELTA_T[0][1] - parabola(DELTA_T[0][0]);
    if (year >= DELTA_T[last][0]) return parabola(year) + DELTA_T[last][1] - parabola(DELTA_T[last][0]);
    const i = DELTA_T.findIndex(([y]) => y > year);
    const [[y0, a], [y1, b]] = [DELTA_T[i - 1], DELTA_T[i]];
    return a + (b - a) * (year - y0) / (y1 - y0);
}

/** Centuries since J2000 in dynamical time, for days since J2000 on ordinary clocks */
export const dynamicalCenturies = days => (days + deltaT(2000 + days / 365.25) / 86400) / 36525;
