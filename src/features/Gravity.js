import { el } from '../utils/Dom.js';
import { KM, formatDistance } from '../utils/Units.js';
import { addPlanet, advance, newSystem, CAPACITY, DURATION } from './GravitySystem.js';
import { LEVELS, simulate, STEP } from './GravitySlingshot.js';
import { drawLaunch, drawSystem, scaleOf } from './GravityView.js';

const experiments = {
    hole: ['Replace the Sun with a black hole',
        'Keep the same mass and turn off the sunlight. The planets follow the same paths in this model. Relativity and heat are omitted.'],
    moons: ['Give Earth a second moon',
        'Add a second Moon at 215,000 km. Watch the moons pull each other away from their starting circles. This system leaves out the Sun.'],
    saturn: ['Move Saturn into Earth’s orbit',
        'Put Saturn on the same track, just behind Earth. Compare with the inner system alone and watch Earth drift away from its old path.'],
    jupiter: ['Make Jupiter 10 times as massive',
        'Multiply Jupiter’s mass by ten without changing its velocity. Speed up time to see the difference in its position.']
};

const row = (...children) => el('div.gravity-row', {}, ...children);
const note = text => el('p.gravity-note', { text });
const button = (text, click, main = false) => el(main ? 'button.main-button' : 'button', { text, click });
const select = (name, items) => el('select', { 'aria-label': name },
    ...items.map(([value, text]) => el('option', { value, text })));

function slider(label, min, max, value, format, onInput) {
    const result = el('span');
    const control = el('input', { type: 'range', min, max, value, 'aria-label': label });
    const update = val => {
        control.value = val;
        result.textContent = format(+control.value);
        control.setAttribute('aria-valuetext', result.textContent);
    };
    control.addEventListener('input', () => { update(control.value); onInput(); });
    update(value);
    return { control, update, field: el('label.gravity-range', {}, label, result, control) };
}

// The view owns a single frame callback. Paused views redraw only for edits
// and resizes. No animation or observer survives the tool being closed.
function stage(body, label) {
    const canvas = el('canvas', { 'aria-label': label });
    const stats = el('div.gravity-stats');
    const controls = el('div.gravity-controls');
    const root = el('div.gravity', {}, el('div.gravity-chart', {}, canvas, stats), controls);
    body.append(root);
    let frame, previous, observer;
    const loop = now => {
        const seconds = previous == null ? 0 : Math.min((now - previous) / 1000, 0.08);
        previous = now;
        if (view.render(seconds)) frame = requestAnimationFrame(loop);
        else previous = null;
    };
    const request = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(loop);
    };
    const view = {
        canvas, stats, controls, request,
        close() { cancelAnimationFrame(frame); observer?.disconnect(); }
    };
    if (window.ResizeObserver) {
        observer = new ResizeObserver(request);
        observer.observe(canvas);
    }
    return view;
}

