import { jest } from '@jest/globals';
import { setupLaunchLive } from '../features/LaunchLive.js';
import * as feeds from '../features/LaunchFeed.js';
import * as tracker from '../features/StarshipFeed.js';
import * as drawing from '../features/LaunchGlobe.js';
import { countdown, guidance, practice, scheduled, watchTime } from '../features/LaunchTimeline.js';

const now = Date.parse('2026-12-31T03:00:00Z');
const launch = {
    id: '1', name: 'Starship | Flight', mission: 'Flight', rocket: 'Starship',
    net: now + 3600000, precise: true, precision: 'Minute', start: now + 3600000, end: now + 7200000,
    starship: true, status: 'Go for Launch', statusCode: 'Go', lat: 26, lon: -97, pad: 'Pad 2'
};
const fresh = { time: now, lat: 26.1, lon: -94, vehicle: 'Starship', altitude: 68, speed: 1234, source: 'SpaceX' };
const button = name => [...document.querySelectorAll('button')].find(b => b.textContent === name);
const text = selector => document.querySelector(selector).textContent;

test('only precise active launch targets get a watch time or a countdown', () => {
    expect(watchTime(launch)).toBe(now + 1800000);
    expect(countdown(launch, now)).toBe('T−01:00:00');
    expect(countdown(launch, launch.net)).toBe('In launch window');
    expect(countdown(launch, launch.end + 1)).toBe('Target time passed');
    expect(countdown({ ...launch, status: 'On Hold' }, now)).toBe('Awaiting update');
    const approximate = { ...launch, net: Date.UTC(2027, 0, 31), precision: 'Month', precise: false };
    expect(scheduled(approximate)).toContain('2027');
    expect(scheduled(approximate)).not.toContain('31');
    expect(watchTime(approximate)).toBeNull();
    expect(guidance(approximate, now)).toMatch(/once a time is set/);
});

test('the practice vehicle paths agree at staging and the booster lands', () => {
    const ship = t => practice(t).findLast(p => p.vehicle === 'Starship');
    const booster = t => practice(t).findLast(p => p.vehicle === 'Super Heavy');
    expect(booster(100)).toBeUndefined();
    expect(booster(155)).toEqual({ ...ship(155), vehicle: 'Super Heavy' });
    expect(booster(540).altitude).toBe(0);
    expect(ship(540).altitude).toBeGreaterThan(100);
    expect(practice(540).every((p, i, all) => i === 0 || p.time >= all[i - 1].time)).toBe(true);
});

