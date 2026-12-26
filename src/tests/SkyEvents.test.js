import { findEvents, findLineups, findMeetings, findShowers, measureGap, planShower, spanOf } from '../components/SkyEvents.js';
import { nameEvent, paceFor } from '../components/Events.js';
import { SolarSystem } from '../components/SolarSystem.js';
import { Meteors } from '../space/Meteors.js';
import { Telescope, daylight, eclipseLight } from '../space/Telescope.js';
import { SpaceCamera } from '../space/SpaceCamera.js';
import { dot, length } from '../utils/Vector.js';

const solarSystem = new SolarSystem();
const DENVER = { name: 'Denver', latitude: 39.74, longitude: -104.99 };
const between = (from, to) => [Date.parse(from), Date.parse(to)];
const dayOf = time => new Date(time).toISOString().slice(0, 10);

describe('finding sky events', () => {
    test('meteor showers peak on the known dates', () => {
        const showers = findShowers(solarSystem, ...between('2027-01-01', '2027-12-31'));
        expect(showers).toHaveLength(9);
        const peak = name => showers.find(({ shower }) => shower.name === name);
        // The American Meteor Society expects the Quadrantids near 3:30 UT on January 4
        expect(Math.abs(peak('Quadrantids').time - Date.parse('2027-01-04T03:30:00Z'))).toBeLessThan(3600000);
        expect(dayOf(peak('Perseids').time)).toBe('2027-08-13');
        expect(dayOf(peak('Geminids').time)).toBe('2027-12-14');
        const plan = planShower(solarSystem, peak('Perseids'), DENVER);
        expect(plan.rate).toBeGreaterThan(40);
        expect(plan.altitude).toBeGreaterThan(40);
        expect(planShower(solarSystem, peak('Ursids'), { latitude: -60, longitude: 0 })).toBeNull(); // too far south
    });

    test('Jupiter met Saturn on December 21, 2020', () => {
        const [event] = findMeetings(solarSystem, ...between('2020-12-01', '2021-01-01'));
        expect(event).toMatchObject({ type: 'meeting', planets: ['Jupiter', 'Saturn'] });
        expect(dayOf(event.time)).toBe('2020-12-21');
        expect(event.apart).toBeCloseTo(0.1, 2); // 6.1 arcminutes were measured
        expect(measureGap(solarSystem, event.planets, event.time - 5 * 86400000)).toBeGreaterThan(0.4);
    });

    test('four planets stood in the evening sky in early 2025', () => {
        const lineups = findLineups(solarSystem, DENVER, ...between('2025-01-10', '2025-03-01'));
        const evening = lineups.find(({ part }) => part === 'evening');
        expect(evening.planets.map(({ name }) => name)).toEqual(['Venus', 'Mars', 'Jupiter', 'Saturn']);
    });

    test('lists everything in order, and only the wanted kind', () => {
        const range = between('2027-01-01', '2027-12-31');
        const all = findEvents(solarSystem, DENVER, ...range);
        expect(all.map(({ time }) => time)).toEqual(all.map(({ time }) => time).sort((a, b) => a - b));
        expect(all.map(nameEvent)).toEqual(expect.arrayContaining(['Total solar eclipse', 'Perseids meteor shower', 'Venus meets Mars']));
        expect(new Set(findEvents(solarSystem, DENVER, ...range, 'meteors').map(({ type }) => type))).toEqual(new Set(['meteors']));
    });

    test('spans count across north', () => {
        expect(spanOf([350, 20, 10])).toEqual({ width: 30, middle: 5 });
        expect(spanOf([100, 200])).toEqual({ width: 100, middle: 150 });
    });
});

describe('watching them', () => {
    test('the pace slows down for the important part', () => {
        const pace = paceFor(0, 9000000, [4000000, 4240000]);
        expect(pace(4100000)).toBeCloseTo(10);
        expect(pace(1000000)).toBeGreaterThan(300);
    });

    test('meteors fly away from the radiant and end', () => {
        const meteors = new Meteors([0, 0, 1], 500, 60, () => 0.5);
        expect(meteors.step(0)).toBe(false);
        expect(meteors.step(2000)).toBe(true);
        const [{ from, to }] = meteors.list;
        expect(from[2]).toBeGreaterThan(to[2]);
        expect(length(from)).toBeCloseTo(1);
        meteors.pause = 1e9;
        meteors.nextTime = 1e9;
        expect(meteors.step(20000)).toBe(false);
    });

    test('daylight fades at dusk and in an eclipse', () => {
        expect(daylight(30)).toBe(1);
        expect(daylight(-6)).toBeGreaterThan(0.1);
        expect(daylight(-18)).toBe(0);
        expect(eclipseLight(1)).toBeCloseTo(1);
        expect(eclipseLight(0.5)).toBeGreaterThan(0.9);
        expect(eclipseLight(0)).toBeLessThan(0.5);
    });

    test('the telescope follows the eclipsed Sun from Dallas', () => {
        const date = new Date('2024-04-08T18:42:44Z');
        const system = solarSystem.getSystem(date);
        const find = name => system.find(body => body.name === name);
        const camera = new SpaceCamera();
        const telescope = new Telescope({ name: 'Dallas', latitude: 32.7767, longitude: -96.797 }, { name: 'Sun' }, 2);
        telescope.point(camera, date, find('Earth'), [0, 0, 0]);
        expect(telescope.altitude).toBeCloseTo(64.6, 0);
        expect(telescope.status.join()).toContain('high in the south');
        const { up } = telescope.stand;
        expect(dot(camera.axes.right, up)).toBeCloseTo(0, 6); // the horizon is level
        const air = telescope.describe(camera.position, find, 24.27);
        expect(air.visible).toBe(0);
        expect(air.light).toBeLessThan(0.5);
        expect(air.front.name).toBe('Moon');
        expect(telescope.isTouched).toBe(false);
        telescope.zoom(1);
        expect(telescope.field).toBeCloseTo(2 / Math.E);
        expect(telescope.isTouched).toBe(true);
        expect(telescope.status.at(-1)).toBe('Width of the view: 44 arcminutes');
        telescope.zoom(-9);
        expect(telescope.status.at(-1)).toBe('Width of the view: 110°');

        // Far past the point overhead, and a little back: the view follows at once
        telescope.turn(0, 5);
        telescope.point(camera, date, find('Earth'), [0, 0, 0]);
        expect(dot(camera.axes.forward, up)).toBeCloseTo(1, 4);
        telescope.turn(0, -0.2);
        telescope.point(camera, date, find('Earth'), [0, 0, 0]);
        expect(dot(camera.axes.forward, up)).toBeCloseTo(Math.cos(0.2), 3);
    });

    test('the Moon turns red in the shadow of Earth', () => {
        const boostAt = (time) => {
            const date = new Date(time);
            const system = solarSystem.getSystem(date);
            const find = name => system.find(body => body.name === name);
            const telescope = new Telescope(DENVER, { name: 'Moon' }, 1);
            telescope.point(new SpaceCamera(), date, find('Earth'), find('Moon').position);
            return telescope.shadeOnMoon(find('Earth'), find('Moon'));
        };
        expect(boostAt('2025-03-14T06:58:47Z')).toBe(1);
        expect(boostAt('2025-03-14T05:50:00Z')).toBeGreaterThan(0.2);
        expect(boostAt('2025-03-14T03:00:00Z')).toBe(0);
    });
});
