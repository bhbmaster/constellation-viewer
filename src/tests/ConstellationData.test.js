// Checks on the generated catalogue
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BLACK_HOLES, CONSTELLATIONS, DEEP_SKY_OBJECTS, STARS } from '../data/ConstellationData.js';
import { moveStars } from '../data/StarMotion.js';
import { PLACED_DEEP_SKY } from '../data/Distances.js';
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

    test('stars and figures drift with the years, and return', () => {
        const sirius = STARS.find(star => star.name === 'Sirius');
        const orion = CONSTELLATIONS.find(({ name }) => name === 'Orion');
        const before = { ...sirius };
        const [ra, dec] = orion.lines[0][0];
        moveStars(10000);
        // Sirius moves 1.34 arcseconds a year
        expect(CoordinateUtils.angularSeparation(sirius, before)).toBeCloseTo(3.72, 1);
        moveStars(0);
        expect(CoordinateUtils.angularSeparation(sirius, before)).toBeLessThan(0.001);
        expect(orion.lines[0][0][0]).toBeCloseTo(ra, 2);
        expect(orion.lines[0][0][1]).toBeCloseTo(dec, 2);
    });

    test('every deep sky object has a distance and a size', () => {
        for (const { lightYears, span } of PLACED_DEEP_SKY) expect(lightYears > span && span > 0).toBe(true);
    });

    test('the faint star file holds stars between magnitude 5 and 8, brightest first', () => {
        const file = readFileSync(path.join(__dirname, '../data/faint-stars.bin'));
        expect(file.length % 12).toBe(0);
        expect(file.length / 12).toBeGreaterThan(39000);
        const magnitudes = Array.from({ length: file.length / 12 }, (_, i) => file[i * 12 + 4]);
        expect(magnitudes.every((value, i) => i === 0 || value >= magnitudes[i - 1])).toBe(true);
        expect(magnitudes.at(-1) / 60 + 5).toBeCloseTo(8, 1);
    });
});
