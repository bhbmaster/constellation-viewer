// Geometry is in AU and Earth-centered. Missing catalog distances are deliberately
// distinct from the proxy positions used to fly a camera through the star field.
import { catalog, stellarParameters } from '../components/Profile.js';
import { BODIES, MOONS } from '../components/SolarSystem.js';
import { findMovingStar, starPosition } from '../data/StarMotion.js';
import { CLOUDS, HOLES } from '../space/SpaceView.js';
import { STATIONS } from '../space/Satellites.js';
import { el, foldOptions, svg } from '../utils/Dom.js';
import { KM, LIGHT_YEAR, PARSEC } from '../utils/Units.js';
import { angleBetween, direction, length, normalize, scale, subtract } from '../utils/Vector.js';

const num = n => n.toLocaleString('en-US', { maximumSignificantDigits: 3 });
const label = o => o.name || o.designation || 'Unnamed star';
const button = (text, click) => el('button', { type: 'button', text, click });
const note = text => el('p.stars-note', { text });
const markers = ['A', 'B'];

const formatAngle = deg => deg >= 1 ? `${num(deg)}°` : deg >= 1 / 60 ? `${num(deg * 60)}′` : `${num(deg * 3600)}″`;
const formatDistance = au => au >= LIGHT_YEAR / 100 ? `${num(au / LIGHT_YEAR)} ly` :
    au >= 0.1 ? `${num(au)} AU` : `${num(au / KM)} km`;
function travelTime(au) {
    const years = au / LIGHT_YEAR;
    const seconds = years * 365.25 * 86400;
    if (years >= 1) return `${num(years)} years`;
    if (seconds >= 86400) return `${num(seconds / 86400)} days`;
    if (seconds >= 3600) return `${num(seconds / 3600)} h`;
    if (seconds >= 60) return `${num(seconds / 60)} min`;
    return `${num(seconds)} s`;
}

export function measureTarget(map, object, row) {
    const { type, name } = object;
    const system = map.system();
    const earth = system.find(o => o.name === 'Earth').position;
    let magnitude = object.mag ?? object.magnitude;
    let radius, position, way;
    if (type === 'star') {
        const entry = findMovingStar(object);
        if (entry) {
            way = normalize(starPosition(entry, map.years()));
            magnitude = entry.star.mag;
        }
        if (row && way) {
            if (row[2] > 0) position = scale(way, row[2] * PARSEC);
            const { size } = stellarParameters(row);
            if (size) radius = size * 695700 * KM;
        }
    } else if (type === 'constellation') {
        const center = map.locate(object);
        way = direction(center.ra, center.dec);
    } else if (name === 'Milky Way') {
        position = scale(direction(object.ra, object.dec), 26700 * LIGHT_YEAR);
        radius = 50000 * LIGHT_YEAR;
    } else {
        const found = system.find(o => o.name === name) ?? HOLES.find(o => o.name === name)
            ?? CLOUDS.find(o => o.name === name) ?? map.arsenal.clouds.find(o => o.name === name);
        if (found) {
            position = found.position;
            if (!found.look && type !== 'satellite') radius = found.radius;
            magnitude ??= found.mag ?? BODIES[name]?.mag ?? MOONS[name]?.mag;
        }
        if (type === 'satellite') {
            const station = STATIONS.find(s => s.name === name);
            if (station) radius = station.span * KM / 2000;
            magnitude = station?.bright;
        }
    }
    if (position) {
        position = subtract(position, earth);
        if (length(position)) way = normalize(position);
    }
    return { position, way, radius, magnitude };
}

/** Ratios use A divided by B. Five magnitudes correspond to a factor of 100 in flux. */
export function compareTargets(a, b) {
    const angle = a.way && b.way ? angleBetween(a.way, b.way) * 180 / Math.PI : null;
    const separation = a.position && b.position ? length(subtract(a.position, b.position)) : null;
    const size = a.radius > 0 && b.radius > 0 ? a.radius / b.radius : null;
    const brightness = Number.isFinite(a.magnitude) && Number.isFinite(b.magnitude)
        ? 10 ** (0.4 * (b.magnitude - a.magnitude)) : null;
    return { angle, separation, size, brightness };
}

const ratio = n => n == null ? 'Unknown' : n === 1 ? 'Equal' : `${n >= 1 ? 'A' : 'B'} × ${num(n >= 1 ? n : 1 / n)}`;

