// Small-body encounters. The stored states are geometric, geocentric and equatorial.
// Do not extrapolate past either end. A close Earth flyby can change the orbit dramatically.
import { TRACKS } from './CometsData.js';
import { SolarSystem } from '../components/SolarSystem.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { add, length, normalize, scale, subtract, toSky } from '../utils/Vector.js';
import { KM } from '../utils/Units.js';

const solar = new SolarSystem();
const nasa = 'https://science.nasa.gov/';
const jpl = 'https://www.jpl.nasa.gov/';
const halley = nasa + 'solar-system/comets/1p-halley/';
export const EARTH_RADIUS = 6371 * KM;
export const DAY = 86400000;

const comets = [
    ['halley1986', 'Halley', '1P', halley,
        'A fleet of spacecraft met Halley in 1986. Giotto photographed the nucleus as the comet headed back out. Compare its distance from Earth with the 1910 return.'],
    ['halley1910', 'Halley', '1P', halley,
        'The same comet swept much closer to us in 1910. Step from perihelion to the Earth encounter and watch how the tail turns.'],
    ['halley2061', 'Halley', '1P', halley,
        'Forecast for the next return of Halley. It should pass closest to Earth less than a day after it rounds the Sun.'],
    ['hale', 'Hale-Bopp', 'C/1995 O1', nasa + 'solar-system/comets/c-1995-o1-hale-bopp/',
        'Hale-Bopp was visible to the naked eye for about 18 months. Even at its closest, it was farther from us than the Sun.'],
    ['neowise', 'NEOWISE', 'C/2020 F3', nasa + 'image-article/apod-2020-july-16-the-long-tails-of-comet-neowise/',
        'The blue ion tail and a much broader dust tail stood out in photographs in July 2020. Its encounter with Earth came after it rounded the Sun.'],
    ['tsuchinshan', 'Tsuchinshan-ATLAS', 'C/2023 A3', nasa + 'earth/earth-observatory/comet-tsuchinshan-atlas-arrives-from-afar-153444/',
        'Astronauts watched this comet from the International Space Station in 2024. It passed the Sun in September and approached Earth in October.'],
    ['atlas', '3I/ATLAS', 'C/2025 N1', nasa + 'solar-system/comets/3i-atlas/',
        'This interstellar comet arrived from beyond our solar system. Its hyperbolic path carries it past the Sun and out into interstellar space.']
];
const asteroids = [
    ['apophis', 'Apophis', '99942', nasa + 'solar-system/asteroids/apophis-facts/',
        'Forecast for April 2029. The orbit of this roughly 340 m asteroid takes it safely past Earth inside the distance of geostationary satellites.'],
    ['duende', 'Duende', '367943 · 2012 DA14', 'https://cneos.jpl.nasa.gov/news/news177.html',
        'In 2013, Duende swept closer to Earth than geostationary satellites. Watch the track bend as Earth’s gravity deflects it.'],
    ['qg', '2020 QG', '2020 QG', jpl + 'news/tiny-asteroid-buzzes-by-earth-the-closest-flyby-on-record/',
        'Just a few metres across, this asteroid skimmed past the southern Indian Ocean. Astronomers spotted it on its way out.'],
    ['mk', '2024 MK', '2024 MK', jpl + 'images/pia26383-detailed-planetary-radar-observations-of-asteroid-2024-mk/',
        'This 2024 encounter brought the asteroid inside the distance to the Moon. Radar revealed a jagged surface dotted with boulders.']
];

export const ENCOUNTERS = [...comets, ...asteroids].map(([id, name, designation, url, story]) => {
    const { start, minutes, rows } = TRACKS[id];
    const step = minutes * 60000;
    const end = start + step * (rows.length - 1);
    const year = new Date((start + end) / 2).getUTCFullYear();
    return { id, name, designation, url, story, comet: comets.some(([key]) => key === id), year, start, end, step, rows };
});

/** Cubic Hermite interpolation of the JPL vectors. The stored velocities are in 10⁻¹⁰ AU/day. */
export function stateAt(event, ms) {
    const { start, end, step, rows } = event;
    if (!Number.isFinite(ms) || ms < start || ms > end) return null;
    const index = Math.min(rows.length - 2, Math.floor((ms - start) / step));
    const t = (ms - start) / step - index;
    const days = step / DAY;
    const a = rows[index], b = rows[index + 1];
    const position = [], velocity = [];
    for (let i = 0; i < 3; i++) {
        const delta = b[i] - a[i];
        const u = a[i + 3] * days, v = b[i + 3] * days;
        const q = 3 * delta - 2 * u - v, r = u + v - 2 * delta;
        position.push((a[i] + t * (u + t * (q + t * r))) * 1e-10);
        velocity.push((u + t * (2 * q + 3 * r * t)) * 1e-10 / days);
    }
    return { position, velocity };
}

export const earthAt = ms => solar.getEarth(TimeUtils.getDaysSinceJ2000(new Date(ms)));

/** Earth-centered for the close asteroid passes, Sun-centered for the comet arcs. */
export function pointAt(event, ms) {
    const state = stateAt(event, ms);
    if (!state) return null;
    const { position, velocity } = state;
    const earth = event.comet ? earthAt(ms) : [0, 0, 0];
    return {
        earth, point: add(earth, position), geocentric: position, sky: toSky(position), distance: length(position),
        speed: length(velocity) / KM / 86400
    };
}

/** Minimize over the whole window first. Some comets have more than one local minimum. */
export function closest(event, toSun = false) {
    const distance = ms => {
        const { position } = stateAt(event, ms);
        return length(toSun ? add(earthAt(ms), position) : position);
    };
    let best = Infinity, when = event.start;
    for (let ms = event.start; ms <= event.end; ms += event.step) {
        const value = distance(ms);
        if (value < best) {
            best = value;
            when = ms;
        }
    }
    let a = Math.max(event.start, when - event.step), b = Math.min(event.end, when + event.step);
    while (b - a > 1000) {
        const third = (b - a) / 3;
        if (distance(a + third) < distance(b - third)) b -= third;
        else a += third;
    }
    return Math.round((a + b) / 2);
}

/** Schematic ion and dust tails. Radiation pushes dust out while it retains orbital motion. */
export function tailVectors(event, ms, point) {
    const gap = event.step / 2;
    const before = pointAt(event, Math.max(event.start, ms - gap)).point;
    const after = pointAt(event, Math.min(event.end, ms + gap)).point;
    const away = normalize(point);
    const extent = Math.min(0.65, 0.48 / length(point));
    return { ion: scale(away, extent), drift: scale(normalize(subtract(before, after)), extent * 0.32) };
}
