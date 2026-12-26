import { PhoneSensor, declination, headingOf, readPose, turnAround } from '../utils/Compass.js';
import { PointPhone, lightTime } from '../components/PointPhone.js';
import { LIGHT_YEAR } from '../utils/Units.js';

const expectVector = (vector, expected) => vector.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 5));

describe('compass', () => {
    // Test values of the World Magnetic Model 2025, https://www.ncei.noaa.gov/sites/default/files/2025-02/WMM2025_TEST_VALUES.txt
    test.each([[80, 0, 1.28], [0, 120, -0.16], [-80, 240, 68.78]])('needle at %p, %p', (latitude, longitude, expected) => {
        expect(Math.abs(declination({ latitude, longitude }) - expected)).toBeLessThan(0.4);
    });

    test('needle points east of north in Denver', () => {
        expect(declination({ latitude: 39.74, longitude: -104.99 })).toBeCloseTo(7.6, 0);
    });

    test('reads how a phone is held', () => {
        const upright = readPose({ alpha: 0, beta: 90, gamma: 0 });
        expectVector(upright.forward, [0, 1, 0]); // north
        expectVector(upright.up, [0, 0, 1]);
        expectVector(readPose({ alpha: 270, beta: 90, gamma: 0 }).forward, [1, 0, 0]); // turned to the east
        expectVector(readPose({ alpha: 0, beta: 0, gamma: 0 }).forward, [0, 0, -1]); // flat on a table
        expect(readPose({ alpha: 0, beta: 135, gamma: 0 }).forward[2]).toBeCloseTo(Math.SQRT1_2); // tilted up
        // On its side, the right edge is up
        const side = readPose({ alpha: 90, beta: 0, gamma: -90 }, 90);
        expect(side.up[2]).toBeCloseTo(1);
        expect(side.forward[2]).toBeCloseTo(0);
    });

    test('turns clockwise', () => {
        expect(headingOf(turnAround([0, 1, 0], 90))).toBeCloseTo(90);
        expect(headingOf([-1, 0, 0])).toBeCloseTo(270);
    });
});

describe('sensors', () => {
    const DENVER = { latitude: 39.74, longitude: -104.99 };
    const send = (name, values) => window.dispatchEvent(Object.assign(new Event(name), values));

    afterEach(() => {
        delete window.DeviceOrientationEvent;
        delete window.ondeviceorientationabsolute;
    });

    test('Android: corrects magnetic north', async () => {
        window.DeviceOrientationEvent = class {};
        window.ondeviceorientationabsolute = null;
        const poses = [];
        const sensor = new PhoneSensor(DENVER, pose => poses.push(pose));
        expect(await sensor.start()).toBe(true);
        send('deviceorientationabsolute', { alpha: null, beta: null, gamma: null });
        expect(poses).toHaveLength(0);
        send('deviceorientationabsolute', { alpha: 0, beta: 90, gamma: 0 });
        expect(headingOf(poses[0].forward)).toBeCloseTo(sensor.declination);
        sensor.stop();
        send('deviceorientationabsolute', { alpha: 0, beta: 90, gamma: 0 });
        expect(poses).toHaveLength(1);
    });

    test('iPhone: asks, then ties its angles to the compass', async () => {
        window.DeviceOrientationEvent = class { static requestPermission = jest.fn(async () => 'granted'); };
        const poses = [];
        const sensor = new PhoneSensor(DENVER, pose => poses.push(pose));
        expect(await sensor.start()).toBe(true);
        expect(window.DeviceOrientationEvent.requestPermission).toHaveBeenCalled();
        // The phone counts from an arbitrary direction: alpha is 40 while it points east
        send('deviceorientation', { alpha: 40, beta: 60, gamma: 0, webkitCompassHeading: 90, webkitCompassAccuracy: 10 });
        expect(headingOf(poses[0].forward)).toBeCloseTo(90 + sensor.declination);
        // Raised to the sky, the compass can not be trusted, but the angles go on
        send('deviceorientation', { alpha: 40, beta: 120, gamma: 0, webkitCompassHeading: 270, webkitCompassAccuracy: 10 });
        expect(headingOf(poses[1].forward)).toBeCloseTo(90 + sensor.declination);
        expect(poses[1].forward[2]).toBeCloseTo(0.5);
        sensor.stop();
    });

    test('iPhone: respects a no', async () => {
        window.DeviceOrientationEvent = class { static requestPermission = async () => 'denied'; };
        expect(await new PhoneSensor(DENVER, () => {}).start()).toBe(false);
    });
});

test('pressing Start twice leaves no sensor running', async () => {
    const sensors = [];
    jest.spyOn(PhoneSensor.prototype, 'start').mockImplementation(async function start() {
        sensors.push(this);
        return true;
    });
    jest.spyOn(PhoneSensor.prototype, 'stop');
    const pointing = new PointPhone({ sky: { available: true }, homeBase: { latitude: 39.74, longitude: -104.99 }, onKeys: [] });
    expect(await Promise.all([pointing.open(), pointing.open()])).toEqual([null, null]);
    expect(sensors).toHaveLength(2);
    expect(PhoneSensor.prototype.stop.mock.contexts).toEqual([sensors[0]]);
    pointing.close();
    expect(PhoneSensor.prototype.stop.mock.contexts).toEqual(sensors);
    jest.restoreAllMocks();
});

test('tells how long light was on its way', () => {
    expect(lightTime(0.00257)).toBe('1.3 seconds');
    expect(lightTime(1)).toBe('8.3 minutes');
    expect(lightTime(30)).toBe('4.2 hours');
    expect(lightTime(8.6 * LIGHT_YEAR)).toBe('8.6 years');
    expect(lightTime(2.5e6 * LIGHT_YEAR)).toBe('2.5 million years');
});
