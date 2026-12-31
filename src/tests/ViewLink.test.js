import { readStarKey, readView, writeView } from '../utils/ViewLink.js';
import { STARS } from '../data/ConstellationData.js';
import { WONDERS } from '../data/Wonders.js';

const options = { showConstellations: true, showPlanets: true, showMoon: false, showStarNames: true, showGrid: false, showDeepSky: true, showOrbits: true, showHorizon: true };
const date = new Date('2024-04-08T18:42:00.000Z');

describe('links to a view', () => {
    test('a view of the map survives the trip', () => {
        const text = writeView({
            date, options, map: { ra: 5.6, dec: -1.25, zoom: 3.2 }, selected: { type: 'nebula', name: 'M42 (Orion Nebula)' },
            home: { name: 'São Paulo', latitude: -23.55, longitude: -46.63 }
        });
        expect(text).toMatch(/^[\x20-\x7e]+$/);
        expect(readView(`#${text}`)).toEqual({
            date, options, space: null, watch: null, map: { ra: 5.6, dec: -1.25, zoom: 3.2 }, selected: { type: 'nebula', name: 'M42 (Orion Nebula)' },
            home: { name: 'São Paulo', latitude: -23.55, longitude: -46.63 }
        });
    });

    test('a view in space keeps nine digits', () => {
        const space = { position: [0.00154000992, -4.19813872e-4, 1.23456789e9], rotation: [0.5, 0.5, -0.5, 0.5], anchor: 'Jupiter' };
        const view = readView(writeView({ date, options, space, selected: null }));
        expect(view.space).toEqual(space);
        expect(view.map).toBeNull();
    });

    test('space links accept only supported flight angles and old links remain readable', () => {
        const space = { position: [1, 2, 3], rotation: [0, 0, 0, 1], anchor: 'Mars' };
        for (const fov of [20, 55.5, 110]) {
            const text = writeView({ date, options, space: { ...space, fov } });
            expect(readView(text).space).toEqual({ ...space, fov });
        }
        const old = writeView({ date, options, space });
        for (const value of ['', 'NaN', '-20', '55.3', 'Infinity', '115']) {
            expect(readView(old + '&fov=' + value).space).toEqual(space);
        }
    });

    test('named stars keep the old readable URL but unnamed, ambiguous and faint stars keep their row', () => {
        const link = star => writeView({ date, options, map: { ra: 1, dec: 2, zoom: 8 }, selected: { ...star, type: 'star' } });
        expect(link(STARS[0])).toContain('object=star:Sirius');
        expect(readView('#map=1,2,8&object=star:Sirius').selected).toEqual({ type: 'star', name: 'Sirius' });
        for (const star of [STARS.find(s => !s.name), ...STARS.filter(s => s.name === 'Alnair')]) {
            expect(readView(link(star)).selected).toEqual({ type: 'star', id: star.id });
        }
        expect(readView(link({ name: 'HIP 841', faintIndex: 0 })).selected).toEqual({ type: 'star', faintIndex: 0 });
        for (const invalid of ['faint:-1', 'bright:', 'bright:1.25', 'faint:1e2']) expect(readStarKey(invalid)).toBeNull();
    });

    test('all pulsars, binaries and fast rotators keep their names, types and anchors', () => {
        for (const { name, type } of WONDERS) {
            const space = { position: [1, 2, 3], rotation: [0, 0, 0, 1], anchor: name };
            const selected = { type, name };
            expect(readView(writeView({ date, options, selected, space }))).toMatchObject({ selected, space });
        }
    });

    test('a telescope keeps its place and what it follows', () => {
        const watch = { place: { name: 'Dallas', latitude: 32.777, longitude: -96.797 }, field: 2, turned: [0.01, -0.003], aim: null };
        const text = writeView({ date, options, watch, selected: { type: 'sun', name: 'Sun' } });
        expect(readView(text)).toMatchObject({ watch, map: null, space: null, selected: { type: 'sun', name: 'Sun' } });
        const wide = { place: watch.place, field: 82, turned: [0, 0], aim: { azimuth: 45, altitude: 60 } };
        expect(readView(writeView({ date, options, watch: wide })).watch).toEqual(wide);
        expect(readView(writeView({ date, options, watch: { ...watch, place: null } })).watch.place).toBeNull();
        expect(readView('#from=95,0,Nowhere&view=1,0,0')).toBeNull();
        expect(readView('#from=space&view=0,0,0')).toBeNull();
    });

    test.each([
        '', '#', '#help', '#map=1,2', '#map=NaN,2,3', '#map=5,95,1', '#map=5,5,-1', '#at=1,2,3', '#at=1,2,3&turn=0,0,0,0', '#at=1e99,2,3&turn=0,0,0,1'
    ])('ignores %s', (hash) => {
        expect(readView(hash)).toBeNull();
    });

    test('leaves out parts that make no sense', () => {
        const view = readView('#map=1,2,3&time=soon&show=<script>&object=script:alert&home=999,5,Nowhere');
        expect(view).toEqual({ date: null, map: { ra: 1, dec: 2, zoom: 3 }, space: null, watch: null, options: null, selected: null, home: null });
        expect(readView('#map=1,2,3&time=9999999-01-01T00:00:00Z').date).toBeNull();
    });
});
