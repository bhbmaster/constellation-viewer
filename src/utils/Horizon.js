// The sky above one spot on Earth: which way is up, what is above the horizon, and when things rise and set
import { axesOfEarth } from '../components/SolarSystem.js';
import { TimeUtils } from './TimeUtils.js';
import { add, cross, dot, length, normalize, scale, subtract } from './Vector.js';

const RAD = Math.PI / 180;
export const EARTH_RADIUS = 6378.137; // km at the equator
const FLATTENING = 1 / 298.257;
export const MINUTE = 60000;
export const DAY = 86400000;

// Altitude in degrees at which the edge of something touches the horizon. Air bends light upward by about half a degree.
export const RISING = { Sun: -0.833, Moon: -0.833, other: -0.567 };

/**
 * A spot on the surface of Earth at a moment
 * @param {Object} place - {latitude, longitude} in degrees
 * @param {Date} date - Moment
 * @returns {Object} {up, north, east (unit vectors), position (km from the center of Earth)}, J2000 equatorial axes
 */
export function standOn({ latitude, longitude }, date) {
    const axes = axesOfEarth(TimeUtils.getDaysSinceJ2000(date));
    const [a, b] = [latitude * RAD, longitude * RAD];
    const turn = ([x, y, z]) => add(add(scale(axes[0], x), scale(axes[1], y)), scale(axes[2], z));
    const up = turn([Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]);
    const east = turn([-Math.sin(b), Math.cos(b), 0]);
    const curve = EARTH_RADIUS / Math.sqrt(Math.cos(a) ** 2 + (1 - FLATTENING) ** 2 * Math.sin(a) ** 2);
    const polar = curve * (1 - FLATTENING) ** 2;
    const position = turn([curve * Math.cos(a) * Math.cos(b), curve * Math.cos(a) * Math.sin(b), polar * Math.sin(a)]);
    return { up, east, north: cross(up, east), position };
}

/** Height above the horizon in degrees. toward: any vector pointing at the object. */
export const altitudeOf = (toward, { up }) => Math.asin(Math.max(-1, Math.min(1, dot(toward, up) / length(toward)))) / RAD;

/** Compass direction in degrees: 0 north, 90 east */
export const azimuthOf = (toward, { north, east }) => (Math.atan2(dot(toward, east), dot(toward, north)) / RAD + 360) % 360;

const WINDS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const nameOfWind = azimuth => WINDS[Math.round(azimuth / 45) % 8];

/**
 * Where things in the solar system are, as seen from one spot
 * @param {SolarSystem} solarSystem - Source of positions
 * @param {string} name - 'Sun', 'Moon' or a planet
 * @param {Object} stand - Result of standOn for the same date
 * @returns {Array} Vector from the spot to the object in km
 */
export function sightLine(solarSystem, name, date, stand) {
    const days = TimeUtils.getDaysSinceJ2000(date);
    const AU = 149597870.7;
    if (name === 'Moon') return subtract(scale(solarSystem.getMoonVector(days), AU), stand.position);
    const from = solarSystem.getEarth(days);
    const target = name === 'Sun' ? [0, 0, 0] : solarSystem.getSeenPlanet(name, days, from);
    return subtract(scale(subtract(target, from), AU), stand.position);
}

/**
 * Find the moments at which a changing value passes a limit
 * @param {Function} valueAt - Value for a time in ms
 * @param {number} from - First time (ms)
 * @param {number} to - Last time (ms)
 * @param {number} step - Time between samples (ms), short enough not to skip a crossing
 * @returns {Array} {time (ms), rising}
 */
export function crossings(valueAt, from, to, step, limit = 0) {
    const found = [];
    let before = valueAt(from) - limit;
    for (let time = from + step; before !== null && time <= to; time += step) {
        const after = valueAt(time) - limit;
        if ((before < 0) !== (after < 0)) {
            let [low, high] = [time - step, time];
            while (high - low > 500) {
                const middle = (low + high) / 2;
                if ((valueAt(middle) - limit < 0) === (before < 0)) low = middle;
                else high = middle;
            }
            found.push({ time: high, rising: after >= 0 });
        }
        before = after;
    }
    return found;
}

/** Part of the Moon or a planet that is lit, from 0 to 1. toBody: from us to it, toSun: from us to the Sun. */
export function litPart(toBody, toSun) {
    const light = normalize(subtract(toBody, toSun)); // from the Sun to the body
    return (1 + dot(light, normalize(toBody))) / 2;
}
