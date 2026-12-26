// Finds eclipses of the Sun and the Moon and passages of Mercury and Venus in front of the Sun,
// and works out what they look like from a place on Earth
import { TimeUtils } from '../utils/TimeUtils.js';
import { DAY, EARTH_RADIUS, MINUTE, RISING, altitudeOf, azimuthOf, crossings, standOn } from '../utils/Horizon.js';
import { cross, dot, length, normalize, scale, subtract } from '../utils/Vector.js';

const AU = 149597870.7; // km
const SUN_RADIUS = 695700;
const MOON_RADIUS = 1737.4;
const MONTH = 29.530588861 * DAY; // from new Moon to new Moon
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14); // a new Moon to count from
const RAD = Math.PI / 180;
const SHADE_OF_AIR = 1.01; // the air of Earth makes its shadow a little wider

const angleBetween = (a, b) => Math.atan2(length(cross(a, b)), dot(a, b));
const daysAt = time => TimeUtils.getDaysSinceJ2000(new Date(time));

/** Time at which a value with one lowest point between `from` and `to` is lowest */
export function findLowest(valueAt, from, to, precision = 250) {
    const share = (Math.sqrt(5) - 1) / 2;
    let [a, b] = [from, to];
    let [c, d] = [b - share * (b - a), a + share * (b - a)];
    let [atC, atD] = [valueAt(c), valueAt(d)];
    while (b - a > precision) {
        if (atC < atD) {
            [b, d, atD] = [d, c, atC];
            c = b - share * (b - a);
            atC = valueAt(c);
        } else {
            [a, c, atC] = [c, d, atD];
            d = a + share * (b - a);
            atD = valueAt(d);
        }
    }
    return (a + b) / 2;
}

/** Sun and Moon seen from the center of Earth (km) */
function lookOut(solarSystem, time) {
    const days = daysAt(time);
    const moon = solarSystem.getSeenMoon(days);
    return { sun: scale(solarSystem.getEarth(days), -AU), moon: scale(moon, AU) };
}

/** Moments near which the Moon passes the Sun (phase 0) or the point opposite to it (phase 0.5) */
function* phases(solarSystem, from, to, phase) {
    const first = Math.ceil((from - NEW_MOON - 2 * DAY) / MONTH - phase);
    for (let i = first; ; i++) {
        const about = NEW_MOON + (i + phase) * MONTH;
        if (about > to + 2 * DAY) return;
        const away = (time) => {
            const { sun, moon } = lookOut(solarSystem, time);
            return angleBetween(phase ? scale(sun, -1) : sun, moon);
        };
        // The Moon moves by about half a degree an hour, so an eclipse needs it to come within 1.6 degrees
        const time = findLowest(away, about - 1.2 * DAY, about + 1.2 * DAY, MINUTE);
        if (time >= from && time <= to && away(time) < 1.65 * RAD) yield time;
    }
}

/** How the shadow of the Moon passes Earth: distance of its middle line from the center of Earth, and its size there */
function shadowOfMoon({ sun, moon }) {
    const way = normalize(subtract(moon, sun)); // along the shadow
    const along = dot(moon, way);
    const middle = subtract(moon, scale(way, along)); // where the line passes the center of Earth
    const distance = length(subtract(moon, sun));
    const behind = -along; // km from the Moon to the center of Earth, along the shadow
    return {
        way, middle, miss: length(middle),
        outer: MOON_RADIUS + behind * (SUN_RADIUS + MOON_RADIUS) / distance,
        inner: at => MOON_RADIUS - (behind - at) * (SUN_RADIUS - MOON_RADIUS) / distance // at: km from the center of Earth toward the Moon
    };
}

