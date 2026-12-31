// A planar Newtonian sandbox. Distances in AU, times in days, masses in Earths.
// GM values in km³/s² from JPL DE440, https://ssd.jpl.nasa.gov/astro_par.html
import { KM } from '../utils/Units.js';
import { ORBITS } from '../utils/Orbits.js';

const EARTH = 398600.435507;
const G = EARTH * KM ** 3 * 86400 ** 2;
const SUN = 132712440041 / EARTH;
const MOON = 4902.8 / EARTH;
const colors = ['#85ecd8', '#ff9583', '#d9aeff', '#ffcd7c', '#88c2ff'];
export const CAPACITY = 12;
export const DURATION = 365.25 * 5;

function body(name, mass, radius, color, x = 0, y = 0, vx = 0, vy = 0) {
    return { name, mass, radius: radius * KM, color, x, y, vx, vy, trail: [] };
}

function orbit(system, name, mass, size, color, distance, angle, speed = 1) {
    const host = system.bodies[0];
    const v = speed * Math.sqrt(G * (host.mass + mass) / distance);
    const c = Math.cos(angle), s = Math.sin(angle);
    system.bodies.push(body(name, mass, size, color, host.x + distance * c, host.y + distance * s, host.vx - v * s, host.vy + v * c));
}

// Most views follow the primary. In a double star or a double planet view
// both bodies move around their shared center of mass.
export function centerOf({ bodies, pair }) {
    const [a, b] = bodies;
    if (!pair || !b) return a;
    const share = b.mass / (a.mass + b.mass);
    return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
}

function nearEarth(system, changed) {
    const { mode, bodies } = system;
    if (mode === 'deflect') {
        // A fictional close encounter. Convert km/s to AU/day.
        const unit = KM * 86400;
        bodies.push(body('Asteroid', 1e-12, 1, '#ffc694', -42000 * KM, 0, 6 * unit, changed ? 3 * unit : 0));
        Object.assign(system, { extent: 52000 * KM, rate: 15 / 1440, target: 'Asteroid' });
        return;
    }
    const twin = changed && mode === 'twins';
    const distance = changed && mode === 'close' ? 192200 : 384400;
    orbit(system, twin ? 'Twin' : 'Moon', twin ? 1 : MOON, twin ? 6378 : 1737,
        twin ? '#83f5d4' : '#ede5cf', distance * KM, 2.5);
    if (changed && mode === 'moons') orbit(system, 'Second moon', MOON, 1737, '#e3a5ff', 215000 * KM, -0.9);
    Object.assign(system, { extent: 485000 * KM, rate: 3, pair: mode === 'twins', target: mode === 'twins' ? 'Earth' : 'Moon' });
}

function nearSun(system, changed) {
    const { mode, bodies } = system;
    const sun = bodies[0];
    if (mode === 'comet') {
        orbit(system, 'Comet', 1e-11, 10, '#81ffe6', 1.8, 3.45, changed ? 0.36 : 1);
        Object.assign(system, { target: 'Comet', extent: 2.1 });
        return;
    }
    const speed = changed ? ({ fall: 0, escape: 1.5, reverse: -1 }[mode] ?? 1) : 1;
    orbit(system, 'Earth', 1, 6378, '#6ec8ff', 1, 0.4, speed);
    switch (mode) {
        case 'builder': system.extent = 2.7; break;
        case 'fall': Object.assign(system, { extent: 1.32, rate: 10 }); break;
        case 'escape': Object.assign(system, { extent: 2.65, rate: 20 }); break;
        case 'binary': {
            if (changed) {
                // Keep Earth in its original state relative to the pair's midpoint.
                const r = 0.18, speed = Math.sqrt(G * SUN / (2 * r)) / 2;
                bodies.splice(0, 1, body('Sun A', SUN / 2, 450000, '#ffcb6a', -r, 0, 0, -speed),
                    body('Sun B', SUN / 2, 450000, '#ff9e6b', r, 0, 0, speed));
            }
            Object.assign(system, { pair: changed, extent: 1.35, rate: 20 });
            break;
        }
        case 'visitor':
            if (changed) bodies.push(body('Visitor', SUN * 0.15, 140000, '#ff906a', -2.6, 1.2, 0.036, 0));
            Object.assign(system, { extent: 3, rate: 15 });
            break;
        case 'resonance':
            orbit(system, 'Mars', 42828 / EARTH, 3396, '#ff9468', changed ? Math.cbrt(4) : ORBITS.Mars.a[0], 0.4);
            Object.assign(system, { target: 'Mars', rate: 90 });
            break;
        case 'jupiter':
            orbit(system, 'Jupiter', 126712764 / EARTH, 71492, '#fac890', ORBITS.Jupiter.a[0], -0.4);
            if (changed) bodies.at(-1).mass *= 10;
            Object.assign(system, { target: 'Jupiter', extent: 6.2, rate: 180 });
            break;
        default:
            orbit(system, 'Venus', 324859 / EARTH, 6052, '#ffdd9d', ORBITS.Venus.a[0], -2.4);
            orbit(system, 'Mars', 42828 / EARTH, 3396, '#ff9468', ORBITS.Mars.a[0], 2.25);
            if (changed && mode === 'saturn') orbit(system, 'Saturn', 37940585 / EARTH, 60268, '#fce3b1', 1, 0.17);
            if (changed && mode === 'dim') sun.mass /= 3;
            if (mode === 'dim') Object.assign(system, { extent: 2.65, rate: 25 });
            break;
    }
}

