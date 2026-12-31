import { ISS, ROCKET, TV, answer, csv } from './samples.js';
import { $, addGraphics, closePage, openPage } from './page.js';
import { MODELS, VALUES } from '../graphics/StationModels.js';
import { SolarSystem } from '../components/SolarSystem.js';
import { ObjectSearch } from '../components/ObjectSearch.js';
import { Lookout, magnitudeOf, nameOfBrightness } from '../space/Passes.js';
import { GROUPS, STATIONS, Satellites, sunlightAt } from '../space/Satellites.js';
import { Orbit, readOrbits } from '../space/Sgp4.js';
import { KM } from '../utils/Units.js';
import { dot, length, normalize, subtract } from '../utils/Vector.js';

const NOW = new Date('2026-12-26T08:00:00Z');
const DENVER = { name: 'Denver', latitude: 39.74, longitude: -104.99 };
const solarSystem = new SolarSystem();

describe('orbits', () => {
    // Satellite 5 from Vallado et al., Revisiting Spacetrack Report 3: https://celestrak.org/publications/AIAA/2006-6753/
    test('match the published test case', () => {
        const epoch = Date.UTC(2000, 0, 1) + (179.78495062 - 1) * 86400000;
        const orbit = new Orbit({
            name: 'Vanguard 1', id: 5, epoch, motion: 10.82419157, eccentricity: 0.1859667, inclination: 34.2682, node: 348.7242,
            perigee: 331.7664, anomaly: 19.3264, drag: 0.28098e-4
        });
        const expected = {
            0: [[7022.46529266, -1400.08296755, 0.03995155], [1.893841015, 6.405893759, 4.534807250]],
            360: [[-7154.03120202, -3783.17682504, -3536.19412294], [4.741887409, -4.151817765, -2.093935425]]
        };
        for (const [minutes, [position, velocity]] of Object.entries(expected)) {
            const state = orbit.at(epoch + minutes * 60000);
            expect(length(subtract(state.position, position))).toBeLessThan(1e-4); // 10 cm
            expect(length(subtract(state.velocity, velocity))).toBeLessThan(1e-6);
        }
    });

    test('are read from the list, and broken rows are left out', () => {
        const orbits = readOrbits(csv(ISS, 'BROKEN,1,not a date,x,1', ROCKET));
        expect(orbits.map(({ name }) => name)).toEqual(['ISS (ZARYA)', 'SL-16 R/B']);
        expect(orbits[0].period).toBeCloseTo(92.9, 1);
        expect(readOrbits('<html>busy</html>')).toEqual([]);
    });

    test('a satellite with a period of one day stays above the same spot', () => {
        const [orbit] = readOrbits(csv(TV));
        const lookout = new Lookout(solarSystem, orbit, { latitude: 0, longitude: 0 }, 5);
        const heights = [0, 6, 12, 18].map(hours => lookout.altitude(NOW.getTime() + hours * 3600000));
        expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.6);
        expect(lookout.find(NOW.getTime(), NOW.getTime() + 2 * 86400000)).toEqual([]);
    });
});