/** The place on Earth in the middle of the shadow, or the one closest to it */
function placeInShadow({ way, middle, miss }, time) {
    const { x, y, z } = earthAxes(time);
    let up;
    if (miss < EARTH_RADIUS * 0.997) up = normalize(subtract(middle, scale(way, Math.sqrt(EARTH_RADIUS ** 2 - miss ** 2))));
    else up = normalize(middle);
    // Repeat with the flattened Earth: from the direction to the center to the vertical of maps
    const latitude = Math.atan(Math.tan(Math.asin(dot(up, z))) / 0.99330562) / RAD;
    return { latitude, longitude: Math.atan2(dot(up, y), dot(up, x)) / RAD };
}

function earthAxes(time) {
    const { up: z } = standOn({ latitude: 90, longitude: 0 }, new Date(time));
    const { up: x } = standOn({ latitude: 0, longitude: 0 }, new Date(time));
    return { x, y: cross(z, x), z };
}

/**
 * Eclipses of the Sun
 * @param {SolarSystem} solarSystem
 * @param {number} from - First time (ms)
 * @param {number} to - Last time (ms)
 * @returns {Array} {type: 'solar', kind: 'total' | 'annular' | 'hybrid' | 'partial', time, place: where it is greatest}
 */
export function findSolarEclipses(solarSystem, from, to) {
    const found = [];
    for (const about of phases(solarSystem, from, to, 0)) {
        const shadowAt = time => shadowOfMoon(lookOut(solarSystem, time));
        const time = findLowest(at => shadowAt(at).miss, about - 0.2 * DAY, about + 0.2 * DAY);
        const shadow = shadowAt(time);
        if (shadow.miss > EARTH_RADIUS * 0.998 + shadow.outer) continue;
        const height = Math.sqrt(Math.max(0, EARTH_RADIUS ** 2 - shadow.miss ** 2));
        const core = shadow.inner(height);
        let kind = 'partial';
        if (shadow.miss < EARTH_RADIUS * 0.997 + Math.abs(core)) {
            // Total where Earth reaches up into the dark core of the shadow, annular where it stays below
            kind = core < 0 ? 'annular' : shadow.inner(0) < 0 ? 'hybrid' : 'total';
        }
        found.push({ type: 'solar', kind, time, place: placeInShadow(shadow, time) });
    }
    return found;
}

/**
 * The line along which the middle of the shadow runs over Earth
 * @returns {Array} {time, latitude, longitude}
 */
export function pathOfShadow(solarSystem, { time }, step = 2 * MINUTE) {
    const path = [];
    for (let at = time - 3.5 * 60 * MINUTE; at <= time + 3.5 * 60 * MINUTE; at += step) {
        const shadow = shadowOfMoon(lookOut(solarSystem, at));
        if (shadow.miss < EARTH_RADIUS * 0.997) path.push({ time: at, ...placeInShadow(shadow, at) });
    }
    return path;
}

/**
 * Eclipses of the Moon
 * @returns {Array} {type: 'lunar', kind: 'total' | 'partial' | 'penumbral', time, contacts: {outerStart, start, totalStart, totalEnd, end, outerEnd}}
 */
export function findLunarEclipses(solarSystem, from, to) {
    const found = [];
    for (const about of phases(solarSystem, from, to, 0.5)) {
        const look = (at) => {
            const { sun, moon } = lookOut(solarSystem, at);
            const way = normalize(scale(sun, -1));
            const behind = dot(moon, way);
            return {
                miss: length(subtract(moon, scale(way, behind))),
                core: SHADE_OF_AIR * EARTH_RADIUS - behind * (SUN_RADIUS - EARTH_RADIUS) / length(sun),
                outer: SHADE_OF_AIR * EARTH_RADIUS + behind * (SUN_RADIUS + EARTH_RADIUS) / length(sun)
            };
        };
        const time = findLowest(at => look(at).miss, about - 0.2 * DAY, about + 0.2 * DAY);
        const { miss, core, outer } = look(time);
        if (miss > outer + MOON_RADIUS) continue;
        const kind = miss < core - MOON_RADIUS ? 'total' : miss < core + MOON_RADIUS ? 'partial' : 'penumbral';
        const contacts = {};
        const measure = (start, end, limitOf) => {
            const inside = (at) => {
                const now = look(at);
                return limitOf(now) - now.miss;
            };
            if (inside(time) <= 0) return;
            contacts[start] = crossings(inside, time - 4 * 60 * MINUTE, time, 240 * MINUTE)[0]?.time;
            contacts[end] = crossings(inside, time, time + 4 * 60 * MINUTE, 240 * MINUTE)[0]?.time;
        };
        measure('outerStart', 'outerEnd', now => now.outer + MOON_RADIUS);
        measure('start', 'end', now => now.core + MOON_RADIUS);
        measure('totalStart', 'totalEnd', now => now.core - MOON_RADIUS);
        found.push({ type: 'lunar', kind, time, contacts });
    }
    return found;
}

