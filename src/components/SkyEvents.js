// Finds what happens in the sky: eclipses, meteor showers, planets that meet, and evenings or mornings with many planets
import { findLowest, findLunarEclipses, findSolarEclipses, findTransits } from './Eclipses.js';
import { SHOWERS } from '../data/Showers.js';
import { DAY, MINUTE, altitudeOf, azimuthOf, crossings, litPart, sightLine, standOn } from '../utils/Horizon.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { cross, direction, dot, length, scale, subtract } from '../utils/Vector.js';

const RAD = Math.PI / 180;
const HOUR = 60 * MINUTE;
export const BRIGHT_PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
const FAINT_PLANETS = ['Uranus', 'Neptune'];
const CLOSE = 1.2; // degrees between two planets that count as a meeting
const FROM_SUN = 12; // degrees from the Sun at which planets drown in its light
const LOWEST = 4; // degrees above the horizon at which a planet can be seen
const DUSK = -8; // height of the Sun when bright planets stand out
const LINEUP_STEP = 3 * DAY;

const angleBetween = (a, b) => Math.atan2(length(cross(a, b)), dot(a, b)) / RAD;
const daysAt = time => TimeUtils.getDaysSinceJ2000(new Date(time));

/** Direction of the Sun along the ecliptic in degrees (J2000) */
function sunLongitude(solarSystem, time) {
    const [x, y, z] = scale(solarSystem.getEarth(daysAt(time)), -1);
    const tilt = 23.43928 * RAD;
    return (Math.atan2(y * Math.cos(tilt) + z * Math.sin(tilt), x) / RAD + 360) % 360;
}

/** Peaks of the meteor showers */
export function findShowers(solarSystem, from, to) {
    const found = [];
    for (let year = new Date(from).getUTCFullYear() - 1; year <= new Date(to).getUTCFullYear(); year++) {
        const january = new Date(0).setUTCFullYear(year, 0, 1);
        for (const shower of SHOWERS) {
            let time = january + (((shower.sun - 280) % 360 + 360) % 360) * 1.01456 * DAY;
            for (let i = 0; i < 4; i++) {
                const off = ((shower.sun - sunLongitude(solarSystem, time) + 540) % 360) - 180;
                time += off * 1.01456 * DAY;
            }
            if (time >= from && time <= to) found.push({ type: 'meteors', time, shower });
        }
    }
    return found;
}

/** Best moment to watch a shower from a place: {time, rate (an hour), altitude, azimuth, moon (0 to 1)} or null where it never shows */
export function planShower(solarSystem, { time: peak, shower }, place) {
    const radiant = direction(shower.ra, shower.dec);
    let best = null;
    for (let time = peak - 20 * HOUR; time <= peak + 20 * HOUR; time += 15 * MINUTE) {
        const date = new Date(time);
        const stand = standOn(place, date);
        const altitude = altitudeOf(radiant, stand);
        if (altitude < 3) continue;
        const toSun = sightLine(solarSystem, 'Sun', date, stand);
        const sun = altitudeOf(toSun, stand);
        if (sun > -8) continue;
        const toMoon = sightLine(solarSystem, 'Moon', date, stand);
        const moon = altitudeOf(toMoon, stand) > 0 ? litPart(toMoon, toSun) : 0;
        const dark = Math.min(1, (-sun - 4) / 10);
        const rate = shower.rate * Math.sin(altitude * RAD) * dark * (1 - 0.7 * moon) * Math.pow(0.5, Math.abs(time - peak) / DAY / shower.days);
        if (!best || rate > best.rate) best = { time, rate, altitude, azimuth: azimuthOf(radiant, stand), moon };
    }
    return best;
}

/** Distance between two planets in the sky in degrees */
export function measureGap(solarSystem, planets, time) {
    const days = daysAt(time);
    const earth = solarSystem.getEarth(days);
    const [a, b] = planets.map(name => subtract(solarSystem.getSeenPlanet(name, days, earth), earth));
    return angleBetween(a, b);
}

