import { jest } from '@jest/globals';
import { Explore } from '../components/Explore.js';
import { setupSearch } from '../components/SearchBox.js';
import { setupDiscover } from '../features/Discover.js';
import { setupObservatory } from '../features/Observatory.js';
import { $, change, click, closePage, openPage, press } from './page.js';

let map, api;
const query = selector => document.querySelector(selector);
const command = text => {
    press('k', document.body, { metaKey: true });
    const input = query('.discovery-filter input');
    expect(document.activeElement).toBe(input);
    input.value = text;
    input.dispatchEvent(new Event('input'));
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