/** A matched control uses the same clock and view, with the proposed change omitted. */
export function newSystem(mode = 'builder', baseline = false) {
    const local = ['moons', 'twins', 'close', 'deflect'].includes(mode);
    const hole = mode === 'hole' && !baseline;
    const host = local ? body('Earth', 1, 6378, '#55afff') : body(hole ? 'Black hole' : 'Sun', SUN, 695700, '#ffcc68');
    const system = {
        mode, baseline, bodies: [host], extent: 1.95, rate: 45, target: 'Earth',
        day: 0, count: 0, lastTrail: -Infinity, event: '', held: 0, paths: []
    };
    if (local) nearEarth(system, !baseline);
    else nearSun(system, !baseline);
    const center = centerOf(system);
    system.guides = mode === 'deflect' ? [] : system.bodies.slice(1)
        .filter(p => p.name !== 'Visitor').map(p => Math.hypot(p.x - center.x, p.y - center.y));
    system.maxStep = mode === 'deflect' ? 1 / 1440 : local ? 0.06 : 1;
    system.sample = mode === 'deflect' ? 0.5 / 1440 : local ? 0.075 : system.extent * 0.45;
    return system;
}

/** Add a planet moving tangentially at a multiple of the circular speed. */
export function addPlanet(system, distance, angle, mass, speed) {
    const { bodies, count } = system;
    if (bodies.length >= CAPACITY || ![distance, angle, mass, speed].every(Number.isFinite)
        || distance < 0.25 || distance > 2.5 || mass <= 0 || mass > 3180 || Math.abs(speed) > 2) return false;
    const x = bodies[0].x + Math.cos(angle) * distance;
    const y = bodies[0].y + Math.sin(angle) * distance;
    if (bodies.some(p => Math.hypot(x - p.x, y - p.y) < 0.06)) return false;
    orbit(system, 'P' + (++system.count), mass, 6378 * Math.cbrt(mass), colors[count % colors.length], distance, angle, speed);
    system.event = '';
    system.held = 0;
    return true;
}

// Leave the last track on screen after an impact or escape.
function archive(system, p) {
    if (system.mode === 'builder') return;
    const origin = centerOf(system);
    p.trail.push([p.x - origin.x, p.y - origin.y]);
    system.paths.push({ trail: p.trail, color: p.color });
}

function merge(system, i, j) {
    const { bodies } = system;
    if (bodies[j].mass > bodies[i].mass) [i, j] = [j, i];
    const a = bodies[i], b = bodies[j];
    archive(system, b);
    for (const k of ['x', 'y', 'vx', 'vy']) a[k] += (b[k] - a[k]) * b.mass / (a.mass + b.mass);
    a.mass += b.mass;
    a.radius = Math.cbrt(a.radius ** 3 + b.radius ** 3);
    system.event = `${a.name} absorbed ${b.name}.`;
    system.held = 0;
    bodies.splice(j, 1);
}

// Find all pair accelerations together so forces cancel. Limit dt to a small
// fraction of the local free-fall and crossing times during close encounters.
function forces(system) {
    const { bodies } = system;
    let step = system.maxStep;
    for (const b of bodies) b.ax = b.ay = 0;
    for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j++) {
            const b = bodies[j], x = b.x - a.x, y = b.y - a.y;
            const d = Math.sqrt(x * x + y * y);
            if (d <= a.radius + b.radius) {
                merge(system, i, j);
                return forces(system);
            }
            const g = G / (d * d * d);
            a.ax += g * b.mass * x;
            a.ay += g * b.mass * y;
            b.ax -= g * a.mass * x;
            b.ay -= g * a.mass * y;
            const v2 = (a.vx - b.vx) ** 2 + (a.vy - b.vy) ** 2;
            step = Math.min(step, 0.04 / Math.sqrt(g * (a.mass + b.mass) + v2 / (d * d)));
        }
    }
    return step;
}

function record(system) {
    const { bodies, extent, day } = system;
    const host = centerOf(system);
    const sample = day - system.lastTrail >= system.sample;
    for (let i = bodies.length - 1; i >= (system.pair ? 0 : 1); i--) {
        const p = bodies[i], x = p.x - host.x, y = p.y - host.y;
        if (x * x + y * y > extent ** 2) {
            archive(system, p);
            system.event = `${p.name} left the simulation.`;
            system.held = 0;
            bodies.splice(i, 1);
        } else if (sample) {
            p.trail.push([x, y]);
            if (p.trail.length > 480) p.trail.shift();
        }
    }
    if (sample) system.lastTrail = day;
}

/** Velocity Verlet with a work cap. During a fast flyby the display can slow
 * down without skipping a collision or locking up the browser. */
export function advance(system, days) {
    const { bodies } = system;
    const requested = days;
    let limit = forces(system);
    for (let i = 0; i < 160 && days > 0; i++) {
        const dt = Math.min(days, limit);
        if (system.mode === 'giant' && !system.baseline) {
            const start = 695700 * KM;
            bodies[0].radius = start + (0.88 - start) * Math.min(1, (system.day + dt) / 365.25);
        }
        for (const p of bodies) {
            p.vx += p.ax * dt / 2;
            p.vy += p.ay * dt / 2;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
        }
        limit = forces(system);
        for (const p of bodies) {
            p.vx += p.ax * dt / 2;
            p.vy += p.ay * dt / 2;
        }
        system.day += dt;
        days -= dt;
        if (bodies.length >= 5) system.held += dt;
        const count = bodies.length;
        record(system);
        // Stop at the last impact or departure even if a fast frame has
        // time left. A comparison with no remaining planets still keeps time.
        if (!system.baseline && system.mode !== 'builder' && bodies.length === 1) break;
        if (bodies.length !== count) limit = forces(system);
    }
    return requested - days;
}
