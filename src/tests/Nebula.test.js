import { NebulaRenderer, axesOfNebula, boxOf, scatterYoungStars } from '../graphics/NebulaRenderer.js';
import { nebulaLook, seedOf } from '../graphics/deepSkyShapes.js';
import { DEEP_SKY_OBJECTS } from '../data/ConstellationData.js';
import { direction, dot, length } from '../utils/Vector.js';

const named = name => DEEP_SKY_OBJECTS.find(object => object.name.startsWith(name));
const nebulae = DEEP_SKY_OBJECTS.filter(({ type }) => type === 'nebula' || type === 'dark');

describe('nebulae with depth', () => {
    test('every nebula has a look that is complete', () => {
        expect(nebulae.length).toBeGreaterThan(15);
        for (const nebula of nebulae) {
            const look = nebulaLook(nebula);
            expect(['gas', 'shell', 'remnant', 'dark']).toContain(look.form);
            expect(look.stretch).toHaveLength(3);
            expect(look.colors.flat().every(Number.isFinite)).toBe(true);
            expect(look.colors.flat()).toHaveLength(9);
            for (const value of [look.angle, look.hollow, look.dust, look.core ?? 0]) expect(Number.isFinite(value)).toBe(true);
        }
        expect(nebulaLook(named('M57')).form).toBe('shell');
        expect(nebulaLook(named('M1 ')).form).toBe('remnant');
        expect(nebulaLook(named('Coal Sack')).form).toBe('dark');
        expect(nebulaLook({ name: 'Your supernova 1', type: 'nebula', kind: 'shell', seed: 3 }).form).toBe('remnant');
    });

    test('its axes are at right angles, and the third one leads away from the Sun', () => {
        for (const nebula of nebulae) {
            const [x, y, z] = axesOfNebula(nebula, 0.7);
            for (const axis of [x, y, z]) expect(length(axis)).toBeCloseTo(1);
            for (const [a, b] of [[x, y], [y, z], [z, x]]) expect(dot(a, b)).toBeCloseTo(0);
            expect(dot(z, direction(nebula.ra, nebula.dec))).toBeCloseTo(1);
        }
    });

    test('what a weapon left behind does not turn or change while a planet carries it along', () => {
        const cloud = { name: 'Your supernova 1', type: 'nebula', seed: 12.3, ra: 3, dec: 10 };
        const later = { ...cloud, ra: 9, dec: -20 };
        expect(axesOfNebula(later)).toEqual(axesOfNebula(cloud));
        expect(seedOf(later)).toBe(seedOf(cloud));
    });

    test('the camera sees another side of it from another place', () => {
        const renderer = Object.create(NebulaRenderer.prototype);
        const nebula = { ...named('M42'), radius: 2 };
        const common = { u_focal: 800, u_resolution: [1000, 800] };
        const from = (right, forward) => renderer.describe({ object: nebula, center: [0, 0, 6] }, common, { right, up: [0, 0, 1], forward }, 1).values;
        const front = from([1, 0, 0], [0, 1, 0]);
        const side = from([0, 1, 0], [-1, 0, 0]);
        expect(side.u_seed).toEqual(front.u_seed);
        expect(length(['u_axisX', 'u_axisY', 'u_axisZ'].map(name => dot(front[name], side[name])))).toBeLessThan(1.1); // 1.73 when nothing turned
    });

    test('a nebula is drawn from inside, but not when it is behind us, tiny or not there yet', () => {
        const renderer = Object.create(NebulaRenderer.prototype);
        const common = { u_focal: 800, u_resolution: [1000, 800] };
        const axes = { right: [1, 0, 0], up: [0, 0, 1], forward: [0, 1, 0] };
        const see = (center, more) => renderer.describe({ object: { ...named('M42'), radius: 2, ...more }, center }, common, axes, 1);
        expect(see([0, 0, 0.1]).values.u_box).toEqual([-1, -1, 1, 1]);
        expect(see([0, 0, -1])).not.toBeNull();
        expect(see([0, 0, -9])).toBeNull();
        expect(see([90, 0, 9])).toBeNull();
        expect(see([0, 0, 9000])).toBeNull();
        expect(see([0, 0, 9], { fade: 0 })).toBeNull();
        expect(see([0, 0, 0]).values.u_axisX.every(Number.isFinite)).toBe(true);
    });

    test('the box around a ball holds all of it', () => {
        const focal = 500;
        for (const center of [[0, 0, 5], [3, -2, 4], [-6, 1, 3], [2, 2, 2.2]]) {
            const [left, bottom, right, top] = boxOf(center, 1.5, focal);
            for (let i = 0; i < 400; i++) {
                const [a, b] = [i * 2.399, Math.acos(1 - 2 * (i + 0.5) / 400)];
                const [x, y, z] = [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b)].map((value, k) => center[k] + value * 1.5);
                if (z <= 0.01) continue;
                expect(x / z * focal).toBeGreaterThanOrEqual(left);
                expect(x / z * focal).toBeLessThanOrEqual(right);
                expect(y / z * focal).toBeGreaterThanOrEqual(bottom);
                expect(y / z * focal).toBeLessThanOrEqual(top);
            }
        }
        expect(boxOf([0, 0, -5], 1, focal)).toBeNull();
    });

    test('young stars keep their places, with the brightest in the middle', () => {
        const stars = scatterYoungStars(100);
        expect(scatterYoungStars(100)).toEqual(stars);
        expect([...stars.slice(0, 3)].map(Math.abs)).toEqual([0, 0, 0]);
        for (let i = 0; i < stars.length; i += 5) expect(length(stars.slice(i, i + 3))).toBeLessThan(1.2);
    });
});
