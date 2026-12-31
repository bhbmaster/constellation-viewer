import { jest } from '@jest/globals';
import { setupGravity } from '../features/Gravity.js';
import { LEVELS } from '../features/GravitySlingshot.js';
import { addPlanet, advance, newSystem, DURATION } from '../features/GravitySystem.js';

const position = ({ bodies }, index) => [bodies[index].x - bodies[0].x, bodies[index].y - bodies[0].y];
const momentum = ({ bodies }) => ['vx', 'vy'].map(key => bodies.reduce((sum, p) => sum + p[key] * p.mass, 0));

describe('the gravity sandbox', () => {
    test('a year returns Earth to within 0.1 percent of its circular orbit and conserves momentum', () => {
        const system = newSystem();
        const start = position(system, 1);
        const before = momentum(system);
        for (let i = 0; i < 12; i++) advance(system, 365.25 / 12);
        const end = position(system, 1);
        expect(Math.hypot(start[0] - end[0], start[1] - end[1])).toBeLessThan(0.001);
        momentum(system).forEach((value, i) => expect(value).toBeCloseTo(before[i], 12));
    });

    test('a solar mass black hole gives planets identical trajectories', () => {
        const original = newSystem('hole', true), changed = newSystem('hole');
        expect(changed.bodies[0].name).toBe('Black hole');
        advance(original, 90);
        advance(changed, 90);
        expect(changed.bodies.slice(1)).toEqual(original.bodies.slice(1));
    });

    test.each([['moons', 1], ['jupiter', 2], ['saturn', 1]])('%s produces measurable drift relative to the control', (mode, i) => {
        const reference = newSystem(mode, true), changed = newSystem(mode);
        for (let j = 0; j < 70; j++) {
            advance(reference, 1);
            advance(changed, 1);
        }
        expect(changed.day).toBeCloseTo(reference.day, 7);
        const a = position(reference, i), b = position(changed, i);
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.000001);
    });

    test('no overlaps or bad inputs, and a planet dropped directly into the Sun merges', () => {
        const system = newSystem();
        expect(addPlanet(system, 1, 0.4, 1, 1)).toBe(false);
        expect(addPlanet(system, 1, NaN, 1, 1)).toBe(false);
        expect(addPlanet(system, 0.25, 0, 1, 0)).toBe(true);
        const before = momentum(system);
        const mass = system.bodies[0].mass;
        for (let i = 0; i < 20; i++) advance(system, 1);
        expect(system.bodies).toHaveLength(2);
        expect(system.bodies[0].mass).toBe(mass + 1);
        momentum(system).forEach((value, i) => expect(value).toBeCloseTo(before[i], 12));
        expect(system.event).toMatch('absorbed');
    });

    test('four planets can last five years, an escape restarts the timer', () => {
        const system = newSystem();
        addPlanet(system, 1.55, 2.3, 1, 1);
        addPlanet(system, 0.7, 4.7, 1, 1);
        addPlanet(system, 2.1, 7.1, 1, 1);
        for (let i = 0; i < 20; i++) advance(system, 100);
        expect(system.held).toBeGreaterThan(DURATION);
        expect(addPlanet(system, 2.48, 1, 1, 1.6)).toBe(true);
        expect(system.held).toBe(0);
        advance(system, 120);
        expect(system.bodies).toHaveLength(5);
        expect(system.event).toMatch('left');
        expect(system.held).toBeLessThan(120);
    });
});

describe('gravity controls', () => {
    let api, close, body;
    const tools = new Map();
    const click = name => [...body.querySelectorAll('button')].find(b => b.textContent === name).click();
    const set = (label, value) => {
        const input = body.querySelector('[aria-label="' + label + '"]');
        input.value = value;
        input.dispatchEvent(new Event(input.type === 'range' ? 'input' : 'change'));
    };
    const stats = () => body.querySelector('.gravity-stats').textContent;
    beforeEach(() => {
        jest.useFakeTimers();
        body = document.createElement('div');
        api = { map: { animated: false }, achieve: jest.fn(), open: jest.fn(), register: f => tools.set(f.id, f) };
        setupGravity(api);
    });
    afterEach(() => {
        close();
        expect(jest.getTimerCount()).toBe(0);
        jest.useRealTimers();
        localStorage.clear();
    });
    test('builder permits repeated additions, pausing, and reset', () => {
        close = tools.get('builder').open(body);
        click('Add planet');
        click('Add planet');
        click('Play');
        jest.advanceTimersByTime(80);
        expect(stats()).toContain('3 planets');
        click('Pause');
        click('Reset');
        jest.advanceTimersByTime(20);
        expect(stats()).toContain('1 planet');
    });
    test('the experiments have a control system and link to the other two simulations', () => {
        close = tools.get('what-if').open(body);
        set('Experiment', 'moons');
        body.querySelector('input[type=checkbox]').click();
        jest.advanceTimersByTime(20);
        expect(stats()).toContain('Original');
        expect(stats()).toContain('Moon shift');
        click('Collide galaxies');
        click('Supernova');
        expect(api.open.mock.calls).toEqual([['collision'], ['supernova']]);
    });
    test('a hit moves to the next gate and awards points with reduced motion enabled', () => {
        close = tools.get('slingshot').open(body);
        click('Hint');
        expect(body.textContent).toContain('16°');
        set('Aim', LEVELS[0].hint.angle);
        click('Launch probe');
        jest.advanceTimersByTime(20);
        expect(stats()).toContain('Best 1000');
        expect(api.achieve).toHaveBeenCalledWith('slingshot', 'Gravity assist');
        click('Next flyby →');
        jest.advanceTimersByTime(20);
        expect(stats()).toContain('Gates 1/4');
        expect(stats()).toContain('Best 0');
    });
});
