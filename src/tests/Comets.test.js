import { jest } from '@jest/globals';
import { setupComets } from '../features/Comets.js';
import { chart, showTrack } from '../features/CometsChart.js';
import { DAY, EARTH_RADIUS, ENCOUNTERS, closest, pointAt, stateAt, tailVectors } from '../features/CometsOrbit.js';
import { dot, length, normalize } from '../utils/Vector.js';
import { KM } from '../utils/Units.js';
import { closePage, openPage } from './page.js';

const find = id => ENCOUNTERS.find(item => item.id === id);

test.each(ENCOUNTERS.map(e => [e.id]))('%s stays inside the supplied encounter window and reproduces each JPL sample', id => {
    const event = find(id);
    expect(stateAt(event, event.start - 1)).toBeNull();
    expect(stateAt(event, event.end + 1)).toBeNull();
    expect(stateAt(event, NaN)).toBeNull();
    for (let i = 0; i < event.rows.length; i++) {
        const { position, velocity } = stateAt(event, event.start + i * event.step);
        const error = [...position, ...velocity].map((v, j) => Math.abs(v - event.rows[i][j] * 1e-10));
        expect(Math.max(...error)).toBeLessThan(1e-12);
    }
});

test.each([
    ['apophis', '2029-04-13T21:45Z', 31640], ['qg', '2020-08-16T04:08Z', 2950],
    ['mk', '2024-06-29T13:48Z', 289050], ['duende', '2013-02-15T19:25Z', 27700]
])('%s closest approach agrees with known altitude above Earth and encounter time', (id, date, altitude) => {
    const event = find(id);
    const near = closest(event);
    expect(Math.abs(near - Date.parse(date))).toBeLessThan(120000);
    const position = pointAt(event, near);
    expect(Math.abs((position.distance - EARTH_RADIUS) / KM - altitude)).toBeLessThan(100);
    const view = chart(event, near);
    expect(dot(view.right, view.up)).toBeCloseTo(0);
    expect(dot(view.up, position.point)).toBeCloseTo(position.distance, 8);
    expect(view.orbit).toHaveLength(0);
});

test.each([
    ['halley1910', '1910-04-20'], ['halley1986', '1986-02-09'], ['halley2061', '2061-07-28'],
    ['hale', '1997-04-01'], ['neowise', '2020-07-03'], ['tsuchinshan', '2024-09-27'], ['atlas', '2025-10-29']
])('%s reaches perihelion near the expected date and the ion tail always points out', (id, date) => {
    const event = find(id);
    const near = closest(event, true);
    expect(Math.abs(near - Date.parse(date) - DAY / 2)).toBeLessThan(DAY / 2);
    for (const ms of [event.start, near, event.end]) {
        const { point } = pointAt(event, ms);
        const { ion, drift } = tailVectors(event, ms, point);
        expect(dot(normalize(point), normalize(ion))).toBeCloseTo(1);
        expect(length(drift)).toBeGreaterThan(0);
    }
});

test('sky track follows the map clock and disappears outside its encounter', () => {
    const event = find('halley1986');
    const map = { currentDate: new Date(event.start), addLabel: jest.fn(), project: () => ({ x: 30, y: 50 }),
        ctx: document.createElement('canvas').getContext('2d') };
    const paint = showTrack(map, event);
    map.ctx.createRadialGradient.mockReturnValue({ addColorStop: jest.fn() });
    map.ctx.createLinearGradient.mockReturnValue({ addColorStop: jest.fn() });
    paint();
    expect(map.addLabel.mock.calls[0][0]).toBe('Halley');
    map.currentDate = new Date(event.end + 1);
    paint();
    expect(map.addLabel).toHaveBeenCalledTimes(1);
});

test('time scrubber, play, switch to asteroid, plot on sky and remove track', () => {
    const map = openPage();
    const body = document.createElement('div');
    let tool, dispose;
    const api = { map, register(feature) { tool = feature; }, notify: jest.fn(), close() { dispose(); body.replaceChildren(); } };
    const click = text => [...body.querySelectorAll('button')].find(b => b.textContent === text).click();
    try {
        setupComets(api);
        dispose = tool.open(body);
        const input = body.querySelector('input[type=range]');
        click('Start');
        expect(+input.value).toBe(0);
        click('Play');
        jest.advanceTimersByTime(80);
        expect(+input.value).toBeGreaterThan(0);
        input.value = 2500;
        input.dispatchEvent(new Event('input'));
        jest.advanceTimersByTime(80);
        expect(+input.value).toBe(2500);
        const select = body.querySelector('select');
        select.value = 'apophis';
        select.dispatchEvent(new Event('change'));
        expect(body.querySelector('output').textContent).toContain('13 Apr 2029');
        click('Plot on sky');
        expect(+map.currentDate).toBe(closest(find('apophis')));
        expect(map.drawSmallBodies).toEqual(expect.any(Function));
        expect(map.zoom).toBe(3);
        dispose = tool.open(body);
        click('Clear sky track');
        expect(map.drawSmallBodies).toBeNull();
    } finally {
        dispose?.();
        closePage(map);
    }
});
