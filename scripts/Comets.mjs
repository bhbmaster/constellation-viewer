// Regenerate the encounter windows with node scripts/Comets.mjs [cache-folder].
// https://ssd-api.jpl.nasa.gov/doc/horizons.html
// Use numbered solutions when a periodic comet has multiple records.
// Asteroid windows are centered near the encounter times in https://ssd-api.jpl.nasa.gov/doc/cad.html
// CAD lists TDB dates. The times below and the sampled vectors use UT.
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
    ['hyakutake', 'DES=1996 B2;', 'Hyakutake', '1996-04-12T00:00', 1440],
    ['mcnaught', 'DES=2006 P1;', 'McNaught', '2007-01-14T00:00', 1440],
    ['lovejoy', 'DES=2014 Q2;', 'Lovejoy', '2015-01-18T00:00', 2880],
    ['wirtanen', '90000548;', 'Wirtanen', '2018-12-14T00:00', 2880],
    ['borisov', 'DES=2I;', 'Borisov', '2019-12-17T00:00', 4320],
    ['rosetta', '90000703;', 'Churyumov-Gerasimenko', '2021-11-07T00:00', 2880],
    ['leonard', 'DES=2021 A1;', 'Leonard', '2021-12-23T00:00', 1440],
    ['ztf', 'DES=2022 E3;', 'ZTF', '2023-01-22T00:00', 2880],
    ['nishimura', 'DES=2023 P1;', 'Nishimura', '2023-09-15T00:00', 1440],
    ['ponsbrooks', '90000225;', 'Pons-Brooks', '2024-05-12T00:00', 2880],
    ['yu55', '308635;', '2005 YU55', '2011-11-08T23:28', 30],
    ['duende', '367943;', 'Duende', '2013-02-15T19:25', 12],
    ['halloween', 'DES=2015 TB145;', '2015 TB145', '2015-10-31T17:00', 20],
    ['florence', '3122;', 'Florence', '2017-09-01T12:05', 720],
    ['tc4', 'DES=2012 TC4;', '2012 TC4', '2017-10-12T05:41', 12],
    ['ok', 'DES=2019 OK;', '2019 OK', '2019-07-25T01:21', 5],
    ['qg', 'DES=2020 QG;', '2020 QG', '2020-08-16T04:08', 2],
    ['vt4', 'DES=2020 VT4;', '2020 VT4', '2020-11-13T17:20', 1],
    ['bu', 'DES=2023 BU;', '2023 BU', '2023-01-27T00:28', 2],
    ['mk', 'DES=2024 MK;', '2024 MK', '2024-06-29T13:49', 30],
    ['an10', '137108;', '1999 AN10', '2027-08-07T07:10', 30],
    ['wn5', '153814;', '2001 WN5', '2028-06-26T05:22', 60],
    ['xf11', '35396;', '1997 XF11', '2028-10-26T06:43', 120],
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
