// Small-body encounters. The stored states are geometric, geocentric and equatorial.
// Do not extrapolate past either end. A close Earth flyby can change the orbit dramatically.
import { TRACKS } from './CometsData.js';
import { SolarSystem } from '../components/SolarSystem.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { add, length, normalize, scale, subtract, toSky } from '../utils/Vector.js';
import { KM } from '../utils/Units.js';

const solar = new SolarSystem();
const nasa = 'https://science.nasa.gov/';
const agency = 'https://www.nasa.gov/';
const apod = nasa + 'image-article/apod-';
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
    ['hyakutake', 'Hyakutake', 'C/1996 B2', apod + '1996-march-19-the-ion-tail-of-comet-hyakutake/',
        'Hyakutake passed within 16 million km of Earth in March. Jump ahead to May and watch the blue ion tail swing around as the solar wind pushes it away from the Sun.'],
    ['hale', 'Hale-Bopp', 'C/1995 O1', nasa + 'solar-system/comets/c-1995-o1-hale-bopp/',
        'Hale-Bopp was visible to the naked eye for about 18 months. Even at its closest, it was farther from us than the Sun.'],
    ['mcnaught', 'McNaught', 'C/2006 P1', apod + '2024-october-6-the-magnificent-tail-of-comet-mcnaught/',
        'The Great Comet of 2007 swept inside Mercury’s orbit. Look for the delicate bands in the photograph of its fan-shaped dust tail.'],
    ['lovejoy', 'Lovejoy', 'C/2014 Q2', agency + 'solar-system/researchers-catch-comet-lovejoy-giving-away-alcohol/',
        'Astronomers detected alcohol and a simple sugar in the gas streaming off Lovejoy. Its closest pass by Earth came more than three weeks before it rounded the Sun.'],
    ['wirtanen', 'Wirtanen', '46P', agency + 'solar-system/see-a-passing-comet-this-sunday/',
        'Wirtanen passed about 11.6 million km from Earth in December 2018. Compare its path with Hyakutake’s and see which came closer to the Sun.'],
    ['borisov', '2I/Borisov', 'C/2019 Q4', nasa + 'solar-system/comets/2i-borisov/',
        'Hubble caught this interstellar visitor on its way through our solar system. Even at its closest to the Sun, Borisov was twice as far from it as Earth is.'],
    ['neowise', 'NEOWISE', 'C/2020 F3', nasa + 'image-article/apod-2020-july-16-the-long-tails-of-comet-neowise/',
        'The blue ion tail and a much broader dust tail stood out in photographs in July 2020. Its encounter with Earth came after it rounded the Sun.'],
    ['rosetta', 'Churyumov-Gerasimenko', '67P', nasa + 'solar-system/comets/67p-churyumov-gerasimenko/',
        'In 2014 Rosetta began orbiting this comet and sent Philae down to its surface. This track follows the comet on its next trip around the Sun in 2021.'],
    ['leonard', 'Leonard', 'C/2021 A1', apod + '2021-december-25-the-tail-of-a-christmas-comet/',
        'Leonard passed Earth on December 12, then Venus six days later. Follow the track across New Year’s Day to see it round the Sun in January 2022.'],
    ['ztf', 'ZTF', 'C/2022 E3', apod + '2022-december-24-comet-2022-e3-ztf/',
        'A wide-field camera at the Zwicky Transient Facility discovered this comet. Look for a green coma, a broad dust tail and a thin ion tail in the photograph.'],
    ['nishimura', 'Nishimura', 'C/2023 P1', apod + '2023-september-9-comet-nishimura-grows/',
        'Just five days separated Nishimura’s closest approaches to Earth and the Sun in September 2023. The solar wind sculpted a rippling ion tail.'],
    ['ponsbrooks', 'Pons-Brooks', '12P', agency + 'blogs/watch-the-skies/2024/04/05/when-and-how-to-spot-the-devil-comet/',
        'An outburst gave this comet a pair of apparent horns, earning it the nickname “Devil Comet.” In 2024 it passed closest to Earth six weeks after rounding the Sun.'],
    ['tsuchinshan', 'Tsuchinshan-ATLAS', 'C/2023 A3', nasa + 'earth/earth-observatory/comet-tsuchinshan-atlas-arrives-from-afar-153444/',
        'Astronauts watched this comet from the International Space Station in 2024. It passed the Sun in September and approached Earth in October.'],
    ['atlas', '3I/ATLAS', 'C/2025 N1', nasa + 'solar-system/comets/3i-atlas/',
        'This interstellar comet arrived from beyond our solar system. Its hyperbolic path carries it past the Sun and out into interstellar space.']
];
const asteroids = [
    ['apophis', 'Apophis', '99942', nasa + 'solar-system/asteroids/apophis-facts/',
        'Forecast for April 2029. The orbit of this roughly 340 m asteroid takes it safely past Earth inside the distance of geostationary satellites.'],
    ['yu55', '2005 YU55', '308635', nasa + 'photojournal/asteroid-2005-yu55-approaches-close-earth-flyby/',
        'The Goldstone antenna in California used radar to image this asteroid as it approached Earth. In November 2011 it crossed inside the Moon’s average distance.'],
    ['duende', 'Duende', '367943 · 2012 DA14', 'https://cneos.jpl.nasa.gov/news/news177.html',
        'In 2013, Duende swept closer to Earth than geostationary satellites. Watch the track bend as Earth’s gravity deflects it.'],
    ['halloween', '2015 TB145', '2015 TB145', nasa + 'photojournal/first-radar-images-of-halloween-asteroid/',
        'Arecibo radar images revealed a shape that looked like a skull just in time for Halloween. This asteroid may be the remnant of an inactive comet.'],
    ['florence', 'Florence', '3122', 'https://cneos.jpl.nasa.gov/news/news199.html',
        'Florence was traveling with two tiny moons. Radar observations during this flyby revealed both companions around the roughly 4.5 km asteroid.'],
    ['tc4', '2012 TC4', '2012 TC4', agency + 'directorates/smd/this-is-a-test-asteroid-tracking-network-observes-oct-12-close-approach/',
        'Observatories around the world used this 2017 flyby to rehearse tracking an approaching asteroid. At its closest it was about 44,000 km above Earth.'],
    ['ok', '2019 OK', '2019 OK', nasa + 'solar-system/asteroids/2019-ok/',
        'This asteroid hurtled past Earth at over 24 km/s. Play the encounter and see how quickly it covers the last 100,000 km of its approach.'],
    ['qg', '2020 QG', '2020 QG', agency + 'solar-system/tiny-asteroid-buzzes-by-earth-the-closest-flyby-on-record/',
        'Just a few metres across, this asteroid skimmed past the southern Indian Ocean. Astronomers spotted it on its way out.'],
    ['vt4', '2020 VT4', '2020 VT4', nasa + 'wp-content/uploads/2023/04/11_PDCOUpdate_Johnson_PACNov2020_TAGGED.pdf#page=4',
        'Three months after 2020 QG, this tiny asteroid flew even closer. Zoom in at closest approach to see just how little space separated its path from Earth’s surface.'],
    ['bu', '2023 BU', '2023 BU', agency + 'solar-system/nasa-system-predicts-small-asteroid-to-pass-close-by-earth-this-week/',
        'This small visitor passed about 3,600 km above the southern tip of South America. Turn the view to see how sharply Earth’s gravity bent its path.'],
    ['mk', '2024 MK', '2024 MK', nasa + 'photojournal/detailed-planetary-radar-observations-of-asteroid-2024-mk/',
        'This 2024 encounter brought the asteroid inside the distance to the Moon. Radar revealed a jagged surface dotted with boulders.'],
    ['an10', '1999 AN10', '137108', 'https://echo.jpl.nasa.gov/asteroids/1999an10.2027.goldstone.planning.html',
        'Forecast for August 2027. This asteroid should pass at just over the Moon’s average distance from Earth, traveling at about 26 km/s relative to us.'],
    ['wn5', '2001 WN5', '153814', 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=153814',
        'Forecast for June 2028. This asteroid should pass inside the Moon’s orbit. Compare its distance and speed with the much faster August 2027 flyby of 1999 AN10.'],
    ['xf11', '1997 XF11', '35396', apod + '1998-march-13-asteroids/',
        'Forecast for October 2028. Astronomers found this asteroid in images taken seven years before its discovery. Those earlier sightings helped confirm it would pass well beyond the Moon.']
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
