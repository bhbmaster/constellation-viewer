// Travel uses AU for distances, seconds for Earth time and km/s for cruise speeds.
import { KM, LIGHT_YEAR, LIGHT_KM_S } from '../utils/Units.js';
import { add, length, lookRotation, normalize, scale, subtract } from '../utils/Vector.js';

export const C = LIGHT_KM_S;
const YEAR = 365.25 * 86400;

export const ENGINES = [
    ['Airliner', 0.25],
    ['Voyager 1', 17],
    ['1% light speed', C / 100],
    ['Light speed · 1 c', C],
    ['Warp · 1,000 c', 1000 * C],
    ['Custom warp', null]
];

export function velocity(engine, warp) {
    const selected = ENGINES[engine];
    if (!selected) return null;
    if (selected[1]) return selected[1];
    return warp >= 1e-6 && warp <= 1e12 && Number.isFinite(warp) ? C * warp : null;
}

export const digits = value => value.toLocaleString('en-US', { maximumSignificantDigits: 4 });

export function distance(au) {
    if (au < KM) return digits(1000 * au / KM) + ' m';
    if (au < 0.1) return digits(au / KM) + ' km';
    if (au < LIGHT_YEAR * 0.1) return digits(au) + ' AU';
    return digits(au / LIGHT_YEAR) + ' ly';
}

export function interval(seconds) {
    if (seconds === 0) return '0 s';
    if (seconds < 0.001) return '<1 ms';
    if (seconds < 1) return digits(seconds * 1000) + ' ms';
    if (seconds < 60) return digits(seconds) + ' s';
    if (seconds < 86400) {
        const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
        return parts.map(n => String(n).padStart(2, '0')).join(':');
    }
    if (seconds < YEAR) return digits(seconds / 86400) + ' days';
    if (seconds / YEAR >= 1e9) return digits(seconds / YEAR / 1e9) + ' billion yr';
    if (seconds / YEAR >= 1e6) return digits(seconds / YEAR / 1e6) + ' million yr';
    return digits(seconds / YEAR) + ' yr';
}

export function arrival(departure, seconds) {
    const end = new Date(departure.getTime() + seconds * 1000);
    if (Number.isNaN(end.getTime())) return 'In ' + interval(seconds);
    const date = end.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
    return seconds >= YEAR ? date : date + ' · ' + end.toISOString().slice(11, 19) + ' UTC';
}

// A route ends on the near side, with room to see the destination. Retain both
// offsets separately so an approach to a faraway pulsar keeps sub-km precision.
export function plan(space, source, target, speed) {
    if (!target || !Number.isFinite(speed) || speed <= 0) return null;
    const origin = source ? space.body(source) : space.camera;
    const goal = space.locate(target);
    if (!origin || !goal?.position || !(goal.radius > 0)) return null;
    const line = subtract(goal.position, origin.position);
    const startOffset = source ? scale(normalize(line), origin.radius * (source === 'Sun' ? 1.16 : 1.01)) : origin.rest;
    const forward = subtract(line, startOffset);
    const heading = normalize(forward);
    const clearance = target.name === 'Milky Way' ? 1000 * LIGHT_YEAR
        : goal.radius * (goal.look?.share ?? (target.type === 'blackhole' ? 24 : target.name === 'Saturn' ? 6 : 4.5));
    const total = length(forward) - clearance;
    if (!(total > 0) || !Number.isFinite(total)) return null;
    const endOffset = scale(heading, -clearance);
    return {
        origin: origin.position, startOffset, destination: goal.position, endOffset, heading,
        rotation: lookRotation(heading, [0, 0, 1]), target, total, speed, duration: total / (KM * speed)
    };
}

export function flyFraction(camera, route, fraction) {
    const { origin, startOffset, destination, endOffset, heading, rotation, total } = route;
    if (fraction < 0.5) camera.standAt(origin, add(startOffset, scale(heading, total * fraction)));
    else camera.standAt(destination, add(endOffset, scale(heading, -total * (1 - fraction))));
    camera.rotation = rotation;
}
