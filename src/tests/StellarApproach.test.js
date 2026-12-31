import { jest } from '@jest/globals';
import { SpaceRenderer } from '../graphics/SpaceRenderer.js';
import { length, lookRotation, normalize, scale } from '../utils/Vector.js';
import { addGraphics, openPage, closePage } from './page.js';

/** Capture the actual point uniforms, plus the surface weight passed on to BodyRenderer. */
function draw(view, bodies) {
    const gl = { bindVertexArray: jest.fn(), drawArrays: jest.fn() };
    const sky = { gl, use: jest.fn(), brightStars: { array: 'bright' }, faintBuffer: { array: 'faint' }, emptyArray: 'sun' };
    const renderer = Object.assign(Object.create(SpaceRenderer.prototype), { sky, programs: {} });
    renderer.drawStars(view, bodies, { u_ratio: view.ratio, u_focal: view.focal * view.ratio }, 0);
    return Object.fromEntries(gl.bindVertexArray.mock.calls.map(([name], i) => [name, sky.use.mock.calls[i][1]]));
}

test('Sirius stays a single bright point across both former handoff distances', () => {
    const map = openPage();
    try {
        addGraphics(map);
        const { space } = map;
        map.animated = false;
        space.enter();
        const { position } = space.locate({ name: 'Sirius', type: 'star' });
        const direction = normalize(position);
        space.camera.rotation = lookRotation(direction, [0, 0, 1]);
        for (const au of [4340, 4320, 4140, 4120, 100]) {
            space.camera.standAt(position, scale(direction, -au));
            space.render();
            const [view] = map.sky.drawSpace.mock.lastCall;
            const bodies = view.bodies.filter(body => body.star)
                .map(body => ({ ...body, center: [0, 0, au] }));
            const { faint, bright } = draw(view, bodies);
            expect(space.marks.filter(({ object }) => object.name === 'Sirius')).toHaveLength(1);
            expect(faint.u_nearIndex).toBe(-1);
            if (au > 100) {
                expect(bright.u_nearIndex).toBe(-1);
                expect(bodies).toHaveLength(0);
            } else {
                expect(bright.u_nearIndex).toBe(0);
                expect(length(bright.u_nearWay)).toBeCloseTo(au);
                const [magnitude, , point] = bright.u_nearLight;
                expect(magnitude).toBeCloseTo(bodies[0].star.mag + 5 * Math.log10(au / length(position)));
                expect(point).toBe(1);
                expect(bodies[0].resolved).toBe(0);
            }
        }
    } finally { closePage(map); }
});

test.each([0.5, 1, 2])('the surface fills the star before glare fades at render ratio %s', ratio => {
    const view = { ratio, focal: 800, position: [1e8, 0, 0], rest: [1e-9, 0, 0] };
    const body = { star: { faintIndex: 0, bv: 0.2 }, radius: 0.01, magnitude: -14, position: [1e8, 0, 1] };
    let lastPoint = 1, lastSurface = 0;
    for (const radius of [0.1, 1, 3, 6, 8, 12, 20, 40]) {
        body.center = [0, 0, body.radius * view.focal / radius];
        const { bright, faint } = draw(view, [body]);
        expect(bright.u_nearIndex).toBe(-1);
        expect(faint.u_nearIndex).toBe(0);
        expect(faint.u_nearWay[0]).toBe(-1e-9);
        const point = faint.u_nearLight[2];
        expect(Math.max(point, body.resolved)).toBe(1);
        expect(point).toBeLessThanOrEqual(lastPoint);
        expect(body.resolved).toBeGreaterThanOrEqual(lastSurface);
        if (radius === 3) expect(body.resolved).toBeCloseTo(0.432);
        if (radius === 12) expect(point).toBeCloseTo(0.606);
        lastPoint = point;
        lastSurface = body.resolved;
    }
    expect(lastPoint).toBe(0);
    expect(lastSurface).toBe(1);
});

test('a distant Sun has one point profile on either side of magnitude −10 and none in an eclipse view', () => {
    const view = { ratio: 1, focal: 700, position: [0, 0, -4600], rest: [0, 0, 0] };
    const body = { name: 'Sun', radius: 0.00465, position: [0, 0, 0], center: [0, 0, 4600] };
    for (const magnitude of [-9.99, -10.01]) {
        const { sun } = draw(view, [{ ...body, magnitude }]);
        expect(sun.u_nearLight).toEqual([magnitude, 0.65, 1]);
    }
    expect(draw(view, [{ ...body, bare: true }]).sun).toBeUndefined();
});
