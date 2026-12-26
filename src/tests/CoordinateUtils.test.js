// Tests for CoordinateUtils
import { CoordinateUtils } from '../utils/CoordinateUtils.js';

const canvas = { width: 800, height: 600 };

describe('CoordinateUtils', () => {
    test('the view center is drawn in the middle', () => {
        expect(CoordinateUtils.skyToScreen(5, 40, { ra: 5, dec: 40 }, 1, canvas)).toEqual({ x: 400, y: 300 });
    });

    test('north is up and east is left, as seen from the ground', () => {
        const center = { ra: 5.5, dec: 0 };
        const north = CoordinateUtils.skyToScreen(5.5, 10, center, 1, canvas);
        const east = CoordinateUtils.skyToScreen(6.5, 0, center, 1, canvas);
        expect(north.y).toBeLessThan(300);
        expect(east.x).toBeLessThan(400);

        // In Orion, Betelgeuse is the upper left shoulder and Rigel the lower right foot
        const betelgeuse = CoordinateUtils.skyToScreen(5.9195, 7.4071, center, 1, canvas);
        const rigel = CoordinateUtils.skyToScreen(5.2423, -8.2016, center, 1, canvas);
        expect(betelgeuse.x).toBeLessThan(rigel.x);
        expect(betelgeuse.y).toBeLessThan(rigel.y);
    });

    test('returns null behind the viewer and for impossible positions', () => {
        const center = { ra: 12, dec: 0 };
        expect(CoordinateUtils.skyToScreen(0, 0, center, 1, canvas)).toBeNull();
        expect(CoordinateUtils.skyToScreen(12, 95, center, 1, canvas)).toBeNull();
        expect(CoordinateUtils.skyToScreen(NaN, 0, center, 1, canvas)).toBeNull();
    });

    test('screenToSky undoes skyToScreen everywhere in view', () => {
        for (const center of [{ ra: 12, dec: 0 }, { ra: 23.5, dec: 60 }, { ra: 3, dec: -89 }]) {
            for (const zoom of [0.5, 1, 7]) {
                for (let ra = 0; ra < 24; ra += 1.7) {
                    for (let dec = -85; dec <= 85; dec += 17) {
                        const point = CoordinateUtils.skyToScreen(ra, dec, center, zoom, canvas);
                        if (!point) continue;
                        const sky = CoordinateUtils.screenToSky(point.x, point.y, center, zoom, canvas);
                        expect(CoordinateUtils.angularSeparation(sky, { ra, dec })).toBeLessThan(0.001);
                        expect(sky.visible).toBe(true);
                    }
                }
            }
        }
    });

    test('screenToSky marks points outside the drawn hemisphere', () => {
        expect(CoordinateUtils.screenToSky(0, 0, { ra: 12, dec: 0 }, 1, canvas).visible).toBe(false);
        expect(CoordinateUtils.screenToSky(400, 300, { ra: 12, dec: 5 }, 1, canvas))
            .toEqual({ ra: 12, dec: 5, visible: true });
    });

    test('angularSeparation works across RA 0h', () => {
        expect(CoordinateUtils.angularSeparation({ ra: 23.9, dec: 0 }, { ra: 0.1, dec: 0 })).toBeCloseTo(3);
        expect(CoordinateUtils.angularSeparation({ ra: 0, dec: 90 }, { ra: 7, dec: -90 })).toBeCloseTo(180);
    });

    test('distance', () => {
        expect(CoordinateUtils.distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    });

    test('normalizeRA and clampDec', () => {
        expect([25, -1, 12, 0, 24].map(CoordinateUtils.normalizeRA)).toEqual([1, 23, 12, 0, 0]);
        expect([91, -91, 45].map(CoordinateUtils.clampDec)).toEqual([90, -90, 45]);
    });

    test('format', () => {
        expect(CoordinateUtils.format(5.9195, 7.4071)).toBe('RA 05h 55m, Dec +7.4°');
        expect(CoordinateUtils.format(23.9999, -8.2)).toBe('RA 00h 00m, Dec −8.2°');
    });

    test('interpolate follows the shortest path, also across 0h', () => {
        const a = { ra: 23, dec: 10 };
        const b = { ra: 1, dec: 10 };
        const middle = CoordinateUtils.interpolate(a, b, 0.5);
        expect(Math.min(middle.ra, 24 - middle.ra)).toBeCloseTo(0, 6);
        expect(middle.dec).toBeGreaterThan(10);
        expect(CoordinateUtils.interpolate(a, b, 1)).toEqual(b);
        expect(CoordinateUtils.interpolate(a, a, 0.5)).toEqual(a);
    });
});
