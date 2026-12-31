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

/** Start with circular orbits at illustrative phases. Keep the same initial
 * conditions across experiments, except for the explicitly altered body. */
export function newSystem(mode = 'builder', baseline = false) {
    const moons = mode === 'moons';
    const hole = mode === 'hole' && !baseline;
    const host = moons ? body('Earth', 1, 6378, '#55afff') : body(hole ? 'Black hole' : 'Sun', SUN, 695700, '#ffcc68');
    const system = {
        mode, bodies: [host], extent: moons ? 485000 * KM : mode === 'builder' ? 2.7 : mode === 'jupiter' ? 6.2 : 1.95,
        day: 0, count: 0, lastTrail: -Infinity, event: '', held: 0
    };
    if (moons) {
        orbit(system, 'Moon', MOON, 1737, '#ede5cf', 384400 * KM, 2.5);
        if (!baseline) orbit(system, 'Second moon', MOON, 1737, '#e3a5ff', 215000 * KM, -0.9);
    } else {
        orbit(system, 'Earth', 1, 6378, '#6ec8ff', 1, 0.4);
        if (mode === 'jupiter') {
            orbit(system, 'Jupiter', 126712764 / EARTH, 71492, '#fac890', ORBITS.Jupiter.a[0], -0.4);
            if (!baseline) system.bodies.at(-1).mass *= 10;
        } else if (mode !== 'builder') {
            orbit(system, 'Venus', 324859 / EARTH, 6052, '#ffdd9d', ORBITS.Venus.a[0], -2.4);
            orbit(system, 'Mars', 42828 / EARTH, 3396, '#ff9468', ORBITS.Mars.a[0], 2.25);
            if (mode === 'saturn' && !baseline) orbit(system, 'Saturn', 37940585 / EARTH, 60268, '#fce3b1', 1, 0.17);
        }
    }
    system.guides = system.bodies.slice(1).map(p => Math.hypot(p.x, p.y));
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

function merge(system, i, j) {
    const { bodies } = system;
    if (bodies[j].mass > bodies[i].mass) [i, j] = [j, i];
    const a = bodies[i], b = bodies[j];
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
    let step = system.mode === 'moons' ? 0.06 : 1;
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
    const host = bodies[0];
    const sample = day - system.lastTrail >= (system.mode === 'moons' ? 0.075 : extent * 0.45);
    for (let i = bodies.length - 1; i > 0; i--) {
        const p = bodies[i], x = p.x - host.x, y = p.y - host.y;
        if (x * x + y * y > extent ** 2) {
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
        if (bodies.length !== count) limit = forces(system);
    }
    return requested - days;
}