/** Share of the Sun's disc behind the Moon, from 0 to 1. Sizes and distance as angles. */
export function coveredPart(sun, moon, apart) {
    if (apart >= sun + moon) return 0;
    if (apart <= Math.abs(sun - moon)) return moon >= sun ? 1 : (moon / sun) ** 2;
    const a = Math.acos(Math.max(-1, Math.min(1, (apart ** 2 + sun ** 2 - moon ** 2) / (2 * apart * sun))));
    const b = Math.acos(Math.max(-1, Math.min(1, (apart ** 2 + moon ** 2 - sun ** 2) / (2 * apart * moon))));
    const kite = 0.5 * Math.sqrt(Math.max(0, (sun + moon - apart) * (apart + sun - moon) * (apart - sun + moon) * (apart + sun + moon)));
    return (a * sun ** 2 + b * moon ** 2 - kite) / (Math.PI * sun ** 2);
}

/** Sun and a body in front of it, as seen from a place. Angles in radians. */
export function lookAtSun(solarSystem, place, time, name = 'Moon') {
    const stand = standOn(place, new Date(time));
    const days = daysAt(time);
    const view = lookOut(solarSystem, time);
    const toSun = subtract(view.sun, stand.position);
    let front = view.moon;
    let radius = MOON_RADIUS;
    if (name !== 'Moon') {
        front = scale(subtract(solarSystem.getSeenPlanet(name, days), solarSystem.getEarth(days)), AU);
        radius = PLANET_RADII[name];
    }
    const toFront = subtract(front, stand.position);
    return {
        sun: Math.asin(SUN_RADIUS / length(toSun)), front: Math.asin(radius / length(toFront)),
        apart: angleBetween(toSun, toFront), altitude: altitudeOf(toSun, stand), azimuth: azimuthOf(toSun, stand)
    };
}

const PLANET_RADII = { Mercury: 2439.7, Venus: 6051.8 };

/**
 * What an eclipse of the Sun looks like from a place
 * @param {Object} event - Result of findSolarEclipses, or of findTransits
 * @param {Object} place - {latitude, longitude}
 * @returns {Object|null} {kind, start, end, totalStart, totalEnd (also for a ring), max, covered (0 to 1), altitude, azimuth,
 *   isUp: whether any of it happens above the horizon, seenFrom, seenTo}, or null where the Sun stays whole
 */
