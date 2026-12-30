// Tests for ObjectSearch
import { ObjectSearch } from '../components/ObjectSearch.js';

describe('ObjectSearch', () => {
    const search = new ObjectSearch();
    const names = query => search.search(query).map(item => item.name);

    test('needs at least two characters', () => {
        for (const query of ['', ' ', 'a', ' a ', null, undefined]) {
            expect(search.search(query)).toEqual([]);
        }
    });

    test('finds every kind of object', () => {
        expect(search.search('sun')[0]).toMatchObject({ name: 'Sun', type: 'sun' });
        expect(search.search('moon')[0]).toMatchObject({ name: 'Moon', type: 'moon' });
        expect(search.search('neptune')[0]).toMatchObject({ name: 'Neptune', type: 'planet' });
        expect(search.search('orion')[0]).toMatchObject({ name: 'Orion', type: 'constellation' });
        expect(search.search('vega')[0]).toMatchObject({ name: 'Vega', type: 'star', constellation: 'Lyra' });
        expect(search.search('pleiades')[0]).toMatchObject({ type: 'open' });
    });

    test('finds black holes by kind and by name', () => {
        expect(search.search('black hole').slice(0, 8).every(item => item.type === 'blackhole')).toBe(true);
        expect(names('cygnus x')[0]).toBe('Cygnus X-1');
    });

    test('finds stars by Greek letter name and ignores accents and case', () => {
        expect(names('alpha centauri')[0]).toBe('Rigil Kentaurus');
        expect(names('BOOTES')[0]).toBe('Boötes');
    });

    test('ranks name matches above constellation and type matches', () => {
        const results = names('leo');
        expect(results.slice(0, 2)).toEqual(['Leo', 'Leo Minor']);
        expect(results.indexOf('Regulus')).toBeGreaterThan(1);
    });

    test('matches catalog numbers ahead of brighter objects with the same prefix', () => {
        expect(names('M1')[0]).toBe('M1 (Crab Nebula)');
        expect(names('Messier 3')[0]).toBe('M3 (Canes Venatici)');
        expect(names('M 31')[0]).toBe('M31 (Andromeda Galaxy)');
        expect(names('NGC6543')[0]).toBe(names('Cat’s Eye')[0]);
        expect(names('VFTS102')[0]).toBe('VFTS 102 (flattened star)');
    });

    test('finds the places and effects available in flight', () => {
        expect(names('milky way')).toEqual(['Milky Way']);
        expect(names('spinning star')).toContain('Vega');
        expect(names('quasar')).toContain('3C 273');
        expect(names('jets')).toEqual(expect.arrayContaining(['M87*', 'Centaurus A', 'HH 212 (newborn star)']));
        expect(names('binary star')).toContain('W Ursae Majoris');
    });

    test('lists brighter objects first among equal matches', () => {
        const stars = search.search('lyra').filter(item => item.type === 'star');
        const magnitudes = stars.map(star => star.magnitude);
        expect(stars[0].name).toBe('Vega');
        expect(magnitudes).toEqual([...magnitudes].sort((a, b) => a - b));
    });

    test('lists each bright star once', () => {
        for (const star of ['Aldebaran', 'Antares', 'Pollux', 'Deneb', 'Regulus']) {
            expect(names(star).filter(name => name === star)).toHaveLength(1);
        }
    });

    test('findByName needs the full name', () => {
        expect(search.findByName('SIRIUS').name).toBe('Sirius');
        expect(search.findByName('Siri')).toBeNull();
    });
});
