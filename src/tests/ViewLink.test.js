import { readView, writeView } from '../utils/ViewLink.js';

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
            date, options, space: null, map: { ra: 5.6, dec: -1.25, zoom: 3.2 }, selected: { type: 'nebula', name: 'M42 (Orion Nebula)' },
            home: { name: 'São Paulo', latitude: -23.55, longitude: -46.63 }
        });
    });

    test('a view in space keeps nine digits', () => {
        const space = { position: [0.00154000992, -4.19813872e-4, 1.23456789e9], rotation: [0.5, 0.5, -0.5, 0.5], anchor: 'Jupiter' };
        const view = readView(writeView({ date, options, space, selected: null }));
        expect(view.space).toEqual(space);
        expect(view.map).toBeNull();
    });

    test.each([
        '', '#', '#help', '#map=1,2', '#map=NaN,2,3', '#map=5,95,1', '#map=5,5,-1', '#at=1,2,3', '#at=1,2,3&turn=0,0,0,0', '#at=1e99,2,3&turn=0,0,0,1'
    ])('ignores %s', (hash) => {
        expect(readView(hash)).toBeNull();
    });

    test('leaves out parts that make no sense', () => {
        const view = readView('#map=1,2,3&time=soon&show=<script>&object=script:alert&home=999,5,Nowhere');
        expect(view).toEqual({ date: null, map: { ra: 1, dec: 2, zoom: 3 }, space: null, options: null, selected: null, home: null });
        expect(readView('#map=1,2,3&time=9999999-01-01T00:00:00Z').date).toBeNull();
    });
});
