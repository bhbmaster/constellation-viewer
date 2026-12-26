// Tests for SolarSystem
import { SolarSystem } from '../components/SolarSystem.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { deltaT, planetPosition } from '../utils/Ephemeris.js';
import { CoordinateUtils } from '../utils/CoordinateUtils.js';
import { dot, length, normalize, scale, subtract } from '../utils/Vector.js';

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

    test.each(Object.entries(HORIZONS))('%s is within 0.02° of JPL Horizons', (name, positions) => {
        positions.forEach(([ra, dec], i) => {
            const position = solarSystem.getPosition(name, new Date(DATES[i]));
            expect(CoordinateUtils.angularSeparation(position, { ra, dec })).toBeLessThan(0.02);
        });
    });

    test.each([
        // Positions relative to the planet in km on 2026-12-26 from JPL Horizons, and the largest error in degrees
        ['Io', 'Jupiter', [231792.6, -317585.6, -147886.6], 1], ['Titan', 'Saturn', [-1214115.3, 313485.7, 86551.9], 0.5],
        ['Triton', 'Neptune', [-190357.3, 6522.8, 299244.8], 9], ['Deimos', 'Mars', [-20924.9, -8829.3, 5857.3], 2.5],
        ['Moon', 'Earth', [-186905.7, 277042.9, 131970.9], 0.007]
    ])('%s is where JPL Horizons has it', (name, planet, expected, limit) => {
        // Horizons tells where things were at that moment of uniform time. We show them when their light arrives.
        const moment = Date.parse('2026-12-26T00:00:00Z') - deltaT(2027) * 1000;
        const days = TimeUtils.getDaysSinceJ2000(new Date(moment));
        const system = solarSystem.getSystem(new Date(moment + (days - solarSystem.whenLightLeft(planet, days)) * 86400000));
        const find = wanted => system.find(body => body.name === wanted).position;
        const offset = scale(subtract(find(name), find(planet)), 149597870.7);
        const angle = Math.acos(dot(normalize(offset), normalize(expected))) * 180 / Math.PI;
        expect(angle).toBeLessThan(limit);
        expect(length(offset) / length(expected)).toBeCloseTo(1, 1);
    });

    test('orbits pass through their bodies and close', () => {
        const date = new Date('2026-12-26T00:00:00Z');
        const system = solarSystem.getSystem(date);
        for (const { name, type, parent, position } of system.filter(body => body.type !== 'sun')) {
            const orbit = solarSystem.getOrbit(name, date);
            const center = type === 'moon' ? system.find(body => body.name === parent).position : [0, 0, 0];
            const size = length(orbit[0]);
            expect(length(subtract(orbit[(orbit.length - 1) / 2], subtract(position, center))) / size).toBeLessThan(2e-4);
            expect(length(subtract(orbit.at(-1), orbit[0])) / size).toBeLessThan(name === 'Moon' ? 0.2 : 0.02);
        }
    });

    describe('in other centuries', () => {
        const at = (year, month, day, hour = 0) => {
            const date = new Date(Date.UTC(2000, month - 1, day, hour));
            date.setUTCFullYear(year);
            return date;
        };
        const apart = (a, b, date) => CoordinateUtils.angularSeparation(solarSystem.getPosition(a, date), solarSystem.getPosition(b, date));

        test('Jupiter and Saturn meet when they did', () => {
            expect(apart('Jupiter', 'Saturn', at(1226, 3, 11))).toBeLessThan(0.5); // 4 March in the calendar of that time
            expect(apart('Jupiter', 'Saturn', at(1226, 6, 11))).toBeGreaterThan(5);
            expect(apart('Jupiter', 'Saturn', at(1623, 7, 16))).toBeLessThan(0.15);
        });

        test('Horrocks, Cook and Gassendi see Venus and Mercury in front of the Sun', () => {
            for (const [name, date] of [['Venus', at(1639, 12, 4, 18)], ['Venus', at(1769, 6, 3, 22)], ['Mercury', at(1631, 11, 7, 8)]]) {
                expect(apart(name, 'Sun', date)).toBeLessThan(0.25);
            }
        });

        test('Herschel finds Uranus at the edge of Taurus and Gemini', () => {
            // 5h 35.5m, +23° 33' in the coordinates of 1781
            expect(CoordinateUtils.angularSeparation(solarSystem.getPosition('Uranus', at(1781, 3, 13, 22)), { ra: 5.81, dec: 23.62 })).toBeLessThan(0.5);
        });

        test('nothing jumps where one way to calculate hands over to the other', () => {
            for (const name of ['Mercury', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']) {
                for (const century of [-2.1, -2.05, -2, 1, 1.05, 1.1]) {
                    const steps = [-3, -2, -1, 0, 1, 2].map(i => planetPosition(name, century + (i + 0.5) * 1e-5))
                        .map(({ x, y, z }, i, list) => (i ? Math.hypot(x - list[i - 1].x, y - list[i - 1].y, z - list[i - 1].z) : 0)).slice(1);
                    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
                }
            }
        });

        test('the large planets keep their distances, always', () => {
            for (let year = 1000; year < 3000; year += 7) {
                for (const [name, near, far] of [['Jupiter', 4.93, 5.48], ['Saturn', 8.98, 10.15], ['Uranus', 18.2, 20.2], ['Neptune', 29.7, 30.5]]) {
                    const { x, y, z } = planetPosition(name, (year - 2000) / 100);
                    expect(Math.hypot(x, y, z)).toBeGreaterThan(near);
                    expect(Math.hypot(x, y, z)).toBeLessThan(far);
                }
            }
        });
    });

    test('planets stay on sensible orbits in the far future', () => {
        const system = solarSystem.getSystem(new Date(Date.UTC(150000, 0, 1)));
        expect(length(system.find(body => body.name === 'Mercury').position)).toBeGreaterThan(0.25);
        expect(length(system.find(body => body.name === 'Neptune').position)).toBeLessThan(31);
    });

    test('Mars moves backwards around its January 2025 opposition', () => {
        const raOn = date => solarSystem.getPosition('Mars', new Date(date)).ra;
        expect(raOn('2025-01-20')).toBeLessThan(raOn('2025-01-01'));
        expect(raOn('2025-05-01')).toBeGreaterThan(raOn('2025-04-01'));
    });

    test('sunlight gives the right phases', () => {
        // Lit fraction as seen from Earth, against JPL Horizons and almanac values
        const lit = (name, date) => {
            const { ra, dec } = solarSystem.getPosition(name, date);
            const [a, d] = [ra * Math.PI / 12, dec * Math.PI / 180];
            const toward = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
            const light = solarSystem.getLightDirection(name, date);
            expect(Math.hypot(...light)).toBeCloseTo(1, 6);
            return (1 - light.reduce((sum, value, i) => sum + value * toward[i], 0)) / 2;
        };
        expect(lit('Moon', new Date('2024-01-11T11:57:00Z'))).toBeLessThan(0.01); // new Moon
        expect(lit('Moon', new Date('2024-01-25T17:54:00Z'))).toBeGreaterThan(0.99); // full Moon
        expect(lit('Moon', new Date('2024-01-18T03:53:00Z'))).toBeCloseTo(0.5, 1); // first quarter
        expect(lit('Venus', new Date('2025-03-23T00:00:00Z'))).toBeLessThan(0.03); // between Earth and Sun
        expect(lit('Jupiter', new Date('2024-01-01T00:00:00Z'))).toBeGreaterThan(0.98);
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
