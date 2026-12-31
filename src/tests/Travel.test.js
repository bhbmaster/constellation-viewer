import { jest } from '@jest/globals';
import { addGraphics, closePage, openPage } from './page.js';
import { setupTravel } from '../features/Travel.js';
import { chartPosition } from '../features/TravelChart.js';
import { C, arrival, flyFraction, interval, plan, velocity } from '../features/TravelModel.js';
import { KM } from '../utils/Units.js';
import { length } from '../utils/Vector.js';

test('journey presets use kilometres per second and invalid warp is rejected', () => {
    expect([0, 1, 2, 3, 4].map(i => velocity(i))).toEqual([0.25, 17, C / 100, C, 1000 * C]);
    expect(velocity(5, 42)).toBe(42 * C);
    for (const bad of [NaN, Infinity, -1, 0, 1e15]) expect(velocity(5, bad)).toBeNull();
});

test('large time spans keep a meaningful estimate beyond the JS date range', () => {
    expect(interval(3661)).toBe('01:01:01');
    expect(interval(0.08)).toBe('80 ms');
    expect(arrival(new Date(0), 3661)).toContain('01:01:01 UTC');
    expect(arrival(new Date(0), 1e20)).toContain('billion yr');
});

test('a tilted map reveals height, with distant objects clamped to the rim', () => {
    expect(chartPosition([0, 0, 10], 0, 72)).toMatchObject({ x: 160, y: 137 });
    expect(chartPosition([0, 0, 10], Math.PI / 2, 72).y).toBeLessThan(137);
    expect(chartPosition([-800, 0, 0], 0, 72)).toMatchObject({ x: 35, outside: true });
});

describe('timed journeys', () => {
    let map, space, api, tools, body;
    beforeEach(() => {
        map = openPage();
        addGraphics(map);
        space = map.space;
        tools = {};
        body = document.createElement('section');
        document.body.append(body);
        api = { map, register: tool => { tools[tool.id] = tool; }, close: jest.fn(), open: jest.fn() };
        setupTravel(api);
    });
    afterEach(() => {
        space.leave();
        localStorage.removeItem('constellation-viewer.galaxyLocator');
        closePage(map);
    });
    const action = text => [...document.querySelectorAll('.travel-hud button')].find(button => button.textContent === text).click();

    test.each([
        ['metric', '900 km/h', '17 km/s', '299,792.458 km/s'],
        ['imperial', '559.234 mph', '10.563 mi/s', '186,282.397 mi/s']
    ])('%s speed units apply to preset choices and the planned cruise throughout a preview', (units, jet, probe, light) => {
        map.speedUnits = units;
        tools.travel.open(body);
        const engine = body.querySelectorAll('select')[2];
        expect(engine.options[0].text).toContain(jet);
        expect(engine.options[1].text).toContain(probe);
        const planned = light + ' (1 c)';
        expect(body.querySelector('.travel-stats').textContent).toContain(planned);
        body.querySelector('.main-button').click();
        const title = document.querySelector('.travel-title strong');
        expect(title.textContent).toContain('Cruise ' + planned);
        space.journey.advance(0);
        space.journey.advance(12000);
        action('Use real time');
        expect(title.textContent).toContain('Cruise ' + planned);
        action('Return');
    });

    test('custom warp shows grouped decimal light speeds without losing user-entered fractions', () => {
        tools.travel.open(body);
        body.querySelectorAll('select')[2].value = '5';
        const warp = body.querySelector('input[type=number]');
        for (const [speed, label] of [[0.000001, '0.000001'], [123456789.125, '123,456,789.125'], [1e12, '1,000,000,000,000']]) {
            warp.value = speed;
            warp.dispatchEvent(new Event('input'));
            expect(body.querySelector('.travel-stats').textContent).toContain('(' + label + ' c)');
        }
        body.querySelector('.main-button').click();
        expect(document.querySelector('.travel-title strong').textContent).toContain('(1,000,000,000,000 c)');
        action('Return');
    });

    test('straight legs cover the right distance and stay exact at a distant pulsar', () => {
        space.updateWorld();
        const target = map.findObject({ name: 'Crab Pulsar', type: 'pulsar' });
        const route = plan(space, 'Earth', target, C);
        expect(route.total / route.duration).toBeCloseTo(C * KM, 10);
        flyFraction(space.camera, route, 0.5);
        expect(length(space.camera.toward(route.origin)) / route.total).toBeCloseTo(0.5, 6);
        flyFraction(space.camera, route, 1);
        expect(length(space.camera.toward(route.destination))).toBeCloseTo(length(route.endOffset), 14);
        expect(plan(space, 'Earth', { name: 'Earth', type: 'planet' }, C)).toBeNull();
    });

    test('preview pauses, arrives and restores the sky when requested', () => {
        tools.travel.open(body, { object: { type: 'planet', name: 'Mars' } });
        body.querySelector('.main-button').click();
        expect(api.close).toHaveBeenCalled();
        expect(map.selectedObject.name).toBe('Mars');
        expect(space.isLocked).toBe(true);
        const slider = document.querySelector('.travel-hud input[type=range]');
        space.journey.advance(1);
        space.journey.advance(12001);
        expect(slider.value).toBe('5000');
        action('Pause');
        space.journey.advance(18001);
        expect(slider.value).toBe('5000');
        action('Arrive');
        expect(slider.value).toBe('10000');
        expect(document.querySelector('.travel-mode').textContent).toContain('Arrived');
        action('Return');
        expect(space.active).toBe(false);
        expect(space.isLocked).toBe(false);
        expect(map.isLive).toBe(true);
        expect(document.querySelector('.travel-hud')).toBeNull();
    });

    test('real time is measured from the frame clock and disarmed when another mode takes control', () => {
        tools.travel.open(body);
        const selects = body.querySelectorAll('select');
        selects[2].value = '0';
        body.querySelectorAll('.travel-controls button')[1].click();
        const { position, rest } = space.camera;
        space.journey.advance(0);
        space.journey.advance(4000);
        expect(length(space.camera.toward(position).map((v, i) => v + rest[i])) / KM).toBeCloseTo(1, 4);
        window.dispatchEvent(new CustomEvent('viewer:mode', { detail: 'games' }));
        expect(space.journey).toBeNull();
        expect(space.isLocked).toBe(false);
        expect(document.body.classList.contains('travel-active')).toBe(false);
    });

    test('a pinned map remains interactive during ordinary flight', () => {
        const clean = tools.minimap.open(body);
        body.querySelector('input[type=checkbox]').click();
        clean();
        space.enter();
        space.render();
        const pin = document.querySelector('.travel-pin');
        expect(pin.hidden).toBe(false);
        pin.click();
        expect(api.open).toHaveBeenCalledWith('minimap');
    });
});
