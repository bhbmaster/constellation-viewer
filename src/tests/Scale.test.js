import { jest } from '@jest/globals';
import { SolarSystem } from '../components/SolarSystem.js';
import { ObjectSearch } from '../components/ObjectSearch.js';
import { setupScale } from '../features/Scale.js';
import { encounter, measureBodies, sizeGeometry, supernovaLight } from '../features/ScaleModels.js';
import { PARSEC, LIGHT_YEAR } from '../utils/Units.js';

const system = new SolarSystem().getSystem(new Date('2026-12-30T00:00Z'));
const names = measureBodies(system);

test('comparison uses physical diameters, including the Schwarzschild horizon', () => {
    const d = name => names.find(item => item.name === name).diameter;
    expect(d('Earth')).toBeCloseTo(12756.274, 3);
    expect(d('Jupiter')).toBeCloseTo(142984);
    expect(d('Betelgeuse') / d('Sun')).toBe(764);
    expect(d('M87*')).toBeCloseTo(2 * 2.953 * 6.5e9);
    expect(names.every(item => item.diameter > 0)).toBe(true);
});

test.each([[1, 764], [764, 1], [1, 1], [1, 1e9]])('fitting %f and %f preserves tiny diameters and separation', (a, b) => {
    const { left, right, pixels } = sizeGeometry(a, b, 284, 176, 1);
    expect(left - a * pixels / 2).toBeGreaterThan(0);
    expect(right + b * pixels / 2).toBeLessThan(284);
    expect(left + a * pixels / 2).toBeLessThan(right - b * pixels / 2);
    expect(sizeGeometry(a, b, 284, 176, 2).pixels).toBeCloseTo(2 * pixels);
});

test('encounter conserves the center of mass, and changing the approach changes the closest pass', () => {
    const headOn = encounter(0, 0.8, 0.5, 8);
    const grazing = encounter(2.2, 0.8, 0.5, 8);
    const closest = frames => Math.min(...frames.map(([x, y, u, v]) => Math.hypot(x - u, y - v)));
    expect(closest(headOn)).toBeLessThan(0.15);
    expect(closest(grazing)).toBeGreaterThan(0.8);
    for (const frame of grazing) {
        expect(frame.every(Number.isFinite)).toBe(true);
        expect(frame[0] + frame[2] / 2).toBeCloseTo(0, 5);
        expect(frame[1] + frame[3] / 2).toBeCloseTo(0, 5);
    }
});

test('at 10 pc apparent and absolute magnitudes agree, and twice as far gives one quarter the flux', () => {
    const atTen = supernovaLight(10 * PARSEC / LIGHT_YEAR, -17, 18);
    expect(atTen.magnitude).toBeCloseTo(-17);
    const near = supernovaLight(100, -17, 18);
    expect(near.moons / supernovaLight(200, -17, 18).moons).toBeCloseTo(4);
    expect(near.moons).toBeGreaterThan(supernovaLight(100, -17, 19).moons);
    expect(near.moons).toBeGreaterThan(supernovaLight(100, -17, 0).moons);
});

describe('Discover tools', () => {
    let tools, body, api, dispose;
    const click = text => [...body.querySelectorAll('button')].find(button => button.textContent === text).click();
    beforeEach(() => {
        tools = {};
        body = document.createElement('div');
        api = { register: tool => { tools[tool.id] = tool; }, open: jest.fn(), close: jest.fn(),
            map: { system: () => system, visit: jest.fn(), search: new ObjectSearch() } };
        setupScale(api);
    });
    afterEach(() => dispose?.());
    test('size presets and the five-object lineup can be switched without losing the pair', () => {
        dispose = tools.size.open(body);
        expect(body.textContent).toContain('Jupiter is');
        click('Mixed');
        expect(body.querySelectorAll('.scale-meters > div')).toHaveLength(5);
        click('Compare two');
        click('Sun  /  Betelgeuse');
        expect(body.textContent).toContain('764×');
        click('Swap sides');
        expect(body.querySelector('select').value).toBe('Betelgeuse');
    });
    test('history links reach the matching destinations and simulations', () => {
        dispose = tools.timeline.open(body);
        const chapters = body.querySelectorAll('.scale-chapters button');
        for (const chapter of chapters) {
            chapter.click();
            const visit = [...body.querySelectorAll('button')].find(button => button.textContent.startsWith('Visit '));
            if (visit) {
                visit.click();
                expect(api.map.visit).toHaveBeenLastCalledWith(expect.objectContaining({ name: visit.textContent.slice(6) }));
            }
        }
        click('Collide galaxies');
        expect(api.open).toHaveBeenCalledWith('collision');
    });
    test('supernova can be scrubbed to peak and rewound', () => {
        dispose = tools.supernova.open(body);
        click('Peak light');
        expect(body.textContent).toContain('Day 18');
        expect(body.textContent).toContain('Maximum light');
        click('Rewind');
        expect(body.textContent).toContain('Rising');
    });
    test('switching encounter presets resets the clock and cancels animation', () => {
        dispose = tools.collision.open(body);
        click('Show closest pass');
        expect(body.querySelector('[aria-label="Time"]').valueAsNumber).toBeGreaterThan(0);
        click('Continue');
        expect(body.textContent).toContain('Pause');
        click('Flyby');
        expect(body.querySelector('[aria-label="Time"]').valueAsNumber).toBe(0);
        expect(body.textContent).toContain('Start encounter');
    });
});
