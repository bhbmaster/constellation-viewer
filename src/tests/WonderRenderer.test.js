import { CLOUD_JETS } from '../data/Wonders.js';
import { WonderRenderer } from '../graphics/WonderRenderer.js';
import { LIGHT_YEAR } from '../utils/Units.js';

const jets = CLOUD_JETS['Centaurus A'];
const source = { axis: [1, 0, 0], radius: 30000 * LIGHT_YEAR, seed: 1 };
const common = { u_focal: 2000, u_resolution: [3200, 2000] };
const distance = 12e6 * LIGHT_YEAR;

test('a distant jet is clipped to its part of the screen or skipped when out of sight', () => {
    const renderer = new WonderRenderer({});
    const describe = center => renderer.jets(jets, { ...source, center }, common);
    expect(describe([distance, 0, distance])).toEqual([]);
    expect(describe([0, 0, -distance])).toEqual([]);
    const [jet] = describe([0, 0, distance]);
    const [left, bottom, right, top] = jet.values.u_box;
    expect(left).toBeCloseTo(-right);
    expect(bottom).toBeCloseTo(-top);
    expect(right).toBeGreaterThan(jets.length * LIGHT_YEAR / distance * common.u_focal * 2 / common.u_resolution[0]);
    expect(top).toBeLessThan(0.02);
});

test('crossing the center of a cloud with jets keeps all shader inputs finite', () => {
    const renderer = new WonderRenderer({});
    const [jet] = renderer.jets(jets, { ...source, center: [0, 0, 0] }, common);
    expect(jet.values.u_box).toEqual([-1, -1, 1, 1]);
    expect(Object.values(jet.values).flat().every(Number.isFinite)).toBe(true);
});

function createSky() {
    return {
        scene: { width: 3200, height: 2000 }, quality: 1,
        gl: { enable: jest.fn(), disable: jest.fn(), blendFunc: jest.fn(), clearColor: jest.fn(), clear: jest.fn() },
        createProgram: jest.fn(() => 'jet'), drawSprite: jest.fn(), programs: { texturedSprite: 'overlay' },
        createTarget: jest.fn((width, height) => ({ width, height })), deleteTarget: jest.fn(),
        bindTarget: jest.fn(), bindTexture: jest.fn()
    };
}

test('a small projected jet on a large display renders directly, without a second framebuffer', () => {
    const sky = createSky();
    const renderer = new WonderRenderer(sky);
    const items = renderer.jets(jets, { ...source, center: [0, 0, distance] }, common);
    renderer.draw(items, common, 2);
    expect(sky.createTarget).not.toHaveBeenCalled();
    expect(sky.drawSprite).toHaveBeenCalledWith('jet', { ...common, ...items[0].values });
});

test('a close flyby uses the smaller framebuffer and reuses it as the jet moves', () => {
    const sky = createSky();
    const renderer = new WonderRenderer(sky);
    for (const z of [1e5, 2e4]) {
        const items = renderer.jets(jets, { ...source, center: [0, 0, z * LIGHT_YEAR] }, common);
        renderer.draw(items, common, 2);
        expect(sky.bindTarget).toHaveBeenLastCalledWith(sky.scene);
    }
    expect(sky.createTarget).toHaveBeenCalledTimes(1);
    const { width, height } = renderer.target;
    expect(width).toBeLessThan(sky.scene.width);
    expect(sky.drawSprite).toHaveBeenCalledWith('jet', expect.objectContaining({ u_resolution: [width, height] }));
});
