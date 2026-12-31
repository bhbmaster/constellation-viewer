// Replay short windows from NASA JPL Horizons without needing a network connection.
import { el, svg } from '../utils/Dom.js';
import { KM } from '../utils/Units.js';
import { length } from '../utils/Vector.js';
import { EARTH_RADIUS, ENCOUNTERS, closest, pointAt } from './CometsOrbit.js';
import { chart, drawChart, showTrack } from './CometsChart.js';

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const time = ms => {
    const rounded = Math.round(ms / 60000) * 60000;
    return date.format(rounded) + ' · ' + new Date(rounded).toISOString().slice(11, 16) + ' UT';
};
const distance = au => au >= 0.01 ? (au / KM / 1e6).toFixed(1) + ' million km' :
    Math.round(au / KM).toLocaleString('en-US') + ' km';
const button = (text, click) => el('button', { type: 'button', text, click });
const source = (text, href) => el('a', { text: text + ' ↗', href, target: '_blank', rel: 'noopener noreferrer' });
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const title = ({ name, year }) => name.startsWith(year + ' ') ? name : name + ' · ' + year;
const normalize = text => text.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
// Also accept compact forms like 2023BU and 67P/Churyumov-Gerasimenko.
const keywords = ({ name, designation, year, id }) => [
    name, designation, String(year), id, /^\d+P$/.test(designation) ? designation + name : ''
].map(normalize).join(' ');

