import { setupCinema } from '../features/Cinema.js';
import { addFrame, decodeFilm, encodeFilm, frameAt, parseFilm, sample, showFrame } from '../features/CinemaPath.js';
import { addGraphics, closePage, openPage } from './page.js';

const time = Date.UTC(2026, 11, 26);
const film = () => ({
    title: 'Orion → Earth',
    captions: [[0, 'Look ✨ <b>toward</b> Earth']],
    frames: [[0, time, 23.95, 30, 1], [9000, time + 9000, 0.05, 20, 4]]
});

test('interpolates through 0h and zooms by equal ratios', () => {
    const middle = frameAt(film().frames, 4500);
    expect(middle[2]).toBeCloseTo(0, 6);
    expect(middle[3]).toBe(25);
    expect(middle[4]).toBe(2);
    expect(middle[1]).toBe(time + 4500);
});

test('a parked camera keeps the full duration without repeating every sample', () => {
    const frames = [];
    for (let i = 0; i < 100; i++) addFrame(frames, [i * 125, time, 3, 4, 5]);
    expect(frames).toEqual([[0, time, 3, 4, 5], [12375, time, 3, 4, 5]]);
});

test('camera track links preserve multilingual text, and invalid data is rejected', async () => {
    expect(await decodeFilm(await encodeFilm(film()))).toEqual(film());
    expect(await decodeFilm('%zz')).toBeNull();
    expect(await decodeFilm('zAAA')).toBeNull();
    expect(await decodeFilm('null')).toBeNull();
    for (const change of [
        a => { a.frames[1][0] = 0; },
        a => { a.frames[1][2] = 25; },
        a => { a.frames[0][4] = 90000; },
        a => { a.frames[0][2] = null; },
        a => { a.captions[0][1] = 'x'.repeat(141); },
        a => { a.frames[1] = [500, time, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1]; }
    ]) {
        const data = film();
        change(data);
        expect(parseFilm(data)).toBeNull();
    }
});