describe('satellites', () => {
    let satellites;
    beforeEach(() => {
        jest.useFakeTimers({ now: NOW, doNotFake: ['queueMicrotask', 'nextTick'] });
        global.fetch = jest.fn(async url => answer(/stations/.test(url) ? csv(ISS) : csv(ISS, ROCKET)));
        satellites = new Satellites(jest.fn());
    });
    afterEach(() => {
        jest.useRealTimers();
        delete global.fetch;
    });

    test('ask for the orbits only when switched on, and only once', async () => {
        expect(fetch).not.toHaveBeenCalled();
        expect(await Promise.all([satellites.start(), satellites.start()])).toEqual([true, true]);
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(fetch.mock.calls[0]).toEqual([expect.stringContaining('FORMAT=csv'), { credentials: 'omit', referrerPolicy: 'no-referrer' }]);
        await satellites.show('visual');
        expect(fetch).toHaveBeenCalledTimes(2); // the copy serves
        expect(satellites.swarm).toHaveLength(1); // the station itself is drawn apart
        expect(satellites.has('International Space Station')).toBe(true);
    });

    test('ask again soon after the connection was lost', async () => {
        fetch.mockRejectedValue(new TypeError('Failed to fetch'));
        const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        expect(await satellites.start()).toBe(false);
        online.mockReturnValue(true); // but the source can not be reached
        expect(await satellites.start()).toBe(false);
        expect(fetch).toHaveBeenCalledTimes(4);
        fetch.mockImplementation(async () => answer(csv(ISS)));
        expect(await satellites.start()).toBe(false);
        expect(fetch).toHaveBeenCalledTimes(4);
        jest.setSystemTime(NOW.getTime() + 3 * 60000);
        expect(await satellites.start()).toBe(true);
        online.mockRestore();
    });

    test('new named satellites travel on the visual download and do not duplicate their map dots', async () => {
        const renamed = (name, id) => ISS.replace('ISS (ZARYA)', name).replace(',25544,', ',' + id + ',');
        fetch.mockResolvedValue(answer(csv(ISS, renamed('AQUA', 27424), renamed('ENVISAT', 27386), ROCKET)));
        await satellites.start();
        expect(satellites.has('Envisat')).toBe(true);
        expect(satellites.has('Aqua')).toBe(true);
        await satellites.show('visual');
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(satellites.swarm.map(entry => entry.orbit.id)).toEqual([17974]);
    });

    test('only the selected catalog downloads, and concurrent requests for it share a response', async () => {
        await satellites.start();
        await Promise.all([satellites.show('last-30-days'), satellites.show('last-30-days')]);
        expect(fetch).toHaveBeenCalledTimes(3);
        expect(fetch.mock.calls[2][0]).toContain('GROUP=last-30-days&FORMAT=csv');
        await satellites.show('science');
        await satellites.show('last-30-days');
        expect(fetch).toHaveBeenCalledTimes(4);
        expect(await satellites.show('not-a-group')).toBe(false);
        expect(satellites.group).toBe('last-30-days');
        jest.setSystemTime(NOW.getTime() + 121 * 60000);
        await satellites.show('last-30-days');
        expect(fetch).toHaveBeenCalledTimes(5);
    });

    test('late replies cannot replace a newer catalog', async () => {
        let resolve;
        const late = new Promise(done => { resolve = done; });
        fetch.mockImplementation(async url => url.includes('GROUP=weather') ? late : answer(csv(TV)));
        const slow = satellites.show('weather');
        await satellites.show('galileo');
        resolve(answer(csv(ROCKET)));
        await slow;
        expect(satellites.group).toBe('galileo');
        expect(satellites.swarm[0].orbit.name).toBe('TVSAT');
    });

    test('do not keep asking when the source refuses', async () => {
        fetch.mockImplementation(async () => answer('not updated', false));
        expect(await satellites.start()).toBe(false);
        expect(await satellites.start()).toBe(false);
        expect(fetch).toHaveBeenCalledTimes(2);
        jest.setSystemTime(NOW.getTime() + 2.1 * 3600000);
        fetch.mockImplementation(async () => answer(csv(ISS)));
        expect(await satellites.start()).toBe(true);
    });

    test('fly level above Earth', async () => {
        await satellites.start();
        const earth = solarSystem.getSystem(NOW).find(({ name }) => name === 'Earth');
        const [station] = satellites.bodies(NOW, earth);
        expect(station).toMatchObject({ name: 'International Space Station', type: 'satellite', parent: 'Earth' });
        expect(station.height).toBeGreaterThan(400);
        expect(station.height).toBeLessThan(450);
        expect(station.speed).toBeCloseTo(7.66, 1);
        const up = normalize(subtract(station.position, earth.position));
        expect(dot(station.axes[2], up)).toBeCloseTo(-1);
        expect(dot(station.axes[0], up)).toBeCloseTo(0);
        expect(length(subtract(station.position, earth.position)) / KM).toBeCloseTo(length(station.offset), 0);
        // Far from the day of the data, nothing is shown instead of something wrong
        expect(satellites.bodies(new Date('2027-06-01'), earth)).toEqual([]);
        satellites.stop();
        expect(satellites.bodies(NOW, earth)).toEqual([]);
    });

    test('swarm: the short way to the next position matches the exact one', async () => {
        await satellites.start();
        await satellites.show('visual');
        const collect = (date) => {
            let found;
            satellites.eachOfSwarm(date, [1, 0, 0], (place) => { found = place; });
            return found;
        };
        collect(NOW);
        const later = new Date(NOW.getTime() + 25000);
        const quick = collect(later);
        satellites.swarm[0].time = -Infinity;
        expect(length(subtract(quick, collect(later)))).toBeLessThan(0.1); // km
        const object = satellites.choose(satellites.swarm[0]);
        expect(object.name).toBe('SL-16 rocket stage (17974)');
        expect(satellites.path(object.name, NOW)).toHaveLength(201);
    });

    test('the shadow of Earth', () => {
        expect(sunlightAt([7000, 0, 0], [1, 0, 0])).toBe(1);
        expect(sunlightAt([-7000, 0, 0], [1, 0, 0])).toBe(0);
        expect(sunlightAt([-7000, 6500, 0], [1, 0, 0])).toBe(1);
        expect(sunlightAt([-7000, 6378, 0], [1, 0, 0])).toBeCloseTo(0.5, 1);
    });
});

