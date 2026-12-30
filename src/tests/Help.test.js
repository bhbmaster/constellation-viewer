import { jest } from '@jest/globals';
import { CHALLENGES } from '../components/Challenges.js';
import { Explore } from '../components/Explore.js';
import { setupHelp } from '../components/Help.js';
import { keepPanelsApart } from '../components/PanelRoom.js';
import { setupPlaces } from '../components/Places.js';
import { setupSearch } from '../components/SearchBox.js';
import { WEAPONS } from '../space/Arsenal.js';
import { $, addGraphics, change, click, closePage, openPage, press } from './page.js';

describe('Help', () => {
    let starMap;
    let explore;
    const player = { close: jest.fn() };
    const challenges = { open: jest.fn() };
    const shownPages = () => [...document.querySelectorAll('.help-page')].filter(page => !page.hidden).map(({ id }) => id);
    const follow = name => document.querySelector(`#helpModal [data-open="${name}"]`).click();

    beforeEach(() => {
        starMap = openPage();
        addGraphics(starMap);
        explore = new Explore(starMap);
        setupHelp(starMap, explore, player, challenges);
        jest.clearAllMocks();
    });
    afterEach(() => closePage(starMap));

    test('opens from the row, from the options and with ?, and closes again', () => {
        const button = [...document.querySelectorAll('.explore button')].at(-1);
        expect(button.textContent).toBe('Help');
        const ways = [
            [() => button.click(), () => press('Escape')], [() => click('helpButton'), () => click('closeHelp')],
            [() => click('helpPill'), () => click('helpModal')], [() => press('?'), () => press('?')]
        ];
        for (const [open, close] of ways) {
            open();
            expect($('helpModal').hidden).toBe(false);
            expect(document.activeElement.id).toBe('helpControls'); // the arrow keys scroll it
            expect(document.querySelector('.controls').inert).toBe(true);
            close();
            expect($('helpModal').hidden).toBe(true);
            expect(document.querySelector('.controls').inert).toBe(false);
        }
    });

    test('has a page for each topic', () => {
        press('?');
        expect(shownPages()).toEqual(['helpControls']);
        click('helpTabModes');
        expect(shownPages()).toEqual(['helpModes']);
        press('ArrowRight', $('helpModes'));
        expect(shownPages()).toEqual(['helpGuide']);
        $('helpTabGuide').focus();
        press('ArrowRight', $('helpTabGuide'));
        expect(document.activeElement.id).toBe('helpTabAbout');
        press('ArrowRight', $('helpTabAbout'));
        expect(shownPages()).toEqual(['helpControls']);
        press('ArrowLeft', $('helpTabControls'));
        expect(shownPages()).toEqual(['helpAbout']);
        press('?');
        press('?');
        expect(shownPages()).toEqual(['helpAbout']); // where you left
    });

    test('names who made this and leads to the source', () => {
        const about = $('helpAbout');
        for (const name of ['Kostia', 'bhbmaster', 'Claude']) expect(about.textContent).toContain(name);
        const links = [...about.querySelectorAll('a')].map(({ href }) => href);
        expect(links).toContain('https://github.com/bhbmaster/constellation-viewer');
        expect(document.querySelector('.help-window footer').textContent).toMatch(/Kostia \(bhbmaster\) and Claude\s+GitHub/);
        press('?');
        expect(about.textContent).toContain('Version: development');
    });

    test('explains every weapon and every challenge', () => {
        const names = [...$('helpModes').querySelectorAll('dt')].map(({ textContent }) => textContent.trim());
        Object.values(WEAPONS).filter(({ isHidden }) => !isHidden).forEach(({ name }, i) => expect(names).toContain(`${i + 1} ${name}`));
        for (const { title } of CHALLENGES) expect(names).toContain(title);
    });

    test('leads to every game mode', () => {
        press('?');
        follow('space');
        expect(starMap.help.isOpen).toBe(false);
        expect(starMap.space.active).toBe(true);
        follow('space');
        expect(starMap.space.active).toBe(true); // already there
        follow('map');
        expect(starMap.space.active).toBe(false);
        follow('weapons');
        expect($('weaponPanel').open).toBe(true);
        follow('challenges');
        expect(challenges.open).toHaveBeenCalled();
        expect(player.close).toHaveBeenCalledTimes(5);
        const open = jest.spyOn(explore, 'openById');
        for (const name of ['tonight', 'events', 'tours', 'satellites', 'point']) {
            follow(name);
            expect(open).toHaveBeenLastCalledWith(name);
        }
    });
});

