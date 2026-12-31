import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as profiles from '../components/Profile.js';
import { ObjectSearch } from '../components/ObjectSearch.js';
import { FIGURES } from '../data/StarMotion.js';
import { birthdayMatches, setupStars } from '../features/Stars.js';
import { buildFigure, projectFigure } from '../features/StarsDepth.js';
import { compareTargets, measureTarget } from '../features/StarsMeasure.js';
import { KM, LIGHT_YEAR, PARSEC } from '../utils/Units.js';
import { closePage, openPage } from './page.js';

const data = name => readFileSync(path.join(__dirname, '../data', name));
const bright = JSON.parse(data('star-profiles.json'));
const faint = JSON.parse(data('faint-profiles.json'));
const bin = data('faint-stars.bin');
const faintStars = Array.from({ length: bin.length / 12 }, (_, i) => ({
    ra: bin.readUInt16LE(i * 12) * 24 / 65535,
    dec: bin.readUInt16LE(i * 12 + 2) * 180 / 65535 - 90,
    mag: bin.readUInt8(i * 12 + 4) / 60 + 5
}));

test('birthday search ranks by emission date and converts percent errors to years', () => {
    const years = n => n * 365.25 * 86400000;
    const star = (id, ly, error) => [id, '', ly * LIGHT_YEAR / PARSEC, error];
    const tables = [[star(1, 18, 10), star(2, 0)], [star(3, 21, 5), star(4, 20, null)]];
    const matches = birthdayMatches(tables, 0, years(20));
    expect(matches.map(s => s.hip)).toEqual([4, 3, 1]);
    expect(matches[0]).toMatchObject({ faint: true, index: 1, uncertainty: null });
    expect(matches[1].uncertainty).toBeCloseTo(1.05);
    expect(matches[1].offset).toBeCloseTo(-1);
    expect(matches[2].offset).toBeCloseTo(2);
    expect(birthdayMatches(tables, years(20), 0)).toEqual([]);
    expect(birthdayMatches(tables, NaN, 1)).toEqual([]);
});

test('all 88 figures have distances and stay inside the viewport when rotated', () => {
    expect(FIGURES).toHaveLength(88);
    for (const figure of FIGURES) {
        const model = buildFigure(figure, bright, faint, faintStars);
        expect(model.known.length).toBeGreaterThanOrEqual(2);
        expect(model.points.every(p => p.hip)).toBe(true);
        for (const [yaw, pitch] of [[0, 0], [5, -5], [90, 0], [-174, 80], [0, 90]]) {
            const { marks } = projectFigure(model, yaw, pitch, 280, 220);
            expect(marks.every(p => p.x > 0 && p.x < 280 && p.y > 0 && p.y < 220)).toBe(true);
        }
    }
});

test('the side view projects actual line-of-sight depth and does not morph the stars', () => {
    const model = buildFigure(FIGURES.find(f => f.constellation.name === 'Orion'), bright);
    const { marks, scale } = projectFigure(model, 90, 0, 600, 400);
    const [a, b] = marks;
    expect((a.x - b.x) / scale).toBeCloseTo(a.xyz[2] - b.xyz[2]);
    expect((a.y - b.y) / scale).toBeCloseTo(b.xyz[1] - a.xyz[1]);
    expect(model.known.at(-1).ly).toBeGreaterThan(1000);
    expect(model.known[0].ly).toBeLessThan(30);
});

test('measurements use Earth directions, physical distance and logarithmic brightness', () => {
    const a = { way: [1, 0, 0], position: [3, 0, 0], radius: 2, magnitude: 0 };
    const b = { way: [0, 1, 0], position: [0, 4, 0], radius: 4, magnitude: 5 };
    expect(compareTargets(a, b)).toEqual({ angle: 90, separation: 5, size: 0.5, brightness: 100 });
    expect(compareTargets(a, {})).toEqual({ angle: null, separation: null, size: null, brightness: null });
});

