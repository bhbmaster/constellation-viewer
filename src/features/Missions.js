// Replay mission tracks on their own clock until the observer chooses a 3D view.
import { el } from '../utils/Dom.js';
import { KM } from '../utils/Units.js';
import { length, subtract } from '../utils/Vector.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { DAY, MISSIONS, clampTime, probeView, sample } from './MissionsModel.js';
import { plotMission } from './MissionsChart.js';

// Use whole milliseconds in both directions so a visit returns to the same waypoint.
const SOL = Math.round(1.02749 * DAY);
const horizons = 'https://ssd.jpl.nasa.gov/horizons/';
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const utc = time => date.format(new Date(time * DAY));
const button = (text, click, title) => el('button', { type: 'button', text, click, title });
const link = (text, href) => el('a', { text: text + ' ↗', href, target: '_blank', rel: 'noopener noreferrer' });
const format = value => value.toLocaleString('en-US', { maximumSignificantDigits: 4 });
const value = () => el('strong');

function createTrack(mission, data) {
    const path = mission.path ?? data[mission.id];
    if (mission.kind !== 'rover') return { ...mission, path };
    // Jump to actual logged stops, skipping odometer resets and non-driving days.
    const events = [0, 10000, 20000, 30000, 40000].flatMap(distance => {
        const stop = path.find(row => row[4] >= distance);
        return stop ? [[distance ? distance / 1000 + ' km' : 'First waypoint', stop[0]]] : [];
    });
    events.push(['Last waypoint', path.at(-1)[0]]);
    return { ...mission, path, events };
}

function viewInSpace(api, mission, point) {
    const { map } = api;
    const { kind, origin, landing } = mission;
    const when = kind === 'rover' ? landing * DAY + point[0] * SOL : point[0] * DAY;
    api.close();
    map.stopPlayback();
    map.setDate(new Date(when));
    if (kind === 'probe') {
        const target = { name: origin, type: origin === 'Sun' ? 'sun' : 'planet' };
        map.space.jumpTo(probeView(point, origin), target);
        map.selectObject(target);
        map.updateDisplay();
        map.showNotice('Looking back at ' + (origin === 'Sun' ? 'the Sun' : origin) + ' from the approximate position of ' + mission.name + '.', 8000);
    } else {
        map.visit(kind === 'rover' ? { name: 'Mars', type: 'planet' } : { name: 'Moon', type: 'moon' });
    }
}

