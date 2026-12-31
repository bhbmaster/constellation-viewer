import { jest } from '@jest/globals';
import { SkyRenderer } from '../graphics/SkyRenderer.js';
import { BodyRenderer } from '../graphics/BodyRenderer.js';

function renderer() {
    const gl = {
        TEXTURE_2D: 3553, UNPACK_ALIGNMENT: 3317, R8: 33321, RED: 6403, UNSIGNED_BYTE: 5121,
        isContextLost: jest.fn(() => false), createTexture: jest.fn(() => ({})), deleteTexture: jest.fn(), texImage2D: jest.fn(),
        texParameteri: jest.fn(), generateMipmap: jest.fn(), getParameter: jest.fn(() => 4), pixelStorei: jest.fn()
    };
    const sky = Object.assign(new SkyRenderer(null, jest.fn()), { gl, available: true, cloudLimit: 2048, bindTexture: jest.fn() });
    sky.bodies = Object.assign(Object.create(BodyRenderer.prototype), { sky, maps: { get: () => null } });
    return sky;
}

const field = { width: 3, height: 2, data: new Uint8Array([0, 20, 40, 180, 240, 255]) };

test('forecast bytes use a single channel with tight row packing and apply to Earth only', () => {
    const sky = renderer();
    const { gl, bodies } = sky;
    expect(sky.setCloudCover(field)).toBe(true);
    expect(gl.texImage2D).toHaveBeenCalledWith(gl.TEXTURE_2D, 0, gl.R8, 3, 2, 0, gl.RED, gl.UNSIGNED_BYTE, field.data);
    expect(gl.pixelStorei.mock.calls).toEqual([[gl.UNPACK_ALIGNMENT, 1], [gl.UNPACK_ALIGNMENT, 4]]);
    expect(bodies.bindMaps('Earth', 450)).toMatchObject({ u_weather: 8, u_hasWeather: 1 });
    expect(bodies.bindMaps('Venus', 450)).toMatchObject({ u_hasWeather: 0 });
    expect(gl.generateMipmap).toHaveBeenCalledTimes(1);
});

test('reusing, updating and removing a forecast does not leak textures or re-upload the same field', () => {
    const sky = renderer();
    sky.setCloudCover(field);
    sky.setCloudCover(field);
    expect(sky.gl.texImage2D).toHaveBeenCalledTimes(1);
    sky.setCloudCover({ ...field, data: new Uint8Array(6) });
    expect(sky.gl.texImage2D).toHaveBeenCalledTimes(2);
    expect(sky.gl.createTexture).toHaveBeenCalledTimes(1);
    const texture = sky.bodies.weather.texture;
    sky.setCloudCover(null);
    sky.setCloudCover(null);
    expect(sky.gl.deleteTexture.mock.calls).toEqual([[texture]]);
    expect(sky.bodies.bindMaps('Earth', 450).u_hasWeather).toBe(0);
    expect(sky.onChange).toHaveBeenCalledTimes(3);
});

test('invalid forecasts preserve the active texture, and WebGL-free maps reject the upload', () => {
    expect(new SkyRenderer(null).setCloudCover(field)).toBe(false);
    const sky = renderer();
    sky.setCloudCover(field);
    for (const invalid of [{ width: 4096 }, { height: -1 }, { height: 1.5 }, { data: new Uint8Array(5) }, { data: 'abcdef' }]) {
        expect(sky.setCloudCover({ ...field, ...invalid })).toBe(false);
    }
    expect(sky.cloudCover).toBe(field);
    expect(sky.gl.texImage2D).toHaveBeenCalledTimes(1);
});

test('a field requested during context loss is retained without touching the lost GPU', () => {
    const sky = renderer();
    sky.gl.isContextLost.mockReturnValue(true);
    sky.drawSpace({}, 0); // pending frame before the browser dispatches webglcontextlost
    expect(sky.space).toBeUndefined();
    expect(sky.setCloudCover(field)).toBe(true);
    expect(sky.cloudCover).toBe(field);
    expect(sky.gl.texImage2D).not.toHaveBeenCalled();
});
