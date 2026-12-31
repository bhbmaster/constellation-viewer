import { jest } from '@jest/globals';
import { closePage, openPage, addGraphics } from './page.js';
import { setupSearch } from '../components/SearchBox.js';
import { fieldOfView, skyglow } from '../features/OpticsChart.js';
import { fittedField, setupOptics } from '../features/Optics.js';

test('a 25 mm eyepiece in a 650 mm telescope magnifies 26 times', () => {
    const field = fieldOfView({ aperture: 130, focal: 650, eyepiece: 25, apparent: 52 });
    expect(field).toMatchObject({ width: 2, height: 2, aspect: 1, magnification: 26, pupil: 5 });
    expect(fittedField(field, 0, { width: 320, height: 568 })).toBe(2);
});

test('the full camera sensor fits in either orientation', () => {
    const field = fieldOfView({ mode: 'camera', aperture: 100, focal: 500, sensorX: 36, sensorY: 24 });
    expect(field.width).toBeCloseTo(4.124, 3);
    expect(field.height).toBeCloseTo(2.75, 3);
    const viewport = { width: 320, height: 568 };
    expect(fittedField(field, 0, viewport)).toBeCloseTo(field.width);
    expect(fittedField(field, 90, viewport)).toBeCloseTo(field.height);
    expect(fittedField(field, 45, viewport)).toBeGreaterThan(field.width);
});

test('the star cutoff gets brighter in the city and clamps at both ends', () => {
    expect(skyglow(-1).limit).toBe(8);
    expect(skyglow(110).limit).toBe(2);
    expect(skyglow(20).limit).toBeGreaterThan(skyglow(70).limit);
});

describe('observing tools', () => {
    let map, tools, mount, stop;
    const getContext = HTMLCanvasElement.prototype.getContext;
    const original = getContext.getMockImplementation();
    beforeEach(() => {
        map = openPage();
        setupSearch(map);
        const context = getContext('2d');
        context.createRadialGradient.mockReturnValue({ addColorStop() {} });
        getContext.mockImplementation(type => type === '2d' ? context : null);
        mount = document.createElement('div');
        tools = {};
        setupOptics({ map, register: item => { tools[item.id] = item; }, notify() {}, close() { stop(); } });
    });
    afterEach(() => {
        stop?.();
        getContext.mockImplementation(original);
        closePage(map);
    });

    test('the interactive slider previews without mutating the sky and its action applies it to 2D', () => {
        map.animated = false;
        stop = tools.pollution.open(mount);
        const visible = () => +mount.querySelector('.optics-data strong').textContent.replaceAll(',', '');
        const dark = visible();
        const input = mount.querySelector('input');
        input.value = '100';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        jest.advanceTimersByTime(20);
        expect(visible()).toBeLessThan(dark);
        expect(map.sky.pollution).toBeFalsy();
        mount.querySelector('.main-button').click();
        map.render();
        expect(map.objects.stars.every(item => item.mag <= 2)).toBe(true);
        expect(map.objects.stars.length).toBeGreaterThan(0);
        expect(map.followingObject.name).toBe('Orion');

        mount.replaceChildren();
        stop = tools.pollution.open(mount);
        expect(mount.querySelector('input').value).toBe('100');
        mount.querySelector('.optics-presets button').click();
        mount.querySelector('.main-button').click();
        map.render();
        expect(map.sky.pollution).toBeNull();
        expect(map.objects.stars.some(item => item.mag > 2)).toBe(true);
    });

    test('the selected target and eyepiece field reach the 3D telescope', () => {
        addGraphics(map);
        const target = map.findObject({ name: 'Jupiter', type: 'planet' });
        stop = tools.telescope.open(mount, { object: target });
        const [, instrument] = mount.querySelectorAll('select');
        instrument.value = 'binoculars';
        instrument.dispatchEvent(new Event('change'));
        jest.advanceTimersByTime(20);
        expect(mount.querySelector('.optics-caption').textContent).toContain('6.5°');
        mount.querySelector('.main-button').click();
        expect(map.space.telescope).toMatchObject({ object: target, field: 6.5 });
    });
});
