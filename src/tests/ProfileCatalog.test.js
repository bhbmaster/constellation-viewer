import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = name => readFileSync(path.join(__dirname, '../data', name));
const faint = JSON.parse(read('faint-profiles.json'));
const packed = read('faint-stars.bin');

// A table can have the right length and still be out of order. Compare positions
// with stars.8.json at opposite ends of the magnitude range and at a planet host.
test.each([
    [841, 2.5802, 46.0723],
    [81208, -111.1923, -35.7246],
    [117952, -1.1161, 48.9347]
])('HIP %i lines up with its packed star', (hip, ra, dec) => {
    const index = faint.findIndex(row => row[0] === hip);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(packed.readUInt16LE(index * 12)).toBe(Math.round((ra + 360) % 360 / 360 * 65535));
    expect(packed.readUInt16LE(index * 12 + 2)).toBe(Math.round((dec + 90) / 180 * 65535));
});

test.each([
    [81208, 'HIP 81208 C b'],
    [79607, 'sig1 CrB b'],
    [79098, 'HIP 79098 AB b'],
    [73674, 'HD 133131 B b']
])('HIP %i keeps its system planets without attributing companion measurements to the primary', (hip, planet) => {
    const system = faint.find(row => row[0] === hip)[8];
    expect(system.slice(0, 4)).toEqual([null, null, null, null]);
    expect(system[4].map(([name]) => name)).toContain(planet);
});
