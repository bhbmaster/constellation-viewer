// Tests for SolarSystem
import { SolarSystem } from '../components/SolarSystem.js';
import { CoordinateUtils } from '../utils/CoordinateUtils.js';

// Geocentric astrometric positions [RA hours, Dec degrees] from NASA JPL Horizons
// https://ssd.jpl.nasa.gov/horizons/
const DATES = ['2000-01-01T12:00:00Z', '2015-07-14T00:00:00Z', '2024-01-01T12:00:00Z', '2026-12-26T00:00:00Z'];
const HORIZONS = {
    Sun: [[18.7526, -23.033], [7.5177, 21.789], [18.7412, -23.043], [18.2784, -23.38]],
    Moon: [[14.8306, -10.903], [5.7461, 18.398], [10.9486, 10.165], [8.2675, 21.546]],
    Mercury: [[18.139, -24.42], [6.709, 23.428], [17.4242, -20.158], [17.9996, -24.692]],
    Venus: [[15.9934, -18.452], [9.9942, 10.757], [16.0825, -18.835], [15.0503, -13.819]],
    Mars: [[22.035, -13.181], [6.9313, 23.664], [17.8067, -23.965], [10.7602, 11.186]],
    Jupiter: [[1.5913, 8.596], [9.7642, 14.377], [2.2242, 12.154], [9.9279, 13.578]],
    Saturn: [[2.5844, 12.616], [15.7726, -17.789], [22.367, -11.941], [0.5402, 0.797]],
    Uranus: [[21.1656, -17.019], [1.2613, 7.304], [3.1113, 17.183], [4.0035, 20.441]],
    Neptune: [[20.3628, -19.212], [22.7478, -8.808], [23.7115, -3.221], [0.1151, -0.758]]
};

describe('SolarSystem', () => {
    const solarSystem = new SolarSystem();

    test.each(Object.entries(HORIZONS))('%s is within 0.25° of JPL Horizons', (name, positions) => {
        positions.forEach(([ra, dec], i) => {
            const position = solarSystem.getPosition(name, new Date(DATES[i]));
            expect(CoordinateUtils.angularSeparation(position, { ra, dec })).toBeLessThan(0.25);
        });
    });

    test('Mars moves backwards around its January 2025 opposition', () => {
        const raOn = date => solarSystem.getPosition('Mars', new Date(date)).ra;
        expect(raOn('2025-01-20')).toBeLessThan(raOn('2025-01-01'));
        expect(raOn('2025-05-01')).toBeGreaterThan(raOn('2025-04-01'));
    });

    test('returns null for unknown bodies and invalid dates', () => {
        const now = new Date();
        const invalid = new Date('invalid');
        expect(solarSystem.getPosition('Pluto', now)).toBeNull();
        expect(solarSystem.getPlanetPosition('Sun', now)).toBeNull();
        expect(solarSystem.getSunPosition(invalid)).toBeNull();
        expect(solarSystem.getMoonPosition(invalid)).toBeNull();
        expect(solarSystem.getPlanetPosition('Mars', invalid)).toBeNull();
    });

    test('getAllObjects lists nine bodies with drawing details', () => {
        const objects = solarSystem.getAllObjects(new Date());
        expect(objects).toHaveLength(9);
        for (const object of objects) {
            expect(object).toMatchObject({
                name: expect.any(String), type: expect.stringMatching(/^(sun|moon|planet)$/),
                ra: expect.any(Number), dec: expect.any(Number),
                color: expect.any(String), size: expect.any(Number), symbol: expect.any(String)
            });
        }
        expect(solarSystem.getAllObjects(new Date('invalid'))).toEqual([]);
    });
});
