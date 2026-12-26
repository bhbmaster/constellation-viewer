// Tests for MathUtils
import { MathUtils } from '../utils/MathUtils.js';

describe('MathUtils', () => {
    test('brighter stars are drawn larger, within limits', () => {
        const sizes = [-1.5, 0, 1, 2, 3, 4, 5].map(MathUtils.getStarSize);
        expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
        expect(new Set(sizes).size).toBe(sizes.length);
        expect(MathUtils.getStarSize(-30)).toBe(4.6);
        expect(MathUtils.getStarSize(20)).toBe(0.7);
    });

    test('hot stars are bluish and cool stars orange', () => {
        const channels = bv => MathUtils.getStarColor(bv).match(/[0-9A-F]{2}/g).map(hex => parseInt(hex, 16));
        const [rigelRed, , rigelBlue] = channels(-0.2);
        const [betelgeuseRed, , betelgeuseBlue] = channels(1.5);
        expect(rigelBlue).toBeGreaterThan(rigelRed);
        expect(betelgeuseRed).toBeGreaterThan(betelgeuseBlue);
    });

    test('clamp', () => {
        expect([5, -5, 15].map(value => MathUtils.clamp(value, 0, 10))).toEqual([5, 0, 10]);
    });

    test('angle conversion', () => {
        expect(MathUtils.degToRad(180)).toBeCloseTo(Math.PI);
        expect(MathUtils.radToDeg(Math.PI / 2)).toBeCloseTo(90);
    });
});