describe('star tools', () => {
    let body, map, tools, api, cleanup;
    beforeEach(() => {
        map = openPage();
        map.search = new ObjectSearch();
        jest.spyOn(profiles, 'catalog').mockImplementation(async faintTable => faintTable ? faint : bright);
        body = document.createElement('div');
        document.body.append(body);
        tools = new Map();
        api = { map, register: tool => tools.set(tool.id, tool), close: jest.fn(), open: jest.fn() };
        setupStars(api);
    });
    afterEach(() => { cleanup?.(); cleanup = null; closePage(map); });
    const tool = (id, context) => { cleanup = tools.get(id).open(body, context); };
    const click = name => [...body.querySelectorAll('button')].find(b => b.textContent === name).click();

    test('birthday results show uncertainty, navigate to a real star and clear the input', async () => {
        tool('birthday');
        click('Try January 1, 2000');
        await jest.advanceTimersByTimeAsync(1);
        expect(body.querySelectorAll('.stars-match')).toHaveLength(6);
        const first = body.querySelector('.stars-match');
        expect(first.textContent).toContain('±');
        first.click();
        expect(map.selectedObject.type).toBe('star');
        expect(api.close).toHaveBeenCalled();
        cleanup();
        expect(body.querySelector('input[type=date]').value).toBe('');
    });

    test('the figure can rotate and visit a selected star', async () => {
        map.animated = false;
        tool('depth', { object: { type: 'constellation', name: 'Orion' } });
        await jest.advanceTimersByTimeAsync(1);
        click('Side view');
        expect(body.querySelector('[aria-label=Turn]').value).toBe('90');
        click('Show on sky map');
        expect(map.selectedObject.constellation).toBe('Orion');
    });

    test('Earth to Moon gives light seconds and kilometers without an Earth endpoint angle', async () => {
        tool('measure', { pair: ['Earth', 'Moon'].map(s => map.search.findByName(s)) });
        await jest.advanceTimersByTimeAsync(1);
        const values = [...body.querySelectorAll('dd')].map(d => d.textContent);
        expect(values[0]).toBe('Unavailable');
        expect(values[1]).toMatch(/km$/);
        expect(values[2]).toMatch(/^1\.\d+ s$/);
        expect(values[3]).toMatch(/^A × 3/);
        expect(values[4]).toBe('Unknown');
    });

    test('a star radius agrees with its profile and a missing distance remains missing', () => {
        const betelgeuse = map.search.findByName('Betelgeuse');
        const { radius } = measureTarget(map, betelgeuse, bright[betelgeuse.id]);
        expect(radius / KM / 695700).toBeCloseTo(764);
        const unknown = measureTarget(map, betelgeuse, [42, '', null, null, null, null, null, '']);
        expect(unknown.position).toBeUndefined();
        expect(unknown.way).toHaveLength(3);
    });

    test('a catalog number can replace either endpoint and survives a swap', async () => {
        tool('measure');
        const input = body.querySelector('[aria-label="Find object B"]');
        input.value = 'HIP 27989';
        input.dispatchEvent(new Event('input'));
        await jest.advanceTimersByTimeAsync(1);
        click('Betelgeuse');
        await jest.advanceTimersByTimeAsync(1);
        const names = () => [...body.querySelectorAll('.stars-target strong')].map(s => s.textContent);
        expect(names()[1]).toContain('Betelgeuse');
        click('Swap');
        await jest.advanceTimersByTimeAsync(1);
        expect(names()[0]).toContain('Betelgeuse');
        expect(body.querySelector('.stars-target small').textContent).toContain('HIP 27989');
    });

    test('two taps reopen Measure, and cancellation returns the input hook', () => {
        tool('measure');
        const pair = ['Sirius', 'Vega'].map(s => map.search.findByName(s));
        jest.spyOn(map, 'findObjectAt').mockReturnValueOnce(null).mockReturnValueOnce(pair[0]).mockReturnValueOnce(pair[1]);
        click('Pick both on the sky');
        map.onTap({});
        map.onTap({});
        expect(api.open).not.toHaveBeenCalled();
        map.onTap({});
        expect(api.open).toHaveBeenCalledWith('measure', { pair });
        expect(map.onTap).toBeNull();
        click('Pick A');
        window.dispatchEvent(new Event('viewer:mode'));
        expect(map.onTap).toBeNull();
        expect(document.querySelector('.stars-picking')).toBeNull();
    });
});
