// Geometric coordinates are in AU along the J2000 ecliptic, as in scripts/Missions.py.
// Rover tracks use surveyed metres on Mars. Apollo uses an illustrative lunar transfer diagram.
import { lookRotation, mix, scale } from '../utils/Vector.js';

export const DAY = 86400000;
const day = iso => Date.parse(iso) / DAY;
const nasa = 'https://science.nasa.gov/mission/';

function spacecraft(id, name, link, story, milestones) {
    return {
        id, name, story, kind: 'probe', source: nasa + link + '/', origin: id === -170 ? 'Earth' : 'Sun',
        events: milestones.map(([label, date]) => [label, day(date)])
    };
}

function rover(id, name, place, landing, link, story) {
    return { id, name, place, story, landing: day(landing), kind: 'rover', source: nasa + link + '/location-map/' };
}

// Earth and Moon stay fixed in the diagram. Landing missions trace the path of
// the landing crew, with one stop on the surface. Orbits and scale are omitted.
function apollo(number, story, times) {
    const [launch, arrival, departure, recovery] = times.map(day);
    const flyby = number === 13;
    const path = [];
    const leg = (start, stop, from, to, height) => {
        for (let i = 0; i < 80; i++) {
            const t = i / 80;
            path.push([start + (stop - start) * t, from + (to - from) * t, height * 4 * t * (1 - t), 0]);
        }
    };
    const events = [['Launch', launch]];
    if (flyby) {
        events.push(['Oxygen tank failure', arrival], ['Far side flyby', departure]);
        const turn = 0.12;
        leg(launch, departure - turn, 0, 1, 0.16);
        for (let i = 0; i < 41; i++) {
            const phase = i / 40;
            path.push([departure + turn * (2 * phase - 1), 1 + 0.09 * Math.sin(phase * Math.PI), 0.09 * Math.cos(phase * Math.PI), 0]);
        }
        leg(departure + turn + 0.01, recovery, 1, 0, -0.16);
        // Join each half of the transfer to its tangent on the far-side arc.
        for (const row of path) {
            if (row[0] < departure - turn) row[2] += row[1] * 0.09;
            if (row[0] > departure + turn) row[2] -= row[1] * 0.09;
        }
    } else {
        events.push(['Lunar landing', arrival], ['Lunar liftoff', departure]);
        leg(launch, arrival, 0, 1, 0.20);
        path.push([arrival, 1, 0, 0]);
        leg(departure, recovery, 1, 0, -0.20);
    }
    path.push([recovery, 0, 0, 0]);
    events.push(['Splashdown', recovery]);
    return { name: 'Apollo ' + number, story, kind: 'apollo', path, events,
        source: 'https://www.nasa.gov/mission/apollo-' + number + '/',
        data: 'https://nssdc.gsfc.nasa.gov/planetary/lunar/apollo' + number + 'info.html' };
}

export const MISSIONS = [
    spacecraft(-31, 'Voyager 1', 'voyager/voyager-1',
        'The Saturn encounter bent Voyager 1 north out of the plane of the planets. Switch to the side view to see the turn.',
        [['Jupiter', '1979-03-05'], ['Saturn', '1980-11-12'], ['Interstellar space', '2012-08-25']]),
    spacecraft(-32, 'Voyager 2', 'voyager/voyager-2',
        'Follow the only spacecraft to fly by all four giant planets. Neptune turned the probe south of the planetary plane.',
        [['Jupiter', '1979-07-09'], ['Saturn', '1981-08-25'], ['Uranus', '1986-01-24'], ['Neptune', '1989-08-25'],
            ['Interstellar space', '2018-11-25']]),
    spacecraft(-98, 'New Horizons', 'new-horizons',
        'A gravity assist at Jupiter sped the probe toward Pluto. Beyond Pluto it visited the two joined lobes of Arrokoth.',
        [['Jupiter', '2007-02-28'], ['Pluto', '2015-07-14'], ['Arrokoth', '2019-01-01']]),
    spacecraft(-170, 'James Webb Space Telescope', 'webb',
        'Webb loops around the Sun–Earth L2 point. From Earth, the telescope sweeps around the sky as Earth orbits the Sun.',
        [['Mirror unfolded', '2022-01-08'], ['L2 arrival', '2022-01-24'], ['First images released', '2022-07-12']]),
    spacecraft(-96, 'Parker Solar Probe', 'parker-solar-probe',
        'Each encounter with Venus helped Parker dive closer to the Sun. Follow its last Venus pass into the tight inner orbit.',
        [['Last Venus assist', '2024-11-06'], ['Record solar pass', '2024-12-24T12:00Z']]),
    rover('M20', 'Perseverance', 'Jezero crater', '2021-02-18', 'mars-2020-perseverance',
        'From a former lake bed, Perseverance explored an ancient river delta and climbed toward the crater rim.'),
    rover('MSL', 'Curiosity', 'Gale crater', '2012-08-06', 'msl-curiosity',
        'Watch the elevation change as Curiosity heads toward the layered rocks of Mount Sharp.'),
    apollo(11, 'Neil Armstrong and Buzz Aldrin landed Eagle in the Sea of Tranquility. Michael Collins stayed in lunar orbit.',
        ['1969-07-16T13:32Z', '1969-07-20T20:17Z', '1969-07-21T17:54Z', '1969-07-24T16:50Z']),
    apollo(13, 'After an oxygen tank failed, the crew used the lunar module as a lifeboat and swung around the Moon to return home.',
        ['1970-04-11T19:13Z', '1970-04-14T03:08Z', '1970-04-15T00:21Z', '1970-04-17T18:07Z']),
    apollo(17, 'Gene Cernan and Harrison Schmitt explored the Taurus–Littrow valley for three days, using a rover to reach distant rocks.',
        ['1972-12-07T05:33Z', '1972-12-11T19:55Z', '1972-12-14T22:55Z', '1972-12-19T19:25Z'])
];

export const clampTime = (path, time) => Math.min(path.at(-1)[0], Math.max(path[0][0], time));

// Never project a track beyond the downloaded interval. For Mars show the last
// surveyed stop rather than inventing mileage between two Martian days.
export function sample(path, time, discrete = false) {
    if (time < path[0][0] || time > path.at(-1)[0] || !Number.isFinite(time)) return null;
    let low = 0, high = path.length;
    while (high - low > 1) {
        const mid = (high + low) >> 1;
        if (path[mid][0] <= time) low = mid;
        else high = mid;
    }
    const a = path[low], b = path[high];
    return discrete || !b ? a : mix(a, b, (time - a[0]) / (b[0] - a[0]));
}

/** A snapshot at the spacecraft, looking back toward the origin. */
export function probeView([, x, y, z], origin) {
    const tilt = 23.43928 * Math.PI / 180;
    const position = [x, y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt)];
    return { position, rotation: lookRotation(scale(position, -1), [0, 0, 1]), anchor: origin === 'Earth' ? 'Earth' : null };
}