/** Moments at which two bright planets come close to each other in the sky */
export function findMeetings(solarSystem, from, to) {
    const found = [];
    const history = BRIGHT_PLANETS.map(() => []);
    for (let time = from - DAY; time <= to + DAY; time += DAY) {
        const days = daysAt(time);
        const earth = solarSystem.getEarth(days);
        const sun = scale(earth, -1);
        const ways = BRIGHT_PLANETS.map(name => subtract(solarSystem.getSeenPlanet(name, days, earth), earth));
        ways.forEach((way, i) => {
            for (let k = 0; k < i; k++) {
                const line = (history[i][k] ??= []);
                line.push(angleBetween(way, ways[k]));
                const [before, middle, after] = line.slice(-3);
                if (line.length < 3 || middle > CLOSE + 1.5 || middle > before || middle >= after) continue;
                const names = [BRIGHT_PLANETS[k], BRIGHT_PLANETS[i]];
                const apartAt = at => measureGap(solarSystem, names, at);
                const moment = findLowest(apartAt, time - 2 * DAY, time, MINUTE);
                const apart = apartAt(moment);
                if (apart > CLOSE || angleBetween(sun, way) < FROM_SUN || moment < from || moment > to) continue;
                found.push({ type: 'meeting', time: moment, planets: names, apart });
            }
        });
    }
    return found;
}

/**
 * Times with at least four bright planets above the horizon of a place at once
 * @returns {Array} {type: 'lineup', time: of the best view, from, to, part: 'evening' | 'morning', planets, faint, middle: azimuth, spread}
 */
export function findLineups(solarSystem, place, from, to) {
    const found = [];
    const open = {}; // the running one for evenings and mornings
    const finish = (part) => {
        if (open[part]) found.push(open[part]);
        delete open[part];
    };
    const sunAt = (time) => {
        const date = new Date(time);
        const stand = standOn(place, date);
        return altitudeOf(sightLine(solarSystem, 'Sun', date, stand), stand);
    };
    // Start before the range, so that a lineup that has already begun is found with its true dates
    for (let day = from - 60 * DAY; day <= to + 60 * DAY; day += LINEUP_STEP) {
        const seen = new Set();
        for (const { time, rising } of crossings(sunAt, day, day + DAY, 2 * HOUR, DUSK)) {
            const part = rising ? 'morning' : 'evening';
            if (seen.has(part)) continue;
            seen.add(part);
            const date = new Date(time);
            const stand = standOn(place, date);
            const visible = (names, limit) => names.map((name) => {
                const way = sightLine(solarSystem, name, date, stand);
                return { name, altitude: altitudeOf(way, stand), azimuth: azimuthOf(way, stand) };
            }).filter(({ altitude }) => altitude > limit);
            const planets = visible(BRIGHT_PLANETS, LOWEST);
            if (planets.length < 4) {
                finish(part);
                continue;
            }
            const score = planets.length * 100 + Math.min(...planets.map(({ altitude }) => altitude));
            const best = { time, score, planets, faint: visible(FAINT_PLANETS, 15) };
            const running = (open[part] ??= { type: 'lineup', part, from: time, score: 0 });
            running.to = time;
            if (score > running.score) Object.assign(running, best);
        }
        for (const part of ['evening', 'morning']) if (!seen.has(part)) finish(part);
    }
    finish('evening');
    finish('morning');
    return found.filter(event => event.to >= from && event.time <= to);
}

/** Middle and width of the part of the horizon that holds some azimuths, in degrees */
export function spanOf(azimuths) {
    const sorted = [...azimuths].sort((a, b) => a - b);
    let widest = { gap: sorted[0] + 360 - sorted.at(-1), after: 0 };
    for (let i = 1; i < sorted.length; i++) {
        const gap = sorted[i] - sorted[i - 1];
        if (gap > widest.gap) widest = { gap, after: i };
    }
    const width = 360 - widest.gap;
    return { width, middle: (sorted[widest.after] + width / 2) % 360 };
}

export const FAMILIES = { eclipses: ['solar', 'lunar', 'transit'], meteors: ['meteors'], planets: ['meeting', 'lineup'] };

/**
 * Everything that happens in a stretch of time, in order
 * @param {SolarSystem} solarSystem
 * @param {Object} place - Home base, for lineups
 * @param {number} from - First time (ms)
 * @param {number} to - Last time (ms)
 * @param {string} [family] - 'eclipses', 'meteors' or 'planets'. All without it.
 */
export function findEvents(solarSystem, place, from, to, family = null) {
    const wants = name => !family || family === name;
    return [
        ...(wants('eclipses') ? [...findSolarEclipses(solarSystem, from, to), ...findLunarEclipses(solarSystem, from, to), ...findTransits(solarSystem, from, to)] : []),
        ...(wants('meteors') ? findShowers(solarSystem, from, to) : []),
        ...(wants('planets') ? [...findMeetings(solarSystem, from, to), ...findLineups(solarSystem, place, from, to)] : [])
    ].sort((a, b) => a.time - b.time);
}
