// What can be seen from one spot on Earth tonight, and when
import { DEEP_SKY_OBJECTS, STARS } from '../data/ConstellationData.js';
import { DAY, MINUTE, RISING, altitudeOf, azimuthOf, crossings, litPart, sightLine, standOn } from '../utils/Horizon.js';
import { direction } from '../utils/Vector.js';

const STEP = 10 * MINUTE;
const EYES = 'Just look up';
const BINOCULARS = 'Binoculars';
const TELESCOPE = 'Telescope';

// dark: how far below the horizon the Sun has to be (degrees). worth: how much it adds to a good hour.
const PLANETS = {
    Moon: { need: EYES, dark: 0, worth: 1 },
    Mercury: { need: EYES, dark: -6, worth: 1.5, note: 'Only seen low, soon after sunset or before sunrise' },
    Venus: { need: EYES, dark: -2, worth: 3, note: 'Brighter than every star' },
    Mars: { need: EYES, dark: -8, worth: 2, note: 'Look for its orange color' },
    Jupiter: { need: EYES, dark: -5, worth: 3, note: 'Binoculars show its four large moons' },
    Saturn: { need: EYES, dark: -8, worth: 3, note: 'A small telescope shows the rings' },
    Uranus: { need: BINOCULARS, dark: -14, worth: 0.5 },
    Neptune: { need: TELESCOPE, dark: -14, worth: 0.3 }
};
const SIGHTS = [
    ['M45', EYES, 'A tiny dipper of blue stars'], ['M42', EYES, 'The fuzzy middle star of Orion\'s sword. Binoculars show the cloud'],
    ['M31', EYES, 'From a dark place, the farthest thing you can see without help: 2.5 million light years'],
    ['M44', BINOCULARS, 'A swarm of stars in Cancer'], ['Hyades', EYES, 'The V of Taurus'], ['Double', BINOCULARS, 'Two clusters side by side'],
    ['M7', EYES, 'A bright cluster near the tail of Scorpius'], ['M8', BINOCULARS, 'A glowing cloud above Sagittarius'],
    ['M22', BINOCULARS, 'A ball of half a million stars'], ['M13', BINOCULARS, 'A ball of several hundred thousand stars'],
    ['M35', BINOCULARS, 'At the feet of Gemini'], ['M11', BINOCULARS, 'One of the richest open clusters'],
    ['M27', BINOCULARS, 'The shell of a dying star'], ['M57', TELESCOPE, 'A smoke ring in Lyra'], ['M81', BINOCULARS, 'With M82 right beside it'],
    ['M51', TELESCOPE, 'Two galaxies passing each other'], ['M104', TELESCOPE, 'A galaxy with a dark rim'], ['M3', BINOCULARS, ''], ['M5', BINOCULARS, '']
];

const named = name => DEEP_SKY_OBJECTS.find(object => object.name === name || object.name.startsWith(`${name} `));

/** Everything worth a look: {object, group, need, dark, worth, note} */
const TARGETS = [
    ...Object.entries(PLANETS).map(([name, rest]) => ({ object: { name, type: name === 'Moon' ? 'moon' : 'planet' }, group: 'Moon and planets', lowest: 5, ...rest })),
    ...SIGHTS.map(([name, need, note]) => ({
        object: named(name), group: 'Clusters, nebulae and galaxies', need, note, dark: need === EYES ? -12 : -14, worth: need === EYES ? 1 : 0.5, lowest: 20
    })).filter(({ object }) => object),
    ...STARS.filter(({ mag }) => mag < 1.45).map(star => ({
        object: { ...star, type: 'star' }, group: 'Bright stars', need: EYES, dark: -7, worth: 0.3, lowest: 10, note: star.constellation ? `In ${star.constellation}` : ''
    }))
];

/**
 * The night that is under way, or the next one
 * @returns {Object} {from, to (ms), sun: 'sets', 'stays up' or 'stays down'}
 */
function findNight(sunAt, now) {
    const events = crossings(sunAt, now - DAY, now + 1.5 * DAY, 20 * MINUTE, RISING.Sun);
    const isNight = sunAt(now) < RISING.Sun;
    if (!events.length) return { from: now, to: now + DAY, sun: isNight ? 'stays down' : 'stays up' };
    const from = isNight
        ? events.findLast(({ time, rising }) => !rising && time <= now)?.time ?? now
        : events.find(({ time, rising }) => !rising && time > now)?.time;
    if (from === undefined) return { from: now, to: now + DAY, sun: 'stays up' };
    return {
        from, to: events.find(({ time, rising }) => rising && time > from)?.time ?? from + DAY, sun: 'sets',
        previousSunrise: events.findLast(({ time, rising }) => rising && time < from)?.time
    };
}

// Every planet uses the same Earth and Moon positions at each sample time.
// Share those calculations within one plan, then release all the samples.
function positionsForNight(system) {
    const memo = calculate => {
        const samples = new Map();
        return days => {
            if (!samples.has(days)) samples.set(days, calculate(days));
            return samples.get(days);
        };
    };
    const getMoonVector = memo(days => system.getMoonVector(days));
    return {
        getMoonVector,
        getEarth: memo(days => system.getEarth(days, getMoonVector(days))),
        getSeenPlanet: system.getSeenPlanet.bind(system)
    };
}

