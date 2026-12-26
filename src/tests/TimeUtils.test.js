// Tests for TimeUtils
import { TimeUtils } from '../utils/TimeUtils.js';

const iso = date => date.toISOString().slice(0, 19) + 'Z';

describe('TimeUtils', () => {
    test('Julian Day does not depend on the timezone of the computer', () => {
        expect(TimeUtils.getJulianDay(new Date('2000-01-01T12:00:00Z'))).toBe(2451545);
        expect(TimeUtils.getJulianDay(new Date('2000-01-01T12:00:00-08:00'))).toBeCloseTo(2451545 + 8 / 24, 8);
        expect(TimeUtils.getJulianDay(new Date('1987-01-27T00:00:00Z'))).toBe(2446822.5);
        expect(TimeUtils.getDaysSinceJ2000(new Date('1999-12-31T12:00:00Z'))).toBe(-1);
    });

    test('input values use the calendar of the chosen timezone', () => {
        const date = new Date('2026-12-26T05:00:09Z');
        expect(TimeUtils.toInputValues(date, 'UTC')).toEqual({ date: '2026-12-26', time: '05:00:09' });
        expect(TimeUtils.toInputValues(date, 'America/Los_Angeles')).toEqual({ date: '2026-12-25', time: '21:00:09' });
        expect(TimeUtils.toInputValues(new Date('2026-12-25T15:00:00Z'), 'Asia/Tokyo'))
            .toEqual({ date: '2026-12-26', time: '00:00:00' });
    });

    test.each(['local', 'UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo'])('inputs round trip in %s', zone => {
        for (const text of ['2026-01-15T03:04:05Z', '2026-07-15T23:59:59Z', '1955-05-05T05:05:05Z']) {
            const { date, time } = TimeUtils.toInputValues(new Date(text), zone);
            expect(iso(TimeUtils.fromInputValues(date, time, zone))).toBe(text);
        }
    });

    test('takes the first years as typed, and stops at the year 1000', () => {
        expect(TimeUtils.fromInputValues('0050-06-01', '10:00', 'UTC').getUTCFullYear()).toBe(1000);
        expect(iso(TimeUtils.fromZonedParts({ year: 50, month: 6, day: 1, hour: 10, minute: 2, second: 3 }, 'UTC'))).toBe('0050-06-01T10:02:03Z');
    });

    test('says whether the browser knows a timezone', () => {
        expect(TimeUtils.knowsZone('America/Denver')).toBe(true);
        expect(TimeUtils.knowsZone('Mars/Olympus')).toBe(false);
        expect(TimeUtils.knowsZone(undefined)).toBe(false);
    });

    test('handles daylight saving changes', () => {
        const zone = 'America/New_York';
        expect(iso(TimeUtils.fromInputValues('2026-03-08', '01:30', zone))).toBe('2026-03-08T06:30:00Z');
        expect(iso(TimeUtils.fromInputValues('2026-03-08', '03:30', zone))).toBe('2026-03-08T07:30:00Z');
        // One calendar day keeps the clock time, although this day has 23 hours
        expect(iso(TimeUtils.shift(new Date('2026-03-07T17:00:00Z'), 'day', 1, zone))).toBe('2026-03-08T16:00:00Z');
    });

    test('incomplete inputs give null', () => {
        expect(TimeUtils.fromInputValues('', '12:00')).toBeNull();
        expect(TimeUtils.fromInputValues('2026-01-01', '')).toBeNull();
    });

    test('shift steps through the calendar', () => {
        const shift = (from, unit, amount) => iso(TimeUtils.shift(new Date(from), unit, amount, 'UTC'));
        expect(shift('2026-01-31T10:00:00Z', 'month', 1)).toBe('2026-02-28T10:00:00Z');
        expect(shift('2026-01-15T10:00:00Z', 'month', -1)).toBe('2025-12-15T10:00:00Z');
        expect(shift('2024-02-29T10:00:00Z', 'year', 1)).toBe('2025-02-28T10:00:00Z');
        expect(shift('2026-12-31T10:00:00Z', 'day', 1)).toBe('2027-01-01T10:00:00Z');
        expect(shift('2026-12-31T23:59:59Z', 'second', 1)).toBe('2027-01-01T00:00:00Z');
        expect(shift('2026-12-31T23:00:00Z', 'hour', -24)).toBe('2026-12-30T23:00:00Z');
    });

    test('shift stays inside the supported range', () => {
        const late = new Date(Date.UTC(200000, 6, 1));
        expect(TimeUtils.shift(late, 'year', 5, 'UTC').getUTCFullYear()).toBe(200000);
    });

    test('formatTime converts to the chosen timezone', () => {
        const date = new Date('2023-01-01T12:00:00Z');
        expect(TimeUtils.formatTime(new Date(Date.UTC(10000, 0, 1, 12, 34, 56)), 'UTC')).toBe('+010000-01-01 12:34:56 UTC');
        expect(TimeUtils.formatTime(date, 'UTC')).toBe('2023-01-01 12:00:00 UTC');
        expect(TimeUtils.formatTime(date, 'America/New_York')).toMatch(/7:00:00.*\(America\/New_York\)/);
        expect(TimeUtils.formatTime(date)).toBe(date.toLocaleString());
        expect(TimeUtils.formatTime(date, 'Not/AZone')).toBe(date.toLocaleString());
        expect(TimeUtils.formatTime(new Date('invalid'), 'UTC')).toBe('Invalid date');
    });

    test('isValidDate', () => {
        expect(TimeUtils.isValidDate(new Date())).toBe(true);
        for (const value of [new Date('invalid'), '2023-01-01', 5, null, undefined, {}]) {
            expect(TimeUtils.isValidDate(value)).toBe(false);
        }
    });
});
