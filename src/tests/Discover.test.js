import { jest } from '@jest/globals';
import { Explore } from '../components/Explore.js';
import { setupSearch } from '../components/SearchBox.js';
import { setupComets } from '../features/Comets.js';
import { setupCloserSky } from '../features/CloserSky.js';
import { setupDiscover } from '../features/Discover.js';
import { setupEclipseLab } from '../features/EclipseLab.js';
import { setupGames } from '../features/Games.js';
import { setupGravity } from '../features/Gravity.js';
import { setupObservatory } from '../features/Observatory.js';
import { setupOrrery } from '../features/Orrery.js';
import { setupStars } from '../features/Stars.js';
import { setupWorlds } from '../features/Worlds.js';
import { $, change, click, closePage, openPage, press } from './page.js';

let map, api;
const query = selector => document.querySelector(selector);
const cards = (selector = '') => [...document.querySelectorAll('.discover-card' + selector)];
const pick = name => [...document.querySelectorAll('.discovery-picks button')].find(b => b.textContent === name).click();
const search = (input, text) => {
    input.value = text;
    input.dispatchEvent(new Event('input'));
};
const command = text => {
    press('k', document.body, { metaKey: true });
    const input = query('.discovery-filter input');
    expect(document.activeElement).toBe(input);
    search(input, text);
    return input;
};

beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('constellation-viewer.achievements', 'broken JSON');
    map = openPage();
    setupSearch(map);
    api = setupDiscover(map, new Explore(map), { isOpen: false }, {}, [setupObservatory]);
    for (const dialog of document.querySelectorAll('dialog')) {
        dialog.showModal = () => { dialog.open = true; };
        dialog.close = () => { dialog.open = false; };
    }
});
afterEach(() => {
    api.close();
    localStorage.clear();
    document.body.classList.remove('minimal-hud', 'no-panels');
    delete document.documentElement.dataset.theme;
    closePage(map);
});

test('command search supports keyboard selection, back, escape and saved awards', () => {
    api.achieve('star', 'First star');
    api.achieve('star', 'First star');
    const input = command('Achievements');
    press('ArrowDown', input);
    press('Enter', input);
    expect(query('.award-list h3').textContent).toBe('1 earned');
    expect(JSON.parse(localStorage.getItem('constellation-viewer.achievements'))).toHaveLength(1);
    query('.discovery-back').click();
    expect(query('.discovery-filter input').value).toBe('Achievements');
    expect(document.activeElement.dataset.tool).toBe('awards');
    $('discovery').dispatchEvent(new Event('cancel', { cancelable: true }));
    expect($('discovery').open).toBe(false);
});

test('search opens individual Halley returns and Back restores the exact card and scroll position', () => {
    setupComets(api);
    const input = command('1P / Hálley');
    const matches = cards('[data-tool=comets]');
    expect(matches).toHaveLength(3);
    query('.discovery-results').scrollTop = 112;
    press('ArrowUp', input);
    expect(matches.at(-1).classList.contains('highlight')).toBe(true);
    press('Enter', input);
    expect(query('.comets-select select').value).toBe('halley2061');
    query('.discovery-back').click();
    expect(query('.discovery-filter input').value).toBe('1P / Hálley');
    expect(query('.discovery-results').scrollTop).toBe(112);
    expect(document.activeElement.textContent).toContain('2061');
    cards('[data-tool=comets]').find(b => b.textContent.includes('1910')).click();
    expect(query('.comets-select select').value).toBe('halley1910');
    query('.discovery-back').click();
    expect(document.activeElement.textContent).toContain('1910');
});

test('search combines words across fields and accepts compact designations and experiment keywords', () => {
    setupComets(api);
    setupGravity(api);
    const input = command('flyby 2023BU');
    expect(cards()).toHaveLength(1);
    expect(cards()[0].textContent).toContain('2023 BU');
    search(input, '2023BU Jupiter');
    expect(cards()).toHaveLength(0);
    expect(query('.discovery-results').textContent).toContain('No matches');
    press('Enter', input);
    expect(document.activeElement).toBe(input);
    search(input, 'BARYCENTER · moon');
    expect(cards()).toHaveLength(1);
    press('Enter', input);
    expect(query('[aria-label="Experiment"]').value).toBe('twins');
});

