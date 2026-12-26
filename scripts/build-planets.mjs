// Regenerates src/data/EphemerisTerms.js: small corrections that take the planets and the Moon from simple
// orbits to within a few arcseconds of NASA JPL Horizons.
// Usage: node scripts/build-planets.mjs [folder that keeps the downloads]
//
// The planets pull on each other, and the Sun pulls on the Moon. The result is a sum of waves whose angles are whole
// multiples of the angles in src/utils/Orbits.js. This fits the size of each wave and drops the ones that do not matter.
// The report gives errors in arcseconds on dates that were not used for the fit.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ORBITS, meanAnomaly, meanLongitude, moonAngles, moonLongitude, onEllipse } from '../src/utils/Orbits.js';

const J2000 = 2451545;
const SECOND = Math.PI / 180 / 3600; // an arcsecond in radians
const AU = 149597870.7;
const [, , keep] = process.argv;
if (keep) await mkdir(keep, { recursive: true });

// name: [Horizons id, planets that pull on it, smallest wave to keep (arcseconds)]
const PLANETS = {
    Mercury: [199, ['Venus', 'Earth', 'Jupiter'], 1], Venus: [299, ['Earth', 'Jupiter', 'Mercury', 'Mars'], 0.6],
    Earth: [3, ['Venus', 'Jupiter', 'Mars', 'Saturn'], 0.15], Mars: [4, ['Jupiter', 'Earth', 'Venus', 'Saturn'], 1],
    Jupiter: [5, ['Saturn', 'Uranus'], 2], Saturn: [6, ['Jupiter', 'Uranus', 'Neptune'], 3],
    Uranus: [7, ['Saturn', 'Neptune', 'Jupiter'], 3], Neptune: [8, ['Uranus', 'Saturn', 'Jupiter'], 2]
};

