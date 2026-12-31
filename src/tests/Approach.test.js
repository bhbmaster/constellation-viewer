import { BodyRenderer } from '../graphics/BodyRenderer.js';
import { SpaceRenderer } from '../graphics/SpaceRenderer.js';
import { StationRenderer } from '../graphics/StationRenderer.js';
import { WonderRenderer } from '../graphics/WonderRenderer.js';
import { CLOUDS, HOLES } from '../space/SpaceView.js';

const axes = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, 1] };

// Inspect the actual draw calls on either side of the old marker cutoffs.
function sample(name, pixels, ratio) {
    const camera = { u_resolution: [1280 * ratio, 800 * ratio], u_focal: 760 * ratio, u_time: 20 };
    const at = radius => [0, 0, radius * 760 / pixels];
    const gl = new Proxy({}, { get: () => () => {} });
    let point = 0;
    let resolved = 0;
    const drawDot = (body, view, density, tint) => { point = Math.max(...tint); };
    const sky = {
        gl, bodies: { drawDot }, bindTexture() {}, bindTarget() {}, use() {},
        drawSprite(program, values) { resolved = values.u_resolved; }
    };
    const target = CLOUDS.find(object => object.name === name);
    if (target) {
        const center = at(target.radius * (target.type === 'pulsar' ? 8 : 1));
        const [item] = new WonderRenderer(sky).describe({ object: target, center }, camera, axes, ratio);
        point = item.dot ? Math.max(...item.dot.tint) : 0;
        resolved = item.values?.u_fade ?? 0;
    } else if (name === 'M87*') {
        const hole = HOLES.find(object => object.name === name);
        const traceHole = (object, center, view, strength) => { resolved = strength; };
        SpaceRenderer.prototype.drawHole.call({ sky, traceHole }, hole, at(hole.radius), camera, ratio);
    } else {
        const body = { name, radius: 1, center: at(1), axes: Object.values(axes), sun: [0, 0, -1], color: '#FFFFFF' };
        if (name === 'ISS') {
            const station = { sky, programs: {}, mesh: () => ({}), shadow: {}, prepareSmooth: () => ({ result: {} }) };
            StationRenderer.prototype.draw.call(station, { ...body, lit: 1 }, camera, ratio);
        } else {
            const renderer = Object.assign(Object.create(BodyRenderer.prototype), { sky, drawDot, programs: {}, maps: { get: () => null } });
            renderer.draw(camera, [body], [], { time: 20, ratio });
        }
    }
    return { point, resolved };
}

test.each([
    ['Moon', 0.8], ['Saturn', 0.8], ['ISS', 1.3], ['Crab Pulsar', 1.2], ['W Ursae Majoris', 1.2], ['M87*', 0.35]
])('%s keeps its point while the model becomes visible', (name, cutoff) => {
    const far = sample(name, cutoff - 0.001, 1);
    expect(far.point).toBeGreaterThan(0);
    expect(far.resolved).toBe(0);
    const next = sample(name, cutoff + 0.001, 1);
    expect(next.point).toBeCloseTo(far.point, 3);
    expect(next.resolved).toBeCloseTo(0, 3);
    const mid = sample(name, cutoff * 1.4, 1);
    expect(mid.point).toBeGreaterThan(0);
    expect(mid.resolved).toBeGreaterThan(0);
    expect(mid.resolved).toBeLessThan(1);
    for (const ratio of [0.5, 2]) expect(sample(name, cutoff * 1.4, ratio)).toEqual(mid);
    expect(sample(name, 10, 1)).toEqual({ point: 0, resolved: 1 });
});
