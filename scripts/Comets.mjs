// Regenerate the encounter windows with node scripts/Comets.mjs [cache-folder].
// https://ssd-api.jpl.nasa.gov/doc/horizons.html
// Use numbered solutions for Halley because the comet has a separate orbit per return.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const encounters = [
    // Key, Horizons target, identity check, approximate middle (UT), minutes per sample.
    ['halley1910', '90000029;', 'Halley', '1910-05-01T00:00', 4320],
    ['halley1986', '90000030;', 'Halley', '1986-03-01T00:00', 4320],
    ['halley2061', '90000030;', 'Halley', '2061-07-28T00:00', 4320],
    ['hale', 'DES=1995 O1;', 'Hale-Bopp', '1997-04-01T00:00', 4320],
    ['neowise', 'DES=2020 F3;', 'NEOWISE', '2020-07-12T00:00', 2880],
    ['tsuchinshan', 'DES=2023 A3;', 'Tsuchinshan', '2024-10-04T00:00', 2880],
    ['atlas', 'DES=3I;', 'ATLAS', '2025-11-18T00:00', 4320],
    ['duende', '367943;', 'Duende', '2013-02-15T19:25', 12],
    ['qg', 'DES=2020 QG;', '2020 QG', '2020-08-16T04:08', 2],
    ['mk', 'DES=2024 MK;', '2024 MK', '2024-06-29T13:49', 30],
    ['apophis', '99942;', 'Apophis', '2029-04-13T21:46', 12]
];

const stamp = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const cache = process.argv[2];
if (cache) await mkdir(cache, { recursive: true });

async function sample([key, id, name, date, minutes]) {
    const center = Date.parse(date + 'Z');
    const start = center - 40 * minutes * 60000;
    const end = center + 40 * minutes * 60000;
    const query = new URLSearchParams({
        format: 'text', COMMAND: `'${id}'`, CENTER: "'500@399'", OBJ_DATA: 'NO', EPHEM_TYPE: 'VECTORS',
        START_TIME: `'${stamp(start)}'`, STOP_TIME: `'${stamp(end)}'`, STEP_SIZE: `'${minutes} m'`,
        TIME_TYPE: 'UT', VEC_TABLE: '2', REF_PLANE: 'FRAME', OUT_UNITS: 'AU-D', CSV_FORMAT: 'YES'
    });
    const file = cache && path.join(cache, key + '.txt');
    let text = file && await readFile(file, 'utf8').catch(() => null);
    if (!text) {
        const response = await fetch('https://ssd.jpl.nasa.gov/api/horizons.api?' + query);
        if (!response.ok) throw new Error(key + ' ' + response.status);
        text = await response.text();
    }
    const target = /^Target body name: (.+)$/m.exec(text)?.[1];
    if (!target?.includes(name) || !text.includes('$$SOE') || !text.includes('Center body name: Earth (399)')) {
        throw new Error(key + ' ' + (target ?? text.slice(0, 850)));
    }
    const rows = text.split('$$SOE')[1].split('$$EOE')[0].trim().split('\n').map((row, i) => {
        const cells = row.split(',');
        const received = (Number(cells[0]) - 2440587.5) * 86400000;
        const values = cells.slice(2, 8).map(Number);
        if (Math.abs(received - start - i * minutes * 60000) > 100 || values.length !== 6 || !values.every(Number.isFinite)) {
            throw new Error('Unexpected sample ' + row);
        }
        return values.map(v => Math.round(v * 1e10));
    });
    if (rows.length !== 81) throw new Error(key + ' incomplete encounter');
    if (file) await writeFile(file, text);
    console.log(key, target, Math.round(Math.min(...rows.map(v => Math.hypot(...v.slice(0, 3)))) * 0.01495978707), 'km');
    return `    ${key}: { start: ${start}, minutes: ${minutes}, rows: [\n${rows.map(row => '        [' + row + ']').join(',\n')}\n    ] }`;
}

// JPL requests sequential access. Reject the entire refresh if any query fails.
const records = [];
for (const encounter of encounters) {
    try {
        records.push(await sample(encounter));
    } catch (error) {
        console.error(String(error), error.cause ?? '');
        process.exitCode = 1;
    }
}
if (!process.exitCode) {
    const source = `// NASA JPL Horizons geometric vectors from Earth's center in the ICRF. See scripts/Comets.mjs.
// UT start in milliseconds since Unix epoch. [x,y,z,vx,vy,vz] in 10⁻¹⁰ AU and 10⁻¹⁰ AU/day.
export const TRACKS = {\n${records.join(',\n')}\n};\n`;
    await writeFile(new URL('../src/features/CometsData.js', import.meta.url), source);
}
