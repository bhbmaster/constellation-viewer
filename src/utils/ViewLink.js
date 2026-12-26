// Turns what is on the screen into a web address and back
import { TimeUtils } from './TimeUtils.js';

// In a fixed order: old links must keep their meaning, so only add to the end
export const LINK_OPTIONS = [
    'showConstellations', 'showPlanets', 'showMoon', 'showStarNames', 'showGrid', 'showDeepSky', 'showOrbits', 'showHorizon'
];
const TYPES = ['sun', 'moon', 'planet', 'star', 'galaxy', 'nebula', 'dark', 'globular', 'open', 'blackhole', 'constellation', 'satellite'];

const short = (value, digits) => String(Number(value.toFixed(digits)));
const exact = value => String(Number(value.toPrecision(9)));

/** Read a list of numbers and return it only if all of them make sense */
function numbers(text, count, isValid = () => true) {
    const values = (text ?? '').split(',').map(Number);
    return text && values.length === count && values.every((value, i) => Number.isFinite(value) && isValid(value, i)) ? values : null;
}

/**
 * Write a view as the last part of an address
 * @param {Object} view - {date, map: {ra, dec, zoom} or space: {position, rotation, anchor}, options, selected, home}
 *   position: AU from the anchor, or from the Sun without one. home: only when the horizon shows.
 * @returns {string} Text without the '#'
 */
export function writeView({ date, map, space, options, selected, home }) {
    const query = new URLSearchParams();
    query.set('time', date.toISOString().replace(/\.\d+Z$/, 'Z'));
    if (map) query.set('map', [short(map.ra, 4), short(map.dec, 3), short(map.zoom, 3)].join());
    if (space) {
        query.set('at', space.position.map(exact).join());
        query.set('turn', space.rotation.map(value => short(value, 6)).join());
        if (space.anchor) query.set('by', space.anchor);
    }
    query.set('show', LINK_OPTIONS.map(name => (options[name] ? 1 : 0)).join(''));
    if (selected) query.set('object', `${selected.type}:${selected.name}`);
    if (home) query.set('home', [short(home.latitude, 2), short(home.longitude, 2), home.name].join());
    // Commas, colons and dates are fine in this part of an address and easier to read
    return query.toString().replace(/%2C/g, ',').replace(/%3A/g, ':');
}

/**
 * Read an address written by writeView. Anything that makes no sense is left out, because anyone can write a link.
 * @param {string} hash - Text after the '#', which may be there too
 * @returns {Object|null} The same as writeView takes, or null when it holds no view
 */
export function readView(hash) {
    const query = new URLSearchParams(hash.replace(/^#/, ''));
    const map = numbers(query.get('map'), 3, (value, i) => [value >= 0 && value <= 24, Math.abs(value) <= 90, value > 0 && value < 1e4][i]);
    const position = numbers(query.get('at'), 3, value => Math.abs(value) < 1e13);
    const rotation = numbers(query.get('turn'), 4, value => Math.abs(value) <= 1.001);
    const isTurned = rotation && Math.abs(Math.hypot(...rotation) - 1) < 0.01;
    if (!map && !(position && isTurned)) return null;

    const view = { date: null, map: null, space: null, options: null, selected: null, home: null };
    const date = new Date(query.get('time') ?? NaN);
    if (TimeUtils.isValidDate(date)) view.date = TimeUtils.clamp(date);
    if (position && isTurned) view.space = { position, rotation, anchor: query.get('by')?.slice(0, 40) || null };
    else view.map = { ra: map[0], dec: map[1], zoom: map[2] };
    const show = query.get('show');
    if (/^[01]{1,20}$/.test(show ?? '')) {
        view.options = Object.fromEntries(LINK_OPTIONS.slice(0, show.length).map((name, i) => [name, show[i] === '1']));
    }
    const [, type, name] = /^([a-z]+):(.{1,60})$/.exec(query.get('object') ?? '') ?? [];
    if (TYPES.includes(type)) view.selected = { type, name };
    const [, latitude, longitude, town] = /^(-?[\d.]+),(-?[\d.]+),(.{1,40})$/.exec(query.get('home') ?? '') ?? [];
    if (town && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
        view.home = { name: town, latitude: Number(latitude), longitude: Number(longitude) };
    }
    return view;
}
