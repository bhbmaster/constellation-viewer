import { jest } from '@jest/globals';
import { mapAngle, setMapAngle } from '../components/SkyAngle.js';
import { CONSTANTS } from '../utils/Constants.js';
import { CoordinateUtils } from '../utils/CoordinateUtils.js';
import { $, addGraphics, click, closePage, openPage } from './page.js';

let map;
beforeEach(() => { map = openPage(); });
afterEach(() => closePage(map));

test.each([[1440, 900], [390, 844], [480, 480]])('sky angle measures the shorter side at %i × %i', (width, height) => {
    map.setSize(width, height, 2);
    const center = { ra: 23.99, dec: 73 };
    map.viewCenter = center;
    map.showHorizon = true;
    for (const angle of [179, 124, 90, 45, 4]) {
        setMapAngle(map, angle);
        const a = width < height ? map.screenToSky(0, height / 2) : map.screenToSky(width / 2, 0);
        const b = width < height ? map.screenToSky(width, height / 2) : map.screenToSky(width / 2, height);
        expect(a.visible && b.visible).toBe(true);
        expect(CoordinateUtils.angularSeparation(a, b)).toBeCloseTo(angle, 7);
        expect(mapAngle(map)).toBeCloseTo(angle, 7);
        expect(map.viewCenter.ra).toBeCloseTo(center.ra, 10);
        expect(map.viewCenter.dec).toBeCloseTo(center.dec, 10);
        expect(map.showHorizon).toBe(true);
    }
});

test('the map is limited by the visible hemisphere and existing maximum zoom', () => {
    expect(mapAngle(map)).toBe(180);
    map.zoomAt(0.5);
    expect(mapAngle(map)).toBe(180);
    setMapAngle(map, 3);
    expect(map.zoom).toBe(CONSTANTS.INTERACTION.ZOOM_MAX);
    expect(mapAngle(map)).toBeCloseTo(3.182894, 5);
    setMapAngle(map, NaN);
    expect(map.zoom).toBe(CONSTANTS.INTERACTION.ZOOM_MAX);
    setMapAngle(map, 180);
    expect(map.zoom).toBe(1);
    expect(mapAngle(map)).toBe(180);
});

test('adjusting the angle stops zoom animations while retaining the followed target', () => {
    addGraphics(map);
    const target = { name: 'Saturn', type: 'planet' };
    map.followObject(target);
    map.glide.zoomBy(2);
    setMapAngle(map, 50);
    expect(map.flight).toBeNull();
    expect(map.glide.zoom).toBeNull();
    jest.advanceTimersByTime(200);
    expect(map.followingObject).toBe(target);
    expect(mapAngle(map)).toBeCloseTo(50);
});

test('changing map framing in space takes effect when returning home', () => {
    addGraphics(map);
    map.space.enter();
    const { rotation, position } = map.space.camera;
    setMapAngle(map, 75);
    expect(map.space.active).toBe(true);
    expect(map.space.camera.rotation).toBe(rotation);
    expect(map.space.camera.position).toBe(position);
    map.space.leave();
    expect(mapAngle(map)).toBeCloseTo(75);
});

test('the field readout follows a zoom that was still in motion when Settings opened', () => {
    $('settings').showModal = () => { $('settings').open = true; };
    map.glide.zoomBy(4);
    click('settingsButton');
    jest.advanceTimersByTime(1200);
    expect(map.zoom).toBeCloseTo(4);
    expect($('mapFov').valueAsNumber).toBe(Math.round(mapAngle(map)));
    expect($('mapFovValue').value).toBe('62.1°');
    expect($('mapFov').getAttribute('aria-valuetext')).toBe($('mapFovValue').value);
});
