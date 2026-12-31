import { jest } from '@jest/globals';
import { cloudMask, loadCloudWeather, CLOUD_SOURCE } from '../features/CloudWeather.js';

test('transparent clear regions and gray forecast levels map to cloud cover in scanline order', () => {
    expect([...cloudMask(new Uint8ClampedArray([
        255, 255, 255, 0, 32, 32, 32, 255, 143, 143, 143, 255, 254, 254, 254, 255
    ]))]).toEqual([0, 0, 128, 255]);
    expect(() => cloudMask(new Uint8Array(80))).toThrow('Incomplete');
    expect(() => cloudMask([0, 0, 0, 0, 190, 0, 0, 255, 254, 254, 254, 255])).toThrow('palette');
});

describe('GeoMet cloud forecast', () => {
    const now = new Date('2026-12-31T23:42:12Z');
    let bitmap;
    beforeEach(() => {
        jest.resetModules();
        jest.useFakeTimers({ now });
        bitmap = { width: 2048, height: 1024, close: jest.fn() };
        globalThis.fetch = jest.fn(async () => ({
            ok: true, headers: { get: () => 'image/png' }, blob: async () => new Blob()
        }));
        globalThis.createImageBitmap = jest.fn(async () => bitmap);
    });
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        delete globalThis.fetch;
        delete globalThis.createImageBitmap;
    });

    test('one anonymous north-up world request per hour with the correct forecast time at midnight', async () => {
        const { loadCloudWeather: load } = await import('../features/CloudWeather.js');
        const data = new Uint8ClampedArray(2048 * 1024 * 4);
        data.fill(255, data.length / 2);
        jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            drawImage: jest.fn(), getImageData: () => ({ data })
        });
        const map = await load();
        const [url, options] = fetch.mock.calls[0];
        expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
        const params = new URL(url).searchParams;
        expect(params.get('TIME')).toBe('2026-12-31T23:00:00Z');
        expect(params.get('CRS')).toBe('CRS:84');
        expect(params.get('BBOX')).toBe('-180,-90,180,90');
        expect(map.width).toBe(2048);
        expect(map.height).toBe(1024);
        expect(map.data).toBeInstanceOf(Uint8Array);
        expect(map.data).toHaveLength(map.width * map.height);
        expect(map.data[0]).toBe(0);
        expect(map.data.at(-1)).toBe(255);
        expect(map.time).toBe(Date.parse(params.get('TIME')));
        expect(map.source).toBe(CLOUD_SOURCE);
        expect(bitmap.close).toHaveBeenCalledTimes(1);
        expect(await load()).toBe(map);
        expect(fetch).toHaveBeenCalledTimes(1);
        jest.setSystemTime(new Date('2027-01-01T00:00:00Z'));
        await load();
        expect(new URL(fetch.mock.calls[1][0]).searchParams.get('TIME')).toBe('2027-01-01T00:00:00Z');
    });

    test('XML service errors and malformed images leave the fallback in place and allow a retry', async () => {
        fetch.mockResolvedValueOnce({ ok: true, headers: { get: () => 'text/xml' } });
        await expect(loadCloudWeather()).rejects.toThrow('unavailable');
        expect(createImageBitmap).not.toHaveBeenCalled();
        bitmap.width = 12;
        await expect(loadCloudWeather()).rejects.toThrow('dimensions');
        expect(bitmap.close).toHaveBeenCalledTimes(1);
    });

    test('cancelling the layer aborts pending work and clears the deadline', async () => {
        const controller = new AbortController();
        fetch.mockImplementationOnce((url, { signal }) => new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('cancelled')));
        }));
        const task = loadCloudWeather({ signal: controller.signal });
        controller.abort();
        await expect(task).rejects.toThrow('cancelled');
        await expect(loadCloudWeather({ signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(0);
    });
});