function drawMission(body, api, mission, choose) {
    const { kind, path, events, origin, source, id } = mission;
    const rover = kind === 'rover', apollo = kind === 'apollo';
    const start = path[0][0], end = path.at(-1)[0];
    const dateOf = time => rover ? 'Sol ' + Math.floor(time) : utc(time);
    const ms = api.map.currentDate.getTime();
    const mapTime = rover ? (ms - mission.landing * DAY) / SOL : ms / DAY;
    const time = mapTime >= start && mapTime <= end ? mapTime : (apollo ? start : end);
    let current = time;
    let frame = 0;
    const options = { zoom: 1, side: false };
    const canvas = el('canvas', { role: 'img', 'aria-label': mission.name + ' mission track' });
    const slider = el('input', { type: 'range', min: start, max: end, step: 'any', value: current,
        'aria-label': rover ? 'Martian day' : 'Mission time in UTC', input: () => seek(Number(slider.value)) });
    const display = el('strong');
    const dayInput = el('input', { type: 'date', 'aria-label': 'Track on date in UTC',
        min: new Date(Math.ceil(start) * DAY).toISOString().slice(0, 10),
        max: new Date(end * DAY).toISOString().slice(0, 10),
        change: () => { if (dayInput.value && dayInput.checkValidity()) seek(dayInput.valueAsNumber / DAY); } });
    const summary = el('span');
    const first = value(), second = value();
    const readouts = el('div.missions-readouts', {},
        el('div', {}, rover ? 'Drive distance' : apollo ? 'Elapsed' : origin === 'Sun' ? 'From the Sun' : 'From Earth', first),
        el('div', {}, rover ? 'Elevation' : apollo ? 'Milestone' : 'Signal to Earth', second));
    const play = button(current >= end ? 'Replay' : 'Play', toggle);
    play.className = 'main-button';
    const reset = button('Start', () => seek(start));
    const view = button('Side view', () => {
        options.side = !options.side;
        view.textContent = options.side ? 'Top view' : 'Side view';
        draw();
    });
    const zoom = button('Follow 4×', () => {
        options.zoom = options.zoom === 1 ? 4 : 1;
        zoom.textContent = options.zoom === 1 ? 'Follow 4×' : 'Full path';
        draw();
    });
    const now = button('Now', () => seek(Date.now() / DAY));
    now.hidden = apollo || rover || Date.now() / DAY < start || Date.now() / DAY > end;
    const steps = events.map(([label, at]) => button(label, () => seek(at), dateOf(at)));
    const sourceNote = rover ? 'NASA waypoints joined by straight lines. A sol is one Martian day. The marker stays at the last recorded stop until the next survey.' :
        apollo ? 'Illustrated route with UTC mission milestones. Distances and travel between events are schematic. Earth and the Moon stay fixed.' :
            'Positions are interpolated from JPL Horizons samples and predictions. Signal time uses straight-line distance to Earth. Close passes are approximate.';
    const sourceLink = rover ? 'https://mars.nasa.gov/mmgis-maps/' + id + '/Layers/json/' + id + '_waypoints.json' : mission.data ?? horizons;
    const visit = button(rover ? 'Visit Mars' : apollo ? 'Visit the Moon' : origin === 'Sun' ? 'Look back at the Sun' : 'Look back at Earth',
        () => viewInSpace(api, mission, sample(path, current, rover)));
    const screen = el('section.missions-screen', { 'data-kind': kind }, canvas,
        el('div.missions-date', {}, el('div', {}, display, summary), !rover && !apollo && dayInput),
        slider, el('div.missions-ends', {}, el('span', { text: dateOf(start) }), el('span', { text: dateOf(end) })),
        el('div.missions-buttons', {}, play, reset, now, !rover && !apollo && view, !apollo && zoom));
    const select = el('select', { 'aria-label': 'Mission', change: () => choose(Number(select.value)) });
    for (const [type, label] of [['probe', 'Spacecraft'], ['rover', 'Mars rovers'], ['apollo', 'Project Apollo']]) {
        const group = el('optgroup', { label });
        MISSIONS.forEach((m, i) => {
            if (m.kind === type) group.append(el('option', { value: i, selected: m.name === mission.name, text: m.name }));
        });
        select.append(group);
    }
    const card = el('aside.missions-notes', {},
        readouts, el('p', { text: mission.story }),
        el('h3', { text: rover ? 'Distance milestones' : 'Mission milestones' }), el('div.missions-buttons', {}, ...steps),
        api.map.sky.available && el('div.missions-visit', {}, visit,
            el('small', { text: rover ? 'Sets the sky clock to the approximate Earth date of this stop.' :
                apollo ? 'Sets the sky clock to the selected moment.' : 'Opens a 3D view at this time and position.' })),
        el('p.missions-info', { text: sourceNote }),
        el('div.missions-buttons', {}, link('NASA mission', source), link(rover ? 'Waypoint data' : apollo ? 'Flight record' : 'JPL Horizons', sourceLink)));
    body.replaceChildren(el('div.missions', {},
        el('div.missions-header', {}, select,
            el('span', { text: rover ? 'Mars traverse' : apollo ? 'Historical replay' : 'JPL Horizons' })),
        screen, card));

    function draw() {
        const point = sample(path, current, rover);
        plotMission(canvas, mission, point, options);
        const eventIndex = events.findLastIndex(([, at]) => current >= at);
        steps.forEach((step, i) => {
            if (i === eventIndex) step.setAttribute('aria-current', 'step');
            else step.removeAttribute('aria-current');
        });
        slider.value = current;
        display.textContent = dateOf(current) + (apollo ? '  ' + new Date(current * DAY).toISOString().slice(11, 16) : '');
        slider.setAttribute('aria-valuetext', display.textContent);
        if (document.activeElement !== dayInput) dayInput.value = new Date(current * DAY).toISOString().slice(0, 10);
        if (rover) {
            summary.textContent = 'Waypoint on sol ' + point[0];
            first.textContent = format(point[4] / 1000) + ' km';
            second.textContent = format(point[3]) + ' m';
        } else if (apollo) {
            summary.textContent = 'UTC  ·  ' + mission.name;
            first.textContent = Math.floor((current - start) * 24) + ' h';
            second.textContent = events[eventIndex][0];
        } else {
            const distance = Math.hypot(...point.slice(1));
            const days = TimeUtils.getDaysSinceJ2000(new Date(current * DAY));
            const earthDistance = origin === 'Earth' ? distance :
                length(subtract(probeView(point, origin).position, api.map.solarSystem.getEarth(days)));
            const seconds = earthDistance * 499.004784;
            first.textContent = origin === 'Earth' ? format(distance / KM) + ' km' : format(distance) + ' AU';
            second.textContent = seconds < 60 ? format(seconds) + ' sec' :
                seconds < 3600 ? format(seconds / 60) + ' min' : format(seconds / 3600) + ' h';
            summary.textContent = (current > Date.now() / DAY ? 'Prediction' : 'Estimate') + '  ·  UTC';
        }
    }

    function stop() {
        cancelAnimationFrame(frame);
        frame = 0;
        play.textContent = current >= end ? 'Replay' : 'Play';
    }
    function seek(at) {
        current = clampTime(path, at);
        stop();
        draw();
    }
    function toggle() {
        if (frame) return stop();
        if (current >= end) current = start;
        const initial = current;
        const started = performance.now();
        play.textContent = 'Pause';
        const animate = now => {
            current = clampTime(path, initial + Math.max(0, now - started) / 24000 * (end - start));
            draw();
            if (current < end) frame = requestAnimationFrame(animate);
            else stop();
        };
        frame = requestAnimationFrame(animate);
    }
    const observer = window.ResizeObserver && new ResizeObserver(draw);
    observer?.observe(canvas);
    draw();
    return () => { stop(); observer?.disconnect(); };
}

export function setupMissions(api) {
    api.register({
        id: 'missions', title: 'Space missions', group: 'Fly',
        description: 'Follow Voyager, New Horizons, Webb and Parker, trace Mars rovers and replay Apollo.',
        async open(body, context = {}) {
            body.append(el('p', { text: 'Loading mission tracks…' }));
            const { default: data } = await import('../data/MissionsData.js');
            let dispose;
            function choose(index) {
                dispose?.();
                dispose = drawMission(body, api, createTrack(MISSIONS[index], data), choose);
                if (body.isConnected) body.querySelector('select').focus({ preventScroll: true });
            }
            choose(Math.max(0, MISSIONS.findIndex(m => m.name === context.name)));
            return () => dispose?.();
        }
    });
}
