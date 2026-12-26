// Checks on the generated catalogue
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BLACK_HOLES, CONSTELLATIONS, DEEP_SKY_OBJECTS, STARS } from '../data/ConstellationData.js';
import { CoordinateUtils } from '../utils/CoordinateUtils.js';

describe('ConstellationData', () => {
    test('has all 88 constellations, each with a figure', () => {
        expect(CONSTELLATIONS).toHaveLength(88);
        expect(new Set(CONSTELLATIONS.map(c => c.name)).size).toBe(88);
        for (const constellation of CONSTELLATIONS) {
            expect(constellation.lines.length).toBeGreaterThan(0);
        }
    });

    test('all positions are possible', () => {
        const points = CONSTELLATIONS.flatMap(c => c.lines.flat().map(([ra, dec]) => ({ ra, dec })));
        for (const { ra, dec } of [...points, ...STARS, ...DEEP_SKY_OBJECTS, ...BLACK_HOLES]) {
            expect(ra >= 0 && ra <= 24 && Math.abs(dec) <= 90).toBe(true);
        }
    });

    test.each([
        // Stars that earlier versions had in the wrong place, with their catalogue positions
        ['Mebsuta', 6.7322, 25.1311], ['Tejat', 6.3827, 22.5136], ['Lesath', 17.5127, -37.2958],
        ['Rastaban', 17.5072, 52.3014], ['Homam', 22.691, 10.8314], ['Hatysa', 5.5906, -5.9099]
    ])('%s is in the right place', (name, ra, dec) => {
        const star = STARS.find(s => s.name === name);
        expect(CoordinateUtils.angularSeparation(star, { ra, dec })).toBeLessThan(0.01);
    });

    test('the faint star file holds stars between magnitude 5 and 8, brightest first', () => {
        const file = readFileSync(path.join(__dirname, '../data/faint-stars.bin'));
        expect(file.length % 6).toBe(0);
        expect(file.length / 6).toBeGreaterThan(39000);
        const magnitudes = Array.from({ length: file.length / 6 }, (_, i) => file[i * 6 + 4]);
        expect(magnitudes.every((value, i) => i === 0 || value >= magnitudes[i - 1])).toBe(true);
        expect(magnitudes.at(-1) / 60 + 5).toBeCloseTo(8, 1);
    });
});
