import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { STARS } from '../data/ConstellationData.js';
import { WONDERS } from '../data/Wonders.js';
import { ObjectSearch } from '../components/ObjectSearch.js';
import { profile, setupProfile } from '../components/Profile.js';
import { $, openPage, closePage, press } from './page.js';

const data = name => path.join(__dirname, '../data', name);
const bright = JSON.parse(readFileSync(data('star-profiles.json')));
const faint = JSON.parse(readFileSync(data('faint-profiles.json')));
const search = new ObjectSearch();
const star = name => {
    const item = search.search(name)[0];
    return profile(item, null, bright[item.id]);
};

test('every catalog star has a unique Hipparcos entry', () => {
    expect(bright).toHaveLength(STARS.length);
    expect(faint.length * 12).toBe(statSync(data('faint-stars.bin')).size);
    const all = [...bright, ...faint];
    expect(new Set(all.map(row => row[0])).size).toBe(all.length);
    expect(all.filter(row => row[1]).length).toBeGreaterThan(41000);
});

test('Sirius and Pollux link to the corresponding measurements and planet', () => {
    const sirius = star('Sirius');
    expect(sirius.subtitle).toContain('HIP 32349');
    expect(Object.fromEntries(sirius.facts)).toMatchObject({ Distance: '8.61 ly ± 0.4%', Mass: '2.06 M☉' });
    expect(sirius.links.some(([, url]) => url.includes('hubble'))).toBe(true);
    expect(star('Pollux').planets).toContainEqual(['HD 62509 b', '2006', 'Radial Velocity']);
    expect(star('Vega').facts.map(([key]) => key)).toContain('Derived radius');
});

test('missing measurements stay missing and faint stars get an identifier', () => {
    const object = { type: 'star', name: 'Faint star', faintIndex: 0, ra: 0, dec: 0, mag: 6, bv: 0 };
    const card = profile(object, null, [123, '', null, null, null, null, null, '']);
    expect(card.title).toBe('HIP 123');
    expect(card.facts).toEqual([['Apparent magnitude', '6.00']]);
    expect(profile(object, null).notes.join(' ')).toContain('retry');
});

test('a host temperature cannot turn combined light from a pair into one stellar radius', () => {
    const row = [123, 'G2V + M1V', 10, null, 0.7, 1.5, null, '', [5772, null, 1, null, []]];
    const card = profile({ name: 'Double', type: 'star' }, null, row);
    expect(card.facts.map(([key]) => key)).not.toContain('Derived radius');
    expect(card.planets).toBeUndefined();
});

test('compact objects keep their own notes and never show a rendering scale as their diameter', () => {
    for (const wonder of WONDERS) {
        const card = profile({ name: wonder.name, type: wonder.type });
        expect(card.story).toBe(wonder.note);
        const facts = Object.fromEntries(card.facts);
        expect(facts.Diameter).toBeUndefined();
        expect(facts['Apparent magnitude']).toBe(wonder.mag);
        if (wonder.type === 'binary') expect(facts['Model separation']).toMatch(/ km$/);
    }
    const crab = profile(search.search('Crab Pulsar')[0]);
    expect(crab.links.some(([, url]) => url.includes('moving-heart-of-the-crab-nebula'))).toBe(true);
    expect(star('Vega').story).toContain('pole');
});

describe('profiles on the sky map', () => {
    let map;
    let dialog;
    const originalFetch = global.fetch;
    beforeEach(() => {
        map = openPage();
        dialog = $('profile');
        dialog.showModal = () => { dialog.open = true; };
        dialog.close = () => { dialog.open = false; };
        setupProfile(map);
    });
    afterEach(() => {
        global.fetch = originalFetch;
        closePage(map);
    });

    test('every search result has facts and references', () => {
        const incomplete = [];
        for (const { item } of search.searchIndex) {
            const card = profile(item, map, bright[item.id]);
            if (!card.facts.length || !card.links.length || card.links.some(([, url]) => !url.startsWith('https://')) ||
                card.facts.some(([, v]) => v == null || /NaN|undefined/.test(v))) {
                incomplete.push(item.name);
            }
        }
        expect(incomplete).toEqual([]);
    });

    test('I opens the selected moon and shields the map from shortcuts', () => {
        map.selectObject(search.search('Titan')[0]);
        press('i');
        expect(dialog.open).toBe(true);
        expect(dialog.textContent).toContain('Christiaan Huygens');
        expect(dialog.textContent).toContain('Saturn');
        press('Escape');
        expect(map.selectedObject.name).toBe('Titan');
        dialog.querySelector('button').click();
        expect(dialog.open).toBe(false);
    });

    test('backdrop clicks dismiss the dialog and clicks in its padding do not', () => {
        map.selectObject(search.search('Titan')[0]);
        press('i');
        dialog.getBoundingClientRect = () => ({ left: 10, top: 10, right: 110, bottom: 210 });
        dialog.dispatchEvent(new MouseEvent('click', { clientX: 12, clientY: 12 }));
        expect(dialog.open).toBe(true);
        dialog.dispatchEvent(new MouseEvent('click', { clientX: 3, clientY: 50 }));
        expect(dialog.open).toBe(false);
    });

    test('a failed catalog can be retried and a slow response cannot replace a newer selection', async () => {
        let finish;
        global.fetch = jest.fn()
            .mockResolvedValueOnce({ ok: false })
            .mockResolvedValueOnce({ ok: true, json: async () => [] })
            .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
        const pollux = search.findByName('Pollux');
        map.selectObject(pollux);
        for (let attempt = 0; attempt < 2; attempt++) {
            press('i');
            await jest.advanceTimersByTimeAsync(0);
            expect(dialog.textContent).toContain('retry');
            expect(dialog.textContent).toContain('Apparent magnitude');
            dialog.close();
        }
        press('i');
        expect(dialog.querySelector('.profile-body').getAttribute('aria-busy')).toBe('true');
        dialog.close();
        map.selectObject(search.findByName('Titan'));
        press('i');
        finish({ ok: true, json: async () => bright });
        await jest.advanceTimersByTimeAsync(0);
        expect($('profileTitle').textContent).toBe('Titan');
        dialog.close();
        map.selectObject(pollux);
        press('i');
        await jest.advanceTimersByTimeAsync(0);
        expect(dialog.querySelector('.planet-list a').href).toMatch(/overview\/HD%2062509%20b$/);
        expect(dialog.querySelector('.profile-body').getAttribute('aria-busy')).toBe('false');
        expect(global.fetch).toHaveBeenCalledTimes(3);
    });
});