function tool(body, api, state, context) {
    const { map } = api;
    let event, view, now, near, perihelion;
    let playing = false, previous, frame = null, observer, drag;
    let kind = 'all', matches = [];
    const search = el('input', {
        type: 'search', 'aria-label': 'Search encounters', placeholder: 'Name, ID or year',
        autocomplete: 'off', spellcheck: 'false', input: filter,
        keydown(e) {
            if (e.key === 'Enter' && matches.length) select.focus();
        }
    });
    const tabs = el('div.comets-kinds', { role: 'group', 'aria-label': 'Encounter type' });
    for (const [key, label] of [['all', 'All'], ['comets', 'Comets'], ['asteroids', 'Asteroids']]) {
        tabs.append(el('button', { type: 'button', 'data-kind': key, click() {
            kind = key;
            filter();
        } }, label, el('span')));
    }
    const filters = el('div.comets-filters', {}, tabs, el('label.comets-search', {},
        svg('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
            ['circle', { cx: 10, cy: 10, r: 7 }], ['path', { d: 'm15 15 6 6' }]), search));
    const select = el('select', { 'aria-label': 'Choose an encounter', change: () => choose(select.value) });
    const nav = (label, step) => el('button.comets-step', {
        type: 'button', 'aria-label': label, title: label,
        click: () => choose(matches[(matches.indexOf(event) + step + matches.length) % matches.length].id)
    }, svg('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
        ['path', { d: step > 0 ? 'm9 5 7 7-7 7' : 'm15 5-7 7 7 7' }]));
    const prev = nav('Previous encounter', -1), next = nav('Next encounter', 1);
    const status = el('span.sr-only', { role: 'status' });
    const empty = el('div.comets-empty', {}, el('p', { text: 'No encounters match these filters.' }),
        button('Reset filters', () => {
            search.value = '';
            kind = 'all';
            filter();
            select.focus();
        }));
    const stage = el('canvas', {
        tabindex: 0, 'aria-label': 'Encounter trajectory. Drag or use arrow keys to rotate the view.',
        pointerdown(e) {
            if (e.button || drag) return;
            stage.setPointerCapture(e.pointerId);
            drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
        },
        pointermove(e) {
            if (drag?.id !== e.pointerId) return;
            view.yaw = drag.yaw + (e.clientX - drag.x) * 0.009;
            view.pitch = drag.pitch + (e.clientY - drag.y) * 0.009;
            draw();
        },
        lostpointercapture(e) { if (e.pointerId === drag?.id) drag = null; },
        keydown(e) {
            const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
            if (!delta) return;
            e.preventDefault();
            view.yaw += delta[0] * 0.15;
            view.pitch += delta[1] * 0.15;
            draw();
        }
    });
    const viewLabel = el('span');
    const zoom = factor => {
        view.zoom = clamp(view.zoom * factor, 0.5, 5);
        draw();
    };
    const zoomControls = el('div.comets-zoom', {},
        el('button', { 'aria-label': 'Zoom out', text: '−', click: () => zoom(1 / 1.4) }),
        button('Reset', () => { Object.assign(view, { zoom: 1, yaw: 0, pitch: 0 }); draw(); }),
        el('button', { 'aria-label': 'Zoom in', text: '+', click: () => zoom(1.4) }));
    const trackTime = el('output', { 'aria-live': 'off' });
    const slider = el('input', { type: 'range', min: 0, max: 10000, step: 1,
        'aria-label': 'Time in the encounter', input: () => seek(event.start + slider.value / 10000 * (event.end - event.start)) });
    const play = button('Play', () => {
        if (playing) pause();
        else {
            playing = true;
            play.textContent = 'Pause';
            if (now === event.end) now = event.start;
            previous = performance.now();
            frame = requestAnimationFrame(advance);
        }
    });
    const from = el('small'), to = el('small');
    const nearestEarth = button('Closest to Earth', () => seek(near));
    const nearestSun = button('Closest to Sun', () => seek(perihelion));
    const info = el('div.comets-info');
    const overview = el('section.comets-overview');
    const viewSky = el('button.main-button', { 'aria-label': 'Plot on sky', title: 'Plot on sky', click() {
        pause();
        state.active = event;
        const { sky } = pointAt(event, now);
        api.close();
        map.stopPlayback();
        map.space.leave();
        map.unfollowObject();
        map.selectObject(null);
        map.setDate(new Date(now));
        map.drawSmallBodies = showTrack(map, event);
        map.flyTo(sky, 3);
        map.requestRender();
        api.notify(event.name + ' · Sky track from ' + from.textContent + ' to ' + to.textContent + ' UT.');
    } }, svg('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
        ['circle', { cx: 12, cy: 12, r: 7 }], ['path', { d: 'M12 2v5m0 10v5M2 12h5m10 0h5' }]),
    el('span', { text: 'Plot on sky' }));
    const clear = button('Clear sky track', () => {
        state.active = null;
        map.drawSmallBodies = null;
        map.requestRender();
        clear.hidden = true;
    });
    clear.hidden = !state.active;
    const metric = title => {
        const label = el('span', { text: title }), number = el('strong');
        info.append(el('div', {}, label, number));
        return { label, number };
    };
    const earthDistance = metric('From Earth’s center');
    const second = metric('');
    const speed = metric('Speed relative to Earth');
    const story = el('p');
    const model = el('p.comets-note');
    const links = el('div.comets-links');
    overview.append(info, story, model, links, clear);

    const picker = el('div.comets-select', {}, prev, select, next);
    filters.append(picker, viewSky);
    const player = el('div.comets-player', {},
        el('div.comets-window', {}, stage, el('div.comets-legend', {}, viewLabel, el('span', { text: 'Drag to rotate' })), zoomControls),
        el('div.comets-clock', {}, play, trackTime),
        slider, el('div.comets-ticks', {}, from, to),
        el('div.comets-jumps', {}, button('Start', () => seek(event.start)), nearestEarth, nearestSun));
    body.append(el('div.comets', {}, filters, status, empty, player, overview));

    function filter() {
        const terms = search.value.split(/\s+/).map(normalize).filter(Boolean);
        const all = ENCOUNTERS.filter(item => {
            const key = keywords(item);
            return terms.every(term => key.includes(term));
        });
        const categories = { all, comets: all.filter(item => item.comet), asteroids: all.filter(item => !item.comet) };
        for (const tab of tabs.children) {
            tab.setAttribute('aria-pressed', String(tab.dataset.kind === kind));
            tab.lastChild.textContent = categories[tab.dataset.kind].length;
        }
        matches = categories[kind];
        select.replaceChildren();
        for (const [key, label] of [['comets', 'Comet returns and visits'], ['asteroids', 'Asteroid flybys']]) {
            if ((kind !== 'all' && kind !== key) || !categories[key].length) continue;
            select.append(el('optgroup', { label }, ...categories[key].map(item =>
                el('option', { value: item.id, text: title(item) }))));
        }
        picker.hidden = viewSky.hidden = player.hidden = overview.hidden = !matches.length;
        empty.hidden = !!matches.length;
        prev.disabled = next.disabled = matches.length < 2;
        if (!matches.length) {
            pause();
            status.textContent = 'No encounters found';
            return;
        }
        // Keep the playhead and viewing angle when the current encounter still matches.
        if (matches.includes(event)) syncSelection();
        else choose(event ? matches[0].id : context?.encounter ?? state.selected);
    }

    function syncSelection() {
        select.value = state.selected = event.id;
        const position = `${matches.indexOf(event) + 1} of ${matches.length}`;
        status.textContent = title(event) + ' · ' + position;
        viewLabel.textContent = (event.comet ? 'Around the Sun' : 'Earth flyby') + ' · ' + position;
    }

    function draw() {
        const current = pointAt(event, now);
        drawChart(stage, view, now, current);
        trackTime.textContent = time(now);
        slider.value = Math.round(10000 * (now - event.start) / (event.end - event.start));
        slider.setAttribute('aria-valuetext', trackTime.textContent);
        earthDistance.number.textContent = distance(current.distance);
        second.number.textContent = event.comet ? length(current.point).toFixed(3) + ' AU' : distance(current.distance - EARTH_RADIUS);
        speed.number.textContent = current.speed.toFixed(1) + ' km/s';
    }

    function pause() {
        playing = false;
        play.textContent = 'Play';
        if (frame != null) cancelAnimationFrame(frame);
        frame = null;
    }

    function advance(t) {
        const elapsed = clamp(t - previous, 0, 100);
        previous = t;
        now = Math.min(event.end, now + elapsed / 24000 * (event.end - event.start));
        draw();
        if (now >= event.end) pause();
        else frame = requestAnimationFrame(advance);
    }

    function seek(ms) {
        pause();
        now = Math.round(ms);
        draw();
    }

    function choose(id) {
        event = matches.find(item => item.id === id) ?? matches[0];
        drag = null;
        syncSelection();
        near = closest(event);
        perihelion = event.comet ? closest(event, true) : null;
        view = chart(event, near);
        const { comet, name, designation, start, end } = event;
        const limit = ms => comet ? date.format(ms) : day.format(ms) + ' · ' + new Date(ms).toISOString().slice(11, 16);
        from.textContent = limit(start);
        to.textContent = limit(end);
        story.replaceChildren(el('strong', { text: (name === designation ? name : name + ' · ' + designation) + '. ' }), event.story);
        second.label.textContent = comet ? 'From the Sun' : 'Above mean surface';
        nearestSun.hidden = !comet;
        model.textContent = (comet
            ? 'The blue ion tail points away from the Sun. Dust curves behind. Tail shapes are illustrative.'
            : 'Altitude uses a mean Earth radius of 6,371 km.') +
            ' The diamond marks closest approach to Earth. The dashed line shows the path ahead. Symbols are enlarged. Paths use interpolated JPL data. The sky map shows the geometric direction from Earth’s center.';
        links.replaceChildren(source('NASA source', event.url), source('JPL Horizons', 'https://ssd.jpl.nasa.gov/horizons/'));
        const useMapDate = state.active === event && +map.currentDate >= start && +map.currentDate <= end;
        seek(useMapDate ? +map.currentDate : near);
    }
    filter();
    if (window.ResizeObserver) {
        observer = new ResizeObserver(draw);
        observer.observe(stage);
    }
    return () => {
        pause();
        observer?.disconnect();
    };
}

export function setupComets(api) {
    const state = {};
    api.register({
        id: 'comets', title: 'Comets & asteroids', group: 'Explore',
        description: `Search ${ENCOUNTERS.length} encounters, trace comet tails and watch asteroids sweep past Earth.`,
        entries: ENCOUNTERS.map(item => ({
            title: title(item),
            description: (item.comet ? 'Comet' : 'Asteroid flyby') + (item.name === item.designation ? '' : ' · ' + item.designation),
            keywords: keywords(item),
            context: { encounter: item.id }
        })),
        open: (body, context) => tool(body, api, state, context)
    });
}
