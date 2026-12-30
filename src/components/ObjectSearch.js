// Object search functionality
import { BLACK_HOLES, CONSTELLATIONS, DEEP_SKY_OBJECTS, STARS } from '../data/ConstellationData.js';
import { CLOUD_JETS, HOLE_EXTRAS, SPINNING_STARS } from '../data/Wonders.js';
import { STATIONS } from '../space/Satellites.js';
import { MILKY_WAY } from '../space/SpaceView.js';
import { BODIES, MOONS } from './SolarSystem.js';

export const KIND_NAMES = {
    blackhole: 'black hole', pulsar: 'neutron star', binary: 'double star', spinner: 'spinning star',
    open: 'open cluster', globular: 'globular cluster', dark: 'dark nebula'
};
const ALIASES = {
    satellite: 'space station', binary: 'binary star', spinner: 'fast spinning star',
    open: 'star cluster', globular: 'star cluster'
};

/** Handle accents, typographic punctuation and spaces inside catalog numbers. */
const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f’']/g, '').toLowerCase().trim()
    .replace(/[−–]/g, '-').replace(/\s+/g, ' ').replace(/^messier ?(?=\d)/, 'm').replace(/ (?=\d|[jb]\d)/g, '');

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
            MILKY_WAY,
            ...DEEP_SKY_OBJECTS.map(({ name, type, ra, dec, mag, note, spaceOnly }) => ({ name, type, ra, dec, magnitude: mag, note, spaceOnly }))
        ];
        return items.map(item => {
            const { name, designation, type, constellation, parent } = item;
            // M1 has to beat M13 and M17 even though those clusters are brighter.
            const names = [name, designation];
            if (name.includes(' (')) names.push(name.split(' (')[0]);
            const other = [constellation, parent, type, KIND_NAMES[type], ALIASES[type]];
            if (CLOUD_JETS[name] || HOLE_EXTRAS[name]?.jets) other.push('jets');
            if (SPINNING_STARS[name]) other.push(KIND_NAMES.spinner);
            if (/\bquasar\b/i.test(item.note)) other.push('quasar');
            return { item, names: names.filter(Boolean).map(normalize), other: other.filter(Boolean).map(normalize) };
        });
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
