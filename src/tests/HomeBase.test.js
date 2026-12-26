import { jest } from '@jest/globals';
import { loadHomeBase, nearestCity, setupHomeBase } from '../components/HomeBase.js';
import { CITIES } from '../data/Earth.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { $, change, closePage, openPage } from './page.js';

describe('the first home base', () => {
    test.each([
        ['America/Denver', 'Denver'], ['Australia/Melbourne', 'Melbourne'], ['Europe/Vienna', 'Vienna'], ['America/Indiana/Knox', 'Knox'],
        ['Asia/Kolkata', 'Delhi'], ['Asia/Calcutta', 'Delhi'], ['Europe/Kiev', 'Kyiv'], ['America/Buenos_Aires', 'Buenos Aires'], ['Asia/Saigon', 'Ho Chi Minh City'],
        ['UTC', 'London'], [undefined, 'London'], ['Mars/Olympus', 'London']
    ])('in the time zone %s it is %s', (zone, name) => {
        expect(nearestCity(zone ?? '').name).toBe(name);
    });

    test('there is one for every time zone, where the clocks fit the longitude', () => {
        const january = new Date('2026-01-15T12:00:00Z');
        const zones = new Set([...Intl.supportedValuesOf('timeZone'), ...CITIES.map(({ zone }) => zone)]);
        for (const zone of ['', 'UTC', 'Europe/London', 'Antarctica/South_Pole']) zones.delete(zone); // all directions are north there
        for (const zone of zones) {
            const { name, longitude } = nearestCity(zone);
            const { day, hour, minute } = TimeUtils.getZonedParts(january, zone);
            const ahead = (day - 15) * 24 + hour - 12 + minute / 60;
            const gap = Math.abs(ahead * 15 - longitude) % 360;
            expect({ zone, name, isNear: Math.min(gap, 360 - gap) < 36 }).toEqual({ zone, name: expect.not.stringMatching('London'), isNear: true });
        }
    });
});

describe('the menu of places', () => {
    let starMap;
    beforeEach(() => {
        jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Melbourne' });
        starMap = openPage();
        jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Melbourne' });
        setupHomeBase(starMap);
    });
    afterEach(() => {
        closePage(starMap);
        localStorage.clear();
    });

    test('always offers the city of the own time zone', () => {
        expect(starMap.homeBase.name).toBe('Melbourne');
        expect($('homeSelect').value).toBe('Melbourne');
        change('homeSelect', 'Denver');
        expect(starMap.homeBase.name).toBe('Denver');
        change('homeSelect', 'Melbourne');
        expect(starMap.homeBase).toMatchObject({ latitude: -37.8, longitude: 145, zone: 'Australia/Melbourne' });
        expect(loadHomeBase().name).toBe('Melbourne');
    });

    test('says so when the browser has no location to give', () => {
        change('homeSelect', 'here');
        expect($('notice').textContent).toContain('Your location is not available');
        expect($('homeSelect').value).toBe('Melbourne');
    });
});
