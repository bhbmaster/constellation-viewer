import { $, addGraphics, change, click, closePage, openPage, pointer, press, release } from './page.js';
import { Explore } from '../components/Explore.js';
import { setupShare } from '../components/Share.js';
import { LIGHT_YEAR } from '../utils/Units.js';
import { dot, length } from '../utils/Vector.js';

let map, space, camera, cruise;
const pad = move => document.querySelector(`[data-move="${move}"]`);
const tick = (ms = 64) => jest.advanceTimersByTime(ms);
function slide(value) {
    $('cruiseSpeed').value = value;
    $('cruiseSpeed').dispatchEvent(new Event('input', { bubbles: true }));
}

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
    expect($('cruiseFaster').disabled).toBe(false);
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

test('the live slider, keys, step buttons and 4× preset share one throttle', () => {
    const slider = $('cruiseSpeed');
    expect(slider.hidden).toBe(true);
    click('cruiseToggle');
    expect(slider.hidden).toBe(false);
    const normal = slider.value;
    pad('boost').click();
    const boost = slider.value;
    expect(boost).not.toBe(normal);
    press('+');
    release('+');
    expect(cruise.pace).toBeGreaterThan(4);
    expect(Number(slider.value)).toBeGreaterThan(Number(boost));
    expect(pad('boost').getAttribute('aria-pressed')).toBe('false');
    slide(slider.max);
    expect(cruise.pace).toBe(100);
    expect($('cruiseRate').textContent).toContain('100×');
    expect(slider.getAttribute('aria-valuetext')).toContain('100');
    expect($('cruiseFaster').disabled).toBe(true);
    click('cruiseSlower');
    expect(cruise.pace).toBeLessThan(100);
    expect(slider.value).not.toBe(slider.max);
    click('cruiseFaster');
    expect(slider.value).toBe(slider.max);
    pad('boost').click();
    expect(cruise.pace).toBe(4);
    expect(slider.value).toBe(boost);
    slide(slider.min);
    expect(cruise.pace).toBe(0.2);
    expect($('cruiseSlower').disabled).toBe(true);
    expect(press('ArrowRight', slider)).toBe(true);
    press('Escape', slider);
    expect(slider.hidden).toBe(true);
    // A thumb still moving after braking cannot restart the flight.
    slide(slider.max);
    expect(cruise.active).toBe(false);
    click('cruiseToggle');
    expect(slider.value).toBe(normal);
});

test('fixed cruise captures manual speed and holds it through turns and sideways input', () => {
    expect($('cruiseMode').value).toBe('fixed');
    press('s');
    tick(240);
    const speed = space.speed;
    expect(speed).toBeGreaterThan(0);
    press('c');
    release('c');
    release('s');
    const z = camera.position[2];
    tick(320);
    expect((camera.position[2] - z) / speed).toBeCloseTo(0.32, 6);
    const heading = camera.axes.forward;
    press('d');
    press('ArrowLeft');
    tick(320);
    expect(dot(heading, camera.axes.forward)).toBeLessThan(1);
    expect(dot(space.warpDirection, camera.axes.forward)).toBeGreaterThan(-0.99);
    expect(space.speed / speed).toBeCloseTo(1, 6);
    release('ArrowLeft');
    release('d');
    tick(240);
    expect(space.speed / speed).toBeCloseTo(1, 6);
});

test('from rest the slider multiplies the initial speed even far from the starting point', () => {
    click('cruiseToggle');
    tap('back');
    const speed = space.speed;
    expect(speed).toBeGreaterThan(0);
    const z = camera.position[2];
    const slider = $('cruiseSpeed');
    const normal = slider.value;
    slide(slider.max);
    tick(320);
    expect(space.speed / speed).toBeCloseTo(100, 6);
    expect((camera.position[2] - z) / speed).toBeCloseTo(100 * 0.32, 6);
    slide(normal);
    tick(240);
    expect(space.speed / speed).toBeCloseTo(1, 6);
    tap('forward');
    expect(cruise.direction).toBe(1);
    expect(space.speed / speed).toBeCloseTo(1, 6);
});

test('adaptive cruise slows on approach, accepts 100× and reverses without forward drift', () => {
    startAt(8 * space.body('Sun').radius);
    change('cruiseMode', 'adaptive');
    click('cruiseToggle');
    tick(480);
    const approach = space.speed;
    tick(400);
    const speed = space.speed;
    expect(speed).toBeLessThan(approach);
    slide($('cruiseSpeed').max);
    tick(16);
    expect(space.speed).toBeGreaterThan(speed * 4);
    const z = camera.position[2];
    tap('back');
    expect(cruise).toMatchObject({ direction: -1, pace: 100 });
    expect(camera.position[2]).toBeGreaterThan(z);
    expect($('flightHud').classList.contains('boost')).toBe(true);
    slide($('cruiseSpeed').min);
    const fast = space.speed;
    tick(16);
    expect(space.speed).toBeLessThan(fast);
    expect(cruise.direction).toBe(-1);
});

test.each(['fixed', 'adaptive'])('a stalled 100× frame brakes on the near side of the Sun in %s cruise', mode => {
    change('cruiseMode', mode);
    const { radius } = space.body('Sun');
    startAt(8 * radius);
    click('cruiseToggle');
    slide($('cruiseSpeed').max);
    space.applyKeys(0.1);
    tick();
    expect(cruise.active).toBe(false);
    expect(camera.position[2] / radius).toBeCloseTo(1.15);
    // Auto-repeat from a speed adjustment must not become manual zoom.
    press('-', document.body, { repeat: true });
    tick();
    release('-');
    expect(space.speed).toBe(0);
});

test('fixed 100× brakes on a grazing collision with Sirius and flies past a near miss', () => {
    const { position, radius } = space.locate({ type: 'star', name: 'Sirius' });
    const approach = offset => {
        camera.standAt(position, [offset * radius, 0, 1000]);
        space.render();
        click('cruiseToggle');
        slide($('cruiseSpeed').max);
        tick();
    };
    approach(1);
    expect(cruise.active).toBe(false);
    expect(camera.toward(position)[2]).toBeLessThan(0);
    expect(length(camera.toward(position)) / radius).toBeCloseTo(1.15);
    approach(1.3);
    expect(cruise.active).toBe(true);
    expect(camera.toward(position)[2]).toBeGreaterThan(0);
    expect((camera.toward(position)[2] + 1000) / cruise.speed).toBeCloseTo(0.064, 6);
});

test('100× in open space leaves time to throttle down before the edge', () => {
    change('cruiseMode', 'adaptive');
    startAt(1e11);
    press('s');
    press('c');
    release('s');
    slide($('cruiseSpeed').max);
    tick(512);
    expect(camera.position[2]).toBeGreaterThan(1e11);
    expect(cruise.active).toBe(true);
    const fast = space.speed;
    pad('boost').click();
    tick(16);
    expect(cruise.pace).toBe(4);
    expect(space.speed).toBeLessThan(fast);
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
    expect(space.speed / speed).toBeCloseTo(1.5, 6);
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
    slide($('cruiseSpeed').max);
    press('+');
    tick(240);
    expect(cruise.active).toBe(false);
    expect(space.atLimit).toBe(true);
    expect(length(camera.position)).toBeLessThan(1e16);
    const edge = camera.position;
    press('+', document.body, { repeat: true });
    tick(64);
    release('+');
    expect(camera.position).toEqual(edge);
});
