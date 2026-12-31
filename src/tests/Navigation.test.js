import { jest } from '@jest/globals';
import { Explore } from '../components/Explore.js';
import { setupShare } from '../components/Share.js';
import { setupDiscover } from '../features/Discover.js';
import { setupObservatory } from '../features/Observatory.js';
import { $, addGraphics, click, closePage, openPage, pointer, press, release } from './page.js';

const root = document.documentElement;
const hidden = () => document.body.classList.contains('no-panels');
const active = () => $('fullscreenToggle').getAttribute('aria-pressed');
function fullscreen(on, webkit = false) {
    document[webkit ? 'webkitFullscreenElement' : 'fullscreenElement'] = on ? root : null;
    document.dispatchEvent(new Event(webkit ? 'webkitfullscreenchange' : 'fullscreenchange'));
}

let map, api;
beforeEach(() => {
    map = openPage();
    const explore = new Explore(map);
    setupShare(map, explore);
    api = setupDiscover(map, explore, { isOpen: false }, {}, [setupObservatory]);
    for (const dialog of document.querySelectorAll('dialog')) {
        dialog.showModal = () => { dialog.open = true; };
        dialog.close = () => { dialog.open = false; };
    }
});
afterEach(async () => {
    document.body.classList.remove('no-panels');
    await Promise.resolve();
    delete root.requestFullscreen;
    delete root.webkitRequestFullscreen;
    for (const key of ['fullscreenElement', 'webkitFullscreenElement', 'exitFullscreen', 'webkitExitFullscreen']) delete document[key];
    api.close();
    closePage(map);
});

test('fullscreen keeps controls, hiding controls keeps fullscreen and flight input', async () => {
    addGraphics(map);
    map.toggleSpace();
    press('w');
    root.requestFullscreen = jest.fn(() => fullscreen(true));
    document.exitFullscreen = jest.fn(() => fullscreen(false));
    click('fullscreenToggle');
    expect(active()).toBe('true');
    expect($('fullscreenToggle').getAttribute('aria-label')).toBe('Exit fullscreen');
    expect(hidden()).toBe(false);
    click('hideUi');
    expect(hidden()).toBe(true);
    const hint = document.querySelector('.sky-toast');
    expect(hint.textContent).toContain('Tap the sky');
    expect(hint.hidden).toBe(false);
    expect(document.activeElement).toBe($('showUi'));
    expect(map.space.pressed.has('forward')).toBe(true);
    click('showUi');
    await Promise.resolve();
    expect(hint.hidden).toBe(true);
    expect(document.activeElement).toBe($('hideUi'));
    expect(hidden()).toBe(false);
    release('w');
    click('hideUi');
    pointer('pointerdown', 10, 10);
    pointer('pointerup', 10, 10);
    await Promise.resolve();
    expect(hidden()).toBe(false);
    expect(document.exitFullscreen).not.toHaveBeenCalled();
    click('fullscreenToggle');
    expect(active()).toBe('false');
    expect($('fullscreenToggle').title).toBe('Enter fullscreen');
});

test('WebKit and browser-initiated exits update the icon independently of panel visibility', () => {
    root.webkitRequestFullscreen = jest.fn(() => fullscreen(true, true));
    document.webkitExitFullscreen = jest.fn(() => fullscreen(false, true));
    click('fullscreenToggle');
    expect(active()).toBe('true');
    click('fullscreenToggle');
    expect(document.webkitExitFullscreen).toHaveBeenCalled();
    click('fullscreenToggle');
    press('h');
    fullscreen(false, true);
    expect(active()).toBe('false');
    expect(hidden()).toBe(true);
    press('Escape');
    expect(hidden()).toBe(false);
});

test('immersive mode restores both changes, preserving an already fullscreen view', async () => {
    root.requestFullscreen = jest.fn(() => fullscreen(true));
    document.exitFullscreen = jest.fn(() => fullscreen(false));
    click('settingsButton');
    click('settingsImmersive');
    expect($('settings').open).toBe(false);
    expect(hidden()).toBe(true);
    expect(active()).toBe('true');
    press('h');
    await Promise.resolve();
    expect(active()).toBe('false');
    api.open('fullscreen');
    expect(hidden()).toBe(true);
    fullscreen(false);
    expect(hidden()).toBe(false);
    click('fullscreenToggle');
    api.open('fullscreen');
    click('showUi');
    await Promise.resolve();
    expect(active()).toBe('true');
    expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
});

test('a late browser transition cannot trap a user who already restored the controls', async () => {
    root.requestFullscreen = jest.fn();
    document.exitFullscreen = jest.fn(() => fullscreen(false));
    api.open('fullscreen');
    click('showUi');
    await Promise.resolve();
    fullscreen(true);
    expect(document.exitFullscreen).toHaveBeenCalled();
    expect(active()).toBe('false');
    expect(hidden()).toBe(false);
});

test.each(['missing', 'throw', 'promise', 'event'])('unavailable fullscreen offers a reversible clean view (%s)', async how => {
    if (how === 'throw') root.requestFullscreen = () => { throw new Error('Blocked'); };
    if (how === 'promise') root.requestFullscreen = () => Promise.reject(new Error('Denied'));
    if (how === 'event') root.webkitRequestFullscreen = () => { document.dispatchEvent(new Event('webkitfullscreenerror')); };
    click('fullscreenToggle');
    await Promise.resolve();
    expect(active()).toBe('false');
    expect(hidden()).toBe(true);
    const hint = document.querySelector('.sky-toast');
    expect(hint.textContent).toContain('Tap the sky');
    click('showUi');
    await Promise.resolve();
    expect(hidden()).toBe(false);
    expect(hint.hidden).toBe(true);
});

test('a rejected exit retains the correct label and allows another attempt', async () => {
    fullscreen(true);
    document.exitFullscreen = () => Promise.reject(new Error('Denied'));
    click('fullscreenToggle');
    await Promise.resolve();
    expect(active()).toBe('true');
    expect(hidden()).toBe(false);
    document.exitFullscreen = () => fullscreen(false);
    click('fullscreenToggle');
    expect(active()).toBe('false');
});
