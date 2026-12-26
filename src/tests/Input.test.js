// Tests for keyboard, mouse, trackpad and touch on the real page
import { jest } from '@jest/globals';
import { $, addGraphics, click, closePage, openPage, pointer, press, release } from './page.js';
import { Explore } from '../components/Explore.js';
import { setupWeapons } from '../components/WeaponPanel.js';
import { dragThreshold, pick, readWheel } from '../utils/Pointing.js';
import { dot, length, lookRotation, normalize, scale, subtract } from '../utils/Vector.js';

let starMap;
beforeEach(() => {
    starMap = openPage();
});
afterEach(() => closePage(starMap));

/** A click with the mouse, with everything the browser sends before it */
function clickOn(element) {
    element.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    element.focus();
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
}
const wheel = values => $('starCanvas').dispatchEvent(Object.assign(new WheelEvent('wheel', { deltaY: values.deltaY, ctrlKey: values.ctrlKey, clientX: 800, clientY: 600 }),
    { wheelDeltaY: values.wheelDeltaY, wheelDeltaX: 0 }));

describe('keys and the focused part of the page', () => {
    test('after a click on a button, a box, a slider or a menu the keys belong to the map', () => {
        setupWeapons(starMap);
        $('weaponPanel').open = true;
        clickOn($('playPause'));
        expect(starMap.isPlaying).toBe(true);
        expect(document.activeElement).toBe(document.body);
        press(' ', document.activeElement);
        expect(starMap.isPlaying).toBe(false);

        for (const id of ['weaponRange', 'showGrid']) {
            clickOn($(id));
            expect(document.activeElement).toBe(document.body);
        }
        $('timezoneSelect').dispatchEvent(new Event('pointerdown', { bubbles: true }));
        $('timezoneSelect').focus();
        $('timezoneSelect').dispatchEvent(new Event('change', { bubbles: true }));
        expect(document.activeElement).toBe(document.body);
    });

    test('whoever comes with the Tab key can use buttons, menus and sliders with the keyboard', () => {
        setupWeapons(starMap);
        press('Tab');
        $('speedSelect').focus();
        $('speedSelect').dispatchEvent(new Event('change', { bubbles: true }));
        expect(document.activeElement).toBe($('speedSelect'));
        expect(press('w', $('speedSelect'))).toBe(true); // the browser looks for an entry with this letter

        $('playPause').focus();
        expect(press(' ', $('playPause'))).toBe(true);
        expect(starMap.isPlaying).toBe(false); // the browser makes a click of it, not the map

        // A slider needs the arrow keys, and nothing else
        $('weaponRange').focus();
        expect(press('ArrowRight', $('weaponRange'))).toBe(true);
        expect(starMap.glide.pressed.size).toBe(0);
        expect(press('d', $('weaponRange'))).toBe(false);
        expect(starMap.glide.pressed.has('d')).toBe(true);
        press(' ', $('weaponRange'));
        expect(starMap.isPlaying).toBe(true);
    });

    test('a key that is held down counts once, but moving and zooming go on', () => {
        press(' ');
        press(' ', document.body, { repeat: true });
        press(' ', document.body, { repeat: true });
        expect(starMap.isPlaying).toBe(true);
        press('?');
        press('?', document.body, { repeat: true });
        press('Escape');

        const zoomBy = jest.spyOn(starMap.glide, 'zoomBy');
        press('+');
        press('+', document.body, { repeat: true });
        expect(zoomBy).toHaveBeenCalledTimes(2);
    });

    test('while help is open, keys scroll it and Escape closes it first', () => {
        const explore = new Explore(starMap);
        explore.add({ id: 'tours', label: 'Tours', render: () => {} });
        explore.openById('tours');
        press('d');
        press('?');
        expect(starMap.glide.pressed.size).toBe(0);
        const before = { ...starMap.viewCenter };
        for (const key of ['ArrowDown', 'PageDown', ' ', 'w', 'g']) expect(press(key)).toBe(true);
        expect(starMap.glide.pressed.size).toBe(0);
        expect(starMap.isPlaying).toBe(false);
        expect(starMap.viewCenter).toEqual(before);

        press('Escape');
        expect($('helpModal').hidden).toBe(true);
        expect(explore.current).not.toBeNull();
        press('Escape');
        expect(explore.current).toBeNull();
    });
});

