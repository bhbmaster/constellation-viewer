import { jest } from '@jest/globals';
import { setupComets } from '../features/Comets.js';
import { chart, drawChart, showTrack } from '../features/CometsChart.js';
import { TRACKS } from '../features/CometsData.js';
import { DAY, EARTH_RADIUS, ENCOUNTERS, closest, pointAt, stateAt, tailVectors } from '../features/CometsOrbit.js';
import { dot, length, normalize } from '../utils/Vector.js';
import { KM } from '../utils/Units.js';
import { closePage, openPage } from './page.js';

const find = id => ENCOUNTERS.find(item => item.id === id);

test('every Horizons track has one selectable encounter with a source', () => {
    expect(ENCOUNTERS.map(event => event.id).sort()).toEqual(Object.keys(TRACKS).sort());
    for (const event of ENCOUNTERS) {
        expect(event.url).toMatch(/^https:\/\//);
        expect(event.step).toBeGreaterThan(0);
        expect(event.rows.length).toBeGreaterThan(2);
        expect(event.rows.every(row => row.length === 6 && row.every(Number.isSafeInteger))).toBe(true);
    }
});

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

test.each(ENCOUNTERS)('$id has finite interpolated positions and brackets its closest approaches', event => {
    const middle = event.rows.slice(1).map((_, i) => pointAt(event, event.start + (i + 0.5) * event.step));
    for (const { point, sky, speed, distance } of middle) {
        expect([...point, sky.ra, sky.dec, speed, distance].every(Number.isFinite)).toBe(true);
        expect(distance).toBeGreaterThan(EARTH_RADIUS);
        expect(speed).toBeGreaterThan(0);
    }
    // A window ending before the actual encounter would make a jump button land on an edge.
    for (const sun of event.comet ? [false, true] : [false]) {
        const near = closest(event, sun);
        const radius = sample => sun ? length(sample.point) : sample.distance;
        expect(near).toBeGreaterThan(event.start + 1000);
        expect(near).toBeLessThan(event.end - 1000);
        expect(radius(pointAt(event, near))).toBeLessThanOrEqual(Math.min(...middle.map(radius)));
    }
});

// ESA NEO Coordination Centre close approaches (UTC), and JPL CAD for 2019 OK.
// Distances are converted from nominal geocentric AU to altitude above mean Earth.
test.each([
    ['yu55', '2011-11-08T23:28Z', 318556], ['duende', '2013-02-15T19:25Z', 27700],
    ['halloween', '2015-10-31T17:00Z', 480435], ['florence', '2017-09-01T12:05Z', 7060154],
    ['tc4', '2017-10-12T05:41Z', 43774], ['ok', '2019-07-25T01:21Z', 64984],
    ['qg', '2020-08-16T04:08Z', 2950], ['vt4', '2020-11-13T17:20Z', 376],
    ['bu', '2023-01-27T00:27Z', 3592], ['mk', '2024-06-29T13:48Z', 289050],
    ['an10', '2027-08-07T07:09Z', 383481], ['wn5', '2028-06-26T05:22Z', 242335],
    ['xf11', '2028-10-26T06:42Z', 922856], ['apophis', '2029-04-13T21:45Z', 31640]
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
    ['hyakutake', '1996-05-01'], ['hale', '1997-04-01'], ['mcnaught', '2007-01-12'],
    ['lovejoy', '2015-01-30'], ['wirtanen', '2018-12-12'], ['borisov', '2019-12-08'],
    ['neowise', '2020-07-03'], ['rosetta', '2021-11-02'], ['leonard', '2022-01-03'],
    ['ztf', '2023-01-12'], ['nishimura', '2023-09-17'], ['ponsbrooks', '2024-04-21'],
    ['tsuchinshan', '2024-09-27'], ['atlas', '2025-10-29']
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

test.each(['vt4', 'borisov'])('%s keeps the visitor in view at high zoom on a phone-sized chart', id => {
    const event = find(id);
    const near = closest(event);
    const view = { ...chart(event, near), zoom: 5, pitch: 0.4, yaw: 1.2 };
    const canvas = document.createElement('canvas');
    Object.defineProperties(canvas, { clientWidth: { value: 320 }, clientHeight: { value: 230 } });
    const ctx = canvas.getContext('2d');
    canvas.getContext = () => ctx;
    ctx.createRadialGradient.mockReturnValue({ addColorStop: jest.fn() });
    ctx.createLinearGradient.mockReturnValue({ addColorStop: jest.fn() });
    for (const ms of [event.start, near, event.end]) {
        ctx.fillText.mockClear();
        drawChart(canvas, view, ms, pointAt(event, ms));
        const labels = ctx.fillText.mock.calls.map(([name]) => name);
        expect(labels).toContain(event.name);
        expect(labels).toContainEqual(expect.stringMatching(event.comet ? /^[\d,.]+ AU$/ : /^[\d,.]+ km$/));
    }
    expect(ctx.lineTo.mock.calls.flat().every(Number.isFinite)).toBe(true);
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

describe('encounter picker', () => {
    let map, body, tool, dispose;
    const query = selector => body.querySelector(selector);
    const button = text => [...body.querySelectorAll('button')].find(b => b.textContent === text);
    const click = text => button(text).click();
    const search = value => {
        const input = query('input[type=search]');
        input.value = value;
        input.dispatchEvent(new Event('input'));
    };
    const reset = () => {
        dispose?.();
        body.replaceChildren();
        dispose = null;
    };

    beforeEach(() => {
        map = openPage();
        body = document.createElement('div');
        setupComets({ map, register(feature) { tool = feature; }, notify: jest.fn(), close: reset });
    });
    afterEach(() => {
        reset();
        closePage(map);
    });

    test('a Discover result opens the right pass and search keeps its playhead until the selection changes', () => {
        expect(tool.entries.map(entry => entry.context.encounter).sort()).toEqual(Object.keys(TRACKS).sort());
        const entry = tool.entries.find(entry => entry.context.encounter === 'bu');
        dispose = tool.open(body, entry.context);
        const select = query('select');
        expect(select.value).toBe('bu');
        click('Start');
        search('2023-bu');
        expect(select.options).toHaveLength(1);
        expect(query('input[type=range]').value).toBe('0');
        expect(query('[aria-label="Next encounter"]').disabled).toBe(true);
        expect(button('Closest to Sun').hidden).toBe(true);
        search('C/2022 E3');
        expect(select.value).toBe('ztf');
        expect(button('Closest to Sun').hidden).toBe(false);
        click('Closest to Sun');
        expect(query('output').textContent).toContain('12 Jan 2023');
        click('Plot on sky');
        expect(+map.currentDate).toBe(closest(find('ztf'), true));
        dispose = tool.open(body);
        expect(query('select').value).toBe('ztf');
        expect(query('select').options).toHaveLength(ENCOUNTERS.length);
        expect(query('output').textContent).toContain('12 Jan 2023');
    });

    test('previous and next wrap within filtered results, and an empty search can be reset', () => {
        dispose = tool.open(body);
        const select = query('select');
        query('[data-kind=comets]').click();
        expect([...select.options].every(option => find(option.value).comet)).toBe(true);
        search('Halley');
        const ids = [...select.options].map(option => option.value);
        expect(ids).toHaveLength(3);
        select.value = ids[0];
        select.dispatchEvent(new Event('change'));
        query('[aria-label="Previous encounter"]').click();
        expect(select.value).toBe(ids.at(-1));
        query('[aria-label="Next encounter"]').click();
        expect(select.value).toBe(ids[0]);
        search('2061 Halley');
        expect(select.value).toBe('halley2061');
        click('Play');
        query('[data-kind=asteroids]').click();
        expect(select.options).toHaveLength(0);
        expect(query('.comets-player').hidden).toBe(true);
        expect(query('.comets-empty').hidden).toBe(false);
        click('Reset filters');
        expect(query('[data-kind=all]').getAttribute('aria-pressed')).toBe('true');
        expect(select.options).toHaveLength(ENCOUNTERS.length);
        expect(query('.comets-player').hidden).toBe(false);
        expect(button('Play')).toBeDefined();
        query('[data-kind=asteroids]').click();
        expect([...select.options].every(option => !find(option.value).comet)).toBe(true);
    });

    test('time scrubber, play, switch to asteroid, plot on sky and remove track', () => {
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
    });
});
