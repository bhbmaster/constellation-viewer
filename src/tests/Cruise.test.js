import { $, addGraphics, change, click, closePage, openPage, pointer, press, release } from './page.js';
import { Explore } from '../components/Explore.js';
import { setupShare } from '../components/Share.js';
import { LIGHT_YEAR } from '../utils/Units.js';
import { dot, length } from '../utils/Vector.js';

let map, space, camera, cruise;
const pad = move => document.querySelector(`[data-move="${move}"]`);
const tick = (ms = 64) => jest.advanceTimersByTime(ms);
function tap(move) {
    pad(move).dispatchEvent(new Event('pointerdown'));
    tick();
    pad(move).dispatchEvent(new Event('pointerup'));
}

// Look along -Z toward the Sun, with enough room to accelerate in either direction.
function startAt(z) {
    space.jumpTo({ position: [0, 0, z], rotation: [0, 0, 0, 1] });
    space.render();
}

beforeEach(() => {
    map = openPage();
    addGraphics(map);
    map.isLive = false;
    space = map.space;
    ({ camera, cruise } = space);
    startAt(2 * LIGHT_YEAR);
});

afterEach(() => {
    space.leave();
    document.body.classList.remove('no-panels', 'has-player');
    closePage(map);
    localStorage.clear();
});

test('C holds boosted reverse after releasing both keys, and Escape brakes without coasting', () => {
    press('s', document.body, { shiftKey: true });
    tick();
    press('C', document.body, { shiftKey: true });
    press('C', document.body, { shiftKey: true, repeat: true });
    press('s', document.body, { shiftKey: true, repeat: true });
    release('c');
    release('s');
    release('Shift');
    const z = camera.position[2];
    tick(240);
    expect(cruise).toMatchObject({ active: true, direction: -1, pace: 4 });
    expect(camera.position[2]).toBeGreaterThan(z);
    expect($('flightMode').textContent).toMatch(/reverse/i);
    expect($('cruiseToggle').getAttribute('aria-pressed')).toBe('true');
    expect($('cruiseRate').textContent).toContain('4×');
    press('Escape');
    const stopped = camera.position;
    tick();
    expect(cruise.active).toBe(false);
    expect($('cruiseToggle').getAttribute('aria-pressed')).toBe('false');
    expect(camera.position).toEqual(stopped);
    expect(space.speed).toBe(0);
});

test('the phone controls steer and adjust speed even when the readout is off', () => {
    change('speedDisplay', 'off');
    pad('boost').click();
    tap('back');
    click('cruiseToggle');
    tick();
    expect(cruise).toMatchObject({ direction: -1, pace: 4 });
    expect($('cruiseFaster').disabled).toBe(true);
    click('cruiseSlower');
    expect(cruise.pace).toBe(3);
    click('cruiseFaster');
    expect(cruise.pace).toBe(4);
    pad('boost').click();
    expect(cruise.pace).toBe(1);
    tap('forward');
    const heading = camera.axes.forward;
    pointer('pointerdown', 800, 600);
    pointer('pointermove', 960, 600);
    pointer('pointerup', 960, 600);
    tick(240);
    expect(dot(heading, camera.axes.forward)).toBeLessThan(1);
    expect(dot(space.warpDirection, camera.axes.forward)).toBeCloseTo(1);
    expect($('flightHud').hidden).toBe(true);
    click('cruiseToggle');
    tick();
    expect(space.speed).toBe(0);
});

test('plus and minus change the actual pace only while cruising, with no stray zoom after stopping', () => {
    press('c');
    release('c');
    tick(240);
    expect(cruise).toMatchObject({ active: true, direction: 1, pace: 1 });
    const speed = space.speed;
    press('Shift', document.body, { shiftKey: true });
    press('+', document.body, { shiftKey: true });
    tick(16);
    expect(cruise.pace).toBe(1.5);
    // Allow for acceleration and changing clearance. Shift must not jump to 4×.
    expect(space.speed / speed).toBeGreaterThan(1.2);
    expect(space.speed / speed).toBeLessThan(2);
    release('+');
    release('Shift');
    for (const key of ['-', '_', '-', '-']) {
        press(key);
        release(key);
    }
    expect(cruise.pace).toBe(0.2);
    expect($('cruiseSlower').disabled).toBe(true);
    press('c');
    tick();
    expect(space.speed).toBe(0);
    press('=');
    tick();
    expect(space.speed).toBeGreaterThan(0);
});

test('hiding the panels keeps flying, losing focus or leaving the tab stops', () => {
    setupShare(map, new Explore(map));
    click('cruiseToggle');
    press('h');
    tick();
    expect(document.body.classList.contains('no-panels')).toBe(true);
    expect(space.speed).toBeGreaterThan(0);
    press('h');
    window.dispatchEvent(new Event('blur'));
    expect(cruise.active).toBe(false);
    click('cruiseToggle');
    expect(cruise.active).toBe(true);
    jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cruise.active).toBe(false);
});

test('manual zoom, visiting a destination and returning to the map release cruise', () => {
    click('cruiseToggle');
    space.pinch(1.1, 0);
    expect(cruise.active).toBe(false);
    click('cruiseToggle');
    map.visit({ name: 'Mars', type: 'planet' });
    expect(cruise.active).toBe(false);
    expect(camera.flight).not.toBeNull();
    startAt(LIGHT_YEAR);
    click('cruiseToggle');
    space.leave();
    expect(cruise.active).toBe(false);
});

test('typing, camera locks, tours and the telescope cannot start cruise', () => {
    press('c', $('searchInput'));
    expect(cruise.active).toBe(false);
    space.isLocked = true;
    press('c');
    expect(cruise.active).toBe(false);
    space.isLocked = false;
    document.body.classList.add('has-player');
    press('c');
    expect(cruise.active).toBe(false);
    document.body.classList.remove('has-player');
    space.watch(map.homeBase, { type: 'planet', name: 'Mars' }, 20);
    press('c');
    expect(cruise.active).toBe(false);
    expect(space.telescope).not.toBeNull();
});

test('a fast cruise stops at a surface and at the outer flight boundary', () => {
    const { radius } = space.body('Sun');
    startAt(1.16 * radius);
    pad('boost').click();
    click('cruiseToggle');
    tick(240);
    expect(cruise.active).toBe(false);
    expect(length(camera.position) / radius).toBeCloseTo(1.15);
    startAt(8.99e15);
    press('s');
    press('c');
    release('s');
    tick(240);
    expect(cruise.active).toBe(false);
    expect(space.atLimit).toBe(true);
    expect(length(camera.position)).toBeLessThan(1e16);
});
