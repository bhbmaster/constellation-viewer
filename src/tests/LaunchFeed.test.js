import { jest } from '@jest/globals';

const start = Date.parse('2027-01-01T00:00:00Z');
const minute = 60000;
const originalFetch = global.fetch;
const flight = {
    id: 'example', name: 'Starship | Example flight', launch_service_provider: { id: 121 },
    status: { id: 8, name: 'To Be Confirmed', abbrev: 'TBC' }, net: '2027-01-01T09:04:00Z',
    net_precision: { name: 'Minute' }, window_start: '2027-01-01T09:04:00Z', window_end: '2027-01-01T11:04:00Z',
    pad: { name: 'Pad 1', location: { name: 'Starbase' }, latitude: '25.99', longitude: -97.15 },
    info_urls: [{ url: 'https://www.spacex.com/launches/test' }],
    vid_urls: [
        { priority: 1, url: 'https://youtu.be/rebroadcast' },
        { priority: 10, url: 'https://x.com/i/broadcasts/test', type: { id: 1 } }
    ]
};
const reply = (...results) => ({ ok: true, json: async () => ({ results }) });
const moduleOf = () => require('../features/LaunchFeed.js');

beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers({ now: start });
    localStorage.clear();
    global.fetch = jest.fn().mockResolvedValue(reply(flight));
});

afterEach(() => {
    localStorage.clear();
    global.fetch = originalFetch;
    jest.useRealTimers();
    jest.restoreAllMocks();
});

test('SpaceX requests include webcast links and suborbital flights, and are shared across opens and reloads', async () => {
    const { loadLaunches, LAUNCH_FEED } = moduleOf();
    const query = new URL(LAUNCH_FEED).searchParams;
    expect(query.get('lsp__id')).toBe('121');
    expect(query.get('include_suborbital')).toBe('true');
    expect(query.get('mode')).toBe('detailed');
    const loads = [loadLaunches(), loadLaunches()];
    expect(loads[0]).toBe(loads[1]);
    const data = await loads[0];
    expect(data).toMatchObject({ cached: false, stale: false, fetchedAt: start, retryAt: start + 5 * minute });
    expect(data.launches[0]).toMatchObject({
        id: 'example', rocket: 'Starship', mission: 'Example flight', pad: 'Pad 1', location: 'Starbase',
        lat: 25.99, lon: -97.15, net: Date.parse(flight.net), start: Date.parse(flight.window_start),
        end: Date.parse(flight.window_end), statusCode: 'TBC', status: 'To Be Confirmed',
        starship: true, live: false, precise: true, webcast: flight.vid_urls[1].url, official: flight.info_urls[0].url
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    jest.resetModules();
    jest.advanceTimersByTime(4 * minute);
    expect(await moduleOf().loadLaunches()).toMatchObject({ cached: true, stale: false, launches: data.launches });
    expect(fetch).not.toHaveBeenCalled();
});

test('a placeholder day in a month-only date and unknown times never create countdowns', async () => {
    fetch.mockResolvedValueOnce(reply(
        { ...flight, net: '2027-01-31T00:00:00Z', net_precision: { name: 'Month' } },
        { ...flight, net: null, pad: { latitude: null, longitude: '' } },
        { ...flight, net: 'malformed', pad: { latitude: -98, longitude: '195' } },
        { ...flight, net_precision: null },
        { ...flight, status: { id: 2, abbrev: 'TBD' } }
    ));
    const { launches } = await moduleOf().loadLaunches();
    expect(launches.every(row => !row.precise)).toBe(true);
    expect(launches[0].precision).toBe('Month');
    for (const i of [1, 2]) expect(launches[i]).toMatchObject({ lat: null, lon: null, net: null });
});

test('completed and unrelated launches are skipped, while in-flight missions remain', async () => {
    fetch.mockResolvedValueOnce(reply(null, { ...flight, launch_service_provider: { id: 5 } },
        ...[3, 4, 7, 6].map(id => ({ ...flight, status: { id }, webcast_live: true }))));
    const { launches } = await moduleOf().loadLaunches();
    expect(launches).toHaveLength(1);
    expect(launches[0].live).toBe(true);
});

test('unsafe links and outdated webcast attempts are discarded', async () => {
    const unsafe = ['javascript:alert(1)', 'https://spacex.com.invalid/', 'https://hacker@x.com/', 'http://www.spacex.com/'];
    const urls = unsafe.map(url => ({ url }));
    fetch.mockResolvedValueOnce(reply({
        ...flight, info_urls: urls, vid_urls: [...urls, { url: 'https://x.com/demo', start_time: '2026-12-27T18:00:00Z' }]
    }));
    expect((await moduleOf().loadLaunches()).launches[0]).toMatchObject({ webcast: null, official: null });
});

test('offline and failed refreshes keep a dated schedule and clear live flags', async () => {
    const { loadLaunches } = moduleOf();
    fetch.mockResolvedValueOnce(reply({ ...flight, webcast_live: true }));
    await loadLaunches();
    const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await loadLaunches()).toMatchObject({ stale: true, launches: [{ live: false }] });
    jest.advanceTimersByTime(5 * minute);
    online.mockReturnValue(true);
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ detail: 'Malformed' }) });
    expect(await loadLaunches()).toMatchObject({ stale: true, cached: true, fetchedAt: start, launches: [{ live: false }] });
    expect(fetch).toHaveBeenCalledTimes(2);
    online.mockReturnValue(false);
    jest.advanceTimersByTime(8 * 86400000);
    await expect(loadLaunches()).rejects.toThrow(/unavailable/);
});

test('a throttled cold start with no copy respects Retry-After across tabs or reloads', async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 429, headers: new Map([['Retry-After', '1800']]) });
    await expect(moduleOf().loadLaunches()).rejects.toMatchObject({ retryAt: start + 30 * minute });
    expect(fetch).toHaveBeenCalledTimes(1);
    jest.resetModules();
    jest.advanceTimersByTime(29 * minute);
    await expect(moduleOf().loadLaunches()).rejects.toThrow(/unavailable/);
    expect(fetch).not.toHaveBeenCalled();
    jest.advanceTimersByTime(minute);
    expect((await moduleOf().loadLaunches()).launches).toHaveLength(1);
});

test('when storage is blocked the browser session still reuses the latest good response', async () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Blocked'); });
    const { loadLaunches } = moduleOf();
    await loadLaunches();
    expect((await loadLaunches()).cached).toBe(true);
    jest.advanceTimersByTime(5 * minute);
    fetch.mockRejectedValueOnce(new Error('No network'));
    expect((await loadLaunches()).stale).toBe(true);
});
