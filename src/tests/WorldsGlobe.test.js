import { jest } from '@jest/globals';
import { createGlobe } from '../features/WorldsGlobe.js';

test('spinning moves texture under fixed lighting and reuses the last frame after a full turn', () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.createRadialGradient.mockReturnValue({ addColorStop: jest.fn() });
    let size, data;
    const buffer = {
        canvas,
        createImageData: width => {
            size = width;
            data = new Uint8ClampedArray(size * size * 4);
            return { data };
        },
        putImageData: jest.fn()
    };
    HTMLCanvasElement.prototype.getContext.mockReturnValueOnce(buffer);
    const draw = createGlobe({ name: 'Test b', radius: 4, temp: 240 }, 64);
    draw(ctx, 20, 40, 60, 0);
    const middle = 4 * (size / 2 * size + size / 2);
    const brightness = index => data[index] + data[index + 1] + data[index + 2];
    const first = data.slice();
    expect(data[3]).toBe(0);
    expect(data[middle + 3]).toBe(255);
    expect(brightness(middle - size * 1.5)).toBeGreaterThan(brightness(middle + size * 1.5));

    draw(ctx, 10, 20, 30, 2 * Math.PI);
    expect(buffer.putImageData).toHaveBeenCalledTimes(1);
    expect(ctx.drawImage).toHaveBeenLastCalledWith(canvas, -30, -30, 60, 60);
    draw(ctx, 10, 20, 30, -Math.PI);
    expect(buffer.putImageData).toHaveBeenCalledTimes(2);
    expect(data.some((value, i) => value !== first[i])).toBe(true);
    expect(brightness(middle - size * 1.5)).toBeGreaterThan(brightness(middle + size * 1.5));
});
