// Object search functionality
import { BLACK_HOLES, CONSTELLATIONS, DEEP_SKY_OBJECTS, STARS } from '../data/ConstellationData.js';
import { STATIONS } from '../space/Satellites.js';
import { BODIES, MOONS } from './SolarSystem.js';

/** Words that also find objects of a type */
const KINDS = {
    blackhole: 'black hole', satellite: 'satellite space station', pulsar: 'pulsar neutron star',
    binary: 'binary double star', spinner: 'fast spinning rotating star'
};

/** Lower case without accents, so 'bootes' finds 'Boötes' */
const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export class ObjectSearch {
    constructor() {
        this.searchIndex = this.buildSearchIndex();
    }

    /**
     * Build search index from all available objects.
     * Solar system bodies have no ra/dec here because they move: StarMap computes them.
     * @returns {Array} Search index
     */
    buildSearchIndex() {
        const items = [
            ...Object.entries(BODIES).map(([name, { type, mag }]) => ({ name, type, magnitude: mag })),
            { name: 'Earth', type: 'planet' },
            ...Object.entries(MOONS).map(([name, { mag, parent }]) => ({ name, type: 'moon', magnitude: mag, parent })),
            ...CONSTELLATIONS.map(({ name, ra, dec }) => ({ name, type: 'constellation', ra, dec })),
            ...STARS.filter(star => star.name).map(({ id, name, designation, constellation, ra, dec, mag }) => (
                { id, name, designation, type: 'star', constellation, ra, dec, magnitude: mag }
            )),
            ...STATIONS.map(({ name, designation, type, note, bright }) => ({ name, designation, type, note, magnitude: bright })),
            ...BLACK_HOLES,
            ...DEEP_SKY_OBJECTS.map(({ name, type, ra, dec, mag, note, spaceOnly }) => ({ name, type, ra, dec, magnitude: mag, note, spaceOnly }))
        ];
        return items.map(item => ({
            item,
            names: [item.name, item.designation].filter(Boolean).map(normalize),
            other: [item.constellation, item.parent, KINDS[item.type] ?? item.type].filter(Boolean).map(normalize)
        }));
    }

    /**
     * Search for objects matching query
     * @param {string} query - Search query, at least 2 characters
     * @returns {Array} Matching objects: exact names, then names starting with the query, then
     *   names containing it, then constellation or type matches. Brightest first within each group.
     */
    search(query) {
        const wanted = normalize(query ?? '');
        if (wanted.length < 2) return [];

        const rank = ({ names, other }) => {
            if (names.includes(wanted)) return 0;
            if (names.some(name => name.startsWith(wanted))) return 1;
            if (names.some(name => name.includes(wanted))) return 2;
            if (other.some(text => text.includes(wanted))) return 3;
            return -1;
        };
        // Constellations and black holes have no magnitude of their own; list them first
        const brightness = item => item.magnitude ?? -Infinity;

        return this.searchIndex
            .map(entry => ({ item: entry.item, rank: rank(entry) }))
            .filter(match => match.rank >= 0)
            .sort((a, b) => {
                if (a.rank !== b.rank) return a.rank - b.rank;
                const [x, y] = [brightness(a.item), brightness(b.item)];
                return x === y ? 0 : x - y;
            })
            .map(match => match.item);
    }

    /**
     * Find object by exact name
     * @param {string} name - Object name
     * @returns {Object|null} Found object or null
     */
    findByName(name) {
        const wanted = normalize(name);
        return this.searchIndex.find(entry => entry.names.includes(wanted))?.item ?? null;
    }
}