/** Diagram of the two directions at Earth. The rays deliberately have equal length. */
function arc(angle) {
    const delta = angle * Math.PI / 360;
    const diagram = svg('svg', { viewBox: '0 0 320 146', 'aria-hidden': true, class: 'stars-arc' });
    for (let i = 0; i <= 36; i++) {
        const theta = i * Math.PI / 36;
        const tick = i % 6 === 0 ? 10 : 4;
        diagram.append(svg('line', {
            x1: 160 + 120 * Math.cos(theta), y1: 122 - 120 * Math.sin(theta),
            x2: 160 + (120 - tick) * Math.cos(theta), y2: 122 - (120 - tick) * Math.sin(theta), stroke: '#556588'
        }));
    }
    const x = 94 * Math.sin(delta), y = 122 - 94 * Math.cos(delta);
    diagram.append(svg('path', {
        d: `M160 122 L${160 - x} ${y} A94 94 0 0 1 ${160 + x} ${y}Z`,
        fill: '#5dafff20', stroke: '#91b0d4', 'stroke-width': 1.3
    }));
    for (const [index, color] of ['#7ddfff', '#ffcf99'].entries()) {
        const sign = index ? 1 : -1;
        diagram.append(svg('circle', { cx: 160 + x * sign, cy: y, r: 4, fill: color }),
            svg('text', { x: 160 + (x + 13) * sign, y: y + 4, fill: color, 'text-anchor': 'middle' }, markers[index]));
    }
    diagram.append(svg('circle', { cx: 160, cy: 122, r: 4, fill: '#a4bbff' }),
        svg('text', { x: 160, y: 142, fill: '#abbfda', 'text-anchor': 'middle' }, 'Earth'));
    return diagram;
}

function readout(area, map, objects, rows) {
    const targets = objects.map((item, i) => measureTarget(map, item, rows[i]));
    const { angle, separation, size, brightness } = compareTargets(...targets);
    const data = [
        ['Angular separation', angle == null ? 'Unavailable' : formatAngle(angle)],
        ['Physical separation', separation == null ? 'Unknown' : formatDistance(separation)],
        ['Light travel time', separation == null ? 'Unknown' : travelTime(separation)],
        ['Larger diameter', ratio(size)],
        ['Brighter from Earth', ratio(brightness)]
    ];
    area.replaceChildren(el('h3', { text: 'From Earth' }), ...(angle == null ? [] : [arc(angle)]),
        el('dl.stars-data', {}, ...data.flatMap(([key, value]) => [el('dt', { text: key }), el('dd', { text: value })])),
        note(`Snapshot · ${map.currentDate.toLocaleString()}. Distances run center to center. Brightness uses typical apparent magnitudes.`));
    const types = objects.map(o => o.type);
    if (types.includes('star')) area.append(note('Stellar distances use XHIP estimates. A small separation may be less than their uncertainty. Some diameters use estimates from Details.'));
    if (types.includes('constellation')) area.append(note('A constellation covers a patch of sky. Only its direction is defined.'));
    if (types.includes('blackhole')) area.append(note('Black hole sizes use the event horizon for a nonrotating black hole.'));
    if (types.includes('satellite')) area.append(note('Station sizes show span. Brightness assumes half illumination at 1,000 km. Load Satellites near the current date for positions.'));
    if (objects.some(o => o.name === 'Earth')) area.append(note('Angular separation is undefined when Earth is an endpoint.'));
    if (objects.some((o, i) => o.type === 'star' && !rows[i])) area.append(note('Profile unavailable. Use Refresh to retry.'));
}

/** Collect one end or both ends directly on the map, without changing the selected object. */
function pick(api, pair, indexes) {
    const { map } = api;
    if (map.onTap || map.challenge || api.player?.isOpen) return api.notify('Finish the current game or playback before picking.');
    window.dispatchEvent(new CustomEvent('viewer:mode', { detail: 'measure' }));
    api.close();
    api.explore?.close();
    foldOptions();
    const message = el('span', { role: 'status' });
    const bar = el('div.stars-picking', {}, message, button('Cancel', () => end(pair)));
    const result = [...pair];
    const prompt = () => {
        const prefix = result[0] !== pair[0] ? `A · ${label(result[0])}. ` : '';
        message.textContent = `${prefix}Tap object ${markers[indexes[0]]}`;
    };
    const tap = ({ x, y }) => {
        const item = (map.space.active ? map.space : map).findObjectAt(x, y);
        if (item) {
            result[indexes.shift()] = item;
            if (indexes.length) prompt();
            else end(result);
        } else message.textContent = `Empty sky. Tap object ${markers[indexes[0]]}`;
        return true;
    };
    const interrupt = () => end();
    const dialogOpened = e => { if (e.target.closest?.('dialog[open]')) interrupt(); };
    const escape = e => {
        if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
        e.preventDefault();
        e.stopPropagation();
        end(pair);
    };
    const end = value => {
        if (map.onTap === tap) map.onTap = null;
        window.removeEventListener('viewer:mode', interrupt);
        window.removeEventListener('hashchange', interrupt);
        document.removeEventListener('focusin', dialogOpened);
        window.removeEventListener('keydown', escape, true);
        bar.remove();
        if (value) api.open('measure', { pair: value });
    };
    map.onTap = tap;
    window.addEventListener('viewer:mode', interrupt);
    window.addEventListener('hashchange', interrupt);
    document.addEventListener('focusin', dialogOpened);
    window.addEventListener('keydown', escape, true);
    prompt();
    document.body.append(bar);
}

