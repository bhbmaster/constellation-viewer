import { jest } from '@jest/globals';
import * as weather from '../features/CloudWeather.js';
import { setupWeather } from '../features/EarthWeather.js';
import { $, addGraphics, click, openPage, closePage } from './page.js';

let map, data, loader, tools;
beforeEach(() => {
    localStorage.clear();
    map = openPage();
    addGraphics(map);
    data = { width: 2, height: 1, data: new Uint8Array([180, 10]), time: Date.now() };
    loader = jest.spyOn(weather, 'loadCloudWeather').mockResolvedValue(data);
    map.sky.setCloudCover = jest.fn().mockReturnValue(true);
    tools = [];
    setupWeather({ map, register: item => tools.push(item) });
});
afterEach(() => {
    localStorage.clear();
    closePage(map);
});

test('weather loads only when needed and stays on the real clock while the map travels through time', async () => {
    expect(loader).not.toHaveBeenCalled();
    expect(tools[0].id).toBe('weather');
    map.space.active = true;
    map.weather.sync();
    await Promise.resolve();
    expect(map.sky.setCloudCover).toHaveBeenCalledWith(data);
    map.weather.sync();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(map.sky.setCloudCover).toHaveBeenCalledTimes(1);
    map.currentDate = new Date(Date.now() + 86400000);
    map.weather.sync();
    expect(map.sky.setCloudCover).toHaveBeenLastCalledWith(null);
    map.currentDate = new Date();
    map.weather.sync();
    expect(map.sky.setCloudCover).toHaveBeenLastCalledWith(data);
    click('forecastClouds');
    expect(map.sky.setCloudCover).toHaveBeenLastCalledWith(null);
    expect(localStorage.getItem('constellation-viewer.forecastClouds')).toBe('false');
});

test('disabling weather during a request cancels it and ignores late results', async () => {
    map.space.active = true;
    map.weather.sync();
    click('forecastClouds');
    expect(loader.mock.calls[0][0].signal.aborted).toBe(true);
    await Promise.resolve();
    expect(map.sky.setCloudCover).not.toHaveBeenCalled();
});

test('a stale response leaves the built-in cloud layer intact and retries are throttled', async () => {
    loader.mockResolvedValue({ ...data, time: Date.now() - 86400000 });
    map.space.active = true;
    map.weather.sync();
    await Promise.resolve();
    map.weather.sync();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(map.sky.setCloudCover).not.toHaveBeenCalled();
    expect($('cloudStatus').textContent).toContain('unavailable');
});