test('What if opens gravity first and remembers the selected scenario after a closer sky visit', () => {
    setupCloserSky(api);
    setupGravity(api);
    const input = command('what if');
    expect(cards().map(card => card.dataset.tool)).toEqual(['what-if']);
    search(input, 'what if two suns');
    press('Enter', input);
    const button = [...document.querySelectorAll('.gravity-row button')].find(b => b.textContent === 'Closer night sky');
    button.click();
    expect(query('.closer-picker select').value).toBe('Saturn');
    query('.discovery-back').click();
    expect(query('[aria-label="Experiment"]').value).toBe('binary');
    query('.discovery-back').click();
    const again = query('.discovery-filter input');
    search(again, 'What if Andromeda closer');
    press('Enter', again);
    expect(query('.closer-picker select').value).toBe('M31');
});

test('generic sky searches show the tool once and named searches open an individual object', () => {
    setupCloserSky(api);
    setupGravity(api);
    const input = command('');
    for (const term of ['sky', 'distance', 'closer', 'What if night sky', 'What if closer night sky']) {
        search(input, term);
        expect(cards('[data-tool=closer-sky]').map(button => button.dataset.key)).toEqual(['closer-sky']);
    }
    press('Enter', input);
    expect(query('.closer-picker select').value).toBe('Saturn');
    query('.discovery-back').click();
    const again = query('.discovery-filter input');
    search(again, 'What if Jupiter night sky');
    press('Enter', again);
    expect(query('.closer-picker select').value).toBe('Jupiter');
});

test('Enter prefers an exact tool title over matching entries and still opens a named preset directly', () => {
    setupOrrery(api);
    setupEclipseLab(api);
    const input = command('Solar system clock');
    expect(cards('[data-tool=orrery]').length).toBeGreaterThan(1);
    press('Enter', input);
    expect(query('.orrery h3').textContent).toBe('Mars');
    query('.discovery-back').click();
    const restored = query('.discovery-filter input');
    search(restored, 'Orbit of Saturn');
    press('Enter', restored);
    expect(query('.orrery h3').textContent).toBe('Saturn');
    query('.discovery-back').click();
    search(query('.discovery-filter input'), 'ring of fire');
    query('[data-tool=eclipse-lab]').click();
    expect(query('#discovery canvas').getAttribute('aria-label')).toContain('Annular eclipse');
});

test('More picks cycles through featured tools without duplicates and preserves the chosen set on Back', () => {
    [setupComets, setupGravity, setupEclipseLab, setupWorlds, setupStars, setupGames].forEach(setup => setup(api));
    const featured = () => cards('.featured').map(button => button.dataset.tool);
    const catalog = () => cards().map(button => button.dataset.tool).sort();
    click('discoverButton');
    const first = featured();
    expect(first).toEqual(['what-if', 'comets', 'eclipse-lab']);
    expect(catalog()).toEqual([...api.tools.keys()].sort());
    const secondCard = cards('.featured')[1];
    secondCard.parentElement.scrollLeft = 280;
    secondCard.click();
    query('.discovery-back').click();
    expect(document.activeElement).toBe(cards('.featured')[1]);
    expect(document.activeElement.parentElement.scrollLeft).toBe(280);
    pick('More picks');
    expect(featured()).toEqual(['worlds', 'depth', 'daily']);
    expect(document.activeElement).toBe(cards('.featured')[0]);
    expect(document.activeElement.parentElement.scrollLeft).toBe(0);
    expect(catalog()).toEqual([...api.tools.keys()].sort());
    query('[data-tool=comets]').click();
    query('.discovery-back').click();
    expect(featured()).toEqual(['worlds', 'depth', 'daily']);
    pick('More picks');
    expect(featured()).toEqual(first);
});

