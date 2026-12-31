import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { setupWorlds } from '../features/Worlds.js';
import { systems } from '../data/WorldsData.js';
import { findSystems, habitableZone, orbitAt, TURN, unpackSystem, zoneRelation } from '../features/WorldsModel.js';

const catalog = systems.map(unpackSystem);

test('each profile links to a matching archive host and planet', () => {
    const byName = new Map();
    for (const system of catalog) {
        for (const planet of system.planets) byName.set(planet.name, system);
    }
    expect(catalog.length).toBeGreaterThan(4000);
    expect(byName.size).toBeGreaterThan(6000);
    for (const [kind, sign] of [['star', 1], ['faint', -1]]) {
        const profiles = JSON.parse(readFileSync(path.join(__dirname, '../data', kind + '-profiles.json')));
        profiles.forEach((row, i) => {
            for (const [name] of row[8]?.[4] ?? []) {
                expect(byName.get(name)).toMatchObject({ index: sign * (i + 1), hip: row[0] });
            }
        });
    }
    // A common Hipparcos entry is not necessarily a shared orbit.
    expect(findSystems(catalog, 'HIP 73674').map(s => s.name)).toEqual(['HD 133131 A', 'HD 133131 B']);
});

test('the conservative reference band scales with luminosity and stays within the model domain', () => {
    const solar = habitableZone(5780, 1, 4.4);
    expect(solar.inner).toBeCloseTo(Math.sqrt(1 / 1.107), 6);
    expect(solar.outer).toBeCloseTo(Math.sqrt(1 / 0.356), 6);
    expect(habitableZone(5780, 4, 4.4).outer).toBeCloseTo(2 * solar.outer, 6);
    for (const args of [[2500, 0.01, 5], [8000, 1, 4.5], [4900, 12, 2.5], [4800, null, 4.3]]) {
        expect(habitableZone(...args)).toBeNull();
    }
    const [kepler] = findSystems(catalog, 'kepler62 f');
    expect(zoneRelation(kepler.planets.at(-1), kepler.zone)).toEqual('Orbit within the zone');
    expect(zoneRelation({ near: 0.02, far: 1.4, axis: 0.71 }, solar)).toMatch(/Crosses/);
    expect(zoneRelation({ projected: true, axis: 1 }, solar)).toBe('');
    expect(zoneRelation({}, solar)).toBe('');
});

test('Kepler motion works through pericenter, missing orbit parameters and direct images', () => {
    const model = unpackSystem(['Test', null, 0, 55, 5780, 0, 4.4, 1, [
        ['Test b', 2000, 'Transit', null, 365.25, 0.95],
        ['Test c', 2003, 'Imaging', 4, 4000, null],
        ['Test d', 2006, 'Timing', null, null, null]
    ]]);
    const [earth, image, unknown] = model.planets;
    expect(earth.axis).toBeCloseTo(1);
    expect(earth.estimated).toBe(true);
    for (const fraction of [0, 0.0001, 0.3, 0.5, 0.95, 1]) {
        const anomaly = orbitAt(earth, earth.period * fraction, 0);
        expect(anomaly - 0.95 * Math.sin(anomaly)).toBeCloseTo(TURN * (fraction % 1), 7);
    }
    expect(orbitAt(image, 1000, 1)).toBe(1);
    expect(unknown.axis).toBeNull();
});

test('common names, host identifiers and exact planet names sort ahead of partial matches', () => {
    expect(findSystems(catalog, 'HIP37826')[0].title).toContain('Pollux');
    expect(findSystems(catalog, 'Proxima Centauri')[0].name).toBe('Proxima Cen');
    expect(findSystems(catalog, 'trappist 1e')[0].planets).toHaveLength(7);
    expect(findSystems(catalog, 'Kepler-62')[0].name).toBe('Kepler-62');
});

test('Details selects the right host and visitors can search, switch worlds and return to the map', async () => {
    let view;
    const map = {
        selectedObject: { type: 'star', id: 16 }, animated: false, sky: { available: true },
        space: { leave: jest.fn() }, followObject: jest.fn(), findObject: jest.fn(key => ({ ...key, name: 'Pollux' }))
    };
    const api = { map, register: tool => { view = tool; }, close: jest.fn() };
    setupWorlds(api);
    const body = document.createElement('div');
    document.body.append(body);
    const close = view.open(body);
    try {
        await new Promise(resolve => setTimeout(resolve, 0));
        const q = name => body.querySelector(name);
        expect(q('.worlds-info').textContent).toMatch(/HD 62509 b/);
        const search = q('.worlds-search input');
        const query = text => {
            search.value = text;
            search.dispatchEvent(new Event('input'));
            search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        };
        query('Trappist 1 e');
        expect(q('.worlds-info h3').textContent).toBe('TRAPPIST-1 e');
        q('.worlds-actions button').click();
        expect(q('canvas').getAttribute('aria-label')).toMatch(/model of TRAPPIST-1 e/);
        q('.worlds-planets button').click();
        expect(q('canvas').getAttribute('aria-label')).toMatch(/TRAPPIST-1 b/);
        query('Pollux');
        q('.worlds-data > button').click();
        expect(api.close).toHaveBeenCalled();
        expect(map.followObject).toHaveBeenCalledWith({ type: 'star', name: 'Pollux', id: 16 });
    } finally {
        close();
        body.remove();
    }
});