describe('Room for the panels', () => {
    let starMap;
    beforeEach(() => { starMap = openPage(); });
    afterEach(() => {
        delete window.matchMedia;
        closePage(starMap);
    });

    /** Put the panels at fixed places, as the browser would */
    const place = (selector, { left = 10, right = 250, top, bottom }) => {
        const element = document.querySelector(selector);
        jest.spyOn(element, 'getBoundingClientRect').mockReturnValue({ left, right, top, bottom, width: right - left, height: bottom - top });
        return element;
    };
    const open = (panel) => {
        panel.open = true;
        panel.dispatchEvent(new Event('toggle'));
    };

    test('of two panels that cover each other, the one opened last stays open', () => {
        const options = place('.controls', { top: 10, bottom: 778 });
        const weapons = place('.weapons', { top: 800, bottom: 850 });
        place('.info-panel', { left: 1300, right: 1500, top: 10, bottom: 80 });
        const legend = place('.legend', { left: 1360, right: 1500, top: 570, bottom: 850 });
        keepPanelsApart();
        open(weapons);
        expect([options.open, weapons.open, legend.open]).toEqual([true, true, true]);
        place('.weapons', { top: 324, bottom: 850 });
        open(weapons);
        expect([options.open, weapons.open]).toEqual([false, true]);
        open(options);
        expect([options.open, weapons.open]).toEqual([true, false]);
    });

    test('panels fold when the window gets small or low, and come back with the room', () => {
        let isSmall = false;
        window.matchMedia = () => ({ matches: isSmall, addEventListener: () => {} });
        const options = place('.controls', { top: 10, bottom: 778 });
        const weapons = place('.weapons', { top: 800, bottom: 850 });
        const legend = place('.legend', { left: 1360, right: 1500, top: 570, bottom: 850 });
        place('.info-panel', { left: 1300, right: 1500, top: 10, bottom: 80 });
        const resize = () => window.dispatchEvent(new Event('resize'));
        keepPanelsApart();
        expect([options.open, weapons.open, legend.open]).toEqual([true, false, true]);
        isSmall = true;
        resize();
        expect([options.open, weapons.open, legend.open]).toEqual([false, false, false]);
        open(options); // someone wants it on the small screen, and it stays
        resize();
        expect(options.open).toBe(true);
        isSmall = false;
        resize();
        expect([options.open, weapons.open, legend.open]).toEqual([true, false, true]);
        place('.info-panel', { left: 1300, right: 1500, top: 10, bottom: 600 }); // over the legend
        resize();
        expect(legend.open).toBe(false);
        place('.info-panel', { left: 1300, right: 1500, top: 10, bottom: 80 });
        resize();
        expect(legend.open).toBe(true);
    });

    test('small screens make room for what was chosen in the options', () => {
        setupPlaces(starMap);
        setupSearch(starMap);
        const options = document.querySelector('.controls');
        const search = () => {
            $('searchInput').value = 'saturn';
            $('searchInput').dispatchEvent(new Event('input'));
            document.querySelector('.search-result-item').click();
        };
        const ways = [search, () => change('placesSelect', '0'), () => click('spaceButton')];
        for (const isSmall of [false, true]) {
            window.matchMedia = () => ({ matches: isSmall });
            for (const choose of ways) {
                options.open = true;
                choose();
                expect(options.open).toBe(!isSmall);
            }
        }
    });

    test('calendar height changes reach the info panel after resize notifications finish', () => {
        let resized;
        const previous = window.ResizeObserver;
        window.ResizeObserver = class {
            constructor(callback) { resized = callback; }
            observe() {}
        };
        const style = document.body.style;
        try {
            new Explore(starMap);
            const controls = document.querySelector('.time-controls');
            jest.spyOn(controls, 'offsetHeight', 'get').mockReturnValue(352);
            resized();
            expect(style.getPropertyValue('--time-height')).toBe('');
            jest.advanceTimersByTime(20);
            expect(style.getPropertyValue('--time-height')).toBe('352px');
        } finally {
            window.ResizeObserver = previous;
            style.removeProperty('--time-height');
        }
    });

    test('the date and step controls open and fold on request', () => {
        new Explore(starMap);
        const controls = document.querySelector('.time-controls');
        click('moreTime');
        expect(controls.classList.contains('expanded')).toBe(true);
        expect($('moreTime').getAttribute('aria-expanded')).toBe('true');
        click('moreTime');
        expect(controls.classList.contains('expanded')).toBe(false);
    });

    test('the row stands on top of the time controls while a phone is held upright', () => {
        let isUpright = true;
        let turn = null;
        window.matchMedia = query => ({ matches: /min-height/.test(query) && isUpright, addEventListener: (type, listener) => { turn = listener; } });
        const { row } = new Explore(starMap);
        expect(row.parentElement).toBe(document.querySelector('.time-controls'));
        isUpright = false;
        turn();
        expect(row.parentElement).toBe(document.body);
        isUpright = true;
        turn();
        expect(row.parentElement.firstElementChild).toBe(row);
    });
});
