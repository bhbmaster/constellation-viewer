import { jest } from '@jest/globals';
import { SolarSystem } from '../components/SolarSystem.js';
import { setupCloserSky, formatWidth, closerDistance } from '../features/CloserSky.js';
import { angularWidth, closerCatalog, distanceAt, distanceForWidth, fractionAt, nearLimit } from '../features/CloserModel.js';
import { diskRadius } from '../features/CloserView.js';
import { KM, LIGHT_YEAR } from '../utils/Units.js';

const system = new SolarSystem().getSystem(new Date('2026-12-31T00:00:00Z'));
const catalog = closerCatalog(system);
const find = id => catalog.find(row => row.id === id);

test('the experiment uses physical sizes and the map snapshot, with separate sphere and disk geometry', () => {
    const moon = find('Moon'), saturn = find('Saturn'), galaxy = find('M31');
    expect(moon.radius / KM).toBeCloseTo(1737.4);
    expect(moon.actual / KM).toBeGreaterThan(350000);
    expect(moon.actual / KM).toBeLessThan(410000);
    expect(angularWidth(moon, moon.actual)).toBeCloseTo(0.51, 1);
    expect(angularWidth(saturn, moon.actual)).toBeCloseTo(18, 0);
    expect(angularWidth(saturn, 2 * saturn.radius)).toBeCloseTo(60);
    expect(angularWidth(galaxy, galaxy.radius)).toBeCloseTo(90);
    expect(find('Sirius A').actual / LIGHT_YEAR).toBeCloseTo(8.6, 1);
    expect(nearLimit(saturn)).toBeGreaterThan(2.327 * saturn.radius);
});

test('all 21 objects have reversible, continuously growing angular widths across the slider', () => {
    expect(catalog).toHaveLength(21);
    for (const item of catalog) {
        let last = 0;
        for (const fraction of [0, 0.01, 0.249, 0.25, 0.251, 0.5, 0.75, 1]) {
            const distance = distanceAt(item, fraction);
            const angle = angularWidth(item, distance);
            expect(fractionAt(item, distance)).toBeCloseTo(fraction, 8);
            expect(angle).toBeGreaterThan(last);
            expect(distanceForWidth(item, angle) / distance).toBeCloseTo(1, 8);
            expect(formatWidth(angle)).not.toMatch(/e[-+]|NaN|Infinity/);
            last = angle;
        }
        expect(angularWidth(item, distanceAt(item, 0.25))).toBeGreaterThan(0.99);
    }
});

test('field of view changes projected size in pixels with the same apparent width', () => {
    expect(diskRadius(20, 20, 400)).toBeCloseTo(200);
    expect(diskRadius(20, 55, 400)).toBeGreaterThan(diskRadius(20, 100, 400));
    expect(diskRadius(20, 55, 400)).toBeCloseTo(diskRadius(20, 55, 200) * 2);
    expect(formatWidth(1)).toBe('1°');
    expect(formatWidth(0.5)).toBe('30′');
    expect(formatWidth(1 / 3600)).toBe('1″');
});

test('live distance readings distinguish nearby slider positions at planetary and galactic scales', () => {
    expect(closerDistance(1101000 * KM)).toBe('1.101 million km');
    expect(closerDistance(1102000 * LIGHT_YEAR)).toBe('1.102 million light years');
    for (const item of catalog) {
        const steps = Array.from({ length: 1001 }, (_, i) => closerDistance(distanceAt(item, i / 1000)));
        expect(new Set(steps).size).toBeGreaterThan(990);
    }
});

describe('Closer night sky', () => {
    let body, tool, close;
    const query = selector => body.querySelector(selector);
    const change = (selector, value, event = 'input') => {
        const control = query(selector);
        control.value = value;
        control.dispatchEvent(new Event(event));
    };
    const width = () => query('.closer-stats strong').textContent;
    const slider = 'input[aria-label="Bring object closer"]';
    const angle = 'input[aria-label="Night sky field of view"]';

    beforeEach(() => {
        jest.useFakeTimers();
        body = document.createElement('div');
        setupCloserSky({ map: { system: () => system }, register: entry => { tool = entry; } });
    });
    afterEach(() => {
        close();
        jest.useRealTimers();
    });

    test('direct entries and arrow navigation select the correct object and wrap', () => {
        expect(tool.entries.map(entry => entry.context.target)).toEqual(catalog.map(item => item.id));
        close = tool.open(body, tool.entries.at(-1).context);
        expect(query('select').value).toBe('M45');
        query('[aria-label="Next sky object"]').click();
        expect(query('select').value).toBe('Saturn');
        expect(query('.closer-presets [aria-pressed=true]').textContent).toBe('Moon orbit');
        query('[aria-label="Previous sky object"]').click();
        expect(query('select').value).toBe('M45');
    });

    test('presets, field of view, reset and Moon reference work independently', () => {
        close = tool.open(body);
        const initial = width();
        const reading = query(slider).getAttribute('aria-valuetext');
        change(angle, 20);
        expect(width()).toBe(initial);
        expect(query(slider).getAttribute('aria-valuetext')).toBe(reading);
        query('.closer-options input').click();
        query('.closer-presets button:first-child').click();
        expect(query(slider).value).toBe('0');
        expect(width()).toContain('″');
        change(slider, 1000);
        expect(width()).toBe('40°');
        body.scrollTop = 210;
        query('.closer-options button').click();
        expect(body.scrollTop).toBe(0);
        expect(query('.closer-options input').checked).toBe(false);
        expect(query(angle).value).toBe('56');
        expect(width()).toBe(initial);
        change('select', 'Moon', 'change');
        query('.closer-presets button:first-child').click();
        expect(query('.closer-stats span').textContent).toBe('1 Moon');
    });

    test('approach reaches the chosen distance, stops for manual edits and cancels on exit', () => {
        close = tool.open(body, { target: 'Jupiter' });
        const play = query('.closer-caption button');
        const end = width();
        play.click();
        jest.advanceTimersByTime(2700);
        expect(width()).not.toBe(end);
        jest.advanceTimersByTime(3000);
        expect(width()).toBe(end);
        play.click();
        jest.advanceTimersByTime(500);
        change(slider, 0);
        jest.advanceTimersByTime(6000);
        expect(query(slider).value).toBe('0');
        play.click();
        close();
        expect(jest.getTimerCount()).toBe(0);
    });
});
