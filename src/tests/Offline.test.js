import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { jest } from '@jest/globals';
import { saveCopy, setupOffline } from '../features/Offline.js';

const read = file => readFileSync(path.join(__dirname, '..', file));
const worker = read('sw.js').toString();
const base = 'https://example.org/constellation-viewer/';
const index = base + 'index.html';

function reader() {
    const events = {};
    const snapshot = new Map([[index, 'saved page'], [base + '1/sky.js', 'saved script']]);
    const fetch = jest.fn().mockResolvedValue({ ok: true, body: 'current page' });
    const self = { registration: { scope: base }, addEventListener: (name, listener) => { events[name] = listener; } };
    const caches = {
        match: async (request, { cacheName }) => {
            if (cacheName === base + '#viewer-state') {
                return { json: () => ({ cacheName: base + '#viewer-copy-a' }) };
            }
            return snapshot.get(request.url ?? request);
        }
    };
    runInNewContext(worker, { self, caches, fetch });
    const request = (url, mode = 'navigate', options = {}) => {
        let response;
        events.fetch({
            request: { url, mode, method: 'GET', headers: new Map(), ...options },
            respondWith: result => { response = result; }
        });
        return response;
    };
    return { request, fetch };
}

test('fresh navigation wins, offline or failed navigation falls back to the saved page', async () => {
    const { request, fetch } = reader();
    expect(await request(base)).toEqual({ ok: true, body: 'current page' });
    fetch.mockRejectedValueOnce(new Error('offline'));
    expect(await request(base + '?fresh=1')).toBe('saved page');
    fetch.mockResolvedValueOnce({ ok: false, status: 503 });
    expect(await request(index)).toBe('saved page');
    expect(request(base + 'missing.html')).toBeUndefined();
});

test('exact versioned files work offline, while other projects, updates and satellites pass through', async () => {
    const { request, fetch } = reader();
    const script = base + '1/sky.js';
    expect(await request(script, 'cors')).toBe('saved script');
    expect(request(script, 'cors', { cache: 'reload' })).toBeUndefined();
    expect(request(script, 'cors', { method: 'POST' })).toBeUndefined();
    expect(request('https://example.org/another-app/1/sky.js', 'cors')).toBeUndefined();
    expect(request('https://celestrak.org/NORAD/', 'cors')).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    await request(base + '2/sky.js', 'cors');
    expect(fetch).toHaveBeenCalledTimes(1);
});

test('install paths resolve under a GitHub Pages project and PNG dimensions match the manifest', () => {
    const manifest = JSON.parse(read('manifest.webmanifest'));
    for (const key of ['id', 'scope', 'start_url']) expect(new URL(manifest[key], base).href).toBe(base);
    expect(manifest.display).toBe('standalone');
    for (const { src, sizes } of manifest.icons) {
        const file = read(src);
        expect(file.subarray(1, 4).toString()).toBe('PNG');
        expect(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`).toBe(sizes);
    }
});

test('registration is opt-in and the source preview explains why a download is unavailable', async () => {
    const register = jest.fn();
    setupOffline({ register });
    const entry = register.mock.calls[0][0];
    expect(entry.id).toBe('offline');
    const body = document.createElement('div');
    const close = entry.open(body);
    expect(body.querySelector('.main-button').hidden).toBe(true);
    expect(body.querySelector('[role="status"]').textContent).toMatch(/HTTPS|published/);
    close();
});

describe('transactional offline downloads', () => {
    const root = new URL('./', document.baseURI).href;
    const page = root + 'index.html';
    const state = root + '#viewer-state';
    const old = root + '#viewer-copy-previous';
    const next = root + '#viewer-copy-new';
    const pack = { build: 'edition', shell: '<main></main>', core: ['edition/main.js'], hd: ['textures/mars-8192.webp'],
        coreBytes: 100, hdBytes: 200 };
    let saved;
    let fail;
    const original = ['Request', 'Response', 'caches', 'crypto'].map(key => [key, Object.getOwnPropertyDescriptor(window, key)]);
    const originalWorker = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

    beforeEach(() => {
        saved = new Map([[state, new Map([[page, { json: () => ({ cacheName: old }) }]])], [old, new Map()]]);
        fail = false;
        const cacheAPI = {
            has: name => saved.has(name),
            match: (url, { cacheName }) => saved.get(cacheName)?.get(url),
            keys: () => [...saved.keys()],
            delete: async name => saved.delete(name),
            open: name => {
                if (!saved.has(name)) saved.set(name, new Map());
                const copy = saved.get(name);
                return {
                    addAll(files) {
                        for (const { url } of files) {
                            if (fail && url.endsWith('.webp')) throw new Error('Network failure');
                            copy.set(url, true);
                        }
                    },
                    put: (url, response) => copy.set(url, response)
                };
            }
        };
        const api = {
            caches: cacheAPI,
            crypto: { randomUUID: () => 'new' },
            Request: class { constructor(url) { this.url = url.href; } },
            Response: class { static json(data) { return { json: () => data }; } }
        };
        for (const [key, value] of Object.entries(api)) Object.defineProperty(window, key, { value, configurable: true });
        const registration = { active: { scriptURL: root + 'sw.js' } };
        Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
            register: jest.fn(() => registration), getRegistration: () => registration
        } });
    });

    afterEach(() => {
        for (const [key, originalValue] of original) {
            if (originalValue) Object.defineProperty(window, key, originalValue);
            else delete window[key];
        }
        if (originalWorker) Object.defineProperty(navigator, 'serviceWorker', originalWorker);
        else delete navigator.serviceWorker;
    });

    test.each([true, false])('HD=%s installs only chosen maps, then retires the old copy', async hd => {
        const result = await saveCopy(pack, hd, new AbortController().signal, () => {});
        expect(result.bytes).toBe(hd ? 300 : 100);
        expect(saved.get(next).has(root + pack.hd[0])).toBe(hd);
        expect(saved.get(next).has(page)).toBe(true);
        expect(saved.get(state).get(page).json().cacheName).toBe(next);
        expect(saved.has(old)).toBe(false);
    });

    test('a missing map preserves the old pointer and discards partial downloads', async () => {
        fail = true;
        await expect(saveCopy(pack, true, new AbortController().signal, () => {})).rejects.toThrow('Network failure');
        expect(saved.get(state).get(page).json().cacheName).toBe(old);
        expect(saved.has(next)).toBe(false);
        expect(saved.has(old)).toBe(true);
        expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
    });

    test('cancelling while files arrive leaves a working copy', async () => {
        const session = new AbortController();
        await expect(saveCopy(pack, true, session.signal, () => session.abort())).rejects.toBeTruthy();
        expect(saved.has(next)).toBe(false);
        expect(saved.has(old)).toBe(true);
    });
});