/** Positions between 1800 and 2100: [[centuries, [x, y, z] in AU along the J2000 ecliptic], ...] */
async function positions(id, center, minutes) {
    const file = keep && path.join(keep, `${id}-${minutes}.json`);
    const saved = file && await readFile(file, 'utf8').catch(() => null);
    if (saved) return JSON.parse(saved);
    const query = new URLSearchParams({
        format: 'json', COMMAND: `'${id}'`, CENTER: `'500@${center}'`, MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
        START_TIME: "'1800-Jan-02'", STOP_TIME: "'2100-Jan-01'", STEP_SIZE: `'${minutes} m'`,
        REF_PLANE: 'ECLIPTIC', OUT_UNITS: 'AU-D', VEC_TABLE: '1', CSV_FORMAT: 'YES', OBJ_DATA: 'NO'
    });
    const response = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${query}`);
    const text = (await response.json()).result ?? '';
    if (!text.includes('$$SOE')) throw new Error(`Horizons ${id}: ${text.slice(0, 400)}`);
    const rows = text.split('$$SOE')[1].split('$$EOE')[0].trim().split('\n').map((line) => {
        const cells = line.split(',');
        return [(Number(cells[0]) - J2000) / 36525, cells.slice(2, 5).map(Number)];
    });
    if (file) await writeFile(file, JSON.stringify(rows));
    return rows;
}

const wrap = angle => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
const polar = ([x, y, z]) => [Math.atan2(y, x), Math.atan2(z, Math.hypot(x, y)), Math.hypot(x, y, z)];

/**
 * Least squares: find the size of each wave. Waves too small to matter are dropped and the rest fitted again.
 * waves: functions of a row; values: what they should add up to; limit: smallest size that stays
 */
function fit(waves, rows, values, limit, always) {
    let kept = waves;
    for (;;) {
        const n = kept.length;
        const m = Array.from({ length: n }, () => new Float64Array(n + 1));
        const line = new Float64Array(n);
        rows.forEach((row, k) => {
            for (let i = 0; i < n; i++) line[i] = kept[i].at(row);
            for (let i = 0; i < n; i++) {
                const f = line[i];
                const to = m[i];
                for (let j = i; j < n; j++) to[j] += f * line[j];
                to[n] += f * values[k];
            }
        });
        for (let i = 0; i < n; i++) {
            m[i][i] *= 1 + 1e-9; // keeps waves that look alike from growing against each other
            for (let j = 0; j < i; j++) m[i][j] = m[j][i];
        }
        for (let i = 0; i < n; i++) {
            for (let k = i + 1; k < n; k++) {
                const f = m[k][i] / m[i][i];
                if (f) for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j];
            }
        }
        const sizes = new Float64Array(n);
        for (let i = n - 1; i >= 0; i--) {
            let sum = m[i][n];
            for (let j = i + 1; j < n; j++) sum -= m[i][j] * sizes[j];
            sizes[i] = sum / m[i][i];
        }
        // A sine and a cosine of the same angle count together
        const total = new Map();
        kept.forEach((wave, i) => total.set(wave.key, Math.hypot(total.get(wave.key) ?? 0, sizes[i])));
        const next = kept.filter(wave => always(wave) || total.get(wave.key) >= limit);
        if (next.length === n) return kept.map((wave, i) => ({ ...wave, size: sizes[i] }));
        kept = next;
    }
}
const sum = (waves, row) => waves.reduce((total, wave) => total + wave.size * wave.at(row), 0);

/** A sine and a cosine wave, whose size may grow with time */
const pair = (key, angle, power = 0) => [Math.sin, Math.cos].map(wave => ({
    key, wave: wave === Math.sin ? 0 : 1, at: row => wave(angle(row)) * row.T ** power
}));
const powers = count => Array.from({ length: count }, (_, power) => ({ key: `T${power}`, power, at: row => row.T ** power }));
const typical = list => Math.sqrt(list.reduce((total, value) => total + value * value, 0) / list.length);

/** Collect the sine and cosine of each angle: [...key, sine, cosine] in millionths */
function pack(waves) {
    const lines = new Map();
    for (const { key, wave, size } of waves) {
        if (wave === undefined) continue;
        if (!lines.has(key)) lines.set(key, [...key.split(',').map(Number), 0, 0]);
        const line = lines.get(key);
        line[line.length - 2 + wave] = Number((size * 1e6).toFixed(2));
    }
    return {
        powers: waves.filter(wave => wave.power !== undefined && wave.wave === undefined).map(({ size }) => Number((size * 1e6).toFixed(3))),
        waves: [...lines.values()].sort((a, b) => Math.hypot(...b.slice(-2)) - Math.hypot(...a.slice(-2)))
    };
}

const result = {};
const names = Object.keys(PLANETS);
for (const [name, [id, others, limit]] of Object.entries(PLANETS)) {
    const describe = ([T, at]) => {
        const { x, y, z } = onEllipse(ORBITS[name], T);
        const [lon, lat, r] = polar([x, y, z]);
        const [trueLon, trueLat, trueR] = polar(at);
        const row = { T, off: [wrap(trueLon - lon), trueLat - lat, trueR / r - 1], M: meanAnomaly(name, T), L: meanLongitude(name, T) };
        for (const other of others) row[other] = meanLongitude(other, T);
        return row;
    };
    const rows = (await positions(id, 10, 17351)).map(describe);
    const checks = (await positions(id, 10, 100003)).map(describe);
    const waves = [...powers(4)];
    for (let k = 1; k <= 3; k++) for (const power of [0, 1]) waves.push(...pair(`-1,${k},0,${power}`, row => k * row.M, power));
    for (const other of others) {
        for (let i = 1; i <= 9; i++) for (let j = -11; j <= 1; j++) {
            if (Math.abs(i + j) <= 4) waves.push(...pair(`${names.indexOf(other)},${i},${j},0`, row => i * row[other] + j * row.L));
        }
    }
    const fits = [0, 1, 2].map(axis => fit(waves, rows, rows.map(row => row.off[axis]), limit * SECOND, wave => wave.power !== undefined && wave.wave === undefined));
    result[name] = fits.map(pack);
    const errors = fits.map((waves_, axis) => checks.map(row => (row.off[axis] - sum(waves_, row)) / SECOND));
    console.log(name.padEnd(8), 'before', typical(checks.map(row => row.off[0] / SECOND)).toFixed(1), 'after', errors.map(list => typical(list).toFixed(2)).join(' '),
        'worst', errors.map(list => Math.max(...list.map(Math.abs)).toFixed(1)).join(' '), 'waves', result[name].map(part => part.waves.length).join(' '));
}

// The Moon
{
    const describe = ([T, at]) => {
        const [lon, lat, r] = polar(at);
        return { T, angles: moonAngles(T), off: [wrap(lon - moonLongitude(T)), lat, r * AU / 385000.56 - 1] };
    };
    const rows = (await positions(301, 399, 11543)).map(describe);
    const checks = (await positions(301, 399, 70001)).map(describe);
    const parts = [0, 1, 2].map((axis) => {
        const waves = [...powers(4)];
        const include = (counts, power = 0, only = null) => waves.push(...pair([...counts, power].join(','),
            ({ angles }) => counts.reduce((total, count, i) => total + count * angles[i], 0), power).filter(({ wave }) => only === null || wave === only));
        const main = [];
        for (let d = 0; d <= 6; d++) for (let m = -2; m <= 2; m++) for (let n = -4; n <= 4; n++) for (let f = -3; f <= 3; f++) {
            const first = [d, m, n, f].find(value => value);
            if (!first || first < 0 || Math.abs(f) % 2 !== (axis === 1 ? 1 : 0)) continue;
            if (Math.abs(d) + Math.abs(m) + Math.abs(n) + Math.abs(f) <= 7) main.push([d, m, n, f, 0, 0, 0, 0]);
        }
        for (const counts of main) include(counts, 0, axis === 2 ? 1 : 0);
        // The slow wave from Venus, the flattened Earth, the turning ecliptic, and the shrinking eccentricity of Earth's orbit
        include([0, 0, 0, 0, 1, 0, 0, 0]);
        for (const d of [0, 2, -2]) for (const n of [0, 1, -1]) for (const f of axis === 1 ? [0, -2, 2] : [-1, 1, -3]) {
            for (const power of [0, 1]) include([d, 0, n, f, 0, 0, 0, 1], power);
        }
        for (const counts of [[0, 1, 0, 0], [2, -1, -1, 0], [2, -1, 0, 0], [0, 1, -1, 0], [0, 1, 1, 0]]) include([...counts, 0, 0, 0, 0], 1);
        // Venus and Jupiter pull on the Moon too
        const node = axis === 1 ? [[0, 0, 0, 1], [0, 0, 0, -1]] : [[0, 0, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [2, 0, -1, 0], [-2, 0, 1, 0], [2, 0, 0, 0], [-2, 0, 0, 0]];
        for (const counts of node) {
            for (let k = 1; k <= 5; k++) include([...counts, 0, k, 0, 0]);
            for (let k = 1; k <= 3; k++) include([...counts, 0, 0, k, 0]);
        }
        return fit(waves, rows, rows.map(row => row.off[axis]), 0.3 * SECOND, wave => wave.power !== undefined && wave.wave === undefined);
    });
    result.Moon = parts.map(pack);
    const errors = parts.map((waves, axis) => checks.map(row => (row.off[axis] - sum(waves, row)) / SECOND));
    console.log('Moon', 'after', errors.map(list => typical(list).toFixed(2)).join(' '), 'worst', errors.map(list => Math.max(...list.map(Math.abs)).toFixed(1)).join(' '),
        'waves', result.Moon.map(part => part.waves.length).join(' '));
}

const text = Object.entries(result).map(([name, parts]) =>
    `    ${name}: [\n${parts.map(part => `        { powers: ${JSON.stringify(part.powers)}, waves: ${JSON.stringify(part.waves)} }`).join(',\n')}\n    ]`).join(',\n');
await writeFile(new URL('../src/data/EphemerisTerms.js', import.meta.url), `// GENERATED by scripts/build-planets.mjs from NASA JPL Horizons. Do not edit by hand.
//
// Corrections to the simple orbits, for longitude, latitude and distance, in millionths of a radian or of the distance.
// powers: sizes of 1, T, T^2, ... with T in centuries from J2000.
// waves of planets: [other planet or -1, multiple of its longitude (or of the own anomaly), multiple of the own longitude, power of T, sine, cosine]
// waves of the Moon: [multiples of the eight angles in moonAngles, power of T, sine, cosine]
// Fitted to 1800-2100.
export const TERMS = {
${text}
};
`);