describe('cinematic tools', () => {
    let map, api, body, features;
    const click = text => [...document.querySelectorAll('button')].find(b => b.textContent === text).click();
    const dialog = HTMLDialogElement.prototype;
    const nativeShow = dialog.showModal, nativeClose = dialog.close;
    beforeEach(() => {
        dialog.showModal = function () { this.open = true; };
        dialog.close = function () { this.open = false; };
        localStorage.clear();
        map = openPage();
        addGraphics(map);
        map.animated = false;
        body = document.createElement('div');
        document.body.append(body);
        features = {};
        api = {
            register: f => { features[f.id] = f; },
            open: (id, context) => { body.replaceChildren(); features[id].open(body, context); },
            close: () => body.replaceChildren(), notify: jest.fn(),
            player: { close() {} }, explore: { close() {} }, map
        };
        setupCinema(api);
    });
    afterEach(() => {
        window.dispatchEvent(new CustomEvent('viewer:mode', { detail: 'games' }));
        dialog.showModal = nativeShow;
        dialog.close = nativeClose;
        localStorage.clear();
        closePage(map);
    });

    test('keeps tiny offsets near a pulsar and makes a hard cut between space and the map', () => {
        const first = sample(map, 0);
        map.visit(map.findObject({ name: 'Crab Pulsar', type: 'pulsar' }));
        const { camera } = map.space;
        const position = camera.position;
        camera.standAt(position, [1e-11, 0, 0]);
        const from = sample(map, 100);
        camera.standAt(position, [3e-11, 0, 0]);
        const to = sample(map, 200);
        expect(parseFilm({ ...film(), frames: [first, from, to] })).toBeTruthy();
        expect(frameAt([first, from], 55)).toBe(first);
        showFrame(map, frameAt([from, to], 150));
        expect(camera.toward(position)[0]).toBeCloseTo(-2e-11, 15);
        showFrame(map, first);
        expect(map.space.active).toBe(false);
    });

    test('camera tracks retain angle changes and keep the original framing of old recordings', async () => {
        map.space.enter();
        map.flightFov = 20;
        const a = sample(map, 0);
        map.flightFov = 110;
        const b = sample(map, 1000);
        const clip = { title: 'Zoom', frames: [a, b], captions: [] };
        expect(await decodeFilm(await encodeFilm(clip))).toEqual(clip);
        showFrame(map, frameAt(clip.frames, 500));
        expect(map.space.flightFov).toBe(65);
        const old = { ...clip, frames: clip.frames.map(f => f.slice(0, 13)) };
        expect(parseFilm(old)).toEqual(old);
        showFrame(map, frameAt(old.frames, 200));
        expect(map.space.flightFov).toBe(55.5);
        expect(map.flightFov).toBe(110);
        expect(parseFilm({ ...clip, frames: [a, [...b.slice(0, 13), 180]] })).toBeNull();
    });

    test('a movie restores the original temporary lens and leaves the viewer preference alone', () => {
        map.space.enter();
        map.flightFov = 80;
        map.space.viewFov = 30;
        const frames = [sample(map, 0), sample(map, 1000)];
        map.space.viewFov = 95;
        api.open('cinema', { film: { title: 'View', frames, captions: [] } });
        click('Watch');
        jest.advanceTimersByTime(32);
        expect(map.space.flightFov).toBe(30);
        document.querySelector('.cinema-track button:last-child').click();
        expect(map.space.flightFov).toBe(95);
        map.space.leave();
        expect(map.space.flightFov).toBe(80);
    });

    test('records an actual map pan and reopens an editable, locally saved tour', () => {
        api.open('cinema');
        click('Record path');
        jest.advanceTimersByTime(140);
        map.panBy(10, 8);
        jest.advanceTimersByTime(140);
        click('Stop');
        click('Add caption');
        const caption = document.querySelector('[aria-label="Caption"]');
        caption.value = 'Welcome home';
        caption.dispatchEvent(new Event('input'));
        click('Save here');
        const [saved] = JSON.parse(localStorage.getItem('cinema-v1'));
        expect(saved.captions).toEqual([[0, 'Welcome home']]);
        expect(saved.frames[0][2]).not.toEqual(saved.frames.at(-1)[2]);
        expect(saved.frames.at(-1)[0]).toBe(280);
        expect(saved).not.toHaveProperty('home');
    });

    test('a shared tour cannot overwrite a local tour with the same title', async () => {
        const original = film(), incoming = { ...film(), captions: [] };
        api.open('cinema', { film: original });
        click('Save here');
        const url = location.href;
        try {
            window.history.replaceState(null, '', '#cinema=' + await encodeFilm(incoming));
            window.dispatchEvent(new Event('hashchange'));
            await Promise.resolve();
            const title = body.querySelector('[aria-label="Tour title"]');
            expect(title.value).toBe(original.title + ' 2');
            click('Save here');
            title.value = original.title;
            title.dispatchEvent(new Event('input'));
            click('Save here');
            expect(api.notify).toHaveBeenLastCalledWith(expect.stringContaining('already'));
            expect(JSON.parse(localStorage.getItem('cinema-v1'))).toEqual([{ ...incoming, title: original.title + ' 2' }, original]);
            click(original.title + ' · 0:09');
            click('Add caption');
            click('Save here');
            expect(JSON.parse(localStorage.getItem('cinema-v1'))[1].captions).toHaveLength(2);
        } finally {
            window.history.replaceState(null, '', url);
        }
    });

    test('an invalid recording is never saved or shared as a playable tour', () => {
        const invalid = film();
        invalid.frames[1] = [9000, time, 2e16, 0, 0, 0, 0, 0, 1, 0, 0, 0, -1];
        api.open('cinema', { film: invalid });
        click('Save here');
        expect(localStorage.getItem('cinema-v1')).toBeNull();
        expect(api.notify).toHaveBeenCalledWith(expect.stringContaining('cannot be reopened'));
        click('Share link');
        expect(api.notify).toHaveBeenCalledTimes(2);
        expect(body.querySelector('[aria-label="Tour link"]')).toBeNull();
    });

    test('saving keeps other tabs’ tours and refuses stale edits and deletes', () => {
        const original = film(), other = { ...film(), title: 'From another tab' };
        const read = () => JSON.parse(localStorage.getItem('cinema-v1'));
        api.open('cinema', { film: original });
        localStorage.setItem('cinema-v1', JSON.stringify([other]));
        click('Save here');
        expect(read()).toEqual([original, other]);
        click('Delete');
        const changed = { ...original, captions: [] };
        localStorage.setItem('cinema-v1', JSON.stringify([changed, other]));
        click('Confirm');
        expect(api.notify).toHaveBeenLastCalledWith(expect.stringContaining('another tab'));
        expect(read()).toEqual([changed, other]);
        click('Save here');
        expect(api.notify).toHaveBeenLastCalledWith(expect.stringContaining('new title'));
        expect(read()).toEqual([changed, other]);
        const title = body.querySelector('[aria-label="Tour title"]');
        title.value = 'Recovered draft';
        title.dispatchEvent(new Event('input'));
        click('Save here');
        expect(read()).toEqual([{ ...original, title: title.value }, changed, other]);
    });

    test('a failed storage write keeps the tour on the shelf for this session', () => {
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
        api.open('cinema', { film: film() });
        click('Save here');
        expect(api.notify).toHaveBeenCalledWith(expect.stringContaining('temporary'));
        api.open('cinema');
        expect(body.textContent).toContain('This tab only');
        click(film().title + ' · 0:09');
        expect(body.querySelector('[aria-label="Caption"]').value).toBe(film().captions[0][1]);
    });

    test('replays captions as text, seeks and exits to the starting position', () => {
        const before = map.viewCenter;
        api.open('cinema', { film: film() });
        click('Watch');
        jest.advanceTimersByTime(32);
        const slider = document.querySelector('.cinema-track input');
        slider.value = 4500;
        slider.dispatchEvent(new Event('input'));
        expect(map.viewCenter.dec).toBe(25);
        expect(document.querySelector('.cinema-words span').textContent).toContain('<b>');
        expect(document.querySelector('.cinema-words b')).toBeNull();
        document.querySelector('.cinema-track button:last-child').click();
        expect(map.viewCenter).toEqual(before);
        expect(document.querySelector('.cinema-stage')).toBeNull();
        expect(document.querySelector('.cinema-captions')).toBeTruthy();
    });

    test('screensaver flies automatically, hides panels and yields to another mode', () => {
        map.sound = { settings: { on: false, ambience: false }, update: jest.fn() };
        api.open('screensaver');
        body.querySelectorAll('input')[1].click();
        click('Start screensaver');
        expect(map.space.target.name).toBe('Saturn');
        expect(map.sound.settings).toEqual({ on: true, ambience: true });
        expect(document.body.classList.contains('no-panels')).toBe(true);
        expect(map.showOrbits).toBe(false);
        window.dispatchEvent(new CustomEvent('viewer:mode', { detail: 'travel' }));
        expect(map.space.active).toBe(false);
        expect(map.sound.settings).toEqual({ on: false, ambience: false });
        expect(document.body.classList.contains('no-panels')).toBe(false);
        expect(map.showOrbits).toBe(true);
    });
});
