import { jest } from '@jest/globals';
import { Explore } from '../components/Explore.js';
import { SolarSystem } from '../components/SolarSystem.js';
import { setupDiscover } from '../features/Discover.js';
import { setupObservatory } from '../features/Observatory.js';
import { nextApproach, setupOrrery } from '../features/Orrery.js';
import { CONSTANTS } from '../utils/Constants.js';
import { ORBITS } from '../utils/Orbits.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { length, subtract } from '../utils/Vector.js';
import { $, closePage, openPage } from './page.js';

const solar = new SolarSystem();
const day = CONSTANTS.TIME.MS_PER_DAY;
const start = Date.UTC(2026, 11, 26, 5);

test.each(Object.keys(ORBITS))('%s approach is a local minimum, and the next jump moves on', name => {
    const distance = ms => {
        const days = TimeUtils.getDaysSinceJ2000(new Date(ms));
        const earth = solar.getEarth(days);
        return name === 'Earth' ? length(earth) : length(subtract(earth, solar.getHeliocentric(name, days)));
    };
    const near = nextApproach(solar, name, start);
    expect(near).toBeGreaterThan(start);
    expect(distance(near)).toBeLessThan(distance(near - day));
    expect(distance(near)).toBeLessThan(distance(near + day));
    expect(nextApproach(solar, name, near)).toBeGreaterThan(near + day);
});

test('a close pass later this morning is included and the search respects the date limit', () => {
    const near = nextApproach(solar, 'Mars', start);
    expect(new Date(near).toISOString().slice(0, 10)).toBe('2027-02-20');
    expect(Math.abs(nextApproach(solar, 'Mars', near - day / 6) - near)).toBeLessThan(60000);
    expect(nextApproach(solar, 'Mars', CONSTANTS.TIME.MAX)).toBeNull();
});

describe('Solar system clock', () => {
    let api, map;
    const query = selector => document.querySelector('.orrery ' + selector);
    const click = label => [...document.querySelectorAll('.orrery button')].find(b => b.textContent === label).click();
    beforeEach(() => {
        map = openPage();
        api = setupDiscover(map, new Explore(map), { isOpen: false }, {}, [setupObservatory, setupOrrery]);
        $('discovery').showModal = () => { $('discovery').open = true; };
        $('discovery').close = () => { $('discovery').open = false; };
    });
    afterEach(() => {
        api.close();
        closePage(map);
    });

    test('play, reverse and reset use a private clock, cancelled on close', () => {
        api.open('orrery');
        const date = query('input[type=date]');
        const initial = date.value;
        click('Play');
        jest.advanceTimersByTime(240);
        expect(date.value > initial).toBe(true);
        query('input[type=checkbox]').click();
        jest.advanceTimersByTime(480);
        expect(date.value < initial).toBe(true);
        click('Map time');
        expect(date.value).toBe(initial);
        expect(+map.currentDate).toBe(start);
        click('Play');
        api.close();
        jest.advanceTimersByTime(480);
        expect(date.value).toBe(initial);
    });

    test('a search entry selects the right scale and opens the planet on the map at encounter time', () => {
        map.setOption('showPlanets', false);
        api.open('orrery', { planet: 'Saturn' });
        expect(query('.orrery-scales [aria-pressed=true]').textContent).toBe('Outer planets');
        expect(query('h3').textContent).toBe('Saturn');
        click('Next close approach');
        expect(query('input[type=date]').value).toBe('2027-10-18');
        expect(+map.currentDate).toBe(start);
        click('Show Saturn on sky');
        expect($('discovery').open).toBe(false);
        expect(map.followingObject).toMatchObject({ name: 'Saturn', type: 'planet' });
        expect(map.showPlanets).toBe(true);
        expect(+map.currentDate).toBe(nextApproach(solar, 'Saturn', start));
    });

    test('Earth offers perihelion and a view from home', () => {
        api.open('orrery', { planet: 'Uranus' });
        click('Inner planets');
        click('Earth');
        const date = query('input[type=date]');
        date.value = '2025-12-01';
        date.dispatchEvent(new Event('change'));
        click('One orbit later');
        expect(date.value).toBe('2026-12-01');
        click('Next perihelion');
        expect(date.value).toBe('2027-01-03');
        click('See the sky from home');
        expect(map.showHorizon).toBe(true);
        expect(map.followingObject).toBeNull();
        expect(map.currentDate.toISOString().slice(0, 10)).toBe(date.value);
    });
});
