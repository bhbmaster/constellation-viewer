// A Sun-centered view from above the ecliptic. The experiment has its own
// clock until the visitor explicitly sends a planet and time to the sky map.
import { BODIES } from '../components/SolarSystem.js';
import { CONSTANTS } from '../utils/Constants.js';
import { el } from '../utils/Dom.js';
import { ORBITS } from '../utils/Orbits.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { KM, LIGHT_KM_S } from '../utils/Units.js';
import { length, subtract } from '../utils/Vector.js';
import { sky } from './ScaleArt.js';

const { MIN, MAX, MS_PER_DAY: DAY } = CONSTANTS.TIME;
const NAMES = Object.keys(ORBITS);
const INNER = NAMES.slice(0, 4);
const OUTER = NAMES.slice(4);
const TAU = 2 * Math.PI;
const OBLIQUITY = 23.43928 * Math.PI / 180; // inverse of SolarSystem.rotateToEquator
const periodDays = name => 36525 * 360 / ORBITS[name].L[1];
const color = name => BODIES[name]?.color ?? '#65baff';
const button = (text, click) => el('button', { type: 'button', text, click });
const position = (solar, name, days) => name === 'Earth' ? solar.getEarth(days) : solar.getHeliocentric(name, days);
const toDays = ms => TimeUtils.getDaysSinceJ2000(new Date(ms));
const dateText = ms => TimeUtils.toInputValues(new Date(ms), 'UTC').date;
const formatPeriod = name => {
    const days = periodDays(name);
    return days < 1000 ? days.toFixed(1) + ' days' : (days / 365.25).toFixed(1) + ' years';
};

// Scan in one-day increments for the first minimum, then refine that bracket.
// Compare simultaneous geometric centers, without light-travel corrections.
export function nextApproach(solar, name, ms) {
    const distance = offset => {
        const days = toDays(ms + offset * DAY);
        const planet = position(solar, name, days);
        return name === 'Earth' ? length(planet) : length(subtract(planet, solar.getEarth(days)));
    };
    // Mars takes the longest to lap, at about 780 days.
    const span = Math.min(1000, Math.floor((MAX - ms) / DAY));
    if (span < 2) return null;
    let a = distance(0), b = distance(1);
    for (let i = 2; i <= span; i++) {
        const c = distance(i);
        // A minimum a few hours from now can be closer than either endpoint.
        const nearStart = i === 2 && a <= b && distance(1 / 1440) < a;
        if (nearStart || (a > b && b <= c)) {
            let lo = i - 2, hi = i;
            for (let j = 0; j < 25; j++) {
                const third = (hi - lo) / 3;
                if (distance(lo + third) < distance(hi - third)) hi -= third;
                else lo += third;
            }
            return Math.round(ms + (lo + hi) / 2 * DAY);
        }
        a = b;
        b = c;
    }
    return null;
}

function orb(ctx, x, y, radius, tint, name) {
    const sun = name === 'Sun';
    const ring = start => {
        ctx.strokeStyle = '#fbd99d';
        ctx.lineWidth = radius * 0.29;
        ctx.beginPath();
        ctx.ellipse(x, y, radius * 1.8, radius * 0.47, -0.38, start, start + Math.PI);
        ctx.stroke();
    };
    if (name === 'Saturn') ring(Math.PI);
    const g = ctx.createRadialGradient(x - radius * 0.32, y - radius * 0.32, 0, x, y, radius);
    g.addColorStop(0, '#fff8ea');
    g.addColorStop(0.52, tint);
    g.addColorStop(1, sun ? '#ff9728' : '#263652');
    ctx.save();
    ctx.shadowColor = tint;
    ctx.shadowBlur = sun ? radius * 2 : radius;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
    ctx.restore();
    if (name === 'Saturn') ring(0);
}

