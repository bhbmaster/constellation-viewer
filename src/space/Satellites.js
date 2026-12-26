// Satellites around Earth: where their orbits come from, and where they are at any moment
import { frameOfDate } from '../components/SolarSystem.js';
import { DAY, EARTH_RADIUS, altitudeOf, standOn } from '../utils/Horizon.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { KM } from '../utils/Units.js';
import { add, cross, dot, length, normalize, scale, smoothstep, subtract, toSky } from '../utils/Vector.js';
import { readOrbits } from './Sgp4.js';

const SOURCE = 'https://celestrak.org/NORAD/elements/gp.php';
const STORE = 'constellation-viewer.satellites';
const HOUR = 3600000;
const PULL = 398600.4; // of Earth on a satellite, km³/s²
const MAX_AGE = 30 * DAY; // further away from the day of the data, the orbits are only guesses
const PATH_POINTS = 200;

/** The ones with a model of their own. span: size in m, bright: magnitude from 1,000 km away, half lit */
export const STATIONS = [
    { id: 25544, name: 'International Space Station', designation: 'ISS', short: 'Space Station', model: 'iss', span: 109, bright: -1.3, note: 'As large as a football field. People have lived here since 2000' },
    { id: 48274, name: 'Tiangong', designation: 'CSS', short: 'Tiangong', model: 'tiangong', span: 56, bright: 0.6, note: 'Chinese space station with a crew of three' },
    { id: 20580, name: 'Hubble Space Telescope', designation: 'HST', short: 'Hubble', model: 'hubble', span: 14, bright: 2.2, note: 'In orbit since 1990' }
].map(station => ({ ...station, type: 'satellite' }));

/** Swarms to show. hours: how long a copy of the data serves. CelesTrak renews it every two hours. close: see SpaceView.visit */
export const GROUPS = {
    visual: { label: 'Brightest', hours: 5, close: 1.05, color: [0.85, 0.93, 1], text: 'The 150 or so that are easiest to see. Many are burnt-out rocket stages.' },
    starlink: { label: 'Starlink', hours: 12, close: 1.05, color: [0.45, 0.75, 1], text: 'Thousands of satellites that bring internet to the ground, about 500 km up.' },
    'gps-ops': { label: 'GPS', hours: 12, close: 3, color: [1, 0.72, 0.3], text: 'About 30 satellites, 20,200 km up. A phone listens to at least four of them to know where it is.' },
    geo: { label: 'Fixed in the sky', hours: 12, close: 4.6, color: [0.4, 1, 0.75], text: 'At 35,800 km, one orbit takes exactly one day. From the ground they never move, so TV dishes can point at them.' }
};

/** Turn a position with the axes of the day into J2000 axes */
const turnBy = ([x, y, z], [a, b, c]) => [
    a[0] * x + b[0] * y + c[0] * z, a[1] * x + b[1] * y + c[1] * z, a[2] * x + b[2] * y + c[2] * z
];

/** Share of the Sun that a satellite sees past Earth. position: km from the center of Earth, toSun: unit vector */
export function sunlightAt(position, toSun) {
    const along = dot(position, toSun);
    if (along > 0) return 1;
    const soft = -along * 0.00465;
    return smoothstep(EARTH_RADIUS - soft, EARTH_RADIUS + soft, length(subtract(position, scale(toSun, along))));
}

/** Position in km from the center of Earth, J2000 axes. null when the orbit does not reach that far in time. */
export function placeOf(orbit, time, frame = frameOfDate(TimeUtils.getDaysSinceJ2000(new Date(time)))) {
    if (Math.abs(time - orbit.epoch) > MAX_AGE) return null;
    const state = orbit.at(time);
    return state && { position: turnBy(state.position, frame), velocity: turnBy(state.velocity, frame) };
}

/** Which model a satellite gets, by its name in the catalog */
const describeOther = ({ name, id }) => (/ R\/B/.test(name)
    ? { id, name: `${name.replace(/ R\/B.*/, '')} rocket stage (${id})`, model: 'rocket', span: 12, note: 'Left over from a launch' }
    : { id, name: `${name} (${id})`, model: 'satellite', span: 16, note: null });