describe('visiting a satellite from a saved catalog', () => {
    let map;
    const date = new Date('2030-01-01T00:00:00Z');
    beforeEach(() => {
        map = openPage();
        addGraphics(map);
        map.setDate(date);
        global.fetch = jest.fn().mockRejectedValue(new TypeError('Offline'));
    });
    afterEach(() => {
        closePage(map);
        delete global.fetch;
    });

    test('an expired orbit leaves the sky clock and camera alone', async () => {
        const at = Date.parse('2026-10-25T20:00:00Z');
        await map.satellites.keep('stations', { at, text: csv(ISS.replace('2026-12', '2026-10')) });
        await map.visitSatellite(STATIONS[0]);
        expect(map.satellites.has(STATIONS[0].name)).toBe(true);
        expect(map.currentDate).toEqual(date);
        expect(map.space.active).toBe(false);
        expect($('notice').textContent).toMatch(/No current orbit/);
        expect(() => map.render()).not.toThrow();
    });

    test('a usable orbit still brings the clock back to today and starts a flight', async () => {
        await map.satellites.keep('stations', { at: Date.parse('2026-12-25T20:00:00Z'), text: csv(ISS) });
        await map.visitSatellite(STATIONS[0]);
        expect(map.currentDate.getTime()).toBe(Date.now());
        expect(map.space.active).toBe(true);
        expect(map.space.target.name).toBe(STATIONS[0].name);
        expect(() => map.render()).not.toThrow();
    });
});

describe('passes', () => {
    const [orbit] = readOrbits(csv(ISS));
    const lookout = new Lookout(solarSystem, orbit, DENVER, STATIONS[0].bright);
    const passes = lookout.find(NOW.getTime(), NOW.getTime() + 5 * 86400000);

    test('rise, culminate and set in this order', () => {
        expect(passes.length).toBeGreaterThan(15);
        for (const { start, top, end } of passes) {
            expect(start.altitude).toBeCloseTo(10, 1);
            expect(end.altitude).toBeCloseTo(10, 1);
            expect(top.altitude).toBeGreaterThanOrEqual(10);
            expect(start.time).toBeLessThan(top.time);
            expect(top.time).toBeLessThan(end.time);
            expect(end.time - start.time).toBeLessThan(8 * 60000);
        }
    });

    test('can only be seen in a dark sky and in sunlight', () => {
        const seen = passes.filter(pass => pass.seen);
        expect(seen.length).toBeGreaterThan(2);
        expect(seen.length).toBeLessThan(passes.length);
        for (const { seen: { from, to, magnitude } } of seen) {
            for (const spot of [from, to]) {
                expect(spot.sun).toBeLessThan(-6);
                expect(spot.lit).toBeGreaterThan(0.5);
            }
            expect(magnitude).toBeLessThan(2);
            expect(magnitude).toBeGreaterThan(-5);
        }
    });

    test('brightness', () => {
        expect(magnitudeOf(-1.3, 1000, Math.PI / 2)).toBeCloseTo(-1.3);
        expect(magnitudeOf(-1.3, 420, 1)).toBeLessThan(-3);
        expect(nameOfBrightness(-3.5)).toBe('as bright as Venus');
        expect(nameOfBrightness(4)).toBe('faint');
    });

    test('an orbit that expires during a pass cannot generate a broken replay', () => {
        const { start, top, end } = passes.find(pass => pass.seen);
        const expiry = (top.time + end.time) / 2;
        const decaying = { epoch: orbit.epoch, period: orbit.period, at: time => time < expiry ? orbit.at(time) : null };
        const brief = new Lookout(solarSystem, decaying, DENVER, 4);
        expect(brief.findSeen(start.time, end.time)).toBeNull();
        expect(brief.find(start.time - 120000, end.time + 120000)).toEqual([]);
    });
});

test('models fit the size of the real ones', () => {
    for (const [name, build] of Object.entries(MODELS)) {
        const data = build();
        expect(data.length % (VALUES * 3)).toBe(0);
        expect(data.every(Number.isFinite)).toBe(true);
        let reach = 0;
        for (let i = 0; i < data.length; i += VALUES) {
            reach = Math.max(reach, length(data.slice(i, i + 3)) + (data[i + 9] ? length(data.slice(i + 10, i + 13)) : 0));
        }
        const span = STATIONS.find(({ model }) => model === name)?.span ?? 14;
        expect(reach).toBeGreaterThan(span * 0.35);
        expect(reach).toBeLessThan(span * 0.95);
    }
});

test('can be found by their short names', () => {
    const search = new ObjectSearch();
    expect(search.search('ISS')[0]).toMatchObject({ name: 'International Space Station', type: 'satellite' });
    expect(search.findByName('HST').name).toBe('Hubble Space Telescope');
    expect(search.findByName('Aqua').type).toBe('satellite');
    expect(search.findByName('Envisat').type).toBe('satellite');
    expect(search.search('space station').map(({ name }) => name)).toContain('Tiangong');
    expect(Object.keys(GROUPS)).toContain('starlink');
});