describe('wheel and trackpad', () => {
    test('a pinch in Chrome is small steps that each count as a whole notch, and follows the fingers', () => {
        const step = { deltaY: -2, ctrlKey: true, wheelDeltaY: 120 };
        expect(readWheel({ deltaMode: 0, deltaX: 0, timeStamp: 1e6, ...step })).toMatchObject({ kind: 'pinch', y: -2 });
        // 20 steps of this kind are fingers that move apart by half: exp(20 * 2 / 100) = 1.5
        for (let i = 0; i < 20; i++) wheel(step);
        expect(starMap.zoom).toBeGreaterThan(1.5);
        expect(starMap.zoom).toBeLessThan(1.8);
        // The wheel of a mouse with the Control key still zooms by notches
        expect(readWheel({ deltaMode: 0, deltaX: 0, timeStamp: 2e6, deltaY: 100, ctrlKey: true, wheelDeltaY: -120, wheelDeltaX: 0 })).toMatchObject({ kind: 'wheel', notches: 1 });
    });

    test('a swipe right after a pinch still moves the map', () => {
        const swipe = { deltaMode: 0, deltaX: 0, deltaY: 6, wheelDeltaX: 0, wheelDeltaY: -18 };
        readWheel({ deltaMode: 0, deltaX: 0, deltaY: -2, ctrlKey: true, wheelDeltaX: 0, wheelDeltaY: 120, timeStamp: 3e6 });
        expect(readWheel({ ...swipe, timeStamp: 3e6 + 20 }).kind).toBe('swipe');
    });

    test('a wheel with fine steps zooms as far as one with coarse steps', () => {
        jest.advanceTimersByTime(1000);
        for (let i = 0; i < 4; i++) wheel({ deltaY: -25, wheelDeltaY: 30 });
        expect(starMap.zoom).toBeCloseTo(1.1, 5);
    });
});

describe('what a click means', () => {
    const large = { name: 'large', x: 100, y: 100, pixels: 80, depth: 5, isSolid: true };
    const inFront = { name: 'in front', x: 130, y: 100, pixels: 3, depth: 4, isSolid: true };
    const behind = { name: 'behind', x: 70, y: 100, pixels: 3, depth: 9, isSolid: true };
    const marks = [behind, large, inFront];

    test.each([
        ['the disc', 100, 60, 'large'],
        ['a small thing in front of it', 131, 102, 'in front'],
        ['just beside the small thing', 130, 112, 'in front'],
        ['something hidden behind it', 72, 100, 'large'],
        ['just outside', 190, 100, 'large'],
        ['far away', 260, 100, undefined]
    ])('%s', (_, x, y, name) => {
        expect(pick(marks, x, y)?.name).toBe(name);
    });

    test('a star in a nebula can be chosen, and the nebula around it too', () => {
        const nebula = { name: 'nebula', x: 100, y: 100, pixels: 60, depth: 5, isSolid: false };
        const star = { name: 'star', x: 120, y: 100, pixels: 2, depth: 9, isSolid: true };
        expect(pick([nebula, star], 125, 103).name).toBe('star');
        expect(pick([nebula, star], 90, 90).name).toBe('nebula');
    });

    test('a moon in front of Jupiter, and Jupiter beside it', () => {
        addGraphics(starMap);
        starMap.animated = false;
        starMap.visit({ name: 'Io', type: 'moon' });
        const { space } = starMap;
        // Stand so that Io is in front of Jupiter
        const [io, jupiter] = ['Io', 'Jupiter'].map(name => space.body(name));
        space.camera.standAt(io.position, scale(subtract(io.position, jupiter.position), 0.4));
        space.camera.rotation = lookRotation(space.camera.toward(jupiter.position), [0.1, 0.02, 1]);
        space.camera.move(0, jupiter.radius * 0.3, 0);
        space.render();
        const at = space.marks.find(({ object }) => object.name === 'Io');
        const disc = space.marks.find(({ object }) => object.name === 'Jupiter');
        expect(Math.hypot(at.x - disc.x, at.y - disc.y)).toBeLessThan(disc.pixels);
        expect(space.findObjectAt(at.x + 2, at.y).name).toBe('Io');
        expect(space.findObjectAt(disc.x + disc.pixels * 0.5, disc.y - disc.pixels * 0.6).name).toBe('Jupiter');
    });

    test('stars behind the Moon cannot be chosen on the map', () => {
        starMap.followObject({ name: 'Moon', type: 'moon' });
        starMap.zoom = 80;
        starMap.render();
        starMap.objects.stars.push({ ...starMap.objects.stars[0], ...starMap.locate({ name: 'Moon', type: 'moon' }), name: 'Hidden' });
        expect(starMap.findObjectAt(800, 600).name).toBe('Moon');
        expect(starMap.findObjectAt(803, 602).name).toBe('Moon');
    });
});

