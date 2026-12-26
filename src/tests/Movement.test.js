import { listenForGestures, readKey, readModifiers, readWheel } from '../utils/Pointing.js';
import { MapGlide } from '../components/MapGlide.js';
import { smoothstep } from '../utils/Vector.js';

let clock = 0;
/** A wheel event as browsers make it. Each call is a new movement unless `pause` is short. */
const wheel = (values, pause = 1000) => {
    clock += pause;
    return { deltaMode: 0, deltaX: 0, deltaY: 0, ctrlKey: false, timeStamp: clock, ...values };
};
const trackpad = (x, y, values, pause) => wheel({ deltaX: x, deltaY: y, wheelDeltaX: -3 * x, wheelDeltaY: -3 * y, ...values }, pause);

describe('telling input devices apart', () => {
    test('a mouse wheel on a Mac, on Windows and in Firefox', () => {
        expect(readWheel(wheel({ deltaY: 4.000244, wheelDeltaX: 0, wheelDeltaY: -120 }))).toMatchObject({ kind: 'wheel', notches: 1 });
        expect(readWheel(wheel({ deltaY: -100, wheelDeltaX: 0, wheelDeltaY: 120 }))).toMatchObject({ kind: 'wheel', notches: -1 });
        expect(readWheel(wheel({ deltaMode: 1, deltaY: 3 }))).toMatchObject({ kind: 'wheel', y: 54 });
    });

    test('a swipe and a pinch on a trackpad', () => {
        expect(readWheel(trackpad(12, -7))).toMatchObject({ kind: 'swipe', x: 12, y: -7 });
        expect(readWheel(trackpad(0, -3, { ctrlKey: true }))).toMatchObject({ kind: 'pinch', y: -3 });
    });

    test('one movement keeps its device, however its numbers look', () => {
        expect(readWheel(trackpad(1, 40)).kind).toBe('swipe');
        expect(readWheel(wheel({ deltaY: 4, wheelDeltaX: 0, wheelDeltaY: -120 }, 16)).kind).toBe('swipe');
    });

    test('a setting overrides the guess, but a pinch stays a pinch', () => {
        expect(readWheel(trackpad(0, 5), 'zoom').kind).toBe('wheel');
        expect(readWheel(wheel({ deltaY: 4, wheelDeltaX: 0, wheelDeltaY: -120 }), 'move').kind).toBe('swipe');
        expect(readWheel(trackpad(0, 5, { ctrlKey: true }), 'zoom').kind).toBe('pinch');
    });

    test('letters keep their place in other layouts and with Option', () => {
        expect(readKey({ key: 'W', code: 'KeyW' })).toBe('w');
        expect(readKey({ key: '∑', code: 'KeyW', altKey: true })).toBe('w');
        expect(readKey({ key: 'ц', code: 'KeyW' })).toBe('w');
        expect(readKey({ key: 'ArrowUp', code: 'ArrowUp' })).toBe('arrowup');
        expect(readModifiers({ shiftKey: false, altKey: true, metaKey: true, ctrlKey: false })).toEqual({ shift: false, option: true, command: true });
    });

    test('Safari gestures arrive as steps', () => {
        const element = document.createElement('div');
        const steps = [];
        listenForGestures(element, step => steps.push(step));
        const send = (type, values) => element.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), values));
        send('gesturestart', { scale: 1, rotation: 0 });
        send('gesturechange', { scale: 2, rotation: 90, clientX: 5, clientY: 6 });
        send('gesturechange', { scale: 3, rotation: 90, clientX: 5, clientY: 6 });
        expect(steps[0]).toMatchObject({ zoom: 2, x: 5, y: 6 });
        expect(steps[0].turn).toBeCloseTo(Math.PI / 2);
        expect(steps[1]).toMatchObject({ zoom: 1.5, turn: 0 });
    });
});

describe('gliding', () => {
    let map;
    let glide;
    let frame;
    let now;
    /** Let the glide run for a while at 60 frames per second */
    const run = (ms) => {
        for (const end = now + ms; now < end && frame;) {
            const next = frame;
            frame = null;
            now += 16;
            next(now);
        }
    };

    beforeEach(() => {
        now = 1000;
        frame = null;
        jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
            frame = callback;
            return 1;
        });
        jest.spyOn(performance, 'now').mockImplementation(() => now);
        map = {
            space: { active: false }, isDragging: false, moved: [0, 0], zoom: 1, unfollowObject: jest.fn(),
            panBy(x, y) { this.moved = [this.moved[0] + x, this.moved[1] + y]; },
            zoomAt(factor) { this.zoom *= factor; }
        };
        glide = new MapGlide(map);
    });
    afterEach(() => jest.restoreAllMocks());

    test('a held key moves the map until it is let go, and Shift moves it farther', () => {
        expect(glide.press('d', { shift: false, option: false })).toBe(true);
        run(300);
        const slow = map.moved[0];
        expect(slow).toBeLessThan(-80);
        glide.release('d');
        run(2000);
        expect(frame).toBeNull();

        map.moved = [0, 0];
        glide.press('d', { shift: true, option: false });
        run(300);
        expect(map.moved[0]).toBeLessThan(slow * 2);
        expect(glide.press('q', {})).toBe(false);
    });

    test('the map runs on after a quick drag, but not when the pointer rested', () => {
        for (let i = 0; i < 6; i++) {
            now += 16;
            glide.track(20, 0, now);
        }
        glide.letGo(now + 5);
        run(3000);
        expect(map.moved[0]).toBeGreaterThan(60);

        map.moved = [0, 0];
        glide.track(20, 0, now);
        glide.letGo(now + 200);
        run(500);
        expect(map.moved[0]).toBe(0);
    });

    test('zooming ends exactly at the wanted factor', () => {
        glide.zoomBy(2, 10, 10);
        run(3000);
        expect(map.zoom).toBeCloseTo(2);
        expect(frame).toBeNull();
    });

    test('zooming to a level ends there, also in the middle of another zoom', () => {
        glide.zoomBy(8);
        run(60);
        expect(map.zoom).toBeGreaterThan(1.2);
        glide.zoomTo(1);
        run(3000);
        expect(map.zoom).toBeCloseTo(1);
    });
});

test('smoothstep goes from 0 to 1 and stays there', () => {
    expect([0, 1, 2, 3, 9].map(value => smoothstep(1, 3, value))).toEqual([0, 0, 0.5, 1, 1]);
});
