import { $, addGraphics, change, click, closePage, openPage, pointer, press } from './page.js';
import { openLink, setupShare } from '../components/Share.js';
import { Explore } from '../components/Explore.js';
import { standOn } from '../utils/Horizon.js';
import { angleBetween, scale, toSky } from '../utils/Vector.js';

let map;
beforeEach(() => {
    localStorage.clear();
    map = openPage();
});
afterEach(() => {
    document.documentElement.classList.remove('night-mode');
    localStorage.clear();
    closePage(map);
});

test('Settings stops movement and keeps map shortcuts and Escape away from the underlying sheet', () => {
    const explore = new Explore(map);
    explore.open({ title: 'Example', render: () => {} });
    const dialog = $('settings');
    // jsdom supplies the element but not its native modal behavior.
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
    press('w');
    press(',');
    expect(dialog.open).toBe(true);
    expect(map.glide.pressed.size).toBe(0);
    for (const key of ['w', 'l', ' ', 'Escape']) press(key, $('closeSettings'));
    expect(map.glide.pressed.size).toBe(0);
    expect(map.isPlaying).toBe(false);
    expect($('nightMode').checked).toBe(false);
    expect(explore.sheet.hidden).toBe(false);
    click('closeSettings');
    press('l');
    expect(document.documentElement.classList.contains('night-mode')).toBe(true);
    expect($('nightMode').checked).toBe(true);
    explore.close();
});

test('only explicit choices persist, and resetting layers leaves other settings alone', () => {
    click('showGrid');
    click('showHorizon');
    change('timezoneSelect', 'UTC');
    change('scrollingSelect', 'move');
    click('showFps');
    openLink(map, '#map=1,2,3&show=11111110');
    expect(map.showGrid).toBe(true);
    expect(map.showHorizon).toBe(false);
    closePage(map);
    map = openPage();
    expect(map.selectedTimezone).toBe('UTC');
    expect(map.scrolling).toBe('move');
    expect(map.showGrid).toBe(false);
    expect(map.showHorizon).toBe(true);
    click('resetLayers');
    expect(map.showGrid).toBe(true);
    expect($('showGrid').checked).toBe(true);
    expect(map.showHorizon).toBe(false);
    expect($('fps').hidden).toBe(false);
    expect(map.selectedTimezone).toBe('UTC');
});

test('the cruise mode persists without restarting flight', () => {
    expect(map.cruiseMode).toBe('fixed');
    change('cruiseMode', 'adaptive');
    closePage(map);
    map = openPage();
    expect(map.cruiseMode).toBe('adaptive');
    expect($('cruiseMode').value).toBe('adaptive');
    expect(map.space.cruise.active).toBe(false);
    change('cruiseMode', 'fixed');
    expect(map.cruiseMode).toBe('fixed');
});

function slide(id, value) {
    $(id).value = value;
    $(id).dispatchEvent(new Event('input'));
    $(id).dispatchEvent(new Event('change'));
}

test('the flight lens persists, rejects malformed settings and resets to the original projection', () => {
    const original = map.space.focal();
    expect(original).toBe(map.size.height * 0.95);
    slide('flightFov', 42.5);
    closePage(map);
    map = openPage();
    expect(map.flightFov).toBe(42.5);
    expect($('flightFovValue').value).toBe('42.5°');
    expect($('flightFov').getAttribute('aria-valuetext')).toBe('42.5°');
    click('flightFovReset');
    expect(map.space.focal()).toBe(original);
    expect(localStorage.getItem('constellation-viewer.flightFov')).toBe('55.5');
    closePage(map);
    localStorage.setItem('constellation-viewer.flightFov', '185');
    map = openPage();
    expect(map.space.focal()).toBe(original);
});

test.each([[1440, 900], [390, 844]])('the flight view, picking rays and steering agree at %i × %i', (width, height) => {
    addGraphics(map);
    map.setSize(width, height, 2);
    const { space } = map;
    space.enter();
    const { position, rotation } = space.camera;
    for (const degrees of [20, 65.5, 110]) {
        slide('flightFov', degrees);
        space.render();
        const edge = width < height ? space.wayTo(0, height / 2) : space.wayTo(width / 2, 0);
        expect(angleBetween(edge, space.camera.axes.forward) * 360 / Math.PI).toBeCloseTo(degrees, 7);
        expect(space.camera.position).toEqual(position);
        expect(space.camera.rotation).toEqual(rotation);
    }
    const before = space.camera.axes.forward;
    space.drag(10, 0);
    expect(angleBetween(before, space.camera.axes.forward)).toBeCloseTo(10 / space.focal(), 7);
    space.isLocked = true;
    expect(space.focal()).toBe(Math.min(width, height) * 0.95);
    space.isLocked = false;
    space.watch(null, { name: 'Saturn', type: 'planet' }, 2);
    const lens = space.focal();
    slide('flightFov', 80);
    expect(space.focal()).toBe(lens);
});

