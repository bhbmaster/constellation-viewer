import { jest } from '@jest/globals';
import { createLaunchGlobe, launchProjection } from '../features/LaunchGlobe.js';

test('longitudes wrap around the date line, with north up and east to the right', () => {
    const pad = { lat: 26, lon: 178 };
    const project = launchProjection(pad);
    expect(project(pad).x).toBeCloseTo(0);
    expect(project(pad).y).toBeCloseTo(0);
    expect(project({ lat: 26, lon: -179 }).x).toBeGreaterThan(0);
    expect(project({ lat: 35, lon: 178 }).y).toBeLessThan(0);
    expect(project({ lat: -26, lon: -2 })).toBeNull();
});

test('an orbiting ship can be seen beyond the limb after the ground below has set', () => {
    const project = launchProjection({ lat: 0, lon: 0 });
    const point = { lat: 0, lon: 100 };
    expect(project(point)).toBeNull();
    expect(project({ ...point, altitude: 300 }).x).toBeGreaterThan(1);
    expect(project({ ...point, lon: 120, altitude: 300 })).toBeNull();
});

test('camera follows the chosen stage, recenters and stops drawing on close', () => {
    jest.useFakeTimers();
    const canvas = document.createElement('canvas');
    Object.defineProperties(canvas, { clientWidth: { value: 320 }, clientHeight: { value: 200 } });
    const paint = canvas.getContext('2d'), backdrop = canvas.getContext('2d');
    backdrop.createRadialGradient.mockReturnValue({ addColorStop: jest.fn() });
    const getContext = HTMLCanvasElement.prototype.getContext.getMockImplementation();
    HTMLCanvasElement.prototype.getContext.mockReturnValueOnce(paint).mockReturnValue(backdrop);
    const globe = createLaunchGlobe(canvas);
    try {
        const points = [{ time: 1, lat: 26, lon: 10, vehicle: 'Starship', altitude: 200 },
            { time: 2, lat: 26, lon: 18, vehicle: 'Super Heavy', altitude: 70 }];
        const center = () => paint.arc.mock.calls.findLast(([, , r]) => r === 6).slice(0, 2);
        globe.update({ pad: null, points, focus: 'Starship' });
        jest.advanceTimersByTime(200);
        expect(center()[0]).toBeCloseTo(160);
        expect(center()[1]).toBeCloseTo(100);
        canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
        jest.advanceTimersByTime(200);
        const offset = center()[0];
        expect(offset).toBeLessThan(160);
        globe.zoom(2);
        jest.advanceTimersByTime(200);
        expect(center()[0]).toBeLessThan(offset);
        globe.reset();
        jest.advanceTimersByTime(200);
        expect(center()[0]).toBeCloseTo(160);
        expect(paint.fillText.mock.calls.map(([name]) => name)).toEqual(expect.arrayContaining(['Starship', 'Super Heavy']));
        globe.update({ pad: null, points, focus: 'Super Heavy' });
        paint.drawImage.mockClear();
        globe.destroy();
        jest.advanceTimersByTime(500);
        expect(paint.drawImage).not.toHaveBeenCalled();
    } finally {
        globe.destroy();
        HTMLCanvasElement.prototype.getContext.mockReset().mockImplementation(getContext);
        jest.useRealTimers();
    }
});
