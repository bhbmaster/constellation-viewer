import { TOURS } from '../data/Tours.js';
import { findDaylight, planTour, readingTime } from '../components/Tours.js';
import { nameWhatIsThere } from '../components/PointPhone.js';
import { Player } from '../components/Player.js';
import { ObjectSearch } from '../components/ObjectSearch.js';
import { SolarSystem } from '../components/SolarSystem.js';
import { SpaceCamera } from '../space/SpaceCamera.js';
import { Telescope } from '../space/Telescope.js';
import { direction, subtract } from '../utils/Vector.js';

const solarSystem = new SolarSystem();

function createMap() {
    const search = new ObjectSearch();
    const camera = new SpaceCamera();
    const map = {
        solarSystem, currentDate: new Date('2026-12-26T07:00:00Z'), onKeys: [],
        arsenal: { eaten: new Set(), isGone: ({ name }) => map.arsenal.eaten.has(name) },
        stopKeys: jest.fn(),
        keepView: () => map.goBack, goBack: jest.fn(), stopPlayback: jest.fn(), requestRender: jest.fn(),
        setDate: jest.fn((date) => { map.currentDate = date; }),
        findObject: ({ name, type }) => (name === 'Earth' ? { name, type } : [search.findByName(name)].find(found => found?.type === type) ?? null),
        space: {
            active: true, camera, system: solarSystem.getSystem(new Date('2026-12-26T07:00:00Z')),
            locate: object => ({ position: object.position ?? direction(object.ra ?? 0, object.dec ?? 0).map(v => v * 1e6), radius: 1 }),
            visit: jest.fn((object) => {
                map.space.target = object;
                camera.flight = { duration: 5 };
            })
        }
    };
    return map;
}

describe('tours', () => {
    test.each(TOURS.map(tour => [tour.id, tour]))('%s: every stop exists and has a short caption', (id, tour) => {
        const map = createMap();
        const { stops } = planTour(map, tour);
        expect(stops.length).toBeGreaterThan(6);
        for (const stop of stops) {
            stop.go();
            const [object] = map.space.visit.mock.calls.at(-1);
            expect(object).toBeTruthy();
            expect(object.name.startsWith(stop.name)).toBe(true);
            expect(stop.caption.split(' ').length).toBeLessThan(45);
        }
    });

    test('starts at Earth and ends with the galaxy, as asked', () => {
        const names = TOURS[0].stops.map(({ at }) => at.name);
        expect(names[0]).toBe('Earth');
        expect(names).toContain('Sagittarius A*');
    });

    test('leaves out what was destroyed', () => {
        const map = createMap();
        map.arsenal.eaten.add('Venus');
        const tour = TOURS.find(({ id }) => id === 'planets');
        expect(planTour(map, tour).stops).toHaveLength(tour.stops.length - 1);
    });

    test('plays from stop to stop and goes back', () => {
        const map = createMap();
        const player = new Player(map);
        const tour = planTour(map, TOURS[0]);
        player.playTour(tour);
        expect(map.stopKeys).toHaveBeenCalledTimes(1);
        const panel = document.querySelector('.player');
        expect(panel.textContent).toContain('1 of 10');
        player.advance(5 + readingTime(tour.stops[0].caption) - 1);
        expect(player.stop).toBe(0); // the flight takes its time too
        map.space.camera.flight = null;
        const before = map.space.camera.position;
        player.advance(2);
        expect(map.space.camera.position).not.toEqual(before); // circled
        expect(player.stop).toBe(1);
        map.onKeys.forEach(listener => listener('n'));
        expect(player.stop).toBe(2);
        map.onKeys.forEach(listener => listener('b'));
        expect(player.stop).toBe(1);
        player.seek(1);
        player.play();
        expect(player.stop).toBe(9);
        map.onKeys.forEach(listener => listener('escape'));
        expect(map.goBack).toHaveBeenCalled();
        expect(panel.hidden).toBe(true);
    });

    test('keeps its speed when another tour starts in the middle of one', () => {
        const frames = new Map();
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation((draw) => {
            frames.set(frames.size + 1, draw);
            return frames.size;
        });
        jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => frames.delete(id));
        const map = createMap();
        const player = new Player(map);
        player.playTour(planTour(map, TOURS[0]));
        player.playTour(planTour(map, TOURS[1]));
        expect(frames.size).toBe(1);
        expect(player.isPlaying).toBe(true);
        player.close();
        expect(frames.size).toBe(0);
        jest.restoreAllMocks();
    });

    test('the arrow keys on its slider lead from stop to stop', () => {
        const map = createMap();
        const player = new Player(map);
        player.playTour(planTour(map, TOURS[0]));
        const slide = key => player.slider.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
        expect(slide('ArrowRight')).toBe(false);
        expect(player.stop).toBe(1);
        slide('ArrowUp');
        expect(player.stop).toBe(2);
        slide('ArrowLeft');
        expect(player.stop).toBe(1);
        expect(slide('Tab')).toBe(true);
        player.close();
    });

    test('waits until Phobos comes out of the shadow of Mars', () => {
        const start = Date.parse('2026-12-26T00:00:00Z');
        const waits = Array.from({ length: 48 }, (_, i) => findDaylight(solarSystem, { name: 'Phobos', type: 'moon' }, start + i * 600000) - start - i * 600000);
        expect(Math.max(...waits)).toBeGreaterThan(0); // it passes through the shadow
        expect(Math.max(...waits)).toBeLessThan(2 * 3600000);
        expect(findDaylight(solarSystem, { name: 'Mars', type: 'planet' }, start)).toBe(start);
    });
});

describe('pointing', () => {
    test('names the planet, star or constellation in front', () => {
        const map = createMap();
        const earth = map.space.system.find(({ name }) => name === 'Earth');
        map.space.camera.position = earth.position;
        const mars = map.space.system.find(({ name }) => name === 'Mars');
        expect(nameWhatIsThere(map, subtract(mars.position, earth.position))).toMatchObject({ name: 'Mars', text: expect.stringContaining('Planet in Leo') });
        expect(nameWhatIsThere(map, direction(6.7525, -16.7))).toMatchObject({ name: 'Sirius', text: expect.stringContaining('Star in Canis Major') });
        expect(nameWhatIsThere(map, direction(0.4, -30))).toMatchObject({ name: 'Sculptor', object: null });
    });

    test('the telescope follows the phone, and a drag corrects it', () => {
        const date = new Date('2026-12-26T07:00:00Z');
        const earth = solarSystem.getSystem(date).find(({ name }) => name === 'Earth');
        const telescope = new Telescope({ name: 'Denver', latitude: 39.74, longitude: -104.99 }, null, 60, { azimuth: 0, altitude: 30 });
        telescope.hold({ forward: [1, 0, 0], up: [0, 0, 1] });
        const camera = new SpaceCamera();
        telescope.point(camera, date, earth);
        expect(telescope.azimuth).toBeCloseTo(90);
        expect(telescope.altitude).toBeCloseTo(0);
        telescope.turn(-10 * Math.PI / 180, 0);
        telescope.point(camera, date, earth);
        expect(telescope.azimuth).toBeCloseTo(100);
        telescope.isClear = true;
        expect(telescope.isBelowGround([0, 0, -1])).toBe(false);
    });
});