test('angle preview shows the active slider, returns to Settings and leaves both controls independent', () => {
    const dialog = $('settings');
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
    click('settingsButton');
    click('previewFov');
    expect(dialog.dataset.preview).toBe('map');
    expect(document.activeElement).toBe($('mapFov'));
    slide('mapFov', 73);
    expect($('mapFovValue').value).toBe('73°');
    const zoom = map.zoom;
    click('previewFov');
    expect(dialog.dataset.preview).toBeUndefined();
    click('closeSettings');
    addGraphics(map);
    map.space.enter();
    click('settingsButton');
    click('previewFov');
    expect(dialog.dataset.preview).toBe('flight');
    expect(document.activeElement).toBe($('flightFov'));
    slide('flightFov', 85);
    expect(map.zoom).toBe(zoom);
    click('doneFov');
    expect(dialog.open).toBe(false);
    click('settingsButton');
    expect(dialog.dataset.preview).toBeUndefined();
    click('mapFovReset');
    expect(map.zoom).toBeCloseTo(1);
    expect(map.flightFov).toBe(85);
});

test('storage can be blocked', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    click('showFps');
    expect($('fps').hidden).toBe(false);
    click('showMoon');
    expect(map.showMoon).toBe(false);
});

test('FPS counts distinct drawn frames, including ambient and space, skips exports and stops when disabled', () => {
    map.isLive = false;
    expect($('fps').hidden).toBe(true);
    expect(map.recordFrame).toBeNull();
    click('showFps');
    map.render();
    map.render(); // same paint
    jest.advanceTimersByTime(100);
    addGraphics(map);
    map.drawSky();
    jest.advanceTimersByTime(100);
    map.sky.isExact = true;
    map.render();
    map.sky.isExact = false;
    jest.advanceTimersByTime(800);
    expect($('fps').textContent).toBe('2 FPS');
    expect($('sampleFps').textContent).toBe('2 FPS');
    jest.advanceTimersByTime(1000);
    expect($('fps').textContent).toBe('0 FPS');
    map.toggleSpace();
    jest.advanceTimersByTime(1000);
    expect(parseInt($('fps').textContent)).toBeGreaterThan(0);
    click('showFps');
    expect(map.recordFrame).toBeNull();
    expect($('fps').hidden).toBe(true);
});

test('the compass follows local east, down and up, and disappears in space', () => {
    const { east, up } = standOn(map.homeBase, map.currentDate);
    const point = way => map.selectObject({ type: 'star', name: '', ...toSky(way) });
    point(east);
    expect($('bearingDirection').textContent).toBe('90° east');
    expect($('bearingPlace').textContent).toBe(map.homeBase.name);
    point(scale(up, -1));
    expect($('bearingAltitude').textContent).toBe('90.0° below horizon');
    point(up);
    expect($('bearingDirection').textContent).toBe('Straight up');
    expect($('needle').style.visibility).toBe('hidden');
    map.selectObject({ type: 'moon', name: 'Moon' });
    const before = $('bearingAltitude').textContent;
    click('nextHour');
    expect($('bearingAltitude').textContent).not.toBe(before);
    addGraphics(map);
    map.toggleSpace();
    expect($('bearing').hidden).toBe(true);
});

test.each([false, true])('revealing hidden panels preserves the selection in space = %s', space => {
    addGraphics(map);
    if (space) map.toggleSpace();
    const planet = { type: 'planet', name: 'Mars' };
    map.selectObject(planet);
    document.body.classList.add('no-panels');
    pointer('pointerdown', 10, 10);
    pointer('pointerup', 10, 10);
    expect(document.body.classList.contains('no-panels')).toBe(false);
    expect(map.selectedObject).toBe(planet);
});

test('without WebGL, finding Earth leaves the map usable', () => {
    map.followObject({ type: 'planet', name: 'Earth' });
    expect(map.followingObject).toBeNull();
    expect($('notice').textContent).toContain('WebGL');
    map.followObject({ type: 'planet', name: 'Mars' });
    expect(Number.isFinite(map.viewCenter.ra)).toBe(true);
});

test('panning reuses planet positions, but time and visibility still update', () => {
    const calculate = jest.spyOn(map.solarSystem, 'getAllObjects');
    click('nextHour');
    map.render();
    map.panBy(12, 15);
    map.render();
    click('showMoon');
    expect(map.visibleBodies().some(body => body.name === 'Moon')).toBe(false);
    expect(calculate).toHaveBeenCalledTimes(1);
    click('nextHour');
    map.render();
    expect(calculate).toHaveBeenCalledTimes(2);
});

test.each([false, true])('shots finish without an animation loop, WebGL = %s', webgl => {
    if (webgl) addGraphics(map);
    map.arsenal.fire();
    if (webgl) click('showEffects');
    map.render();
    expect(map.arsenal.isDamaged).toBe(true);
    expect(map.arsenal.shots).toHaveLength(0);
});

test('closing Share while a picture loads does not replace another panel', async () => {
    const explore = new Explore(map);
    setupShare(map, explore);
    const picture = { toBlob: jest.fn() };
    jest.spyOn(map, 'takePicture').mockResolvedValue(picture);
    explore.openById('photo');
    explore.body.querySelector('.main-button').click();
    const render = jest.fn();
    explore.open({ title: 'Next', render });
    await Promise.resolve();
    expect(picture.toBlob).not.toHaveBeenCalled();
    expect(render).toHaveBeenCalledTimes(1);
    explore.close();
});
