import { jest } from '@jest/globals';
import { setupGravity } from '../features/Gravity.js';
import { LEVELS } from '../features/GravitySlingshot.js';
import { addPlanet, advance, centerOf, newSystem, DURATION } from '../features/GravitySystem.js';
import { KM } from '../utils/Units.js';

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

    test('two suns and two Earths orbit a shared midpoint without moving the camera onto one partner', () => {
        for (const mode of ['binary', 'twins']) {
            const experiment = newSystem(mode);
            const separation = Math.hypot(...position(experiment, 1));
            advance(experiment, mode === 'binary' ? 10 : 3);
            const [a, b] = experiment.bodies;
            const { x, y } = centerOf(experiment);
            expect(Math.hypot(...position(experiment, 1)) / separation).toBeCloseTo(1, 3);
            expect(a.x - x).toBeCloseTo(x - b.x, 10);
            expect(a.y - y).toBeCloseTo(y - b.y, 10);
            expect(a.trail.length).toBeGreaterThan(1);
        }
    });

    test('radial free fall ends on impact and preserves the path even during a fast frame', () => {
        const fall = newSystem('fall');
        for (let i = 0; i < 10 && fall.bodies.length > 1; i++) advance(fall, 30);
        expect(fall.event).toBe('Sun absorbed Earth.');
        expect(fall.day).toBeCloseTo(64.6, 0);
        expect(fall.paths[0].trail.length).toBeGreaterThan(5);
    });

    test('an asteroid on a collision course misses Earth with the sideways push', () => {
        const missed = newSystem('deflect'), hit = newSystem('deflect', true);
        let closest = Infinity;
        for (let i = 0; i < 130; i++) {
            advance(missed, 1 / 1440);
            advance(hit, 1 / 1440);
            closest = Math.min(closest, Math.hypot(...position(missed, 1)) / KM);
        }
        expect(hit.event).toContain('absorbed Asteroid');
        expect(closest).toBeGreaterThan(6378);
        expect(closest).toBeLessThan(16000);
        expect(missed.day).toBeCloseTo(hit.day, 9);
    });

    test('the growing Sun absorbs Venus and a slowed comet follows an ellipse', () => {
        const giant = newSystem('giant'), comet = newSystem('comet');
        let closest = Infinity;
        for (let i = 0; i < 365; i++) {
            advance(giant, 1);
            advance(comet, 1);
            closest = Math.min(closest, Math.hypot(...position(comet, 1)));
        }
        expect(giant.event).toBe('Sun absorbed Venus.');
        expect(giant.bodies.map(p => p.name)).toEqual(['Sun', 'Earth', 'Mars']);
        expect(closest).toBeCloseTo(1.8 * 0.36 ** 2 / (2 - 0.36 ** 2), 2);
        expect(Math.hypot(...position(comet, 1))).toBeGreaterThan(1.75);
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
    test('all searchable experiments open directly, render, step both paths and release their animation', () => {
        const tool = tools.get('what-if');
        expect(new Set(tool.entries.map(item => item.context.scenario)).size).toBe(16);
        for (const { context, title } of tool.entries) {
            body.replaceChildren();
            close = tool.open(body, context);
            expect(body.querySelector('[aria-label="Experiment"]').value).toBe(context.scenario);
            expect(body.querySelector('.gravity-picker strong').textContent).toBe(title);
            body.querySelector('input[type=checkbox]').click();
            click('Step');
            jest.advanceTimersByTime(32);
            expect(stats()).toContain('Original overlay');
            expect(stats()).not.toMatch(/NaN|Infinity|· 0 days/);
            close();
            expect(jest.getTimerCount()).toBe(0);
        }
    });
    test('the experiment arrows wrap, an impact stops playback and Replay restarts it', () => {
        close = tools.get('what-if').open(body, { scenario: 'builder' });
        const scene = body.querySelector('[aria-label="Experiment"]');
        expect(scene.value).toBe('hole');
        body.querySelector('[aria-label="Previous experiment"]').click();
        expect(scene.value).toBe('visitor');
        body.querySelector('[aria-label="Next experiment"]').click();
        expect(scene.value).toBe('hole');
        set('Experiment', 'fall');
        set('Simulation speed', '20');
        click('Play');
        jest.advanceTimersByTime(600);
        expect(body.querySelector('.gravity-result').textContent).toBe('Sun absorbed Earth.');
        expect(jest.getTimerCount()).toBe(0);
        click('Replay');
        jest.advanceTimersByTime(64);
        expect(body.querySelector('.gravity-result').textContent).toBe('');
        expect(stats()).toContain('Earth shift');
        click('Pause');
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
