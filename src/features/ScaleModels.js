// Distances are in km here. The sky map deliberately exaggerates angular size.
import { BLACK_HOLES } from '../data/ConstellationData.js';
import { KM, LIGHT_YEAR, PARSEC } from '../utils/Units.js';

export function measureBodies(system) {
    const catalog = system.filter(body => ['sun', 'planet', 'moon'].includes(body.type)).map(body => ({
        name: body.name, diameter: 2 * body.radius / KM, kind: body.type,
        texture: ['sun', 'planet'].includes(body.type) || body.name === 'Moon' ? body.name.toLowerCase() : null
    }));
    const solar = catalog.find(item => item.name === 'Sun').diameter;
    catalog.push(
        { name: 'Sirius A', diameter: 1.7144 * solar, kind: 'star' },
        { name: 'Betelgeuse', diameter: 764 * solar, kind: 'star' },
        // Twice the same Schwarzschild radius used in SpaceView.
        ...BLACK_HOLES.map(hole => ({ name: hole.name, diameter: 2 * 2.953 * hole.suns, kind: 'hole' }))
    );
    return catalog.sort((a, b) => a.diameter - b.diameter);
}

/** Place the facing edges a fixed distance apart as we zoom. Neither disc has a minimum size. */
export function sizeGeometry(a, b, width, height, zoom) {
    const gap = width * 0.075;
    const fit = Math.min((width * 0.88 - gap) / (a + b), height * 0.72 / Math.max(a, b));
    const pixels = fit * zoom;
    const initial = width / 2 + fit * (a - b) / 2;
    const room = Math.min(width / 2, width * 0.06 + pixels * Math.min(a, b) + gap / 2);
    const seam = Math.max(room, Math.min(width - room, initial));
    return { left: seam - (gap + pixels * a) / 2, right: seam + (gap + pixels * b) / 2, pixels };
}

export function randomStream(seed) {
    return () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

/** A restricted gravity experiment. Two softened cores attract each other and
 * massless test stars in two coplanar discs. G and the first core mass are 1.
 * Leapfrog with equal time steps makes the whole pass scrubbable and repeatable.
 * No gas, dark halos, dynamical friction or self-gravity among the stars. */
export function encounter(offset, speed, ratio, count = 1600) {
    const rand = randomStream(558);
    const xy = new Float64Array(4 + 2 * count);
    const velocity = new Float64Array(xy.length);
    const soft2 = 0.18 ** 2;
    const invCube = r2 => 1 / (r2 * Math.sqrt(r2));
    for (const core of [0, 2]) {
        const share = (core ? 1 : -ratio) / (1 + ratio);
        xy[core] = 4 * share;
        xy[core + 1] = offset * share;
        velocity[core] = -speed * share;
    }
    for (let i = 4; i < xy.length; i += 2) {
        const core = i % 4;
        const mass = core ? ratio : 1;
        const r = (0.06 + rand() ** 1.4) * Math.cbrt(mass);
        const angle = 6 * r + Math.PI * Math.floor(rand() * 2) + (rand() - 0.5) * (rand() < 0.7 ? 0.65 : 6);
        const spin = r * Math.sqrt(mass * invCube(r * r + soft2));
        xy[i] = xy[core] + r * Math.cos(angle);
        xy[i + 1] = xy[core + 1] + r * Math.sin(angle);
        velocity[i] = velocity[core] - spin * Math.sin(angle);
        velocity[i + 1] = spin * Math.cos(angle);
    }
    const frames = [];
    const dt = 0.012;
    for (let step = 0; step <= 600; step++) {
        if (step % 4 === 0) frames.push(new Float32Array(xy));
        if (step === 600) break;
        for (let i = 0; i < xy.length; i += 2) {
            const x = xy[0] - xy[i], y = xy[1] - xy[i + 1];
            const u = xy[2] - xy[i], v = xy[3] - xy[i + 1];
            const a = invCube(x * x + y * y + soft2);
            const b = ratio * invCube(u * u + v * v + soft2);
            const kick = step ? dt : dt / 2;
            velocity[i] += kick * (x * a + u * b);
            velocity[i + 1] += kick * (y * a + v * b);
        }
        for (let i = 0; i < xy.length; i++) xy[i] += dt * velocity[i];
    }
    return frames;
}

/** Illustrative rise and decay in magnitudes. The distance modulus is
 * physical for an unobscured source, the shape of the light curve is a toy model. */
export function supernovaLight(ly, peak, day) {
    const fade = day < 18 ? 8 * ((18 - day) / 18) ** 2 : 0.017 * (day - 18);
    const magnitude = peak + fade + 5 * Math.log10(ly * LIGHT_YEAR / PARSEC / 10);
    return { magnitude, moons: 10 ** ((-12.7 - magnitude) / 2.5) };
}