describe('Launch Live', () => {
    let view, end, globe, check, browse, map;
    const start = async () => {
        end = view.open(document.body);
        await jest.advanceTimersByTimeAsync(1);
    };
    beforeEach(() => {
        jest.useFakeTimers({ now });
        globe = { update: jest.fn(), zoom: jest.fn(), reset: jest.fn(), destroy: jest.fn() };
        jest.spyOn(drawing, 'createLaunchGlobe').mockReturnValue(globe);
        jest.spyOn(feeds, 'loadLaunches').mockResolvedValue({ launches: [launch], fetchedAt: now, retryAt: now + 300000 });
        check = jest.spyOn(tracker, 'loadStarship').mockResolvedValue([]);
        browse = jest.fn();
        map = { sky: { available: true }, satellites: { browse } };
        setupLaunchLive({
            map,
            register: tool => { view = tool; }, close: () => end()
        });
    });
    afterEach(() => {
        end?.();
        document.body.replaceChildren();
        jest.restoreAllMocks();
        jest.useRealTimers();
    });
    test('the tracker keeps the chosen Starship mission and defaults to the first Starship for other rockets', async () => {
        const falcon = { ...launch, id: '2', mission: 'Falcon mission', starship: false };
        const second = { ...launch, id: '3', mission: 'Another flight', pad: 'Pad 3' };
        feeds.loadLaunches.mockResolvedValue({ launches: [falcon, launch, second], fetchedAt: now, retryAt: now + 300000 });
        await start();
        button('Starship tracker').click();
        expect(text('.launch-details h3')).toBe(launch.mission);
        button('Schedule').click();
        const picker = document.querySelector('.launch-picker select');
        expect(picker.value).toBe(falcon.id);
        picker.value = second.id;
        picker.dispatchEvent(new Event('change'));
        button('Open Starship tracker').click();
        expect(text('.launch-details h3')).toBe(second.mission);
        expect(globe.update.mock.lastCall[0].pad.name).toBe(second.pad);
    });
    test.each(['Schedule', 'Starship tracker'])('%s updates guidance at T−30 without another request', async mode => {
        const target = now + 1802000;
        feeds.loadLaunches.mockResolvedValue({
            launches: [{ ...launch, net: target, start: target }], fetchedAt: now, retryAt: now + 300000
        });
        await start();
        button(mode).click();
        expect(text('.launch-details')).toContain('Start watching');
        await jest.advanceTimersByTimeAsync(2000);
        expect(text('.launch-details')).toContain('Check the official webcast now.');
        expect(feeds.loadLaunches).toHaveBeenCalledTimes(1);
        expect(check).not.toHaveBeenCalled();
    });
    test('imperial units apply to measured and practice speeds without turning an absent speed into zero', async () => {
        map.speedUnits = 'imperial';
        await start();
        button('Starship tracker').click();
        check.mockResolvedValueOnce([{ ...fresh, speed: 160.9344 }, { ...fresh, vehicle: 'Super Heavy', speed: null }]);
        button('Start monitoring').click();
        await jest.advanceTimersByTimeAsync(2);
        const speed = '.launch-readings div:nth-child(2) strong';
        expect(text(speed)).toBe('100 mph');
        button('Super Heavy').click();
        expect(text(speed)).toBe('—');
        button('Practice flight').click();
        expect(text(speed)).toBe('0 mph');
        button('Separation').click();
        expect(text(speed)).toBe((5650 / 1.609344).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' mph');
    });
    test('monitoring is explicit, stale positions lose their live badge, and practice stops polling', async () => {
        await start();
        button('Starship tracker').click();
        expect(check).not.toHaveBeenCalled();
        check.mockResolvedValueOnce([fresh]);
        button('Start monitoring').click();
        await jest.advanceTimersByTimeAsync(2);
        expect(text('.launch-badge')).toContain('Live');
        expect(text('.launch-readings')).toContain('68 km');
        await jest.advanceTimersByTimeAsync(92000);
        expect(check).toHaveBeenCalledTimes(4);
        expect(text('.launch-badge')).toBe('Last position');
        button('Practice flight').click();
        button('Separation').click();
        button('Super Heavy').click();
        expect(text('.launch-badge')).toBe('Simulation');
        expect(globe.update.mock.calls.at(-1)[0].points).not.toContain(fresh);
        await jest.advanceTimersByTimeAsync(60000);
        expect(check).toHaveBeenCalledTimes(4);
        button('Track recent satellites').click();
        expect(globe.destroy).toHaveBeenCalled();
        expect(browse).toHaveBeenCalledWith('last-30-days');
    });
    test('closing aborts an in-flight check and ignores late data', async () => {
        await start();
        let resolve;
        check.mockImplementation(() => new Promise(done => { resolve = done; }));
        button('Starship tracker').click();
        button('Start monitoring').click();
        end();
        expect(check.mock.calls[0][0].signal.aborted).toBe(true);
        globe.update.mockClear();
        resolve([fresh]);
        await jest.advanceTimersByTimeAsync(310000);
        expect(globe.update).not.toHaveBeenCalled();
        expect(feeds.loadLaunches).toHaveBeenCalledTimes(1);
    });
    test('the simulator remains available when the launch service fails', async () => {
        feeds.loadLaunches.mockRejectedValue(new Error('Offline'));
        await start();
        expect(text('.launch-details')).toContain('Schedule unavailable');
        button('Practice flight').click();
        button('Play 20×').click();
        await jest.advanceTimersByTimeAsync(1500);
        expect(text('.launch-clock')).not.toBe('T+00:00:00');
        expect(check).not.toHaveBeenCalled();
    });
});
