// Proper motion: every star travels through the galaxy, so the constellations slowly change shape.
// Positions move in straight lines. Speed toward or away from us is not in the catalogue and is left out.
import { CONSTELLATIONS, STARS } from './ConstellationData.js';
import { add, direction, dot, normalize, scale, toSky } from '../utils/Vector.js';

const PER_YEAR = Math.PI / 180 / 3600 / 1000; // thousandths of an arcsecond to radians
const MATCH = Math.cos(0.06 * Math.PI / 180);
const YEARS_BETWEEN_UPDATES = 1;
const SMALLEST_PARALLAX = 0.4; // keeps stars with an unknown distance far away

/** Unit vector toward a star, its change per year, and 1 / distance in parsecs */
export function motionVectors({ ra, dec, motionRa = 0, motionDec = 0, parallax = 0 }) {
    const a = ra * Math.PI / 12;
    const d = dec * Math.PI / 180;
    const east = [-Math.sin(a), Math.cos(a), 0];
    const north = [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)];
    return {
        start: direction(ra, dec),
        change: add(scale(east, motionRa * PER_YEAR), scale(north, motionDec * PER_YEAR)),
        closeness: Math.max(parallax, SMALLEST_PARALLAX) / 1000
    };
}

const stars = STARS.map(star => ({ star, ...motionVectors(star) }));

/** Where a star is in space, in parsecs from the Sun, some years after 2000 */
export const starPosition = ({ start, change, closeness }, years) =>
    start.map((value, i) => (value + change[i] * years) / closeness);

/** STARS with their motion vectors, in the same order */
export const MOVING_STARS = stars;

/** The moving star that an object of the map or the search stands for. Its own ra and dec may be from another year. */
export const findMovingStar = object => {
    const { id, name, faintIndex } = object;
    if (faintIndex != null) return { star: object, ...motionVectors(object) };
    return stars[id] ?? (name ? stars.find(({ star }) => star.name === name) : undefined);
};

// Figure lines are drawn between stars, so tie each corner to the star it stands on
const figures = CONSTELLATIONS.map(constellation => ({
    constellation,
    center: { start: direction(constellation.ra, constellation.dec) },
    lines: constellation.lines.map(line => line.map(([ra, dec]) => {
        const start = direction(ra, dec);
        let best = null;
        let closest = MATCH;
        for (const candidate of stars) {
            const closeness = dot(candidate.start, start);
            if (closeness > closest) {
                closest = closeness;
                best = candidate;
            }
        }
        return best ?? { start, change: [0, 0, 0], closeness: 0.01 };
    }))
}));

/** Constellations with their lines as lists of moving stars, for drawing in space */
export const FIGURES = figures;

let shownYears = 0;

/**
 * Move STARS and CONSTELLATIONS to where they are in another year
 * @param {number} years - Years since 2000, negative for the past
 */
export function moveStars(years) {
    if (Math.abs(years - shownYears) < YEARS_BETWEEN_UPDATES) return;
    shownYears = years;
    const at = ({ start, change }) => add(start, scale(change, years));
    for (const entry of stars) Object.assign(entry.star, toSky(at(entry)));
    for (const { constellation, lines } of figures) {
        const moved = lines.map(line => line.map(point => normalize(at(point))));
        constellation.lines = moved.map(line => line.map((point) => {
            const { ra, dec } = toSky(point);
            return [ra, dec];
        }));
        Object.assign(constellation, toSky(moved.flat().reduce(add)));
    }
}