test('Surprise me opens an individual entry and skips the last tool even on an identical random draw', () => {
    setupComets(api);
    setupGravity(api);
    jest.spyOn(Math, 'random').mockReturnValue(0.99);
    click('discoverButton');
    query('.featured').parentElement.scrollLeft = 190;
    pick('Surprise me');
    expect(query('[aria-label="Experiment"]').value).toBe(api.tools.get('what-if').entries.at(-1).context.scenario);
    query('.discovery-back').click();
    expect(document.activeElement.textContent).toBe('Surprise me');
    expect(query('.featured').parentElement.scrollLeft).toBe(190);
    pick('Surprise me');
    expect(query('.comets-select select').value).toBe(api.tools.get('comets').entries.at(-1).context.encounter);
});

test('returning from a tool disposes it, even if its data arrives later', async () => {
    let finish;
    const cleanup = jest.fn();
    const pending = new Promise(resolve => { finish = resolve; });
    api.register({ id: 'async', title: 'Async', description: 'Test', group: 'Explore', open: () => pending });
    api.open('async');
    api.open('awards');
    finish(cleanup);
    await pending;
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect($('discoveryTitle').textContent).toBe('Achievements');
    api.close();
    expect(cleanup).toHaveBeenCalledTimes(1);
});

test('two sky searches create destinations with working back and forward controls', () => {
    press('Enter', command('Saturn'));
    expect($('discovery').open).toBe(false);
    expect(map.selectedObject.name).toBe('Saturn');
    press('Enter', command('Pollux'));
    expect(map.selectedObject.name).toBe('Pollux');
    expect($('historyBack').disabled).toBe(false);
    click('historyBack');
    expect(map.selectedObject.name).toBe('Saturn');
    press(']');
    expect(map.selectedObject.name).toBe('Pollux');
});

test('the star centered on the phone can be targeted and saved from the sky menu', () => {
    map.setSize(390, 844, 1);
    map.viewCenter = map.locate(map.findObject({ name: 'Pollux', type: 'star' }));
    map.objects = map.findObjects();
    expect(map.findObjectAt(195, 422).name).toBe('Pollux');
    const event = new MouseEvent('contextmenu', { clientX: 195, clientY: 422, cancelable: true });
    map.canvas.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect($('skyMenuTitle').textContent).toBe('Pollux');
    [...document.querySelectorAll('.sky-menu button')].find(b => b.textContent === 'Save to favorites').click();
    expect(api.contextOpen()).toBe(false);
    expect(map.observatory.isSaved(map.findObjectAt(195, 422))).toBe(true);
});

test('a long press opens the menu without the release activating it, and dragging cancels it', () => {
    const touch = (type, x) => {
        const event = new MouseEvent(type, { clientX: x, clientY: 210, bubbles: true });
        Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'touch' } });
        map.canvas.dispatchEvent(event);
    };
    touch('pointerdown', 200);
    touch('pointermove', 220);
    jest.advanceTimersByTime(600);
    expect(api.contextOpen()).toBe(false);
    touch('pointerup', 220);
    touch('pointerdown', 200);
    jest.advanceTimersByTime(600);
    expect(api.contextOpen()).toBe(true);
    touch('pointerup', 200);
    const menu = query('.sky-menu');
    const tap = () => menu.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    tap();
    expect(api.contextOpen()).toBe(true);
    menu.dispatchEvent(new MouseEvent('pointerdown'));
    tap();
    expect(api.contextOpen()).toBe(false);
});

test('appearance settings persist and settings remain reachable with minimal controls', () => {
    change('skyTheme', 'aurora');
    click('minimalHud');
    expect(document.documentElement.dataset.theme).toBe('aurora');
    expect(document.body.classList.contains('minimal-hud')).toBe(true);
    expect(localStorage.getItem('constellation-viewer.skyTheme')).toBe('aurora');
    expect(localStorage.getItem('constellation-viewer.minimalHud')).toBe('true');
    click('discoverButton');
    query('[data-tool=settings]').click();
    expect($('discovery').open).toBe(false);
    expect($('settings').open).toBe(true);
    expect(press('k', document.body, { ctrlKey: true })).toBe(true);
    expect($('discovery').open).toBe(false);
});
