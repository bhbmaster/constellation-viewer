// What the camera meets inside a galaxy: glowing nebulae, young star clusters and old globular clusters. They are made up,
// but they stand where such things are in real galaxies. Each part of a galaxy always holds the same ones.
// Lengths are in radii of the galaxy, in its own axes (see axesOf in DeepSkyRenderer).
import { smoothstep } from '../utils/Vector.js';

const CELL = 0.045; // the disk is divided into squares of this size, with one place in each
const HALO_CELL = 0.17; // and the space around it into cubes, for globular clusters
const REACH = 0.24; // how far away nebulae and young clusters show
const HALO_REACH = 0.40;
const HALO_END = 1.2; // no clusters farther out
const MOST = 7; // at the same time, because each cloud costs time to draw

const RED = [1.0, 0.16, 0.24];
const PINK = [1.0, 0.26, 0.42];
const VIOLET = [0.52, 0.28, 1.0];
const TEAL = [0.24, 0.66, 1.0];
const GOLD = [1.0, 0.62, 0.30];
const PALETTES = [ // of glowing gas, from the middle outward
    [[0.72, 0.42, 0.95], PINK, RED], [[1.0, 0.45, 0.55], PINK, RED], [[0.45, 0.62, 1.0], VIOLET, PINK], [GOLD, PINK, RED], [TEAL, [0.62, 0.30, 1.0], RED]
];

/** Numbers from 0 to 1 that belong to a cell */
function chancesOf(x, y, z) {
    let seed = (Math.imul(x + 512, 73856093) ^ Math.imul(y + 512, 19349663) ^ Math.imul(z + 512, 83492791)) >>> 0;
    return () => {
        seed = (seed + 0x6D2B79F5) >>> 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** How close to the middle of a spiral arm a place is, from 0 to 1. Follows waveAt in clusterShaders.js. */
export function armAt(x, y, { wind, turn }) {
    const wave = Math.atan2(y, x) * 2 - (wind * Math.log(Math.max(Math.hypot(x, y), 0.04)) - turn);
    return 0.5 + 0.5 * Math.cos(wave);
}

/** Look of a made-up nebula or cluster, in the form that lookOf returns */
function describe(kind, chance) {
    if (kind === 'globular') return { form: 'globular', stars: 2600, shine: 0.9 };
    if (kind === 'open') return { form: 'open', stars: 180, shine: 1.6 };
    if (kind === 'veiled') return { form: 'veiled', stars: 160 };
    const colors = PALETTES[Math.floor(chance() * PALETTES.length)];
    if (kind === 'shell') return { form: 'shell', stretch: [1, 0.8 + 0.4 * chance(), 1 + 0.5 * chance()] };
    if (kind === 'remnant') return { form: 'remnant', stretch: [1, 0.85 + 0.3 * chance(), 1] };
    const [a, b, c] = [0, 0, 0].map(() => 0.75 + 0.45 * chance());
    return { form: 'gas', colors, stretch: [a, b, c], core: 0.6 + 2.4 * chance(), hollow: chance() < 0.25 ? 0.35 : 0, dust: 1.5 + 2.5 * chance(), glow: 1.3, stars: 200 };
}

/**
 * Nebulae and clusters close to the camera, the nearest first
 * @param {Array} from - Camera, in radii of the galaxy and in its axes
 * @param {Object} galaxy - {wind, turn, arms: how clear the arms are, young: share of young stars, disk: whether it has a disk with gas}
 * @returns {Array} [{at, radius, seed, fade, look, distance}]
 */
export function thingsNear(from, galaxy) {
    const [x, y, z] = from;
    const found = [];
    const add = (at, radius, seed, reach, look, light = 1) => {
        const distance = Math.hypot(at[0] - x, at[1] - y, at[2] - z);
        if (distance < reach) found.push({ at, radius, seed, look, distance, share: distance / reach, fade: light * (1 - smoothstep(0.55 * reach, reach, distance)) });
    };
    if (Math.abs(z) < REACH) {
        const cells = Math.ceil(REACH / CELL);
        const [cx, cy] = [Math.floor(x / CELL), Math.floor(y / CELL)];
        for (let i = cx - cells; i <= cx + cells; i++) {
            for (let j = cy - cells; j <= cy + cells; j++) {
                const chance = chancesOf(i, j, 0);
                const at = [(i + chance()) * CELL, (j + chance()) * CELL, (chance() + chance() - 1) * 0.014];
                const reach = Math.hypot(at[0], at[1]);
                if (reach > 1.05 || reach < 0.06) continue;
                const arm = Math.pow(armAt(at[0], at[1], galaxy), 1.6) * galaxy.arms + 0.4 * (1 - galaxy.arms);
                if (chance() > (0.12 + 1.1 * arm) * (0.45 + 0.6 * galaxy.young) * (1 - smoothstep(0.75, 1.05, reach))) continue;
                const dice = chance();
                const kind = dice < 0.58 ? 'gas' : dice < 0.72 ? 'veiled' : dice < 0.90 ? 'open' : dice < 0.96 ? 'remnant' : 'shell';
                const radius = kind === 'shell' ? 0.0022 : (0.0045 + 0.0125 * Math.pow(chance(), 2.2)) * (kind === 'gas' ? 1 : 0.7);
                const seed = chance() * 50;
                add(at, radius, seed, REACH, describe(kind, chance));
            }
        }
    }
    const [hx, hy, hz] = from.map(value => Math.floor(value / HALO_CELL));
    const cells = Math.ceil(HALO_REACH / HALO_CELL);
    if (Math.hypot(x, y, z) < HALO_END + HALO_REACH) {
        for (let i = hx - cells; i <= hx + cells; i++) {
            for (let j = hy - cells; j <= hy + cells; j++) {
                for (let k = hz - cells; k <= hz + cells; k++) {
                    const chance = chancesOf(i, j, k + 300);
                    const at = [i, j, k].map(cell => (cell + chance()) * HALO_CELL);
                    const reach = Math.hypot(...at);
                    // Ever more of them toward the middle
                    if (reach > HALO_END || chance() > 0.75 * Math.exp(-reach * 2.2)) continue;
                    const seed = chance() * 50;
                    add(at, 0.0028 + 0.0030 * chance(), seed, HALO_REACH, describe('globular', chance), 1 - smoothstep(0.8 * HALO_END, HALO_END, reach));
                }
            }
        }
    }
    found.sort((a, b) => a.share - b.share);
    // The next one in line decides how soon the others fade, so that none of them pops up
    const limit = found[MOST]?.share ?? 9;
    return found.slice(0, MOST).map(thing => ({ ...thing, fade: thing.fade * (1 - smoothstep(0.75 * limit, limit, thing.share)) }))
        .sort((a, b) => a.distance - b.distance);
}