describe('fingers and buttons', () => {
    test('a finger may roll a little during a tap, a mouse may not', () => {
        expect(dragThreshold({ pointerType: 'touch' })).toBeGreaterThan(dragThreshold({ pointerType: 'mouse' }));
    });

    test('the 4× button stays on until the next tap, and going back to the map turns it off', () => {
        addGraphics(starMap);
        starMap.toggleSpace();
        const button = document.querySelector('[data-move="boost"]');
        button.click();
        expect([starMap.space.isFast, button.getAttribute('aria-pressed')]).toEqual([true, 'true']);
        button.click();
        expect([starMap.space.isFast, button.getAttribute('aria-pressed')]).toEqual([false, 'false']);
        button.click();
        starMap.toggleSpace();
        expect(starMap.space.isFast).toBe(false);
    });

    test('the finger that is left after a pinch drags the map, stops following and does not click', () => {
        starMap.followObject({ name: 'Mars', type: 'planet' });
        pointer('pointerdown', 700, 600, 1);
        pointer('pointerdown', 900, 600, 2);
        pointer('pointermove', 950, 600, 2);
        pointer('pointerup', 700, 600, 1);
        expect(starMap.followingObject).not.toBeNull();
        const before = starMap.screenToSky(950, 600);
        pointer('pointermove', 951, 600, 2);
        pointer('pointermove', 980, 620, 2);
        expect(starMap.isDragging).toBe(true);
        expect(starMap.followingObject).toBeNull();
        const after = starMap.skyToScreen(before.ra, before.dec);
        expect(Math.abs(after.x - 980)).toBeLessThan(3);
        const selected = starMap.selectedObject;
        pointer('pointerup', 980, 620, 2);
        expect(starMap.isDragging).toBe(false);
        expect(starMap.selectedObject).toBe(selected);
    });

    test('Safari on a phone reports a pinch twice, but it counts once', () => {
        const gesture = (type, scale) => $('starCanvas').dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { scale, rotation: 0, clientX: 800, clientY: 600 }));
        pointer('pointerdown', 700, 600, 1);
        pointer('pointerdown', 900, 600, 2);
        gesture('gesturestart', 1);
        pointer('pointermove', 1000, 600, 2);
        gesture('gesturechange', 1.5);
        expect(starMap.zoom).toBeCloseTo(1.5);
        pointer('pointerup', 700, 600, 1);
        pointer('pointerup', 1000, 600, 2);
        // On a trackpad no finger is on the screen
        gesture('gesturestart', 1);
        gesture('gesturechange', 2);
        expect(starMap.zoom).toBeCloseTo(3);
    });

    describe('in space', () => {
        beforeEach(() => {
            addGraphics(starMap);
            starMap.visit({ name: 'Mars', type: 'planet' });
            jest.advanceTimersByTime(10000);
        });

        test('letting go counts even when the view was locked or left meanwhile', () => {
            const { space } = starMap;
            pointer('pointerdown', 800, 600);
            space.isLocked = true;
            pointer('pointerup', 800, 600);
            space.isLocked = false;
            expect(space.pointers.size).toBe(0);

            pointer('pointerdown', 800, 600);
            press('g');
            pointer('pointerup', 800, 600);
            expect(space.active).toBe(false);
            expect(space.pointers.size).toBe(0);
            // A press on the map that ends in space is no click there
            starMap.selectObject(null);
            pointer('pointerdown', 800, 600);
            press('g');
            const { selectedObject } = starMap;
            pointer('pointerup', 800, 600);
            expect(starMap.selectedObject).toBe(selectedObject);
        });

        test('leaving stops every movement', () => {
            const { space } = starMap;
            press('w');
            jest.advanceTimersByTime(500);
            expect(length(space.velocity)).toBeGreaterThan(0.1);
            space.push = 1;
            click('spaceButton');
            release('w');
            expect(space.velocity).toEqual([0, 0, 0]);
            expect(space.push).toBe(0);
            click('spaceButton'); // to Mars again, because it is still selected
            jest.advanceTimersByTime(9000);
            const way = space.camera.toward(space.body('Mars').position);
            expect(dot(space.camera.axes.forward, normalize(way))).toBeGreaterThan(0.999);
            expect(length(way) / space.body('Mars').radius).toBeLessThan(6);
        });
    });
});