async function lookup(map, query) {
    const match = /^(hip|hd)\s*(\d{1,6})$/i.exec(query);
    if (!match || !Number(match[2])) return map.search.search(query).slice(0, 8);
    const column = match[1].toLowerCase() === 'hip' ? 0 : 7;
    for (const faint of [false, true]) {
        const rows = await catalog(faint);
        const matches = [];
        if (faint) await map.sky.faintReady;
        for (const [index, row] of rows.entries()) {
            if (Number(row[column]) !== Number(match[2])) continue;
            const item = map.findObject({ type: 'star', [faint ? 'faintIndex' : 'id']: index });
            if (!item) throw new Error('Coordinates unavailable');
            matches.push({ ...item, name: faint || !item.name ? `HIP ${row[0]}` : item.name });
        }
        if (matches.length) return matches;
    }
    return [];
}

export function measure(body, api, { object = api.map.selectedObject, pair } = {}) {
    const { map } = api;
    const first = object ?? map.search.findByName('Sirius');
    const objects = pair ? [...pair] : [first, map.search.findByName(first.name === 'Pollux' ? 'Sirius' : 'Pollux')];
    const area = el('section.stars-card', { 'aria-live': 'polite' });
    let sequence = 0, closed = false;
    const refresh = async () => {
        const token = ++sequence;
        area.textContent = 'Measuring…';
        const rows = await Promise.all(objects.map(async o => {
            if (o.type !== 'star') return null;
            const table = await catalog(o.faintIndex != null).catch(() => null);
            return table?.[o.faintIndex ?? findMovingStar(o)?.star.id];
        }));
        if (token !== sequence || closed) return;
        objects.forEach((item, i) => {
            const { title, detail } = slots[i];
            const hip = rows[i] && `HIP ${rows[i][0]}`;
            const name = hip && (!item.name || item.name === 'Faint star') ? hip : label(item);
            title.textContent = `${markers[i]}  ·  ${name}`;
            detail.textContent = [hip !== name && hip, item.constellation || item.type].filter(Boolean).join(' · ');
        });
        readout(area, map, objects, rows);
    };
    const slots = markers.map((mark, i) => {
        const title = el('strong', { text: `${mark}  ·  ${label(objects[i])}` });
        const detail = el('small');
        const results = el('div.stars-options', { 'aria-live': 'polite' });
        const input = el('input', { type: 'text', 'aria-label': `Find object ${mark}`, placeholder: 'Name, HIP or HD…', autocomplete: 'off' });
        let generation = 0;
        const search = async choose => {
            const token = ++generation;
            const query = input.value.trim();
            results.replaceChildren();
            if (query.length < 2) return;
            try {
                const matches = await lookup(map, query);
                if (closed || token !== generation) return;
                const use = item => {
                    objects[i] = item;
                    generation++;
                    input.value = '';
                    results.replaceChildren();
                    refresh();
                };
                if (!matches.length) results.textContent = 'No objects found.';
                else if (choose) use(matches[0]);
                else results.append(...matches.map(o => {
                    const duplicate = matches.some(p => p !== o && label(p) === label(o));
                    const mag = o.mag ?? o.magnitude;
                    const name = duplicate && mag != null ? `${label(o)} · Mag ${mag}` : label(o);
                    return button(name, () => use(o));
                }));
            } catch {
                if (!closed && token === generation) results.textContent = 'Star data unavailable. Try another object.';
            }
        };
        input.addEventListener('input', () => search(false));
        const card = el('form.stars-target', { submit: e => { e.preventDefault(); search(true); } }, title, detail,
            el('div.stars-row', {}, input, button(`Pick ${mark}`, () => pick(api, objects, [i]))), results);
        return { card, title, detail };
    });
    const controls = el('section.stars-card', {}, el('h3', { text: 'Two objects' }),
        note('Search here or choose objects on the map. Pan and zoom between taps.'),
        ...slots.map(slot => slot.card), button('Pick both on the sky', () => pick(api, objects, [0, 1])),
        el('div.stars-row', {}, button('Swap', () => { objects.reverse(); refresh(); }), button('Refresh', refresh)));
    body.append(el('div.stars-layout', {}, controls, area));
    refresh();
    return () => { closed = true; };
}
