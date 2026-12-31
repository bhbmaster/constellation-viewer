import { jest } from '@jest/globals';
import { setupMissions } from '../features/Missions.js';
import { DAY, MISSIONS, probeView, sample } from '../features/MissionsModel.js';
import { axesOf, dot, length, normalize } from '../utils/Vector.js';
import tracks from '../data/MissionsData.js';
import { SolarSystem } from '../components/SolarSystem.js';

test.each(MISSIONS)('$name has a continuous, bounded timeline and valid milestones', ({ path, id, events }) => {
    const rows = path ?? tracks[id];
    expect(rows.length).toBeGreaterThan(100);
    expect(rows.every((row, i) => row.every(Number.isFinite) && (!i || row[0] > rows[i - 1][0]))).toBe(true);
    expect(sample(rows, rows[0][0] - 1)).toBeNull();
    expect(sample(rows, rows.at(-1)[0] + 1)).toBeNull();
    expect(sample(rows, rows.at(-1)[0])).toEqual(rows.at(-1));
    for (const [, time] of events ?? []) expect(sample(rows, time)).not.toBeNull();
});

test('operations use the same positions as the JPL plot and point back at the correct body', () => {
    for (const { id, origin } of MISSIONS.filter(m => m.kind === 'probe')) {
        const row = sample(tracks[id], Date.parse('2026-01-01') / DAY);
        const view = probeView(row, origin);
        expect(view.anchor).toBe(id === -170 ? 'Earth' : null);
        expect(length(view.position)).toBeCloseTo(Math.hypot(...row.slice(1)), 10);
        expect(dot(axesOf(view.rotation).forward, normalize(view.position))).toBeCloseTo(-1, 10);
    }
});

test('tracks distinguish Voyager departures, Webb at L2 and Parker solar approaches', () => {
    const at = (id, iso) => sample(tracks[id], Date.parse(iso) / DAY);
    expect(at(-31, '2026-01-01')[3]).toBeGreaterThan(50);
    expect(at(-32, '2026-01-01')[3]).toBeLessThan(-50);
    expect(Math.hypot(...at(-170, '2026-01-01').slice(1))).toBeCloseTo(.01, 2);
    expect(Math.hypot(...at(-96, '2024-12-24T12:00Z').slice(1))).toBeCloseTo(.046, 2);
});

test('a rover between surveyed stops stays at the previous waypoint', () => {
    for (const path of [tracks.M20, tracks.MSL]) {
        expect(sample(path, (path[5][0] + path[6][0]) / 2, true)).toBe(path[5]);
        expect(path.every((r, i) => !i || r[4] >= path[i - 1][4])).toBe(true);
    }
});

test.each(MISSIONS.filter(m => m.kind === 'rover'))('$name returns to the visited sol when reopened', async ({ name, id }) => {
    const map = { currentDate: new Date('1970-04-15Z'), sky: { available: true }, stopPlayback() {}, visit() {},
        setDate(date) { this.currentDate = date; } };
    const body = document.createElement('div');
    let tool;
    setupMissions({ register: entry => { tool = entry; }, map, close() {} });
    const dispose = await tool.open(body, { name });
    const slider = body.querySelector('[aria-label="Martian day"]');
    expect(Number(slider.value)).toBe(tracks[id].at(-1)[0]);
    const sol = tracks[id][5][0];
    slider.value = sol;
    slider.dispatchEvent(new Event('input'));
    body.querySelector('.missions-visit button').click();
    dispose();
    const close = await tool.open(body, { name });
    expect(body.querySelector('.missions-date span').textContent).toBe('Waypoint on sol ' + sol);
    close();
});

test('the mission clock is private until a 3D jump and closing interrupts playback', async () => {
    const map = { currentDate: new Date('2025-01-01Z'), solarSystem: new SolarSystem(), sky: { available: true }, space: { jumpTo: jest.fn() },
        setDate: jest.fn(), stopPlayback: jest.fn(), selectObject: jest.fn(), updateDisplay: jest.fn(), showNotice: jest.fn() };
    const body = document.createElement('div');
    let tool;
    const close = jest.fn();
    setupMissions({ register: entry => { tool = entry; }, map, close });
    const dispose = await tool.open(body, { name: 'Voyager 2' });
    const pick = selector => body.querySelector(selector);
    expect(pick('select').selectedOptions[0].textContent).toBe('Voyager 2');
    pick('.missions-notes button').click();
    expect(map.setDate).not.toHaveBeenCalled();
    pick('.missions-visit button').click();
    expect(map.space.jumpTo).toHaveBeenCalledWith(expect.objectContaining({ anchor: null }), { name: 'Sun', type: 'sun' });
    expect(close).toHaveBeenCalled();
    pick('select').value = '5';
    pick('select').dispatchEvent(new Event('change'));
    expect(pick('.missions-date').textContent).toContain('Sol');
    pick('.main-button').click();
    expect(pick('.main-button').textContent).toBe('Pause');
    dispose();
    expect(pick('.main-button').textContent).not.toBe('Pause');
});
