import { $, addGraphics, change, closePage, openPage, press, release } from './page.js';
import { LIGHT_YEAR, flightSpeed } from '../utils/Units.js';
import { readView, writeView } from '../utils/ViewLink.js';
import { dot, length } from '../utils/Vector.js';
import { parseFilm, sample } from '../features/CinemaPath.js';

let map, space;
beforeEach(() => {
    localStorage.clear();
    map = openPage();
    addGraphics(map);
    space = map.space;
    map.isLive = false;
});
afterEach(() => {
    map.space.leave();
    closePage(map);
    localStorage.clear();
});

test('takeoff shows speed over the sky, and a choice of units and placement persists', () => {
    expect($('flightHud').hidden).toBe(true);
    map.toggleSpace();
    jest.advanceTimersByTime(160);
    expect($('flightHud').hidden).toBe(false);
    expect($('flightUnit').textContent).toMatch(/km|m\/s/);
    expect($('spaceStatus').textContent).not.toContain('Speed:');
    change('speedUnits', 'imperial');
    jest.advanceTimersByTime(16);
    expect($('flightUnit').textContent).toMatch(/mi\/s|mph|ft\/s/);
    change('speedDisplay', 'panel');
    jest.advanceTimersByTime(32);
    expect($('flightHud').hidden).toBe(true);
    expect($('spaceStatus').textContent).toMatch(/Speed: .* (mi\/s|mph|ft\/s)/);
    map.toggleSpace();
    closePage(map);
    map = openPage();
    expect(map.speedUnits).toBe('imperial');
    expect(map.speedDisplay).toBe('panel');
});

test('4× reverse boosts away from the viewer and releases without leaving a stale number', () => {
    space.jumpTo({ position: [0, 0, 2 * LIGHT_YEAR], rotation: [0, 0, 0, 1] });
    space.render();
    press('s', document.body, { shiftKey: true });
    jest.advanceTimersByTime(256);
    const [view] = map.sky.drawSpace.mock.lastCall;
    expect(view.warp).toBeGreaterThan(0);
    expect(dot(view.warpDirection, space.camera.axes.forward)).toBeCloseTo(-1, 8);
    expect($('flightMode').textContent).toBe('4× boost');
    expect($('lightMultiple').textContent).toMatch(/^[\d,]+ × light speed$/);
    expect($('flightHud').textContent).not.toMatch(/\^|e[+-]/i);
    release('s');
    release('Shift');
    jest.advanceTimersByTime(1800);
    expect($('flightHud').hidden).toBe(true);
});

test('touch movement counts between frames while an orbiting planet alone adds no speed', () => {
    map.animated = false;
    map.visit({ name: 'Earth', type: 'planet' });
    jest.advanceTimersByTime(32);
    map.setDate(new Date(+map.currentDate + 86400000));
    jest.advanceTimersByTime(32);
    expect(space.speed).toBe(0);
    for (const gesture of [() => space.pinch(1.04, 0), () => space.slide(15, 0), () => space.drag(12, 0)]) {
        gesture();
        jest.advanceTimersByTime(16);
        expect(space.speed).toBeGreaterThan(0);
        expect($('flightValue').textContent).toBe(flightSpeed(space.speed).value);
        jest.advanceTimersByTime(208);
        expect($('flightHud').hidden).toBe(true);
    }
    change('speedDisplay', 'panel');
    space.slide(10, 5);
    jest.advanceTimersByTime(16);
    expect($('spaceStatus').textContent).toContain('Speed:');
    jest.advanceTimersByTime(16);
    expect($('spaceStatus').textContent).not.toContain('Speed:');
    change('speedDisplay', 'off');
    space.slide(10, 5);
    jest.advanceTimersByTime(16);
    expect($('flightHud').hidden).toBe(true);
    expect($('spaceStatus').textContent).not.toContain('Speed:');
});

test('a long boost stays within tour and view coordinates and the pilot can return', () => {
    space.jumpTo({ position: [0, 0, 8e15], rotation: [0, 0, 0, 1] });
    space.render();
    const start = sample(map, 0);
    space.setFast(true);
    space.press('back');
    for (let i = 0; i < 40; i++) {
        space.applyKeys(0.1);
        space.nearest = space.findNearest();
    }
    const edge = length(space.camera.position);
    expect(edge).toBeGreaterThan(8e15);
    expect(edge).toBeLessThan(1e16);
    expect(parseFilm({ title: 'Fast', frames: [start, sample(map, 4000)], captions: [] })).toBeTruthy();
    expect(readView(writeView({ date: map.currentDate, space: space.describePlace(), options: map })).space).toBeTruthy();
    space.pressed.clear();
    space.press('forward');
    for (let i = 0; i < 4; i++) space.applyKeys(0.05);
    expect(length(space.camera.position)).toBeLessThan(edge);
});
