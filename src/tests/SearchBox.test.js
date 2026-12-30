import { jest } from '@jest/globals';
import * as profiles from '../components/Profile.js';
import { setupSearch } from '../components/SearchBox.js';
import { setupPlaces } from '../components/Places.js';
import { $, change, closePage, openPage, press } from './page.js';

describe('search controls', () => {
    let map, input, list, catalog;
    const type = value => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
    };

    beforeEach(() => {
        map = openPage();
        setupSearch(map);
        input = $('searchInput');
        list = $('searchResults');
        input.focus();
        catalog = jest.spyOn(profiles, 'catalog');
    });
    afterEach(() => closePage(map));

    test('keyboard focus stays on the combobox and active options follow the arrow keys', () => {
        type('leo');
        expect(input.getAttribute('role')).toBe('combobox');
        expect(input.getAttribute('aria-expanded')).toBe('true');
        expect(list.getAttribute('role')).toBe('listbox');
        press('ArrowDown', input);
        press('ArrowDown', input);
        expect(document.activeElement).toBe(input);
        expect(input.getAttribute('aria-activedescendant')).toBe(list.children[1].id);
        expect(list.children[1].getAttribute('aria-selected')).toBe('true');
        expect(list.children[0].getAttribute('aria-selected')).toBe('false');
        type('jupiter');
        expect(input.hasAttribute('aria-activedescendant')).toBe(false);
        expect($('searchStatus').textContent).toContain('match');
        $('placesSelect').focus();
        expect(list.hidden).toBe(true);
        expect(input.getAttribute('aria-expanded')).toBe('false');
        expect(catalog).not.toHaveBeenCalled();
    });

    test('Enter waits for a HIP number and a stale request cannot change the view', async () => {
        let finish;
        catalog.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
        type('hip 32349');
        press('Enter', input);
        expect(catalog).toHaveBeenCalledWith(false);
        type('Saturn');
        finish([[32349]]);
        await jest.advanceTimersByTimeAsync(200);
        expect(list.children[0].textContent).toContain('Saturn');
        expect(map.selectedObject).toBeNull();

        catalog.mockResolvedValueOnce([[32349]]);
        type('HIP32349');
        press('Enter', input);
        await jest.advanceTimersByTimeAsync(0);
        expect(map.selectedObject).toMatchObject({ type: 'star', id: 0, name: 'Sirius' });
        expect(list.hidden).toBe(true);
    });

    test('HD identifiers can denote multiple components and wait for faint star coordinates', async () => {
        let ready;
        map.sky.faintReady = new Promise(resolve => { ready = resolve; });
        catalog.mockResolvedValueOnce([]).mockResolvedValueOnce([
            [101, '', null, null, null, null, null, '205811'],
            [102, '', null, null, null, null, null, '205811']
        ]);
        type('HD205811');
        await jest.advanceTimersByTimeAsync(200);
        expect(list.textContent).toContain('Searching');
        map.sky.available = true;
        map.sky.faintStars = [1, 2].map(ra => ({ ra, dec: 1, mag: 7 }));
        ready();
        await jest.advanceTimersByTimeAsync(0);
        expect(list.children).toHaveLength(2);
        press('ArrowUp', input);
        press('Enter', input);
        expect(map.selectedObject).toMatchObject({ name: 'HIP 102', faintIndex: 1 });
    });

    test('dismissing a pending search prevents downloads, and failed lookups allow normal searches', async () => {
        type('HIP123');
        press('Escape', input);
        await jest.advanceTimersByTimeAsync(200);
        expect(catalog).not.toHaveBeenCalled();
        catalog.mockRejectedValueOnce(new Error('offline'));
        input.focus();
        await jest.advanceTimersByTimeAsync(200);
        expect(list.textContent).toContain('unavailable');
        type('Moon');
        press('Enter', input);
        expect(map.selectedObject.name).toBe('Moon');
    });

    test('the Places placeholder does not visit the first black hole', () => {
        setupPlaces(map);
        const visit = jest.spyOn(map, 'visit');
        change('placesSelect', '');
        expect(visit).not.toHaveBeenCalled();
    });
});