/**
 * Plan a night of stargazing
 * @param {SolarSystem} solarSystem - Source of positions
 * @param {Object} place - {latitude, longitude} in degrees
 * @param {Date} date - The night around or after this moment
 * @returns {Object} {from, to: sunset and sunrise (ms), sun, darkFrom, darkTo: when no sunlight is left (ms or null),
 *   moon: {lit, isGrowing, rise, set}, best: {from, to, reason} or null,
 *   targets: [{object, group, need, note, isUp, altitude, azimuth, rise, set, best, curve}]} */
export function planNight(solarSystem, place, date) {
    const now = date.getTime();
    const positions = positionsForNight(solarSystem);
    const stands = new Map(); // many objects are looked up at the same moments
    const stand = (time) => {
        if (!stands.has(time)) stands.set(time, standOn(place, new Date(time)));
        return stands.get(time);
    };
    const sight = (object, time) => ('ra' in object
        ? direction(object.ra, object.dec)
        : sightLine(positions, object.name, new Date(time), stand(time)));
    const heightOf = object => time => altitudeOf(sight(object, time), stand(time));
    const sunAt = heightOf({ name: 'Sun' });

    const night = findNight(sunAt, now);
    const { from, to } = night;
    const count = Math.max(2, Math.round((to - from) / STEP));
    const times = Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);
    const sun = times.map(sunAt);
    const dark = crossings(sunAt, from, to, STEP, -18);
    const isDark = sun.some(altitude => altitude < -18);
    const middle = from + (to - from) / 2;

    const toMoon = sight({ name: 'Moon' }, middle);
    const moonAhead = litPart(sight({ name: 'Moon' }, middle + DAY / 4), sight({ name: 'Sun' }, middle + DAY / 4));
    const lit = litPart(toMoon, sight({ name: 'Sun' }, middle));

    const targets = TARGETS.map((target) => {
        const { object } = target;
        const height = heightOf(object);
        const curve = times.map(height);
        const limit = RISING[object.name] ?? RISING.other;
        const events = crossings(height, Math.min(now, from) - DAY / 2, to + DAY / 2, 20 * MINUTE, limit);
        const start = Math.max(now, from);
        let best = -1;
        curve.forEach((altitude, i) => {
            if (times[i] < start || sun[i] > target.dark || altitude < target.lowest) return;
            if (best < 0 || altitude > curve[best]) best = i;
        });
        const isUp = height(now) > target.lowest / 2 && sunAt(now) < target.dark;
        return {
            ...target, curve, isUp, altitude: height(now), azimuth: azimuthOf(sight(object, now), stand(now)),
            rise: events.find(({ time, rising }) => rising && time > start)?.time ?? null,
            set: events.find(({ time, rising }) => !rising && time > start)?.time ?? null,
            best: best < 0 ? null : {
                time: times[best], altitude: curve[best], azimuth: azimuthOf(sight(object, times[best]), stand(times[best]))
            }
        };
    });

    const moonCurve = targets.find(({ object }) => object.name === 'Moon').curve;
    // Darkness, moonlight and how much is well up decide how good a moment is
    const scores = times.map((time, i) => {
        const night_ = Math.min(1, Math.max(0, (-6 - sun[i]) / 12));
        const moonlight = moonCurve[i] > 0 ? lit * lit * Math.min(1, moonCurve[i] / 25) : 0;
        return night_ * (1 - 0.55 * moonlight) * targets.reduce((sum, { curve, worth, lowest, dark: needed }) =>
            sum + (curve[i] > lowest && sun[i] < needed ? worth * Math.sin(Math.min(60, curve[i]) * Math.PI / 180) : 0), 0);
    });
    const width = Math.max(1, Math.round(60 * MINUTE / ((to - from) / count)));
    let best = null;
    for (let i = 0; i + width < scores.length; i++) {
        if (times[i] + 30 * MINUTE < now) continue;
        const score = scores.slice(i, i + width + 1).reduce((sum, value) => sum + value, 0);
        if (score > (best?.score ?? 0)) best = { score, i };
    }
    const events = crossings(heightOf({ name: 'Moon' }), from - DAY / 4, to + DAY / 4, 20 * MINUTE, RISING.Moon);
    return {
        ...night, isNow: now >= from && now <= to && night.sun !== 'stays up', sunCurve: sun, times,
        darkFrom: isDark ? dark.find(({ rising }) => !rising)?.time ?? from : null,
        darkTo: isDark ? dark.find(({ rising }) => rising)?.time ?? to : null,
        moon: {
            lit, isGrowing: moonAhead > lit, rise: events.find(({ rising }) => rising)?.time ?? null,
            set: events.find(({ rising }) => !rising)?.time ?? null
        },
        best: best && {
            from: times[best.i], to: times[best.i + width], isDark: sun[best.i] < -17.5 && sun[best.i + width] < -17.5,
            isMoonUp: moonCurve[best.i] > 0 || moonCurve[best.i + width] > 0,
            planets: targets.filter(({ object, curve, lowest, dark: needed }) => object.type === 'planet' && PLANETS[object.name].need === EYES &&
                curve[best.i] > lowest && sun[best.i] < needed).map(({ object }) => object.name)
        },
        targets: targets.filter(target => target.best || target.isUp)
    };
}

/** Name of the phase of the Moon */
export function nameOfPhase({ lit, isGrowing }) {
    if (lit < 0.03) return 'New Moon';
    if (lit > 0.97) return 'Full Moon';
    if (lit > 0.43 && lit < 0.57) return isGrowing ? 'First quarter' : 'Last quarter';
    return `${isGrowing ? 'Waxing' : 'Waning'} ${lit < 0.5 ? 'crescent' : 'gibbous'}`;
}
