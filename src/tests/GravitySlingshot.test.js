import { LEVELS, simulate } from '../features/GravitySlingshot.js';

describe.each(LEVELS)('Gravity slingshot · $name', level => {
    const { gate, planet, hint } = level;
    const fromPlanet = ({ x, y, t }) => Math.hypot(x - planet.x - t * planet.vx, y - planet.y - t * planet.vy);

    test('the suggested shot gains speed, stays clear of the planet and scores a bullseye', () => {
        const { path, outcome, score, closest } = simulate(level, hint.angle, hint.speed);
        const last = path.at(-1);
        expect(path[0]).toEqual({ ...level.start, t: 0, speed: hint.speed });
        expect(path.every((p, i) => !i || p.t > path[i - 1].t)).toBe(true);
        expect(Math.min(...path.map(fromPlanet))).toBeGreaterThan(planet.radius);
        expect(outcome).toBe('hit');
        expect(score).toBe(1000);
        expect(closest).toBeCloseTo(Math.hypot(last.x - gate.x, last.y - gate.y), 8);
        expect(last.speed).toBeGreaterThan(hint.speed);
        const withoutGravity = { ...level, planet: { ...planet, mu: 0 } };
        expect(simulate(withoutGravity, hint.angle, hint.speed).outcome).not.toBe('hit');
    });

    test('a collision stops exactly at the moving surface', () => {
        const { path, outcome, score } = simulate(level);
        expect(outcome).toBe('crash');
        expect(score).toBe(0);
        expect(fromPlanet(path.at(-1))).toBeCloseTo(planet.radius, 8);
    });

    test('a wide shot ends on the boundary without scoring', () => {
        const { path, outcome, score } = simulate(level, 45);
        const { x, y } = path.at(-1);
        expect(outcome).toBe('miss');
        expect(score).toBe(0);
        expect(Math.min(x, y, 100 - x, 72 - y)).toBeCloseTo(0, 8);
    });
});

test('a less accurate shot earns fewer points', () => {
    const shot = simulate(LEVELS[0], 15, 20);
    expect(shot.outcome).toBe('hit');
    expect(shot.score).toBeGreaterThanOrEqual(500);
    expect(shot.score).toBeLessThan(1000);
});

test('entry into the gate counts even if the clock expires before reaching its center', () => {
    const shot = simulate(LEVELS[0], -44, 11);
    expect(shot.path.at(-1).t).toBeCloseTo(10, 8);
    expect(shot.outcome).toBe('hit');
    expect(shot.closest).toBeLessThan(LEVELS[0].gate.radius);
});