export class Satellites {
    /** @param {Function} onChange - Called when there is something new to draw */
    constructor(onChange = () => {}, source = SOURCE) {
        this.onChange = onChange;
        this.source = source;
        this.isOn = false;
        this.orbits = new Map(); // Orbit by station name
        this.group = null; // key of the swarm that shows
        this.swarm = []; // {orbit, time, position, velocity}
        this.chosen = null; // one of the swarm that was picked: {id, name, model, span, orbit}
        this.readAt = null; // when the orbits were downloaded
        this.memory = new Map();
        this.blocked = new Map(); // until when not to ask for a group again
    }

    // ---------------------------------------------------------------- Data

    /** Switch them on. Resolves to whether the orbits are there. */
    async start() {
        this.isOn = true;
        if (this.orbits.size < STATIONS.length || Date.now() - this.readAt > GROUPS.visual.hours * HOUR) {
            // Several callers share one download
            this.loading ??= Promise.all([this.read('stations'), this.read('visual')]).finally(() => { this.loading = null; });
            const found = (await this.loading).filter(Boolean);
            const orbits = new Map(found.flatMap(({ text }) => readOrbits(text)).map(orbit => [orbit.id, orbit]));
            for (const { id, name } of STATIONS) if (orbits.has(id)) this.orbits.set(name, orbits.get(id));
            if (found.length) this.readAt = Math.min(...found.map(({ at }) => at));
        }
        this.onChange();
        return this.orbits.size > 0;
    }

    stop() {
        this.isOn = false;
        this.onChange();
    }

    /** Show one of GROUPS, or none with null. Resolves to whether it is there. */
    async show(group) {
        this.group = group;
        this.swarm = [];
        this.onChange();
        if (!group) return true;
        const found = await this.read(group);
        if (this.group !== group) return true; // changed in the meantime
        const known = new Set(STATIONS.map(({ id }) => id));
        this.swarm = found ? readOrbits(found.text).filter(({ id }) => !known.has(id)).map(orbit => ({ orbit, time: -Infinity })) : [];
        this.onChange();
        return this.swarm.length > 0;
    }

