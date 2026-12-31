import { jest } from '@jest/globals';
import { loadStarship, parseStarship, MAX_AGE, STARDASH_URL, STARSHIP_URL } from '../features/StarshipFeed.js';

// Flight 14 fields in the public tracker capture at
// https://github.com/Earth-And-Moon/SpaceX-Vehicle-Tracker-Data-Fetcher/blob/main/data/data-flight-14.txt#L1170
const fix = { gps_time: 1474635161.184274, latitude: 25.4873, longitude: -95.496129, altitude: 96025.10231, speed: 0 };
const time = Date.parse('2026-09-28T12:52:23.184Z');
const ship = { ship41: { current: fix } };
const mirror = { veh: 'ship41', gps: fix.gps_time, gps_src: 'gps_time', lat: fix.latitude, lon: fix.longitude, alt: fix.altitude, spd: 1000 };

test('GPS time is converted to UTC and missing speed is preserved during ascent', () => {
    expect(parseStarship(ship, time)).toEqual([
        { vehicle: 'Starship', source: 'SpaceX', time, lat: fix.latitude, lon: fix.longitude, altitude: expect.closeTo(96.02510231, 8), speed: null }
    ]);
    expect(parseStarship(ship, time + MAX_AGE + 1)).toEqual([]);
    expect(parseStarship(ship, time - 1)).toEqual([]);
});

test('each vehicle ages independently and neither a prediction nor a fresh server time renews old GPS data', () => {
    const data = {
        ship41: { current: { ...fix, gps_time: fix.gps_time - 300 }, trajectory: [fix] },
        metadata: { generation_time: fix.gps_time },
        booster17: { current: { ...fix, speed: 2000, altitude: undefined } }
    };
    expect(parseStarship(data, time)).toEqual([
        expect.objectContaining({ vehicle: 'Super Heavy', altitude: null, speed: 7200 })
    ]);
    expect(parseStarship({ ...data, ...ship }, time)).toHaveLength(2);
});

test('reject empty, unrecognized, simulated or geographically impossible positions', () => {
    for (const payload of [null, {}, { test: true, ...ship }, { junk: { current: fix } },
        ...[{ longitude: 181 }, { latitude: null }, { latitude: -91 }, { gps_time: null }, { predicted: true }]
            .map(fields => ({ ship41: { current: { ...fix, ...fields } } }))]) {
        expect(parseStarship(payload, time)).toEqual([]);
    }
});

test('mirror requires an actual GPS sample and takes the newest for each vehicle', () => {
    const samples = [mirror, { ...mirror, gps: mirror.gps - 3, spd: 100 }, { ...mirror, veh: 'booster17', gps_src: 'wall' }];
    expect(parseStarship({ samples }, time)).toEqual([expect.objectContaining({ source: 'StarDash', time, speed: 3600 })]);
});

describe('one tracker check', () => {
    const fetch = global.fetch;
    const response = data => ({ ok: true, json: async () => data });
    beforeEach(() => {
        jest.spyOn(Date, 'now').mockReturnValue(time);
        global.fetch = jest.fn();
    });
    afterEach(() => {
        global.fetch = fetch;
        jest.restoreAllMocks();
    });

    test('a fresh primary response avoids the secondary request', async () => {
        global.fetch.mockResolvedValueOnce(response(ship));
        expect(await loadStarship()).toHaveLength(1);
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch).toHaveBeenCalledWith(STARSHIP_URL, expect.objectContaining({ cache: 'no-store', credentials: 'omit' }));
    });

    test('an empty response falls back to the mirror and a double failure is reported', async () => {
        global.fetch.mockResolvedValueOnce(response({})).mockResolvedValueOnce(response({ samples: [mirror] }));
        expect(await loadStarship()).toEqual([expect.objectContaining({ source: 'StarDash' })]);
        expect(global.fetch).toHaveBeenLastCalledWith(STARDASH_URL, expect.anything());
        global.fetch.mockRejectedValue(new Error('offline'));
        await expect(loadStarship()).rejects.toThrow('offline');
    });

    test('closing the view aborts the tracker without opening a mirror connection', async () => {
        const controller = new AbortController();
        global.fetch.mockImplementation((_, { signal }) => new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('closed')));
        }));
        const pending = loadStarship({ signal: controller.signal });
        controller.abort();
        await expect(pending).rejects.toThrow('closed');
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });
});
