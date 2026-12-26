import { jest } from '@jest/globals';
import { CHALLENGES } from '../components/Challenges.js';
import { Explore } from '../components/Explore.js';
import { setupHelp } from '../components/Help.js';
import { setupWeapons } from '../components/WeaponPanel.js';
import { WEAPONS } from '../space/Arsenal.js';
import { $, addGraphics, click, closePage, openPage, press } from './page.js';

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

    test('options and weapons stay open together only where both fit', () => {
        setupWeapons(starMap);
        const options = document.querySelector('.controls');
        const weapons = $('weaponPanel');
        const open = (panel, bottom, top) => {
            jest.spyOn(options, 'getBoundingClientRect').mockReturnValue({ bottom });
            jest.spyOn(weapons, 'getBoundingClientRect').mockReturnValue({ top });
            panel.open = true;
            panel.dispatchEvent(new Event('toggle'));
            return [options.open, weapons.open];
        };
        weapons.open = false;
        expect(open(weapons, 778, 800)).toEqual([true, true]);
        weapons.open = false;
        expect(open(weapons, 778, 324)).toEqual([false, true]);
        expect(open(options, 778, 324)).toEqual([true, false]);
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
