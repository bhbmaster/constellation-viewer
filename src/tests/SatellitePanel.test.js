import { Explore } from '../components/Explore.js';
import { setupSatellites } from '../components/SatellitePanel.js';
import { addGraphics, closePage, openPage, press } from './page.js';
import { ISS, ROCKET, TV, answer, csv } from './samples.js';

const lowOrbit = i => ROCKET.replace('SL-16 R/B', 'TEST-' + i).replace(',17974,', ',' + (101000 + i) + ',');
const rows = csv(...Array.from({ length: 100 }, (_, i) => lowOrbit(i)));
const one = selector => document.querySelector(selector);
let map, explore;

beforeEach(() => {
    map = openPage();
    addGraphics(map);
    explore = new Explore(map);
    jest.spyOn(map.space, 'visit').mockImplementation(() => {});
    jest.spyOn(map, 'visit').mockImplementation(() => {});
    global.fetch = jest.fn(async url => {
        if (url.includes('GROUP=last-30-days')) return answer(rows);
        if (url.includes('GROUP=weather')) return answer(csv(TV));
        return answer(csv(ISS));
    });
    setupSatellites(map, explore, {});
});
afterEach(() => {
    explore.close();
    closePage(map);
    delete global.fetch;
});

test('Launch Live can open a recent catalog, page through it, search locally and visit a six-digit ID', async () => {
    map.satellites.browse('last-30-days');
    await jest.advanceTimersByTimeAsync(1);
    expect(one('.sat-catalog select').value).toBe('last-30-days');
    expect(document.querySelectorAll('.sat-results button')).toHaveLength(4);
    expect(one('.sat-pages span').textContent).toBe('1–4 of 100');
    one('.sat-pages button:last-child').click();
    expect(one('.sat-pages span').textContent).toBe('5–8 of 100');
    const search = one('.sat-catalog input');
    const find = query => {
        search.value = query;
        search.dispatchEvent(new Event('input'));
    };
    find('missing');
    expect(one('.sat-pages span').textContent).toBe('No matches');
    find('test 98');
    expect(one('.sat-results strong').textContent).toBe('TEST-98');
    find('101099');
    press('Enter', search);
    expect(map.visit).toHaveBeenCalledWith(expect.objectContaining({ name: 'TEST-99 (101099)', type: 'satellite' }));
    expect(map.satellites.chosen.id).toBe(101099);
    expect(one('.sat-tracked [aria-pressed=true]').textContent).toBe('TEST-99 (101099)');
    expect(explore.body.textContent).toContain('Next over');
    expect(fetch).toHaveBeenCalledTimes(3);
});

test('high satellite orbits are flagged and omit low-orbit pass predictions', async () => {
    map.satellites.browse('weather');
    await jest.advanceTimersByTimeAsync(1);
    one('.sat-results button').click();
    expect(map.satellites.chosen.id).toBe(40000);
    expect(explore.body.textContent).toContain('High orbits are approximate');
    expect(one('.pass')).toBeNull();
});

test('closing before a catalog replies keeps the camera still', async () => {
    explore.openById('satellites');
    await jest.advanceTimersByTimeAsync(1);
    map.satellites.browse('weather');
    explore.close();
    await jest.advanceTimersByTimeAsync(1);
    expect(map.space.visit).not.toHaveBeenCalled();
});
