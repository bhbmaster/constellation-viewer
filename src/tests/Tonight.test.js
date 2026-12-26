import { planNight, nameOfPhase } from '../components/NightPlan.js';
import { SolarSystem } from '../components/SolarSystem.js';
import { altitudeOf, azimuthOf, crossings, nameOfWind, standOn } from '../utils/Horizon.js';
import { direction } from '../utils/Vector.js';
import { deltaT } from '../utils/Ephemeris.js';

const DENVER = { name: 'Denver', latitude: 39.74, longitude: -104.99 };
const solarSystem = new SolarSystem();
const minutes = (time, expected) => Math.abs(time - Date.parse(expected)) / 60000;
const find = (plan, name) => plan.targets.find(({ object }) => object.name.startsWith(name));

describe('standing on Earth', () => {
    test('Polaris stands as high as the latitude, in the north', () => {
        const stand = standOn(DENVER, new Date('2026-12-26T05:00:00Z'));
        const polaris = direction(2.5303, 89.264);
        expect(altitudeOf(polaris, stand)).toBeCloseTo(39.74, -0.5);
        expect(nameOfWind(azimuthOf(polaris, stand))).toBe('north');
    });

    test('the pole of the sky moves over thousands of years', () => {
        // Around the year 14000, Vega is the bright star nearest to the pole
        const pole = standOn({ latitude: 90, longitude: 0 }, new Date(Date.UTC(13700, 0, 1))).up;
        expect(altitudeOf(direction(18.6156, 38.784), { up: pole })).toBeGreaterThan(83);
    });

    test('crossings finds rising and falling moments', () => {
        const found = crossings(time => Math.sin(time / 1e6), 1, 7e6, 2e5);
        expect(found.map(({ rising }) => rising)).toEqual([false, true]);
        expect(found[0].time / 1e6).toBeCloseTo(Math.PI, 2);
    });

    test('clocks and the turning Earth differ by known amounts', () => {
        expect(deltaT(2000)).toBeCloseTo(63.8);
        expect(deltaT(1900)).toBeCloseTo(-2.8);
        expect(deltaT(-500)).toBeGreaterThan(15000);
        expect(deltaT(2300)).toBeGreaterThan(400);
    });
});

describe('planning a night', () => {
    const plan = planNight(solarSystem, DENVER, new Date('2026-12-26T03:00:00Z'));

    test('sunset, sunrise and darkness match the almanac', () => {
        expect(minutes(plan.from, '2026-12-25T23:41:00Z')).toBeLessThan(2);
        expect(minutes(plan.to, '2026-12-26T14:19:00Z')).toBeLessThan(2);
        expect(minutes(plan.darkFrom, '2026-12-26T01:18:00Z')).toBeLessThan(3);
        expect(plan.isNow).toBe(true);
        expect(nameOfPhase(plan.moon)).toBe('Waning gibbous');
        expect(minutes(plan.moon.rise, '2026-12-26T01:50:00Z')).toBeLessThan(4);
    });

    test('says what is up now and when the rest is at its best', () => {
        expect(find(plan, 'Saturn')).toMatchObject({ isUp: true });
        expect(find(plan, 'M42').isUp).toBe(true);
        const venus = find(plan, 'Venus');
        expect(venus.isUp).toBe(false);
        expect(venus.best.time).toBeGreaterThan(venus.rise);
        expect(nameOfWind(venus.best.azimuth)).toBe('southeast');
        expect(find(plan, 'M7')).toBeUndefined(); // hidden behind the Sun in December
        expect(plan.best.to - plan.best.from).toBeGreaterThan(50 * 60000);
        expect(plan.best.isDark).toBe(true);
    });

    test('during the day it plans the coming night', () => {
        const next = planNight(solarSystem, DENVER, new Date('2026-06-21T18:00:00Z'));
        expect(next.isNow).toBe(false);
        expect(next.from).toBeGreaterThan(Date.parse('2026-06-21T18:00:00Z'));
        expect(next.targets.every(({ isUp, object }) => !isUp || object.name === 'Moon')).toBe(true);
        expect(find(next, 'Antares')).toBeDefined();
    });

    test('knows the midnight sun and the polar night', () => {
        const tromso = { latitude: 69.65, longitude: 18.96 };
        expect(planNight(solarSystem, tromso, new Date('2026-06-21T12:00:00Z')).sun).toBe('stays up');
        const winter = planNight(solarSystem, tromso, new Date('2026-12-21T12:00:00Z'));
        expect(winter.sun).toBe('stays down');
        expect(winter.best).not.toBeNull();
    });
});
