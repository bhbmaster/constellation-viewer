import { KM, LIGHT_YEAR, flightSpeed, formatSpeed } from '../utils/Units.js';

const C = 299792.458 * KM;

test('local speeds switch from walking to hourly to orbital units', () => {
    expect(flightSpeed(0)).toEqual({ value: '0', unit: 'm/s', light: '' });
    expect(formatSpeed(KM / 1000)).toBe('1 m/s');
    expect(formatSpeed(KM / 1000, 'imperial')).toBe('3.281 ft/s');
    expect(formatSpeed(KM / 4)).toBe('900 km/h');
    expect(formatSpeed(KM / 4, 'imperial')).toBe('559.234 mph');
    expect(formatSpeed(17 * KM)).toBe('17 km/s');
    expect(formatSpeed(17 * KM, 'imperial')).toBe('10.563 mi/s');
});

test('the speed of light remains readable in the chosen units', () => {
    expect(flightSpeed(C)).toEqual({ value: '299,792.458', unit: 'km/s', light: '1' });
    expect(flightSpeed(C, 'imperial')).toEqual({ value: '186,282.397', unit: 'mi/s', light: '1' });
    expect(formatSpeed(C, 'imperial')).toBe('186,282.397 mi/s\nThe speed of light');
    expect(flightSpeed(0.25 * C).light).toBe('0.25');
});

test('astronomical scales keep the full light-speed multiple without exponents', () => {
    expect(flightSpeed(1).unit).toBe('AU/s');
    expect(flightSpeed(LIGHT_YEAR, 'imperial')).toEqual({ value: '1', unit: 'ly/s', light: '31,557,600' });
    expect(formatSpeed(C * 6e9)).toBe('190.129 ly/s\n6,000,000,000 times the speed of light');
    expect(flightSpeed(LIGHT_YEAR * 1e6).unit).toBe('Mly/s');
    expect(flightSpeed(C * 1e21)).toEqual({ value: '31,688.088', unit: 'Gly/s', light: '1,000,000,000,000,000,000,000' });
});

test('tiny movement stays distinct from zero and invalid samples have no numeric label', () => {
    expect(formatSpeed(KM * 1e-8)).toBe('<0.001 m/s');
    for (const invalid of [NaN, Infinity, -1]) expect(formatSpeed(invalid)).toBe('—');
});
