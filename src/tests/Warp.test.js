import { jest } from '@jest/globals';
import { SpaceRenderer } from '../graphics/SpaceRenderer.js';

const axes = { right: [0, 0, 1], up: [0, 1, 0], forward: [1, 0, 0] };

function fly(warpDirection, times) {
    const gl = { blendFunc: jest.fn(), bindVertexArray: jest.fn(), drawArraysInstanced: jest.fn() };
    const sky = { gl, use: jest.fn() };
    const renderer = Object.assign(Object.create(SpaceRenderer.prototype), { sky, programs: {}, warpOffset: [0, 0, 0] });
    for (const time of times) renderer.drawWarp({ axes, warpDirection, warp: 0.7 }, {}, time);
    return sky.use.mock.lastCall[1];
}

test('reverse and sideways trails follow the camera axes while the light field stays in world space', () => {
    const reverse = fly([-1, 0, 0], [0, 0.05]);
    expect(reverse.u_drift[0]).toBeLessThan(0);
    expect(reverse.u_shutter[2]).toBeLessThan(0);
    const sideways = fly([0, 0, 1], [0, 0.05]);
    expect(sideways.u_drift[2]).toBeGreaterThan(0);
    expect(sideways.u_shutter[0]).toBeGreaterThan(0);
    expect(sideways.u_shutter[2]).toBe(0);
});

test('warp drift is independent of frame rate and caps a pause to one simulation step', () => {
    const drift = times => fly(axes.forward, times).u_drift[0];
    expect(drift([0, 0.04, 0.08, 0.08, 0.1])).toBeCloseTo(drift([0, 0.1]), 9);
    expect(drift([0, 60])).toBeCloseTo(drift([0, 0.1]), 9);
});
