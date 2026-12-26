import { coveredPart, findLunarEclipses, findSolarEclipses, findTransits, pathOfShadow, seeFrom, seeMoonFrom } from '../components/Eclipses.js';
import { SolarSystem } from '../components/SolarSystem.js';

const solarSystem = new SolarSystem();
const between = (from, to) => [Date.parse(from), Date.parse(to)];
const seconds = (time, expected) => Math.abs(time - Date.parse(expected)) / 1000;

// Published times are from NASA (https://eclipse.gsfc.nasa.gov) in UT
describe('eclipses of the Sun', () => {
    const [april] = findSolarEclipses(solarSystem, ...between('2024-04-01', '2024-05-01'));

    test('finds the right kinds from 2023 to 2028', () => {
        const kinds = findSolarEclipses(solarSystem, ...between('2023-01-01', '2028-12-31'))
            .map(({ time, kind }) => `${new Date(time).toISOString().slice(0, 10)} ${kind}`);
        expect(kinds).toEqual([
            '2023-04-20 hybrid', '2023-10-14 annular', '2024-04-08 total', '2024-10-02 annular', '2025-03-29 partial', '2025-09-21 partial',
            '2026-02-17 annular', '2026-08-12 total', '2027-02-06 annular', '2027-08-02 total', '2028-01-26 annular', '2028-07-22 total'
        ]);
    });

    test('April 8, 2024 is greatest over Mexico', () => {
        expect(seconds(april.time, '2024-04-08T18:17:16Z')).toBeLessThan(15);
        expect(april.place.latitude).toBeCloseTo(25.3, 0);
        expect(april.place.longitude).toBeCloseTo(-104.1, 0);
    });

    test('Dallas sees it totally, Denver partly and Tokyo not at all', () => {
        const dallas = seeFrom(solarSystem, april, { latitude: 32.7767, longitude: -96.797 });
        expect(dallas).toMatchObject({ kind: 'total', isUp: true, isTotalUp: true, covered: 1 });
        expect(seconds(dallas.start, '2024-04-08T17:23:19Z')).toBeLessThan(15);
        expect(seconds(dallas.totalStart, '2024-04-08T18:40:43Z')).toBeLessThan(15);
        expect(seconds(dallas.totalEnd, '2024-04-08T18:44:34Z')).toBeLessThan(15);
        const denver = seeFrom(solarSystem, april, { latitude: 39.74, longitude: -104.99 });
        expect(denver.kind).toBe('partial');
        expect(denver.covered).toBeCloseTo(0.65, 1);
        expect(seeFrom(solarSystem, april, { latitude: 35.7, longitude: 139.7 })?.isUp ?? false).toBe(false);
        expect(seeFrom(solarSystem, april, { latitude: -33.9, longitude: 18.4 })).toBeNull();
    });

    test('the shadow runs from the Pacific over Texas to the Atlantic', () => {
        const path = pathOfShadow(solarSystem, april);
        expect(path[0].longitude).toBeLessThan(-140);
        expect(path.at(-1).longitude).toBeGreaterThan(-40);
        expect(path.some(({ latitude, longitude }) => Math.abs(latitude - 32) < 1 && Math.abs(longitude + 97) < 1.5)).toBe(true);
    });

    test('the covered part follows from the sizes', () => {
        expect(coveredPart(1, 1, 2.1)).toBe(0);
        expect(coveredPart(1, 1.02, 0)).toBe(1);
        expect(coveredPart(1, 0.9, 0.05)).toBeCloseTo(0.81);
        expect(coveredPart(1, 1, 1)).toBeCloseTo(0.391, 2);
    });
});

describe('eclipses of the Moon', () => {
    test('March 14, 2025 runs as published', () => {
        const [event] = findLunarEclipses(solarSystem, ...between('2025-03-01', '2025-04-01'));
        expect(event.kind).toBe('total');
        expect(seconds(event.time, '2025-03-14T06:58:47Z')).toBeLessThan(10);
        expect(seconds(event.contacts.start, '2025-03-14T05:09:40Z')).toBeLessThan(40);
        expect(seconds(event.contacts.totalEnd, '2025-03-14T07:31:26Z')).toBeLessThan(40);
        const denver = seeMoonFrom(solarSystem, event, { latitude: 39.74, longitude: -104.99 });
        expect(denver).toMatchObject({ isUp: true, isTotalUp: true });
        expect(seeMoonFrom(solarSystem, event, { latitude: 28.6, longitude: 77.2 }).isUp).toBe(false); // daytime in Delhi
    });

    test('tells partial from penumbral ones', () => {
        const kinds = findLunarEclipses(solarSystem, ...between('2023-01-01', '2024-12-31')).map(({ kind }) => kind);
        expect(kinds).toEqual(['penumbral', 'partial', 'penumbral', 'partial']);
    });
});

describe('planets in front of the Sun', () => {
    test('finds both passages of Venus of our time and the next one', () => {
        const venus = findTransits(solarSystem, ...between('2000-01-01', '2120-01-01')).filter(({ planet }) => planet === 'Venus');
        expect(venus.map(({ time }) => new Date(time).toISOString().slice(0, 10))).toEqual(['2004-06-08', '2012-06-06', '2117-12-11']);
        expect(seconds(venus[1].time, '2012-06-06T01:29:36Z')).toBeLessThan(60);
        const honolulu = seeFrom(solarSystem, venus[1], { latitude: 21.3, longitude: -157.86 });
        expect(honolulu).toMatchObject({ kind: 'transit', isUp: true });
        expect(honolulu.covered).toBeLessThan(0.002);
    });
});
