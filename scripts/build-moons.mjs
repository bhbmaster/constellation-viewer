// Regenerates src/data/MoonOrbits.js by fitting orbits to positions from NASA JPL Horizons.
// Usage: node scripts/build-moons.mjs
//
// Each orbit is an ellipse in a fixed plane. The angle along it grows steadily, plus the small
// periodic terms listed in the output. The last column of the report is the error on dates
// between 1950 and 2050 that were not used for the fit.
import { writeFile } from 'node:fs/promises';

const J2000 = 2451545;
const SPAN = 18250; // days on either side of J2000
const AU = 149597870.7;
// name: [Horizons id, id of the planet, planet, radius (km), approximate period (days)]
const MOONS = {
    Phobos: [401, 499, 'Mars', 11.1, 0.31891], Deimos: [402, 499, 'Mars', 6.2, 1.26244],
    Io: [501, 599, 'Jupiter', 1821.5, 1.769138], Europa: [502, 599, 'Jupiter', 1560.8, 3.551181],
    Ganymede: [503, 599, 'Jupiter', 2631.2, 7.154553], Callisto: [504, 599, 'Jupiter', 2410.3, 16.689017],
    Mimas: [601, 699, 'Saturn', 198.2, 0.942422], Enceladus: [602, 699, 'Saturn', 252.1, 1.370218],
    Tethys: [603, 699, 'Saturn', 531.1, 1.887802], Dione: [604, 699, 'Saturn', 561.4, 2.736915],
    Rhea: [605, 699, 'Saturn', 763.8, 4.518212], Titan: [606, 699, 'Saturn', 2574.7, 15.945421],
    Iapetus: [608, 699, 'Saturn', 734.5, 79.3215],
    Miranda: [705, 799, 'Uranus', 235.8, 1.413479], Ariel: [701, 799, 'Uranus', 578.9, 2.520379],
    Umbriel: [702, 799, 'Uranus', 584.7, 4.144177], Titania: [703, 799, 'Uranus', 788.4, 8.705872],
    Oberon: [704, 799, 'Uranus', 761.4, 13.463239],
    Triton: [801, 899, 'Neptune', 1352.6, 5.876854]
};

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function positions(id, center, days) {
    const out = [];
    for (let i = 0; i < days.length; i += 60) {
        const query = new URLSearchParams({
            format: 'json', COMMAND: `'${id}'`, CENTER: `'500@${center}'`, MAKE_EPHEM: 'YES', EPHEM_TYPE: 'VECTORS',
            TLIST: `'${days.slice(i, i + 60).map(d => (J2000 + d).toFixed(5)).join(' ')}'`,
            REF_PLANE: 'FRAME', OUT_UNITS: 'KM-D', VEC_TABLE: '1', CSV_FORMAT: 'YES', OBJ_DATA: 'NO'
        });
        let text = '';
        for (let attempt = 1; !text.includes('$$SOE'); attempt++) {
            if (attempt > 5) throw new Error(`Horizons ${id}: ${text.slice(0, 300)}`);
            if (attempt > 1) await wait(1500 * attempt);
            const response = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${query}`);
            text = response.ok ? (await response.json()).result ?? '' : `HTTP ${response.status}`;
        }
        for (const line of text.split('$$SOE')[1].split('$$EOE')[0].trim().split('\n')) {
            const cells = line.split(',');
            out.push([Number(cells[0]) - J2000, cells.slice(2, 5).map(Number)]);
        }
    }
    return out.sort((a, b) => a[0] - b[0]);
}

const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => v.map(x => x / Math.hypot(...v));

/** Least squares by solving the normal equations */
function solve(rows, values) {
    const n = rows[0].length;
    const m = Array.from({ length: n }, (_, i) => [
        ...Array.from({ length: n }, (__, j) => rows.reduce((s, r) => s + r[i] * r[j], 0)),
        rows.reduce((s, r, k) => s + r[i] * values[k], 0)
    ]);
    for (let i = 0; i < n; i++) {
        const pivot = m.slice(i).reduce((best, row, k) => (Math.abs(row[i]) > Math.abs(m[best][i]) ? k + i : best), i);
        [m[i], m[pivot]] = [m[pivot], m[i]];
        for (let k = 0; k < n; k++) {
            if (k === i) continue;
            const f = m[k][i] / m[i][i];
            for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j];
        }
    }
    return m.map((row, i) => row[n] / row[i]);
}

const orbits = {};
for (const [name, [id, center, planet, radius, period]] of Object.entries(MOONS)) {
    // Steps grow slowly away from J2000, so that whole turns can be counted without mistakes
    const days = [0];
    for (let d = period / 7; d < SPAN; d *= 1.32) days.push(d, -d);
    // An even spread of extra dates fixes the shape of the orbit
    for (let i = 0; i < 70; i++) days.push((((i * 0.61803399) % 1) * 2 - 1) * SPAN);
    const check = Array.from({ length: 40 }, (_, i) => (((i * 0.41421356 + 0.11) % 1) * 2 - 1) * SPAN);
    // Pairs a quarter turn apart give the direction of the orbit's pole
    const poleDays = Array.from({ length: 30 }, (_, i) => -SPAN + (2 * SPAN - period) * i / 29).flatMap(d => [d, d + period / 4]);

    const [data, checks, pairs] = [
        await positions(id, center, days), await positions(id, center, check), await positions(id, center, poleDays)
    ];
    let pole = [0, 0, 0];
    for (let i = 0; i + 1 < pairs.length; i += 2) {
        pole = pole.map((v, k) => v + unit(cross(pairs[i][1], pairs[i + 1][1]))[k]);
    }
    pole = unit(pole);
    const xAxis = unit(cross([0, 0, 1], pole)); // where the orbit crosses the equator going north
    const yAxis = cross(pole, xAxis);
    const angle = p => Math.atan2(dot(p, yAxis), dot(p, xAxis));

    // Mimas and Tethys pull each other back and forth over 70.6 years
    const LIBRATION = 2 * Math.PI / (70.56 * 365.25);
    const librates = name === 'Mimas' || name === 'Tethys';
    const basis = (t, n, drift) => [
        1, t, (t / SPAN) ** 2, Math.sin((n - drift) * t), Math.cos((n - drift) * t),
        ...(librates ? [Math.sin(LIBRATION * t), Math.cos(LIBRATION * t)] : [])
    ];
    const evaluate = (c, t, n, drift) => dot(c, basis(t, n, drift));

    // Count turns outward from J2000, improving the rate on the way
    const near = [...data].sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]));
    let n = 2 * Math.PI / period;
    const retro = 1; // the pole is chosen so that motion is always counterclockwise
    const known = [];
    let start = angle(near[0][1]);
    for (const [t, p] of near) {
        const guess = start + n * t * retro;
        const turns = Math.round((guess - angle(p)) / (2 * Math.PI));
        known.push([t, angle(p) + turns * 2 * Math.PI, Math.hypot(...p)]);
        if (known.length > 6) {
            [start, n] = solve(known.map(([k]) => [1, k]), known.map(k => k[1]));
        }
    }

    // The long axis of the ellipse turns slowly. Try rates and keep the best one.
    let best = null;
    for (let degreesPerYear = -10; degreesPerYear <= 380; degreesPerYear += 0.05) {
        const drift = degreesPerYear * Math.PI / 180 / 365.25;
        const rows = known.map(([t]) => basis(t, n, drift));
        const c = solve(rows, known.map(k => k[1]));
        const error = known.reduce((s, k, i) => s + (dot(c, rows[i]) - k[1]) ** 2, 0);
        if (!best || error < best.error) best = { error, c, drift };
    }
    const { c, drift } = best;
    // angle = L + 2e sin(M) with M = (n - drift) t + M0
    const e = Math.hypot(c[3], c[4]) / 2;
    const m0 = Math.atan2(c[4], c[3]);
    const a = known.reduce((s, k) => s + k[2], 0) / known.length / (1 + e * e / 2);

    const errors = checks.map(([t, p]) => {
        const theta = evaluate(c, t, n, drift);
        const r = a * (1 - e * Math.cos((n - drift) * t + m0));
        const q = xAxis.map((v, i) => r * (Math.cos(theta) * v + Math.sin(theta) * yAxis[i]));
        return Math.hypot(...q.map((v, i) => v - p[i])) / a * 180 / Math.PI;
    });
    const worst = Math.max(...errors);
    const typical = Math.sqrt(errors.reduce((s, v) => s + v * v, 0) / errors.length);
    console.log(name.padEnd(10), 'a', a.toFixed(0), 'e', e.toFixed(4), 'P', (2 * Math.PI / c[1]).toFixed(6), 'error', typical.toFixed(2), 'worst', worst.toFixed(2), 'degrees');

    const fixed = (v, digits) => Number(v.toPrecision(digits));
    const mod = v => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    orbits[name] = {
        parent: planet, radius: fixed(radius / AU, 6), a: fixed(a / AU, 8), e: fixed(e, 4),
        pole: pole.map(v => fixed(v, 7)), angle: [fixed(mod(c[0]), 8), fixed(c[1], 13), fixed(c[2] / SPAN ** 2, 5)],
        anomaly: [fixed(mod(m0), 6), fixed(n - drift, 12)],
        ...(librates ? { libration: [fixed(LIBRATION, 8), fixed(c[5], 5), fixed(c[6], 5)] } : {})
    };
}

const rows = Object.entries(orbits).map(([name, orbit]) => `    ${name}: ${JSON.stringify(orbit)}`).join(',\n');
await writeFile(new URL('../src/data/MoonOrbits.js', import.meta.url), `// GENERATED by scripts/build-moons.mjs from NASA JPL Horizons. Do not edit by hand.
//
// parent: planet; radius and a (half the long axis of the orbit) in AU; e: eccentricity;
// pole: direction of the orbit's north pole in J2000 equatorial axes;
// angle: [start, per day, per day squared] along the orbit from where it crosses the equator;
// anomaly: [start, per day] angle from the closest point; libration: [per day, sine, cosine].
// Angles are in radians and days count from J2000. Fitted to 1950-2050.
export const MOON_ORBITS = {
${rows}
};
`);
