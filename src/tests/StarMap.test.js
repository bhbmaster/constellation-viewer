// Tests for StarMap and the search box, using the real page markup
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { jest } from '@jest/globals';
import { StarMap } from '../components/StarMap.js';
import { setupSearch } from '../components/SearchBox.js';
import { SolarSystem } from '../components/SolarSystem.js';
import { BLACK_HOLES } from '../data/ConstellationData.js';
import { CoordinateUtils } from '../utils/CoordinateUtils.js';

const page = readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const body = page.slice(page.indexOf('<body>') + 6, page.indexOf('<script type="module"'));

const $ = id => document.getElementById(id);
const click = id => $(id).click();
const change = (id, value) => {
    $(id).value = value;
    $(id).dispatchEvent(new Event('change'));
};
const press = (key, target = document.body) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const pointer = (type, x, y, pointerId = 1) => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true });
    Object.defineProperty(event, 'pointerId', { value: pointerId });
    $('starCanvas').dispatchEvent(event);
};
const drawnText = starMap => starMap.ctx.fillText.mock.calls.map(([text]) => text);

describe('StarMap', () => {
    let starMap;
    let removeListeners;

    beforeEach(() => {
        jest.useFakeTimers({ now: new Date('2026-12-26T05:00:00Z') });
        document.body.innerHTML = body;
        window.innerWidth = 1600;
        window.innerHeight = 1200;

        // Listeners on document outlive the page markup, so remove them after each test
        const added = [];
        const add = document.addEventListener.bind(document);
        jest.spyOn(document, 'addEventListener').mockImplementation((type, listener) => {
            added.push([type, listener]);
            add(type, listener);
        });
        removeListeners = () => added.forEach(([type, listener]) => document.removeEventListener(type, listener));

        starMap = new StarMap();
        setupSearch(starMap);
    });

    afterEach(() => {
        starMap.stopPlayback();
        removeListeners();
        jest.restoreAllMocks();
        jest.useRealTimers();
    });

    describe('setup', () => {
        test('fails clearly without a canvas', () => {
            document.body.innerHTML = '';
            expect(() => new StarMap()).toThrow('Canvas element not found');
        });

        test('fails clearly without a 2D context', () => {
            $('starCanvas').getContext = () => null;
            expect(() => new StarMap()).toThrow('2D context not supported');
        });

        test('uses every pixel of a high density screen', () => {
            window.devicePixelRatio = 2;
            starMap.resizeCanvas();
            window.devicePixelRatio = 1;

            expect($('starCanvas').width).toBe(3200);
            expect(starMap.size).toEqual({ width: 1600, height: 1200 });
            expect(starMap.ctx.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
        });
    });

    describe('drawing', () => {
        test('draws constellation, star and planet names', () => {
            starMap.render();
            expect(drawnText(starMap)).toEqual(expect.arrayContaining(['Virgo', 'Spica', 'Mars', 'Venus']));
        });

        test('every display option hides its own objects', () => {
            const hidden = {
                showConstellations: 'Virgo', showStarNames: 'Spica', showPlanets: 'Mars',
                showMoon: 'Moon', showGrid: '+60°'
            };
            for (const [option, text] of Object.entries(hidden)) {
                starMap.ctx.fillText.mockClear();
                starMap.render();
                expect(drawnText(starMap)).toContain(text);

                click(option);
                starMap.ctx.fillText.mockClear();
                jest.advanceTimersByTime(50);
                expect(drawnText(starMap)).not.toContain(text);
                click(option);
            }
        });

        test('two changes in one frame draw once, and the last change is drawn', () => {
            jest.advanceTimersByTime(50);
            const render = jest.spyOn(starMap, 'render');
            starMap.panBy(10, 0);
            starMap.panBy(10, 0);
            expect(render).not.toHaveBeenCalled();
            jest.advanceTimersByTime(50);
            expect(render).toHaveBeenCalledTimes(1);
        });

        test('labels do not overlap, and a planet label moves below when needed', () => {
            starMap.labels = [];
            const style = { font: '10px Arial', color: '#fff' };
            starMap.addLabel('faint', 100, 100, { ...style, priority: 2 });
            starMap.addLabel('bright', 100, 100, { ...style, priority: 1 });
            starMap.addLabel('planet', 100, 100, { ...style, priority: 1.5, fallbackY: 130 });
            starMap.ctx.fillText.mockClear();
            starMap.drawLabels();
            expect(starMap.ctx.fillText.mock.calls).toEqual([['bright', 100, 100], ['planet', 100, 130]]);
        });
    });

    describe('pointer', () => {
        test('the sky follows the pointer while dragging', () => {
            const before = starMap.screenToSky(800, 600);
            pointer('pointerdown', 800, 600);
            pointer('pointermove', 820, 610);
            pointer('pointermove', 840, 620);
            pointer('pointerup', 840, 620);

            const after = starMap.skyToScreen(before.ra, before.dec);
            expect(after.x).toBeCloseTo(840, 0);
            expect(after.y).toBeCloseTo(620, 0);
            expect(starMap.isDragging).toBe(false);
        });

        test('dragging stops following, so the view does not snap back', () => {
            starMap.followObject({ name: 'Mars', type: 'planet' });
            pointer('pointerdown', 800, 600);
            pointer('pointermove', 840, 620);
            expect(starMap.followingObject).toBeNull();
        });

        test('click shows details and double-click follows', () => {
            const spica = starMap.skyToScreen(13.4199, -11.1614);
            pointer('pointerdown', spica.x, spica.y);
            pointer('pointerup', spica.x, spica.y);
            expect($('selectedObject').textContent).toContain('Spica\nstar in Virgo\nMagnitude 1.0');
            expect(starMap.followingObject).toBeNull();

            pointer('pointerdown', spica.x, spica.y);
            pointer('pointerup', spica.x, spica.y);
            expect($('followingObject').textContent).toBe('Following: Spica');
            expect(starMap.viewCenter.ra).toBeCloseTo(13.42, 2);
        });

        test('pinch zooms and is not taken for a click', () => {
            pointer('pointerdown', 350, 300, 1);
            pointer('pointerdown', 450, 300, 2);
            pointer('pointermove', 500, 300, 2);
            expect(starMap.zoom).toBeCloseTo(1.5);
            pointer('pointerup', 350, 300, 1);
            pointer('pointerup', 500, 300, 2);
            expect(starMap.selectedObject).toBeNull();
        });

        test('wheel zooms around the pointer and stays within limits', () => {
            const point = starMap.screenToSky(850, 620);
            $('starCanvas').dispatchEvent(new WheelEvent('wheel', { deltaY: -1, clientX: 850, clientY: 620 }));
            expect(starMap.zoom).toBeCloseTo(1.1);
            const after = starMap.skyToScreen(point.ra, point.dec);
            expect(CoordinateUtils.distance(after, { x: 850, y: 620 })).toBeLessThan(1);

            starMap.zoomAt(1000);
            expect(starMap.zoom).toBe(80);
            starMap.zoomAt(0.0001);
            expect(starMap.zoom).toBe(0.5);
        });
    });

    describe('keyboard', () => {
        test('space plays and pauses', () => {
            press(' ');
            expect(starMap.isPlaying).toBe(true);
            press(' ');
            expect(starMap.isPlaying).toBe(false);
        });

        test('typing in the search box does not trigger shortcuts', () => {
            starMap.followObject({ name: 'Mars', type: 'planet' });
            const input = $('searchInput');
            for (const key of ['u', ' ', '?']) {
                expect(press(key, input)).toBe(true); // true: the browser still types the character
            }
            expect(starMap.followingObject).not.toBeNull();
            expect(starMap.isPlaying).toBe(false);
            expect($('helpModal').hidden).toBe(true);
        });

        test('escape closes help first, then stops following', () => {
            starMap.followObject({ name: 'Mars', type: 'planet' });
            press('?');
            expect($('helpModal').hidden).toBe(false);
            press('Escape');
            expect($('helpModal').hidden).toBe(true);
            expect(starMap.followingObject).not.toBeNull();
            press('Escape');
            expect(starMap.followingObject).toBeNull();
        });
    });

    describe('flying to objects', () => {
        const blackHole = () => starMap.locate(BLACK_HOLES[0]);

        test('without WebGL the map draws its own symbols and jumps instead of flying', () => {
            expect(starMap.sky.available).toBe(false);
            expect($('skyCanvas').hidden).toBe(true);
            starMap.followObject(BLACK_HOLES[0]);
            expect(starMap.flight).toBeNull();
            expect(starMap.viewCenter.ra).toBeCloseTo(blackHole().ra, 6);
            expect(starMap.zoom).toBeGreaterThan(20);
            expect($('selectedObject').textContent).toContain('Sagittarius A*\nblack hole\nCenter of the Milky Way');
        });

        test('Z and the button zoom to the selected object', () => {
            expect($('zoomToObject').hidden).toBe(true);
            press('z'); // nothing selected: nothing happens
            expect(starMap.zoom).toBe(1);

            starMap.selectObject({ name: 'Saturn', type: 'planet' });
            expect($('zoomToObject').hidden).toBe(false);
            press('z');
            expect(starMap.zoom).toBeGreaterThan(20);
            starMap.zoom = 1;
            click('zoomToObject');
            expect(starMap.zoom).toBeGreaterThan(20);
        });

        test('with WebGL the camera glides there, and dragging stops it', () => {
            starMap.sky = { available: true, draw: jest.fn(), reduceQuality: jest.fn() };
            starMap.followObject(BLACK_HOLES[0]);
            jest.advanceTimersByTime(500);
            const early = starMap.zoom;
            expect(starMap.flight).not.toBeNull();
            jest.advanceTimersByTime(4000);
            expect(starMap.flight).toBeNull();
            expect(starMap.zoom).toBeGreaterThan(early);
            expect(starMap.viewCenter.dec).toBeCloseTo(blackHole().dec, 6);
            expect(starMap.sky.draw).toHaveBeenCalled();

            starMap.flyTo({ ra: 1, dec: 1 }, 2);
            starMap.panBy(5, 5);
            expect(starMap.flight).toBeNull();
        });
    });

    describe('time', () => {
        test('follows the clock until the time is changed, and again after Now', () => {
            jest.advanceTimersByTime(3000);
            expect(starMap.currentDate.toISOString()).toBe('2026-12-26T05:00:03.000Z');

            click('nextHour');
            jest.advanceTimersByTime(3000);
            expect(starMap.currentDate.toISOString()).toBe('2026-12-26T06:00:03.000Z');
            expect($('liveStatus').textContent).toBe('');

            click('resetToNow');
            expect($('liveStatus').textContent).toBe('● Live');
            expect(starMap.currentDate.toISOString()).toBe('2026-12-26T05:00:06.000Z');
        });

        test('clock and inputs agree in the selected timezone', () => {
            change('timezoneSelect', 'America/Los_Angeles');
            expect($('dateInput').value).toBe('2026-12-25'); // still the 25th there
            expect($('timeInput').value).toBe('21:00:00');
            expect($('currentDateTime').textContent).toMatch(/25.*9:00:00/);

            change('timeInput', '22:30:00');
            expect(starMap.currentDate.toISOString()).toBe('2026-12-26T06:30:00.000Z');
        });

        test('plays at the selected speed in both directions', () => {
            change('speedSelect', '3600');
            const start = starMap.currentDate.getTime();
            click('playPause');
            jest.advanceTimersByTime(2000);
            click('playPause');
            const hours = (starMap.currentDate - start) / 3600000;
            expect(hours).toBeGreaterThan(1.9);
            expect(hours).toBeLessThan(2.05);

            click('fastRewind');
            expect($('timeAcceleration').textContent).toBe('Speed: Reverse 10 hr/sec');
            jest.advanceTimersByTime(1000);
            expect(starMap.currentDate.getTime()).toBeLessThan(start);
        });

        test('playback stops at the end of the supported range', () => {
            starMap.setDate(new Date(Date.UTC(9999, 11, 29)));
            change('speedSelect', '31556952');
            click('playPause');
            jest.advanceTimersByTime(1000);
            expect(starMap.isPlaying).toBe(false);
        });
    });

    describe('search', () => {
        const type = (text) => {
            $('searchInput').value = text;
            $('searchInput').dispatchEvent(new Event('input'));
        };

        test.each([
            ['M31', 'M31 (Andromeda Galaxy)', 0.7125, 41.27],
            ['orion', 'Orion', 5.44, 6.51],
            ['betelgeuse', 'Betelgeuse', 5.92, 7.41]
        ])('%s centers the map on it', (query, name, ra, dec) => {
            type(query);
            press('Enter', $('searchInput'));
            expect($('followingObject').textContent).toBe(`Following: ${name}`);
            expect(starMap.viewCenter.ra).toBeCloseTo(ra, 1);
            expect(starMap.viewCenter.dec).toBeCloseTo(dec, 1);
            expect($('searchResults').hidden).toBe(true);
        });

        test('a followed planet stays centered as time passes', () => {
            type('jupiter');
            press('Enter', $('searchInput'));
            for (let i = 0; i < 12; i++) click('nextMonth');
            const expected = new SolarSystem().getPosition('Jupiter', starMap.currentDate);
            expect(starMap.viewCenter.ra).toBeCloseTo(expected.ra, 6);
        });

        test('arrow keys pick a result and a miss is harmless', () => {
            type('leo');
            press('ArrowDown', $('searchInput'));
            press('ArrowDown', $('searchInput'));
            expect($('searchResults').children[1].classList.contains('selected')).toBe(true);

            type('zzzz');
            press('Enter', $('searchInput'));
            expect($('searchResults').textContent).toBe('No objects found');
            expect(starMap.followingObject).toBeNull();
        });
    });
});
