import { jest } from '@jest/globals';
import { setupObservatory } from '../features/Observatory.js';
import { openPage, addGraphics, closePage } from './page.js';

const planet = name => ({ name, type: 'planet' });
const mars = planet('Mars');
const saturn = planet('Saturn');

describe('personal observatory', () => {
    let map, api, book, feature, body;
    const configure = () => {
        setupObservatory(api);
        book = map.observatory;
    };
    const open = context => {
        body.replaceChildren();
        return feature.open(body, context);
    };
    const find = selector => body.querySelector(selector);
    const button = name => [...body.querySelectorAll('button')].find(el => el.textContent === name);
    beforeEach(() => {
        localStorage.clear();
        map = openPage();
        addGraphics(map);
        map.animated = false;
        map.selectedTimezone = 'UTC';
        api = { map, register: f => { feature = f; }, notify: jest.fn(), close: jest.fn() };
        body = document.createElement('section');
        document.body.append(body);
        configure();
    });
    afterEach(() => {
        localStorage.clear();
        document.body.classList.remove('cinema-playing', 'has-player', 'in-space');
        closePage(map);
    });

    test('back and forward retrace destinations, skip clock ticks and branch at a new selection', () => {
        book.onChange = jest.fn();
        map.followObject(mars);
        expect(book.canBack).toBe(true);
        map.updateDisplay();
        map.updateDisplay();
        expect(book.onChange).toHaveBeenCalledTimes(1);
        map.visit(saturn);
        expect(book.recent.map(t => t.name)).toEqual(['Saturn', 'Mars']);
        expect(book.back()).toBe(true);
        expect(map.selectedObject.name).toBe('Mars');
        expect(map.space.active).toBe(false);
        expect(book.forward()).toBe(true);
        expect(map.selectedObject.name).toBe('Saturn');
        expect(map.space.active).toBe(true);
        book.back();
        map.followObject(planet('Jupiter'));
        expect(book.canForward).toBe(false);
        book.back();
        book.back();
        expect(book.canBack).toBe(false);
        expect(map.selectedObject).toBeNull();
        expect(map.viewCenter).toEqual({ ra: 12, dec: 0 });
    });

    test('scripts do not pollute history and recent destinations contain no home or camera coordinates', () => {
        map.selectObject(mars);
        for (const mode of ['has-player', 'cinema-playing']) {
            document.body.classList.add(mode);
            map.selectObject(saturn);
            document.body.classList.remove(mode);
        }
        map.selectObject({ ...mars, ra: 5, dec: 60 });
        expect(JSON.parse(localStorage.getItem('constellation-viewer.recent.v1'))).toEqual([mars]);
        open();
        button('Recent · 1').click();
        button('Clear history').click();
        button('Confirm clear').click();
        expect(book.canBack).toBe(false);
        expect(book.recent).toHaveLength(0);
    });

    test('a flight to the selected object goes back to the map without repeating the object in Recent', () => {
        map.followObject(mars);
        map.toggleSpace();
        expect(map.space.active).toBe(true);
        expect(book.recent).toEqual([mars]);
        book.back();
        expect(map.selectedObject.name).toBe('Mars');
        expect(map.space.active).toBe(false);
        book.forward();
        expect(map.space.target.name).toBe('Mars');
        expect(book.recent).toEqual([mars]);
    });

    test('same-name stars and faint stars stay distinct through a reload', () => {
        map.sky.faintStars = [{ ra: 5, dec: 25, mag: 6.3, bv: 0.3, parallax: 1 }];
        const named = [{ id: 3 }, { id: 5 }, { faintIndex: 0 }].map(id => ({ type: 'star', name: 'One', ...id }));
        for (const object of named) book.save(object);
        configure();
        expect(book.entries.size).toBe(3);
        expect([...book.entries.values()].map(item => book.resolve(item.target).name)).toEqual(['Rigil Kentaurus', 'Capella', 'Faint star']);
    });

    test('a suggested target can start a collection in an empty library', () => {
        open();
        expect(find('.obs-title').textContent).toContain(map.homeBase.name);
        expect(find('.obs-results').textContent).not.toContain('undefined');
        button('☆ Save').click();
        expect(book.entries.size).toBe(1);
        expect(button('Saved · 1')).toBeTruthy();
    });

    test('a named collection, dated notes and equipment persist, support edits and survive unpinning', () => {
        open({ object: mars });
        find('.obs-collection input').value = 'Winter nights';
        button('Save object').click();
        find('input[type=date]').value = '2025-01-12';
        find('input[type=time]').value = '23:09';
        find('form.obs-card input[type=text]').value = '10×50';
        find('textarea').value = 'Visible above the pines';
        button('Add observation').click();
        configure();
        open();
        expect(body.textContent).toContain('Winter nights');
        button('Log · 1').click();
        expect(body.textContent).toContain('Visible above the pines');
        button('Edit entry').click();
        expect(find('form.obs-card input[type=text]').value).toBe('10×50');
        find('textarea').value = '<img src=x> and clear sky';
        button('Save changes').click();
        expect(find('img')).toBeNull();
        button('Unsave').click();
        expect(book.isSaved(mars)).toBe(false);
        expect(book.entry(mars).notes).toEqual([{ time: Date.UTC(2025, 0, 12, 23, 9), text: '<img src=x> and clear sky', instrument: '10×50' }]);
        button('Show at time').click();
        expect(map.currentDate.toISOString()).toBe('2025-01-12T23:09:00.000Z');
        expect(map.selectedObject.name).toBe('Mars');
        expect(api.close).toHaveBeenCalled();
        button('Delete').click();
        button('Confirm delete').click();
        expect(book.entries.size).toBe(0);
    });

    test('malformed or unavailable storage leaves a usable in-memory library', () => {
        localStorage.setItem('constellation-viewer.observatory.v1', 'invalid');
        localStorage.setItem('constellation-viewer.recent.v1', '[null,{},false]');
        configure();
        expect(book.recent.length).toBe(0);
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('private'); });
        expect(book.save(mars)).toBe(true);
        open();
        expect(body.textContent).toContain('storage is unavailable');
        expect(find('.obs-results').textContent).toContain('Mars');
    });

    test('a draft preserves other objects saved in another tab and cannot overwrite a changed log', () => {
        const key = 'constellation-viewer.observatory.v1';
        const favorite = { target: saturn, collection: 'Rings', notes: [] };
        open({ object: mars });
        find('textarea').value = 'Mars at sunset';
        localStorage.setItem(key, JSON.stringify([favorite]));
        button('Add observation').click();
        const [first, journal] = JSON.parse(localStorage.getItem(key));
        expect(first).toEqual(favorite);
        expect(journal.notes[0].text).toBe('Mars at sunset');
        button('Edit').click();
        find('textarea').value = 'Unsaved correction';
        journal.notes[0].text = 'Correction from another tab';
        localStorage.setItem(key, JSON.stringify([favorite, journal]));
        button('Save changes').click();
        expect(api.notify).toHaveBeenLastCalledWith(expect.stringContaining('another tab'));
        expect(find('textarea').value).toBe('Unsaved correction');
        button('Delete').click();
        button('Confirm delete').click();
        expect(JSON.parse(localStorage.getItem(key))).toEqual([favorite, journal]);
        button('← Library').click();
        button('Log · 1').click();
        expect(body.textContent).toContain('Correction from another tab');
    });
});