function systemLab(api, body, mode) {
    const building = mode === 'builder';
    const chart = stage(body, 'Orbits viewed from above. The outer ring marks the simulation boundary.');
    const { canvas, controls, stats, request } = chart;
    const scene = select('Experiment', Object.entries(experiments).map(([key, [label]]) => [key, label]));
    const compare = el('input', { type: 'checkbox', change: request });
    const speed = select('Simulation speed', [[1, '1×'], [5, '5×'], [20, '20×']]);
    const message = el('p.gravity-result', { role: 'status' });
    const description = note('');
    const play = button('Pause', () => {
        playing = !playing;
        play.textContent = playing ? 'Pause' : 'Play';
        if (playing) canvas.scrollIntoView?.({ block: 'nearest' });
        request();
    });
    let system, baseline, marker, won;
    let playing = api.map.animated !== false;
    play.textContent = playing ? 'Pause' : 'Play';

    const radius = slider('Orbit radius', 25, 250, 155, n => (n / 100).toFixed(2) + ' AU', () => {
        marker.distance = +radius.control.value / 100;
        request();
    });
    const velocity = slider('Launch speed', 0, 160, 100, n => n + '% of circular', request);
    const mass = select('Planet mass', [[1, '1 Earth'], [10, '10 Earths'], [95, 'Saturn'], [318, 'Jupiter'], [3180, '10 Jupiters']]);
    const retrograde = el('input', { type: 'checkbox' });
    const add = button('Add planet', () => {
        const dir = retrograde.checked ? -1 : 1;
        if (!addPlanet(system, marker.distance, marker.angle, +mass.value, dir * +velocity.control.value / 100)) {
            message.textContent = 'That spot is occupied. Pick another point or change the radius.';
            return;
        }
        marker.angle += 2.4;
        marker.distance = [0.7, 2.1, 1.25, 0.45, 1.9][(system.count - 1) % 5];
        radius.update(Math.round(marker.distance * 100));
        message.textContent = '';
        request();
    }, true);
    const setStats = text => { if (stats.textContent !== text) stats.textContent = text; };

    function reset() {
        if (!building) mode = scene.value;
        system = newSystem(mode);
        won = false;
        marker = building ? { distance: 1.55, angle: 2.3 } : null;
        if (building) {
            radius.update(155);
            velocity.update(100);
            mass.value = '1';
            retrograde.checked = false;
        } else {
            baseline = newSystem(mode, true);
            compare.checked = false;
            description.textContent = experiments[mode][1];
        }
        message.textContent = '';
        request();
    }

    if (building) {
        canvas.classList.add('gravity-aim');
        canvas.addEventListener('click', event => {
            const box = canvas.getBoundingClientRect();
            const x = event.clientX - box.left - box.width / 2;
            const y = box.top + box.height / 2 - event.clientY;
            radius.update(Math.round(Math.hypot(x, y) * 100 / scaleOf(box.width, box.height, system.extent)));
            marker = { angle: Math.atan2(y, x), distance: +radius.control.value / 100 };
            request();
        });
        controls.append(el('strong', { text: 'Keep four planets for five years' }),
            note('Tap the map to move the +, then add a planet. The timer restarts when you add or lose a planet.'),
            radius.field, velocity.field, row(mass, el('label', {}, retrograde, ' Reverse')), add);
    } else {
        scene.value = mode;
        scene.addEventListener('change', reset);
        controls.append(scene, description, el('label', {}, compare, ' Show original system at the same time'));
    }
    controls.append(row(play, speed, button('Reset', reset)), message);
    if (!building) {
        controls.append(row(button('Collide galaxies', () => api.open('collision')), button('Supernova', () => api.open('supernova'))));
    }
    const details = el('details', {}, el('summary', { text: 'About this model' }),
        note('Illustrative 2D model. Every body pulls on every other. Positions start on circles at chosen angles. The planet symbols are enlarged. Bodies merge on contact or leave at the outer ring.'),
        el('a', { href: 'https://ssd.jpl.nasa.gov/astro_par.html', target: '_blank', rel: 'noopener noreferrer', text: 'JPL gravity data ↗' }));
    controls.append(details);

    chart.render = seconds => {
        if (playing && seconds > 0) {
            const days = seconds * +speed.value * (mode === 'moons' ? 3 : 45);
            const advanced = advance(system, days);
            if (baseline) advance(baseline, advanced);
        }
        drawSystem(canvas, compare.checked ? baseline : system, marker);
        const days = Math.floor(system.day).toLocaleString('en-US') + (Math.floor(system.day) === 1 ? ' day' : ' days');
        if (building) {
            const count = system.bodies.length - 1;
            setStats(days + '  ·  ' + count + (count === 1 ? ' planet' : ' planets') +
                '  ·  ' + Math.min(5, system.held / 365.25).toFixed(2) + ' / 5 yr');
            if (add.disabled !== (system.bodies.length >= CAPACITY)) {
                add.disabled = system.bodies.length >= CAPACITY;
                add.textContent = add.disabled ? 'System full' : 'Add planet';
            }
            if (system.held >= DURATION && !won) {
                won = true;
                message.textContent = 'Five years together! Keep experimenting or reset for another run.';
                api.achieve('builder', 'Planet architect');
            }
        } else {
            const target = mode === 'moons' ? 'Moon' : mode === 'jupiter' ? 'Jupiter' : 'Earth';
            const offset = ({ bodies }) => {
                const p = bodies.find(p => p.name === target);
                return p && [p.x - bodies[0].x, p.y - bodies[0].y];
            };
            const a = offset(system), b = offset(baseline);
            const distance = a && b && Math.hypot(a[0] - b[0], a[1] - b[1]);
            const drift = distance == null ? '' : distance === 0 ? '0 km' : distance < KM ? '< 1 km' : formatDistance(distance);
            setStats((compare.checked ? 'Original' : 'Experiment') + '  ·  ' + days +
                (drift ? '  ·  ' + target + ' shift ' + drift : ''));
        }
        if (system.event) {
            message.textContent = system.event;
            system.event = '';
        }
        return playing;
    };
    reset();
    return chart.close;
}

const SCORE_KEY = 'constellation-viewer.slingshot';