export function seeFrom(solarSystem, event, place) {
    const reach = event.planet ? 5 * 60 * MINUTE : 4 * 60 * MINUTE;
    const look = time => lookAtSun(solarSystem, place, time, event.planet);
    const max = findLowest(time => look(time).apart, event.time - reach, event.time + reach);
    const best = look(max);
    if (best.apart >= best.sun + best.front) return null;

    const around = (limitOf) => {
        const inside = (time) => {
            const now = look(time);
            return limitOf(now) - now.apart;
        };
        if (inside(max) <= 0) return [];
        return [crossings(inside, max - reach, max, reach)[0]?.time, crossings(inside, max, max + reach, reach)[0]?.time];
    };
    const [start, end] = around(({ sun, front }) => sun + front);
    const [totalStart, totalEnd] = around(({ sun, front }) => Math.abs(sun - front));
    const kind = !totalStart ? 'partial' : event.planet ? 'transit' : best.front >= best.sun ? 'total' : 'annular';

    // The part of it with the Sun above the horizon
    const height = time => look(time).altitude;
    const edges = [start, ...crossings(height, start, end, 10 * MINUTE, RISING.Sun).map(({ time }) => time), end];
    const spans = edges.slice(1).map((to, i) => [edges[i], to]).filter(([a, b]) => height((a + b) / 2) > RISING.Sun);
    const isUp = spans.length > 0;
    const seenMax = !isUp || height(max) > RISING.Sun ? max
        : [...spans.flat()].sort((a, b) => Math.abs(a - max) - Math.abs(b - max))[0];
    const seen = look(seenMax);
    return {
        kind, start, end, totalStart, totalEnd, max: seenMax, covered: coveredPart(seen.sun, seen.front, seen.apart),
        altitude: seen.altitude, azimuth: seen.azimuth, isUp, seenFrom: spans[0]?.[0], seenTo: spans.at(-1)?.[1],
        // Whether the deepest part itself happens above the horizon
        isTotalUp: Boolean(totalStart) && height((totalStart + totalEnd) / 2) > RISING.Sun
    };
}

/** What an eclipse of the Moon looks like from a place: {altitude, azimuth, isUp, seenFrom, seenTo, isTotalUp, max} */
export function seeMoonFrom(solarSystem, event, place) {
    const start = event.contacts.start ?? event.contacts.outerStart;
    const end = event.contacts.end ?? event.contacts.outerEnd;
    const look = (time) => {
        const stand = standOn(place, new Date(time));
        const toMoon = subtract(lookOut(solarSystem, time).moon, stand.position);
        return { altitude: altitudeOf(toMoon, stand), azimuth: azimuthOf(toMoon, stand) };
    };
    const height = time => look(time).altitude;
    const edges = [start, ...crossings(height, start, end, 10 * MINUTE, RISING.Moon).map(({ time }) => time), end];
    const spans = edges.slice(1).map((to, i) => [edges[i], to]).filter(([a, b]) => height((a + b) / 2) > RISING.Moon);
    const isUp = spans.length > 0;
    const max = !isUp || height(event.time) > RISING.Moon ? event.time
        : [...spans.flat()].sort((a, b) => Math.abs(a - event.time) - Math.abs(b - event.time))[0];
    return { ...look(max), max, isUp, seenFrom: spans[0]?.[0], seenTo: spans.at(-1)?.[1], isTotalUp: Boolean(event.contacts.totalStart) && height(event.time) > RISING.Moon };
}

/**
 * Passages of Mercury and Venus in front of the Sun, as seen from the center of Earth
 * @returns {Array} {type: 'transit', planet, time}
 */
export function findTransits(solarSystem, from, to) {
    const found = [];
    // Both can only cross the Sun near the points where their orbits cross ours: in May and November, June and December
    for (const [planet, months] of [['Mercury', [4, 10]], ['Venus', [5, 11]]]) {
        const look = (time) => {
            const days = daysAt(time);
            const earth = solarSystem.getEarth(days);
            const way = subtract(solarSystem.getSeenPlanet(planet, days, earth), earth);
            return { apart: angleBetween(scale(earth, -1), way), isFront: length(way) < length(earth) };
        };
        for (let year = new Date(from).getUTCFullYear(); year <= new Date(to).getUTCFullYear(); year++) {
            for (const month of months) {
                const begin = Date.UTC(year, month, 1) - 4 * DAY;
                let best = null;
                for (let time = begin; time < begin + 38 * DAY; time += DAY) {
                    const now = look(time);
                    if (now.isFront && now.apart < (best?.apart ?? 3 * RAD)) best = { ...now, time };
                }
                if (!best) continue;
                const time = findLowest(at => look(at).apart, best.time - DAY, best.time + DAY);
                if (time >= from && time <= to && look(time).apart < 0.2665 * RAD) found.push({ type: 'transit', planet, time });
            }
        }
    }
    return found.sort((a, b) => a.time - b.time);
}