function draw(stage, solar, view, ms, points) {
    const { clientWidth: w, clientHeight: h } = stage;
    if (Math.min(w, h) <= 40) return [];
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    const size = Math.min(w, h);
    const unit = (size / 2 - 20) / (view.outer ? 31 : 1.71);
    const project = ([x, y, z]) => [
        w / 2 + x * unit,
        h / 2 - (y * Math.cos(OBLIQUITY) + z * Math.sin(OBLIQUITY)) * unit
    ];
    const names = view.outer ? OUTER : INNER;
    const ctx = stage.getContext('2d');
    const width = Math.round(w * dpr), height = Math.round(h * dpr);
    // Reuse the background and orbit curves between frames. The dots use
    // fresh positions at every tick, even when playback runs backward.
    if (stage.width !== width || stage.height !== height || !view.backdrop || Math.abs(ms - view.epoch) > 3652 * DAY) {
        const bg = view.backdrop = document.createElement('canvas');
        view.epoch = ms;
        stage.width = bg.width = width;
        stage.height = bg.height = height;
        const paint = bg.getContext('2d');
        paint.scale(dpr, dpr);
        sky(paint, w, h);
        for (const name of Object.keys(points)) {
            paint.strokeStyle = name === view.selected ? color(name) + '93' : '#9ab8fa54';
            paint.lineWidth = 1;
            paint.beginPath();
            for (const p of solar.getOrbit(name, new Date(ms))) paint.lineTo(...project(p));
            paint.stroke();
        }
        const scale = view.outer ? 10 : 0.5;
        paint.fillStyle = '#a9bfdf';
        paint.fillRect(14, h - 16, scale * unit, 1);
        for (const x of [14, 14 + scale * unit]) paint.fillRect(x, h - 19, 1, 7);
        paint.font = '11px system-ui';
        paint.fillText(scale + ' AU', 14, h - 23);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(view.backdrop, 0, 0);
    ctx.scale(dpr, dpr);
    const planets = names.map((name, index) => {
        const [x, y] = project(points[name]);
        const radius = (view.outer ? [11, 9, 7, 7] : [5, 7, 8, 6])[index] * Math.min(1.22, size / 400);
        return { name, x, y, radius };
    });
    const selected = planets.find(p => p.name === view.selected);
    const day = toDays(ms);
    for (const { name, x, y } of planets) {
        let prev = [x, y];
        for (let i = 1; i <= 20; i++) {
            const spot = project(position(solar, name, day - i * periodDays(name) / 160));
            ctx.strokeStyle = color(name);
            ctx.globalAlpha = (21 - i) / 23;
            ctx.lineWidth = 1 + 2 * ctx.globalAlpha;
            ctx.beginPath();
            ctx.moveTo(...prev);
            ctx.lineTo(...spot);
            ctx.stroke();
            prev = spot;
        }
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#cfeaff98';
    ctx.lineWidth = 1;
    ctx.setLineDash(view.outer ? [2, 3] : [3, 5]);
    ctx.beginPath();
    ctx.moveTo(...(view.selected === 'Earth' ? [w / 2, h / 2] : project(points.Earth)));
    ctx.lineTo(selected.x, selected.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Keep the Earth end of the sight line visible on the wide scale.
    const sun = view.outer ? unit * 0.56 : Math.min(15, size / 32);
    orb(ctx, w / 2, h / 2, sun, '#ffda68', 'Sun');
    if (view.outer) orb(ctx, ...project(points.Earth), unit * 0.34, color('Earth'), 'Earth');
    for (const p of planets) orb(ctx, p.x, p.y, p.radius, color(p.name), p.name);
    ctx.strokeStyle = '#eaf6ff';
    ctx.beginPath();
    ctx.arc(selected.x, selected.y, selected.radius + 5, 0, TAU);
    ctx.stroke();

    // Try all four sides before dropping a label in a tight conjunction.
    const occupied = [...planets, { x: w / 2, y: h / 2, radius: view.outer ? unit * 1.34 : sun }].map(({ x, y, radius }) =>
        [x - radius - 4, y - radius - 4, x + radius + 4, y + radius + 4]);
    occupied.push([12, h - 37, 15 + (view.outer ? 10 : 0.5) * unit, h - 10]);
    for (const p of [selected, ...planets.filter(other => other !== selected)]) {
        ctx.font = (p === selected ? '700 ' : '500 ') + (size < 370 ? '11' : '13') + 'px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const half = ctx.measureText(p.name).width / 2 + 3;
        const gap = p.radius + 10;
        for (const [x, y] of [[p.x, p.y - gap - 6], [p.x, p.y + gap + 6], [p.x + gap + half, p.y], [p.x - gap - half, p.y]]) {
            if (x < half || x + half > w || y < 10 || y > h - 10) continue;
            if (occupied.some(([l, t, r, b]) => x + half > l && x - half < r && y + 9 > t && y - 9 < b)) continue;
            ctx.fillStyle = '#060c1dd9';
            ctx.fillRect(x - half, y - 9, 2 * half, 18);
            ctx.fillStyle = p === selected ? '#fff' : '#c5d8f6';
            ctx.fillText(p.name, x, y);
            p.label = [x - half, y - 9, x + half, y + 9];
            occupied.push(p.label);
            break;
        }
    }
    return planets;
}

function clock(body, api, { planet = 'Mars' } = {}) {
    const { map } = api;
    const solar = map.solarSystem;
    const view = { outer: false, selected: 'Mars' };
    let ms = +map.currentDate;
    let frame = null, previous, observer, hits = [];
    const inner = button('Inner planets', () => view.outer && choose('Mars'));
    const outer = button('Outer planets', () => !view.outer && choose('Jupiter'));
    const stage = el('canvas', { role: 'img', 'aria-label': 'Solar system from above. Use the planet buttons to select a world.',
        click(event) {
            const box = stage.getBoundingClientRect();
            const x = event.clientX - box.left, y = event.clientY - box.top;
            const distance = p => {
                if (p.label) {
                    const [l, t, r, b] = p.label;
                    if (x >= l && x <= r && y >= t && y <= b) return 0;
                }
                return Math.hypot(x - p.x, y - p.y);
            };
            const nearest = hits.slice().sort((a, b) => distance(a) - distance(b))[0];
            if (nearest && distance(nearest) <= 22) choose(nearest.name);
        }
    });
    const picker = el('div.orrery-planets');
    const rate = el('select', { 'aria-label': 'Playback speed' },
        ...[[1, '1 day/s'], [14, '2 weeks/s'], [60, '60 days/s'], [365.25, '1 year/s'], [1826.25, '5 years/s']]
            .map(([value, text]) => el('option', { value, text })));
    const reverse = el('input', { type: 'checkbox' });
    const play = button('Play', () => {
        if (frame !== null) return pause();
        play.textContent = 'Pause';
        previous = performance.now();
        frame = requestAnimationFrame(advance);
    });
    const date = el('input', { type: 'date', 'aria-label': 'Date in UTC', min: dateText(MIN), max: dateText(MAX),
        focus: pause,
        change() {
            const at = TimeUtils.fromInputValues(date.value, '00:00', 'UTC');
            seek(at ? +at + (ms % DAY + DAY) % DAY : ms);
        }
    });
    const time = el('output', { 'aria-live': 'off' });
    const details = el('div.orrery-readings');
    const readout = label => {
        const value = el('strong');
        details.append(el('div', {}, el('span', { text: label }), value));
        return value;
    };
    const sun = readout('From the Sun'), earth = readout('From Earth');
    const delay = readout('Sunlight travel time'), period = readout('One orbit');
    const title = el('h3');
    const next = button('', () => {
        const near = nextApproach(solar, view.selected, ms);
        if (near === null) return api.notify('No later approach found within the available dates.');
        seek(near);
    });
    const jump = button('One orbit later', () => seek(ms + periodDays(view.selected) * DAY));
    const show = el('button.main-button', { click() {
        api.close();
        if (view.selected === 'Earth') return map.lookFromHome(null, ms);
        map.stopPlayback();
        map.space.leave();
        map.setDate(new Date(ms));
        map.setOption('showPlanets', true);
        map.followObject({ name: view.selected, type: 'planet' });
    } });
    const hint = el('p');
    body.append(el('div.orrery', {},
        el('section.orrery-view', {},
            el('div.orrery-scales', {}, inner, outer),
            stage,
            el('div.orrery-controls', {},
                el('div.orrery-row', {}, play, rate, el('label', {}, reverse, ' Reverse')),
                el('div.orrery-row', {}, date, time, button('Map time', () => seek(+map.currentDate))))),
        el('section.orrery-panel', {},
            picker, title, details, hint,
            el('div.orrery-actions', {}, next, jump, show),
            el('p.orrery-note', {}, 'Orbital distances share one scale in each view. Planet symbols and the Sun are enlarged. Dates of closest approach are estimates from the model. ',
                el('a', { text: 'JPL orbit data ↗', href: 'https://ssd.jpl.nasa.gov/planets/approx_pos.html', target: '_blank', rel: 'noopener noreferrer' })))));
    function render() {
        const points = {};
        const day = toDays(ms);
        for (const name of (view.outer ? OUTER : INNER)) points[name] = position(solar, name, day);
        if (view.outer) points.Earth = solar.getEarth(day);
        hits = draw(stage, solar, view, ms, points);
        const planet = points[view.selected];
        const au = length(planet);
        sun.textContent = au.toFixed(3) + ' AU';
        earth.textContent = view.selected === 'Earth' ? 'Home' : length(subtract(planet, points.Earth)).toFixed(3) + ' AU';
        delay.textContent = (au / KM / LIGHT_KM_S / 60).toFixed(1) + ' min';
        const stamp = TimeUtils.toInputValues(new Date(ms), 'UTC');
        if (date.value !== stamp.date) date.value = stamp.date;
        time.textContent = stamp.time.slice(0, 5) + ' UTC';
    }
    function pause() {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        play.textContent = 'Play';
    }
    function advance(now) {
        const elapsed = Math.min(100, Math.max(0, now - previous));
        previous = now;
        ms += elapsed / 1000 * DAY * Number(rate.value) * (reverse.checked ? -1 : 1);
        if (ms <= MIN || ms >= MAX) return seek(ms);
        render();
        frame = requestAnimationFrame(advance);
    }
    function seek(to) {
        pause();
        ms = Math.max(MIN, Math.min(MAX, Math.round(to)));
        render();
    }
    function choose(name) {
        const isOuter = OUTER.includes(name);
        if (isOuter !== view.outer || !picker.children.length) {
            view.outer = isOuter;
            rate.value = isOuter ? '365.25' : '14';
            inner.setAttribute('aria-pressed', String(!isOuter));
            outer.setAttribute('aria-pressed', String(isOuter));
            picker.replaceChildren(...(isOuter ? OUTER : INNER).map(key => {
                const item = button(key, () => choose(key));
                item.style.setProperty('--planet', color(key));
                return item;
            }));
        }
        view.selected = name;
        view.backdrop = null;
        for (const item of picker.children) item.setAttribute('aria-pressed', String(item.textContent === name));
        title.textContent = name;
        title.style.setProperty('--planet', color(name));
        period.textContent = formatPeriod(name);
        next.textContent = name === 'Earth' ? 'Next perihelion' : 'Next close approach';
        show.textContent = name === 'Earth' ? 'See the sky from home' : 'Show ' + name + ' on sky';
        hint.textContent = name === 'Earth'
            ? 'Jump to perihelion to see Earth at its closest to the Sun. Compare its distance six months later.'
            : 'The dashed line runs from Earth to ' + name + '. Jump to their next closest pass, then skip one orbit. Where has Earth moved?';
        render();
    }
    choose(NAMES.includes(planet) ? planet : 'Mars');
    if (window.ResizeObserver) {
        observer = new ResizeObserver(render);
        observer.observe(stage);
    }
    return () => {
        pause();
        observer?.disconnect();
    };
}

export function setupOrrery(api) {
    api.register({
        id: 'orrery', group: 'Explore', title: 'Solar system clock',
        description: 'Watch the planets orbit the Sun and jump to their next close approach.',
        entries: NAMES.map(planet => ({
            title: 'Orbit of ' + planet, description: 'Solar system clock · One orbit takes ' + formatPeriod(planet) + '.',
            keywords: 'planet orrery ' + (planet === 'Earth' ? 'perihelion' : 'close approach'), context: { planet }
        })),
        open: (body, context) => clock(body, api, context)
    });
}
