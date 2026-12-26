import { GALAXY_POLE, inGalaxy, insideGalaxy, scatterStars } from '../graphics/GalaxyRenderer.js';
import { SurfaceMaps } from '../graphics/SurfaceMaps.js';
import { readdirSync } from 'node:fs';
import { LIGHT_YEAR } from '../utils/Units.js';
import { scale } from '../utils/Vector.js';

const THOUSAND = 1000 * LIGHT_YEAR;

describe('our galaxy', () => {
    test('the Sun lies inside the disk, 26,700 light years from the center', () => {
        const [x, y, z] = inGalaxy([0, 0, 0]);
        expect(Math.hypot(x, y, z)).toBeCloseTo(26.7);
        expect(Math.abs(z)).toBeLessThan(0.1);
        expect(insideGalaxy([0, 0, 0])).toBe(1);
    });

    test('the way out leads along the pole', () => {
        const up = height => insideGalaxy(scale(GALAXY_POLE, height * THOUSAND));
        expect(up(0.1)).toBeCloseTo(1);
        expect(up(0.8)).toBeGreaterThan(0.2);
        expect(up(0.8)).toBeLessThan(0.8);
        expect(up(2)).toBe(0);
    });

    test('made-up stars fill a flat disk and are the same on every visit', () => {
        const stars = scatterStars(2000);
        expect(scatterStars(2000)).toEqual(stars);
        let far = 0;
        for (let i = 0; i < stars.length; i += 5) {
            expect(Math.hypot(stars[i], stars[i + 1])).toBeLessThan(75);
            if (Math.abs(stars[i + 2]) > 3) far++;
        }
        expect(far).toBeLessThan(200);
    });
});

describe('surface maps', () => {
    const createGl = () => new Proxy({}, {
        get: (target, name) => {
            if (name === 'getParameter') return () => 16384;
            if (name === 'getExtension') return () => null;
            if (name === 'isContextLost') return () => false;
            return /^[A-Z]/.test(String(name)) ? 1 : jest.fn(() => ({}));
        }
    });
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    let asked;

    beforeEach(() => {
        asked = [];
        globalThis.fetch = jest.fn(async (url) => {
            const file = String(url).split('/').pop();
            asked.push(file);
            return { ok: true, blob: async () => file };
        });
        globalThis.createImageBitmap = jest.fn(async file => ({ width: Number(/\d+/.exec(file)?.[0] ?? 4096), close() {} }));
    });
    afterEach(() => {
        delete globalThis.fetch;
        delete globalThis.createImageBitmap;
    });

    test('load only when a body is large enough, the small one first', async () => {
        const maps = new SurfaceMaps(createGl(), () => {});
        expect(maps.get('mars', 5)).toBeNull();
        expect(asked).toEqual([]);
        expect(maps.get('mars', 100)).toBeNull();
        await settle();
        expect(maps.get('mars', 100).texture).toBeTruthy();
        maps.get('mars', 700);
        await settle();
        maps.get('mars', 2500);
        await settle();
        expect(asked).toEqual(['mars-2048.webp', 'mars-4096.webp', 'mars-8192.webp']);
    });

    test('a missing file is not asked for again and again', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        globalThis.fetch = jest.fn(async () => ({ ok: false, status: 404 }));
        const maps = new SurfaceMaps(createGl(), () => {});
        for (let i = 0; i < 3; i++) {
            maps.get('io', 100);
            await settle();
        }
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);
        expect(console.warn).toHaveBeenCalledTimes(1);
        maps.get('io', 100, performance.now() + 31000); // the network may be back
        await settle();
        expect(globalThis.fetch).toHaveBeenCalledTimes(2);
        console.warn.mockRestore();
    });

    test('large maps out of view are forgotten', async () => {
        const maps = new SurfaceMaps(createGl(), () => {});
        maps.get('moon', 100, 0);
        await settle();
        maps.get('moon', 900, 10);
        await settle();
        maps.get('io', 100, 60000);
        expect(maps.maps.has('moon')).toBe(false);
    });

    test('every size that can be asked for exists', async () => {
        const files = readdirSync('src/textures');
        const maps = new SurfaceMaps(createGl(), () => {});
        const names = [...new Set(files.map(file => file.replace(/(-\d+)?\.\w+$/, '')))];
        expect(names.length).toBeGreaterThan(20);
        for (const name of names) {
            for (const pixels of [100, 900, 5000]) {
                maps.get(name, pixels);
                await settle();
            }
        }
        for (const file of asked) expect(files).toContain(file);
        expect([...new Set(asked)].sort()).toEqual([...files].sort());
    });
});