    /** Get a list of orbits: from the copy in this browser while it is fresh, otherwise from CelesTrak */
    async read(group) {
        const kept = await this.recall(group);
        const now = Date.now();
        const hours = GROUPS[group]?.hours ?? 5;
        if ((kept && now - kept.at < hours * HOUR) || now < this.blocked.get(group)) return kept;
        try {
            const response = await fetch(`${this.source}?GROUP=${group}&FORMAT=csv`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
            const text = response.ok ? await response.text() : '';
            if (!text.startsWith('OBJECT_NAME')) {
                this.blocked.set(group, now + 2 * HOUR); // asking again would not help and is not welcome
                return kept;
            }
            await this.keep(group, { text, at: now });
            return { text, at: now };
        } catch {
            if (navigator.onLine !== false) this.blocked.set(group, now + HOUR / 30); // without a network nothing was asked
            return kept;
        }
    }

    async recall(group) {
        try {
            const found = await (await caches.open(STORE)).match(`/${group}.csv`);
            if (found) return { text: await found.text(), at: Number(found.headers.get('x-read')) };
        } catch {
            // Storage can be missing or blocked
        }
        return this.memory.get(group) ?? null;
    }

    async keep(group, copy) {
        this.memory.set(group, copy);
        try {
            await (await caches.open(STORE)).put(`/${group}.csv`, new Response(copy.text, { headers: { 'x-read': String(copy.at) } }));
        } catch {
            // Then it lasts until the page closes
        }
    }

    // ---------------------------------------------------------------- Positions

    /** The stations and the chosen satellite, as far as their orbits are known */
    get tracked() {
        const stations = STATIONS.map(station => ({ ...station, orbit: this.orbits.get(station.name) })).filter(({ orbit }) => orbit);
        return this.chosen ? [...stations, this.chosen] : stations;
    }

    has(name) {
        return this.tracked.some(item => item.name === name);
    }

    /**
     * Bodies for the views in space
     * @param {Date} date
     * @param {Object} earth - Body from SolarSystem.getSystem
     * @returns {Array} Like those of SolarSystem.getSystem, with lit: share of sunlight, day: how bright Earth below is, model and offset (km from the center of Earth)
     */
    bodies(date, earth) {
        if (!this.isOn) return [];
        const frame = frameOfDate(TimeUtils.getDaysSinceJ2000(date));
        const toSun = normalize(scale(earth.position, -1));
        return this.tracked.flatMap(({ orbit, name, model, span, bright = 4, note, short = name }) => {
            const state = placeOf(orbit, date.getTime(), frame);
            if (!state) return [];
            const { position: offset, velocity } = state;
            const up = normalize(offset);
            return [{
                name, short, note, model, type: 'satellite', parent: 'Earth', flat: 0, color: '#DCE8FF', bright, offset,
                position: add(earth.position, scale(offset, KM)), radius: span / 2000 * KM,
                axes: model === 'hubble' ? faceSun(toSun) : flyLevel(up, velocity), lit: sunlightAt(offset, toSun),
                day: smoothstep(-0.15, 0.6, dot(up, toSun)), height: length(offset) - EARTH_RADIUS + 21.4 * up[2] ** 2, speed: length(velocity)
            }];
        });
    }

    /**
     * Where the satellites of the swarm are
     * @param {Date} date
     * @param {Array} toSun - Unit vector from Earth
     * @param {Function} visit - Called with x, y, z (km from the center of Earth), sunlight, and the item
     */
    eachOfSwarm(date, toSun, visit) {
        const time = date.getTime();
        const frame = frameOfDate(TimeUtils.getDaysSinceJ2000(date));
        this.swarm.forEach((item, i) => {
            let seconds = (time - item.time) / 1000;
            // The exact model takes time, so between its results only gravity bends the way
            if (Math.abs(seconds) > 30 + i % 23) {
                item.state = placeOf(item.orbit, time, frame);
                item.time = time;
                seconds = 0;
            }
            if (!item.state) return;
            const { position: p, velocity: v } = item.state;
            const fall = -PULL / length(p) ** 3 * seconds * seconds / 2;
            const place = [p[0] + v[0] * seconds + p[0] * fall, p[1] + v[1] * seconds + p[1] * fall, p[2] + v[2] * seconds + p[2] * fall];
            visit(place, sunlightAt(place, toSun), item);
        });
    }

    /** Pick one of the swarm, so that it can be visited */
    choose({ orbit }) {
        this.chosen = { ...describeOther(orbit), type: 'satellite', orbit };
        return { name: this.chosen.name, type: 'satellite', note: this.chosen.note };
    }

    /** The way around Earth during one turn, as points in AU from its center, beginning and ending at the satellite */
    path(name, date) {
        const found = this.tracked.find(item => item.name === name);
        if (!found) return [];
        const frame = frameOfDate(TimeUtils.getDaysSinceJ2000(date));
        const points = Array.from({ length: PATH_POINTS + 1 }, (_, i) =>
            placeOf(found.orbit, date.getTime() + (i / PATH_POINTS - 1) * found.orbit.period * 60000, frame)?.position);
        return points.every(Boolean) ? points.map(point => scale(point, KM)) : [];
    }

    /** Where something stands in the sky of a place: {ra, dec, altitude, distance (km)}, or null */
    seenFrom(name, place, date) {
        const found = this.isOn && this.tracked.find(item => item.name === name);
        const state = found && placeOf(found.orbit, date.getTime());
        if (!state) return null;
        const stand = standOn(place, date);
        const way = subtract(state.position, stand.position);
        return { ...toSky(way), altitude: altitudeOf(way, stand), distance: length(way) };
    }
}

/** Axes of a station that flies level: forward, right and down */
function flyLevel(up, velocity) {
    const forward = normalize(subtract(velocity, scale(up, dot(velocity, up))));
    const down = scale(up, -1);
    return [forward, cross(down, forward), down];
}

/** Axes of a telescope that looks away from the Sun while its panels face it */
function faceSun(toSun) {
    const side = normalize(cross(toSun, [0, 0, 1]));
    const ahead = normalize(subtract([0, 0, 1], scale(toSun, 0.5 + toSun[2])));
    return [ahead, side, cross(ahead, side)];
}
