// Tests for StarMap and the search box, using the real page markup
import { jest } from '@jest/globals';
import { $, addGraphics, change, click, closePage, drawnText, openPage, pointer, press } from './page.js';
import { ISS, answer, csv } from './samples.js';
import { StarMap } from '../components/StarMap.js';
import { setupEvents } from '../components/Events.js';
import { Player } from '../components/Player.js';
import { Explore } from '../components/Explore.js';
import { openLink, setupShare } from '../components/Share.js';
import { setupTonight } from '../components/Tonight.js';
import { loadHomeBase, setupHomeBase } from '../components/HomeBase.js';
import { PLACES, setupPlaces } from '../components/Places.js';
import { setupSearch } from '../components/SearchBox.js';
import { setupWeapons } from '../components/WeaponPanel.js';
import { SolarSystem } from '../components/SolarSystem.js';
import { BLACK_HOLES } from '../data/ConstellationData.js';
import { motionVectors } from '../data/StarMotion.js';
import { CoordinateUtils } from '../utils/CoordinateUtils.js';
import { altitudeOf, azimuthOf, standOn } from '../utils/Horizon.js';
import { direction, dot, length, normalize, subtract } from '../utils/Vector.js';

describe('StarMap', () => {
    let starMap;

    beforeEach(() => {
        starMap = openPage();
        setupSearch(starMap);
    });

    afterEach(() => closePage(starMap));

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
        test('zoomed clicks pick a moving faint star over a nearby label, but never through a planet', () => {
            const star = { ra: 6, dec: 0, mag: 6, bv: 0.5, motionDec: 3200 };
            const { start, change, closeness } = motionVectors(star);
            const data = new Float32Array([...start, star.mag, star.bv, ...change, closeness]);
            Object.assign(starMap.sky, { available: true, faintStars: [star], faintBuffer: { count: 1, data } });
            const target = starMap.findObject({ type: 'star', faintIndex: 0 });
            starMap.viewCenter = starMap.locate(target);
            starMap.objects = { stars: [], blackHoles: [], deepSky: [] };
            const bodies = jest.spyOn(starMap, 'visibleBodies').mockReturnValue([]);
            const pickCenter = () => starMap.findObjectAt(800, 600);
            expect(pickCenter()).toBeNull();
            starMap.zoom = 80;
            expect(pickCenter()).toEqual(target);
            const nearby = starMap.screenToSky(805, 600);
            starMap.objects.stars.push({ ...nearby, mag: 3, name: 'Neighbor' });
            expect(pickCenter()).toEqual(target);
            expect(starMap.findObjectAt(805, 600).name).toBe('Neighbor');
            bodies.mockReturnValue([{ ...starMap.viewCenter, name: 'Mars', type: 'planet', size: 3 }]);
            expect(pickCenter().name).toBe('Mars');
        });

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
            starMap.sky = { available: true, moonMarks: [], draw: jest.fn(), reduceQuality: jest.fn() };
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

    describe('space', () => {
        const EARTH_RADIUS = 6378.1 / 149597870.7;
        const distanceTo = name => length(subtract(starMap.space.camera.position, starMap.space.body(name).position));

        beforeEach(() => addGraphics(starMap));

        test('takes off from the home base until Earth is in view, and returns to the map', () => {
            starMap.setHomeBase({ name: 'Quito', latitude: -0.2, longitude: -78.5 });
            click('spaceButton');
            jest.advanceTimersByTime(200);
            expect(distanceTo('Earth') / EARTH_RADIUS).toBeLessThan(1.1);
            jest.advanceTimersByTime(8000);
            expect(distanceTo('Earth') / EARTH_RADIUS).toBeCloseTo(3.5, 1);
            const { camera } = starMap.space;
            const toEarth = normalize(subtract(starMap.space.body('Earth').position, camera.position));
            expect(dot(camera.axes.forward, toEarth)).toBeGreaterThan(0.999);
            expect(drawnText(starMap)).toContain('Quito');
            expect($('spaceStatus').textContent).toMatch(/Distance: 15,9\d\d km/);

            click('spaceButton');
            expect(starMap.space.active).toBe(false);
            expect(starMap.selectedObject).toBeNull(); // Earth is not on the map
            starMap.render();
        });

        test('a click on Earth offers a new home base', () => {
            click('spaceButton');
            jest.advanceTimersByTime(8000);
            const { latitude, longitude } = starMap.space.findPlace(800, 600);
            expect(starMap.space.findPlace(5, 5)).toBeNull();
            pointer('pointerdown', 800, 600);
            pointer('pointerup', 800, 600);
            expect($('setHomeBase').hidden).toBe(false);
            click('setHomeBase');
            expect(starMap.homeBase.latitude).toBeCloseTo(latitude, 1);
            expect(starMap.homeBase.longitude).toBeCloseTo(longitude, 1);
        });

        test('flies to places of every kind and looks at them', () => {
            setupPlaces(starMap);
            const options = [...$('placesSelect').querySelectorAll('option')];
            for (const name of ['Io', 'Sagittarius A*', 'Milky Way', 'M42 (Orion Nebula)', 'Sirius', 'Saturn']) {
                change('placesSelect', options.find(option => option.textContent === name).value);
                jest.advanceTimersByTime(10000);
                const { camera, target } = starMap.space;
                const place = starMap.space.locate(target);
                const offset = subtract(place.position, camera.position);
                expect(target.name).toBe(name);
                expect(dot(camera.axes.forward, normalize(offset))).toBeGreaterThan(0.999);
                expect(length(offset) / place.radius).toBeLessThan(26);
            }
        });

        test('keys move and roll freely, and planets are solid', () => {
            starMap.visit({ name: 'Mars', type: 'planet' });
            jest.advanceTimersByTime(10000);
            const before = distanceTo('Mars');
            const { up } = starMap.space.camera.axes;
            press('e');
            jest.advanceTimersByTime(500);
            document.dispatchEvent(new KeyboardEvent('keyup', { key: 'e' }));
            expect(dot(up, starMap.space.camera.axes.up)).toBeLessThan(0.95);

            press('w');
            jest.advanceTimersByTime(1000);
            expect(distanceTo('Mars')).toBeLessThan(before);
            expect(starMap.space.target).toBeNull();
            jest.advanceTimersByTime(20000);
            expect(distanceTo('Mars')).toBeGreaterThanOrEqual(starMap.space.body('Mars').radius);
        });

        test('dragging circles around the target and keeps the distance', () => {
            starMap.visit({ name: 'Jupiter', type: 'planet' });
            jest.advanceTimersByTime(10000);
            const before = { position: starMap.space.camera.position, distance: distanceTo('Jupiter') };
            pointer('pointerdown', 800, 600);
            pointer('pointermove', 1000, 650);
            pointer('pointerup', 1000, 650);
            expect(distanceTo('Jupiter')).toBeCloseTo(before.distance, 9);
            expect(length(subtract(starMap.space.camera.position, before.position))).toBeGreaterThan(before.distance * 0.5);
        });

        test('time carries the camera along with the planet', () => {
            starMap.visit({ name: 'Saturn', type: 'planet' });
            jest.advanceTimersByTime(10000);
            const before = distanceTo('Saturn');
            click('nextYear');
            jest.advanceTimersByTime(100);
            expect(distanceTo('Saturn')).toBeCloseTo(before, 6);
        });

        test('without WebGL, moons lead to their planet on the map', () => {
            starMap.sky.available = false;
            starMap.followObject({ name: 'Titan', type: 'moon' });
            expect(starMap.space.active).toBe(false);
            expect(starMap.followingObject.name).toBe('Saturn');
        });
    });

    describe('weapons', () => {
        const orion = { ra: 5.6, dec: -1 };
        beforeEach(() => {
            setupWeapons(starMap);
            starMap.animated = false; // everything happens at once
            starMap.viewCenter = orion;
            starMap.render();
        });
        const near = () => starMap.objects.stars.filter(star => CoordinateUtils.angularSeparation(star, orion) < 7).length;

        test('the Skyeater leaves empty sky, and the sky can be restored', () => {
            const before = near();
            expect(before).toBeGreaterThan(10);
            starMap.arsenal.range = 63241 * 5; // five light years: every star is behind it
            press('x');
            starMap.render();
            expect(near()).toBe(0);
            expect(starMap.objects.stars.length).toBeGreaterThan(1500);
            click('restoreSky');
            starMap.render();
            expect(near()).toBe(before);
            expect($('restoreSky').disabled).toBe(true);
        });

        test('the selected planet is the target, and it is gone afterwards', () => {
            const position = starMap.solarSystem.getPosition('Saturn', starMap.currentDate);
            starMap.viewCenter = { ra: position.ra, dec: position.dec };
            starMap.followObject({ name: 'Saturn', type: 'planet' });
            starMap.render();
            click('fireWeapon');
            expect($('notice').textContent).toMatch(/Ate .*Saturn/);
            expect(starMap.selectedObject).toBeNull();
            expect(starMap.followingObject).toBeNull();
            starMap.ctx.fillText.mockClear();
            starMap.render();
            expect(drawnText(starMap)).not.toContain('Saturn');
        });

        test('the twister moves stars and destroys none', () => {
            const before = starMap.objects.stars.map(({ ra, dec }) => ({ ra, dec }));
            starMap.arsenal.weapon = 'twister';
            click('fireWeapon');
            starMap.render();
            const { stars } = starMap.objects;
            expect(stars).toHaveLength(before.length);
            const moved = stars.map((star, i) => CoordinateUtils.angularSeparation(star, before[i]));
            expect(Math.max(...moved)).toBeGreaterThan(3);
            stars.forEach((star, i) => {
                if (CoordinateUtils.angularSeparation(before[i], orion) > 20) expect(moved[i]).toBeLessThan(0.1);
            });
        });

        test('supernova and genesis leave something new to look at', () => {
            for (const weapon of ['supernova', 'genesis']) {
                starMap.arsenal.weapon = weapon;
                click('fireWeapon');
            }
            starMap.render();
            expect(starMap.objects.deepSky.filter(({ note }) => note === 'Made by you')).toHaveLength(2);
        });

        test('sliders set distance and size, and number keys choose a weapon', () => {
            $('weaponPanel').open = true;
            $('weaponRange').value = 1000;
            $('weaponRange').dispatchEvent(new Event('input'));
            expect($('weaponRangeText').textContent).toBe('Distance: 100,000 light years');
            press('3');
            expect(starMap.arsenal.weapon).toBe('slicer');
        });

        test('an animated shot flies, lands and finishes', () => {
            starMap.animated = true;
            starMap.arsenal.fire();
            starMap.arsenal.step(1000);
            expect(starMap.arsenal.isDamaged).toBe(false);
            starMap.arsenal.step(2500);
            expect(starMap.arsenal.isDamaged).toBe(true);
            starMap.arsenal.step(9000);
            expect(starMap.arsenal.shots).toHaveLength(0);
            expect(starMap.arsenal.voids[0].radius).toBe(starMap.arsenal.voids[0].full);
        });
    });

    describe('panels to explore', () => {
        let explore;
        const press = (text, within = document.querySelector('.explore')) => [...within.querySelectorAll('button')].find(button => button.textContent.includes(text)).click();
        beforeEach(() => {
            document.querySelectorAll('.explore, .sheet, .player').forEach(element => element.remove());
            explore = new Explore(starMap);
        });

        test('Tonight lists what to see and shows it above the horizon', () => {
            setupTonight(starMap, explore);
            starMap.setDate(new Date('2026-12-26T03:00:00Z'));
            starMap.homeBase = { name: 'Denver', latitude: 39.74, longitude: -104.99, zone: 'America/Denver' };
            press('Tonight');
            const sheet = document.querySelector('.sheet');
            expect(sheet.hidden).toBe(false);
            expect(sheet.textContent).toContain('Sunset 4:41 PM');
            expect(sheet.textContent).toContain('Best hour');
            // The list follows the time that a button leads to
            const moon = () => [...sheet.querySelectorAll('.target')].find(({ textContent }) => textContent.startsWith('Moon'));
            expect(moon().textContent).toContain('Up now, 11° high in the east. Highest at 2:20 AM');
            press('Show at 2:20 AM', moon());
            expect(moon().textContent).toContain('Up now, 69° high in the south. It sinks from now on.');
            sheet.querySelector('button.name[title="Show where it is now"] strong').click();
            expect(starMap.selectedObject.name).toBe('Moon');
            [...sheet.querySelectorAll('button.name')].find(({ textContent }) => textContent.startsWith('Jupiter')).click();
            expect(starMap.selectedObject.name).toBe('Jupiter');
            expect(starMap.showHorizon).toBe(true);
            expect(starMap.currentDate.getTime()).toBeGreaterThan(Date.parse('2026-12-26T05:00:00Z'));
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            expect(sheet.hidden).toBe(true);
        });

        test('Tonight moves every chart together without rebuilding the list on every tick', () => {
            setupTonight(starMap, explore);
            starMap.homeBase = { name: 'My location', latitude: 39.74, longitude: -104.99, zone: 'America/Denver' };
            starMap.setDate(new Date('2027-01-14T06:59:00Z'));
            press('Tonight');
            const marks = [...explore.body.querySelectorAll('line.now')];
            expect(marks.length).toBeGreaterThan(2);
            const position = () => Number.parseFloat(marks[0].getAttribute('transform').slice(10));
            const before = position();
            starMap.setDate(new Date('2027-01-14T07:01:00Z'));
            expect(position()).toBeGreaterThan(before);
            expect(marks.every(mark => mark.isConnected && mark.getAttribute('transform') === marks[0].getAttribute('transform'))).toBe(true);
            expect(explore.body.querySelector('.lead').textContent).toContain('January 13');
            starMap.setDate(new Date('2027-01-14T06:58:00Z'));
            expect(position()).toBeLessThan(before);
            explore.close();
        });

        test('Tonight follows the clock at one day per second, including daylight and reverse', () => {
            setupTonight(starMap, explore);
            starMap.homeBase = { name: 'My location', latitude: 39.74, longitude: -104.99, zone: 'America/Denver' };
            starMap.setDate(new Date('2026-12-31T05:00:00Z'));
            press('Tonight');
            const heading = () => explore.body.querySelector('.lead').textContent;
            const refresh = jest.spyOn(explore, 'refresh');
            expect(heading()).toContain('December 30');
            starMap.isPlaying = true;
            starMap.playbackSpeed = 86400;
            starMap.setDate(new Date('2027-01-13T22:56:33Z'));
            expect(heading()).toContain('January 13');
            expect(explore.body.querySelector('.night .now').style.display).toBe('none');
            const start = Date.parse('2027-01-14T04:00:00Z');
            for (let i = 0; i < 30; i++) {
                starMap.setDate(new Date(start + i * 60000));
                jest.advanceTimersByTime(10);
            }
            expect(refresh.mock.calls.length).toBeLessThan(5);
            expect(heading()).toContain('night of Wednesday, January 13');
            expect(explore.body.querySelector('.night .now').style.display).toBe('');
            starMap.setDate(new Date('2027-01-14T14:31:00Z'));
            expect(heading()).toContain('January 14');
            starMap.setDate(new Date('2027-01-14T13:59:00Z'));
            expect(heading()).toContain('January 13');
            starMap.setDate(new Date('2027-01-14T13:01:00Z'));
            starMap.stopPlayback();
            jest.advanceTimersByTime(300);
            const before = explore.body.querySelector('.ends').textContent;
            starMap.setHomeBase({ ...starMap.homeBase, latitude: 25 });
            expect(explore.body.querySelector('.ends').textContent).not.toBe(before);
            explore.close();
        });

        test('a closed Tonight panel cannot overwrite the next panel with a worker result', () => {
            const original = global.Worker;
            const worker = { postMessage: jest.fn(), terminate: jest.fn() };
            global.Worker = jest.fn(() => worker);
            try {
                setupTonight(starMap, explore);
                press('Tonight');
                starMap.isPlaying = true;
                starMap.playbackSpeed = 86400;
                starMap.setDate(new Date('2027-01-10T05:00:00Z'));
                starMap.setDate(new Date('2027-01-11T05:00:00Z'));
                expect(worker.postMessage).toHaveBeenCalledTimes(1);
                explore.open({ render: body => { body.textContent = 'Other panel'; } });
                expect(worker.terminate).toHaveBeenCalledTimes(1);
                const refresh = jest.spyOn(explore, 'refresh');
                worker.onmessage({ data: {} });
                jest.advanceTimersByTime(500);
                expect(refresh).not.toHaveBeenCalled();
                explore.close();
            } finally {
                global.Worker = original;
            }
        });

        test('the event list waits until time stands still again', () => {
            setupEvents(starMap, explore, new Player(starMap));
            starMap.homeBase = { name: 'Denver', latitude: 39.74, longitude: -104.99, zone: 'America/Denver' };
            const sheet = document.querySelector('.sheet');
            const refresh = jest.spyOn(explore, 'refresh');
            starMap.setDate(new Date('2024-01-01T06:00:00Z'));
            press('Events');
            press('Meteors', sheet);
            refresh.mockClear();
            starMap.isPlaying = true;
            starMap.playbackSpeed = 2629746;
            for (let day = 10; day <= 100; day += 10) {
                starMap.setDate(new Date(Date.UTC(2024, 0, day, 6)));
                jest.advanceTimersByTime(100);
            }
            expect(refresh).not.toHaveBeenCalled();
            starMap.stopPlayback();
            jest.advanceTimersByTime(700);
            expect(refresh).toHaveBeenCalledTimes(1);
            expect(sheet.textContent).toContain('PlanetsLyrids meteor showerApr 22, 2024');
            starMap.isPlaying = true;
            starMap.playbackSpeed = 3600;
            starMap.setDate(new Date('2024-05-01T06:00:00Z'));
            expect(refresh).toHaveBeenCalledTimes(1);
            starMap.stopPlayback();
            refresh.mockClear();
            starMap.setHomeBase({ name: 'Sydney', latitude: -33.87, longitude: 151.21, zone: 'Australia/Sydney' });
            expect(refresh).toHaveBeenCalled();
        });

        test('a picture leaves alone what is switched while its maps load', async () => {
            const loaded = [];
            starMap.sky.isExact = false;
            starMap.sky.whenLoaded = () => new Promise(resolve => loaded.push(resolve));
            const picture = starMap.takePicture({ width: 800, height: 600, names: true, lines: false });
            expect(starMap.showGrid).toBe(true); // hidden only while it draws
            starMap.setOption('showGrid', false);
            loaded.forEach(resolve => resolve());
            await picture;
            expect(starMap.showGrid).toBe(false);
            expect(starMap.showConstellations).toBe(true);
        });

        test('Share writes a link that opens the same view', () => {
            setupShare(starMap, explore);
            starMap.setDate(new Date('2024-04-08T18:42:00Z'));
            starMap.viewCenter = { ra: 1.2, dec: 7.5 };
            starMap.zoom = 4;
            starMap.setOption('showGrid', false);
            starMap.selectObject({ name: 'Venus', type: 'planet' });
            press('Share');
            const link = new URL(document.querySelector('.sheet input').value);

            starMap.setDate(new Date());
            starMap.viewCenter = { ra: 20, dec: 0 };
            starMap.zoom = 1;
            starMap.setOption('showGrid', true);
            starMap.selectObject(null);
            expect(openLink(starMap, link.hash)).toBe(true);
            expect(starMap.currentDate.toISOString()).toBe('2024-04-08T18:42:00.000Z');
            expect(starMap.viewCenter).toEqual({ ra: 1.2, dec: 7.5 });
            expect(starMap.zoom).toBe(4);
            expect(starMap.showGrid).toBe(false);
            expect(starMap.selectedObject.name).toBe('Venus');
        });

        test('Events lists eclipses, plays one and goes back', () => {
            const player = new Player(starMap);
            setupEvents(starMap, explore, player);
            starMap.setDate(new Date('2024-03-01T00:00:00Z'));
            starMap.homeBase = { name: 'Denver', latitude: 39.74, longitude: -104.99, zone: 'America/Denver' };
            press('Events');
            const sheet = document.querySelector('.sheet');
            press('Eclipses', sheet);
            press('Total solar eclipse', sheet);
            expect(sheet.textContent).toContain('Denver: up to 65% of the Sun is covered, at 12:40 PM');
            press('Watch from Denver', sheet);
            expect(sheet.hidden).toBe(true);
            expect(player.isOpen).toBe(true);
            const panel = document.querySelector('.player');
            expect(panel.textContent).toContain('Total solar eclipse, seen from Denver');
            player.seek(0.5);
            expect(starMap.currentDate.toISOString()).toMatch(/^2024-04-08T18:4/);
            expect(panel.textContent).toMatch(/The Moon covers 6\d% of the Sun/);
            const before = starMap.currentDate.getTime();
            player.advance(1);
            expect(starMap.currentDate.getTime()).toBeGreaterThan(before + 60000);
            document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }));
            expect(player.isPlaying).toBe(false);
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            expect(player.isOpen).toBe(false);
            expect(starMap.currentDate.toISOString()).toBe('2024-03-01T00:00:00.000Z');
        });

        test('H hides the panels and brings them back', () => {
            setupShare(starMap, explore);
            const press_ = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH' }));
            press_();
            expect(document.body.classList.contains('no-panels')).toBe(true);
            press_();
            expect(document.body.classList.contains('no-panels')).toBe(false);
        });
    });

    describe('home base', () => {
        test('the menu shows the sky above the chosen city and remembers it', () => {
            setupHomeBase(starMap);
            change('homeSelect', 'Sydney');
            // Not exactly the latitude, because the pole of the sky has moved a little since 2000
            expect(Math.abs(starMap.viewCenter.dec + 33.87)).toBeLessThan(0.2);
            expect($('showHorizon').checked).toBe(true);
            starMap.render();
            expect(drawnText(starMap)).toContain('N');
            expect(loadHomeBase().name).toBe('Sydney');
            localStorage.setItem('homeBase', '{"latitude":"x"}');
            expect(loadHomeBase().name).toEqual(expect.any(String));
            localStorage.clear();
        });
    });

    test.each([2026, 12000])('the letters on the horizon stand where north, east, south and west are in the year %i', (year) => {
        const date = new Date('2026-12-26T05:00:00Z');
        date.setUTCFullYear(year);
        starMap.setDate(date);
        starMap.lookFromHome(null);
        starMap.zoom = 0.6; // all of the horizon
        const addLabel = jest.spyOn(starMap, 'addLabel');
        starMap.render();
        const stand = standOn(starMap.homeBase, starMap.currentDate);
        for (const [letter, azimuth] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
            const [, x, y] = addLabel.mock.calls.find(([text]) => text === letter);
            const { ra, dec } = starMap.screenToSky(x, y - 5);
            expect(altitudeOf(direction(ra, dec), stand)).toBeCloseTo(0, 0);
            expect(Math.abs((azimuthOf(direction(ra, dec), stand) - azimuth + 540) % 360 - 180)).toBeLessThan(0.5);
        }
    });

    describe('satellites on the map', () => {
        const station = () => starMap.passing.find(({ name }) => name === 'International Space Station');
        beforeEach(async () => {
            global.fetch = jest.fn(async () => answer(csv(ISS)));
            await starMap.satellites.start();
            // Wait for it to pass above
            for (let i = 0; i < 2000; i++) {
                starMap.setDate(new Date(starMap.currentDate.getTime() + 60000));
                if (starMap.satellites.seenFrom('International Space Station', starMap.homeBase, starMap.currentDate).altitude > 20) break;
            }
            starMap.render();
        });
        afterEach(() => delete global.fetch);

        test('one that is followed is let go when the day is too far away', () => {
            starMap.followObject(station());
            expect(starMap.followingObject.name).toBe('International Space Station');
            const place = starMap.locate(starMap.followingObject);
            expect(starMap.viewCenter.ra).toBeCloseTo(place.ra, 6);
            click('nextYear');
            starMap.render();
            expect(starMap.followingObject).toBeNull();
            expect(starMap.selectedObject).toBeNull();
            expect($('notice').textContent).toContain('only known for a few weeks');
        });

        test('one that is selected is let go when satellites are switched off', () => {
            starMap.selectObject(station());
            starMap.satellites.stop();
            starMap.render();
            starMap.updateDisplay();
            expect(starMap.selectedObject).toBeNull();
        });
    });

    test('every place in the menu exists', () => {
        for (const place of Object.values(PLACES).flat()) expect(place?.name).toEqual(expect.any(String));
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
            starMap.setDate(new Date(Date.UTC(200000, 11, 29)));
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
