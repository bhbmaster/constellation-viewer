// Turns what is on the screen into a web address and back
import { TimeUtils } from './TimeUtils.js';
import { validFlightFov } from './Constants.js';
import { STARS } from '../data/ConstellationData.js';

// In a fixed order: old links must keep their meaning, so only add to the end
export const LINK_OPTIONS = [
    'showConstellations', 'showPlanets', 'showMoon', 'showStarNames', 'showGrid', 'showDeepSky', 'showOrbits', 'showHorizon'
];
const TYPES = ['sun', 'moon', 'planet', 'star', 'galaxy', 'nebula', 'dark', 'globular', 'open', 'blackhole', 'constellation', 'satellite', 'pulsar', 'binary', 'spinner'];

const short = (value, digits) => String(Number(value.toFixed(digits)));
const exact = value => String(Number(value.toPrecision(9)));

/** Keep existing named links readable. A star with no unique name needs its catalog row. */
export function starKey({ name, id, faintIndex }) {
    if (faintIndex != null) return `faint:${faintIndex}`;
    if (id == null) return name;
    const unique = name && STARS[id]?.name === name &&
        !STARS.some(star => star.id !== id && (star.name === name || star.designation === name));
    return unique ? name : `bright:${id}`;
}

/** Parse indexed star selections and camera anchors. The map checks against the loaded catalog. */
export function readStarKey(key) {
    const [, catalog, index] = /^(bright|faint):(\d{1,6})$/.exec(key) ?? [];
    if (!catalog) return null;
    return { type: 'star', [catalog === 'faint' ? 'faintIndex' : 'id']: Number(index) };
}

/** Read a list of numbers and return it only if all of them make sense */
function numbers(text, count, isValid = () => true) {
    const values = (text ?? '').split(',').map(Number);
    return text && values.length === count && values.every((value, i) => Number.isFinite(value) && isValid(value, i)) ? values : null;
}

/**
 * Write a view as the last part of an address
 * @param {Object} view - {date, map: {ra, dec, zoom} or space: {position, rotation, anchor, fov} or
 *   watch: {place, field, turned, aim}, options, selected, home}
 *   position: AU from the anchor, or from the Sun without one. home: only when the horizon shows.
 * @returns {string} Text without the '#'
 */
export function writeView({ date, map, space, watch, options, selected, home }) {
    const query = new URLSearchParams();
    query.set('time', date.toISOString().replace(/\.\d+Z$/, 'Z'));
    if (map) query.set('map', [short(map.ra, 4), short(map.dec, 3), short(map.zoom, 3)].join());
    if (space) {
        query.set('at', space.position.map(exact).join());
        query.set('turn', space.rotation.map(value => short(value, 6)).join());
        if (space.anchor) query.set('by', space.anchor);
        if (validFlightFov(space.fov)) query.set('fov', space.fov);
    }
    if (watch) {
        const { place, field, turned, aim } = watch;
        // Without a place the telescope is in space
        query.set('from', place ? [short(place.latitude, 3), short(place.longitude, 3), place.name].join() : 'space');
        query.set('view', [exact(field), ...turned.map(value => short(value, 5))].join());
        if (aim) query.set('aim', [short(aim.azimuth, 2), short(aim.altitude, 2)].join());
    }
    query.set('show', LINK_OPTIONS.map(name => (options[name] ? 1 : 0)).join(''));
    if (selected) query.set('object', `${selected.type}:${selected.type === 'star' ? starKey(selected) : selected.name}`);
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
    const position = numbers(query.get('at'), 3, value => Math.abs(value) < 1e16);
    const rotation = numbers(query.get('turn'), 4, value => Math.abs(value) <= 1.001);
    const isTurned = rotation && Math.abs(Math.hypot(...rotation) - 1) < 0.01;
    const watch = readWatch(query);
    if (!map && !watch && !(position && isTurned)) return null;

    const view = { date: null, map: null, space: null, watch: null, options: null, selected: null, home: null };
    const date = new Date(query.get('time') ?? NaN);
    if (TimeUtils.isValidDate(date)) view.date = TimeUtils.clamp(date);
    if (watch) view.watch = watch;
    else if (position && isTurned) {
        view.space = { position, rotation, anchor: query.get('by')?.slice(0, 40) || null };
        const fov = Number(query.get('fov'));
        if (validFlightFov(fov)) view.space.fov = fov;
    } else view.map = { ra: map[0], dec: map[1], zoom: map[2] };
    const show = query.get('show');
    if (/^[01]{1,20}$/.test(show ?? '')) {
        view.options = Object.fromEntries(LINK_OPTIONS.slice(0, show.length).map((name, i) => [name, show[i] === '1']));
    }
    const [, type, name] = /^([a-z]+):(.{1,60})$/.exec(query.get('object') ?? '') ?? [];
    if (TYPES.includes(type)) view.selected = (type === 'star' && readStarKey(name)) || { type, name };
    view.home = readPlace(query.get('home'));
    return view;
}

function readPlace(text) {
    const [, latitude, longitude, name] = /^(-?[\d.]+),(-?[\d.]+),(.{1,40})$/.exec(text ?? '') ?? [];
    if (!name || !(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180)) return null;
    return { name, latitude: Number(latitude), longitude: Number(longitude) };
}

function readWatch(query) {
    const lens = numbers(query.get('view'), 3, (value, i) => (i ? Math.abs(value) < 4 : value > 0 && value < 180));
    const place = readPlace(query.get('from'));
    if (!lens || (!place && query.get('from') !== 'space')) return null;
    const aim = place && numbers(query.get('aim'), 2, value => Math.abs(value) <= 360);
    return { place, field: lens[0], turned: lens.slice(1), aim: aim ? { azimuth: aim[0], altitude: aim[1] } : null };
}