function slingshot(api, body) {
    const chart = stage(body, 'Launch from the blue point on the left. The orange giant moves along its dotted track.');
    const { canvas, controls, stats, request } = chart;
    canvas.classList.add('gravity-aim', 'gravity-flyby');
    const course = select('Flyby', LEVELS.map(({ name }, i) => [i, (i + 1) + '. ' + name]));
    const result = el('p.gravity-result', { role: 'status' });
    const angle = slider('Aim', -45, 45, 0, n => n + '°', reset);
    const speed = slider('Power', 10, 30, 20, String, reset);
    const launch = button('Launch probe', () => {
        if (playing) {
            reset();
            return;
        }
        shot = simulate(LEVELS[+course.value], +angle.control.value, +speed.control.value);
        elapsed = api.map.animated === false ? shot.path.at(-1).t : 0;
        playing = true;
        launch.textContent = 'Abort';
        next.hidden = true;
        result.textContent = '';
        canvas.scrollIntoView?.({ block: 'nearest' });
        request();
    }, true);
    const next = button('Next flyby →', () => {
        course.value = (+course.value + 1) % LEVELS.length;
        choose();
    });
    const hint = button('Hint', () => {
        const { angle: a, speed: v } = LEVELS[+course.value].hint;
        result.textContent = 'Aim ' + (a > 0 ? 'above' : 'below') + ' the planet. Try ' + Math.abs(a) + '° ' +
            (a > 0 ? 'up' : 'down') + ' at power ' + v + '.';
    });
    let shot, elapsed, playing;
    let scores = [];
    try {
        const data = JSON.parse(localStorage.getItem(SCORE_KEY));
        if (Array.isArray(data)) scores = LEVELS.map((_, i) =>
            Number.isInteger(data[i]) && data[i] > 0 && data[i] <= 1000 ? data[i] : 0);
    } catch { /* Optional local scores. */ }

    function reset() {
        playing = false;
        shot = null;
        next.hidden = true;
        result.textContent = '';
        launch.textContent = 'Launch probe';
        request();
    }
    function choose() {
        angle.update(0);
        speed.update(20);
        reset();
    }
    function finish() {
        playing = false;
        launch.textContent = 'Retry launch';
        if (shot.outcome === 'hit') {
            const level = +course.value;
            scores[level] = Math.max(scores[level] || 0, shot.score);
            try { localStorage.setItem(SCORE_KEY, JSON.stringify(scores)); } catch { /* Session only. */ }
            result.textContent = 'Through the gate! ' + shot.score + ' / 1,000 points.';
            next.hidden = false;
            next.textContent = level === LEVELS.length - 1 ? 'First flyby ↻' : 'Next flyby →';
            api.achieve('slingshot', 'Gravity assist');
            if (LEVELS.every((_, i) => scores[i])) api.achieve('slingshot-all', 'Four flybys');
        } else {
            result.textContent = shot.outcome === 'crash' ? 'Impact. Try a wider approach.' :
                'Missed the gate by ' + (shot.closest - LEVELS[+course.value].gate.radius).toFixed(1) + ' units.';
        }
    }
    chart.render = seconds => {
        const level = +course.value;
        if (playing) {
            elapsed += seconds * 1.5;
            if (elapsed >= shot.path.at(-1).t) finish();
        }
        const path = shot ? shot.path.slice(0, Math.floor(elapsed / STEP) + 2) : [];
        drawLaunch(canvas, LEVELS[level], +angle.control.value, +speed.control.value, path);
        const velocity = path.at(-1)?.speed ?? +speed.control.value;
        const feedback = shot && !playing ? { hit: 'Hit +' + shot.score, crash: 'Impact', miss: 'Miss' }[shot.outcome] : '';
        stats.textContent = (feedback || 'Speed ' + velocity.toFixed(1)) + '  ·  Best ' + (scores[level] || 0) +
            '  ·  Gates ' + LEVELS.filter((_, i) => scores[i]).length + '/' + LEVELS.length;
        return playing;
    };
    canvas.addEventListener('click', event => {
        const box = canvas.getBoundingClientRect();
        const scale = Math.min(box.width / 100, box.height / 72);
        const x = event.clientX - box.left - box.width / 2 + 42 * scale;
        const y = box.top + box.height / 2 - event.clientY;
        angle.update(Math.round(Math.atan2(y, x) * 180 / Math.PI));
        reset();
    });
    course.addEventListener('change', choose);
    controls.append(course, el('strong', { text: 'Fly through the green gate' }),
        note('Tap to aim, or use the slider. Let the moving giant bend your course. Cross closer to the center for more points.'),
        angle.field, speed.field, row(launch, hint), result, next,
        note('Newtonian flyby in game units. The planet follows a straight line. The probe accelerates under its gravity.'));
    reset();
    return chart.close;
}

export function setupGravity(api) {
    api.register({
        id: 'builder', group: 'Play', title: 'Build a solar system',
        description: 'Create new planets. Can you keep four in orbit for five years?',
        open: body => systemLab(api, body, 'builder')
    });
    api.register({
        id: 'slingshot', group: 'Play', title: 'Gravity slingshot',
        description: 'Thread four gates with a gravity assist from a moving planet.',
        open: body => slingshot(api, body)
    });
    api.register({
        id: 'what-if', group: 'Explore', title: 'What if?',
        description: 'Trade the Sun for a black hole, add a moon or rearrange the planets.',
        open: body => systemLab(api, body, 'hole')
    });
}
