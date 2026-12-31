import { PLACES } from '../components/Places.js';
import { findMovingStar } from '../data/StarMotion.js';
import { GALAXY_CENTER } from '../graphics/GalaxyRenderer.js';
import { el, foldOptions } from '../utils/Dom.js';
import { length, subtract } from '../utils/Vector.js';
import { KM, LIGHT_YEAR, flightSpeed } from '../utils/Units.js';
import { chart } from './TravelChart.js';
import { C, ENGINES, arrival, digits, distance, flyFraction, interval, plan, velocity } from './TravelModel.js';

const PREVIEW_SECONDS = 24;
const SETTINGS = 'constellation-viewer.galaxyLocator';
const button = (text, click) => el('button', { type: 'button', text, click });
const field = (name, control) => el('label.travel-field', {}, el('span', { text: name }), control);
const stat = (name, control) => el('div', {}, el('span', { text: name }), control);
const note = text => el('p.travel-note', { text });
const picker = options => el('select', {}, ...options.map(([value, text]) => el('option', { value, text })));
const destinationName = object => object.name === 'Milky Way' ? 'Milky Way core' : object.name || 'Selected star';

function speedLabel(speed, units, customWarp) {
    const { value, unit, light } = flightSpeed(speed * KM, units);
    // Preserve the chosen multiplier even for tiny fractions or a fractional trillion c.
    const multiple = customWarp?.toLocaleString('en-US', { maximumSignificantDigits: 17 }) ?? light;
    return `${value} ${unit}` + (multiple ? ` (${multiple} c)` : '');
}

function observer(space) {
    return space.active ? space.camera.position : space.body('Earth').position;
}

// Live, pin-able locator for regular flight. It draws only while the sky itself is redrawn.
function locator(api) {
    const { space } = api.map;
    const small = chart(true);
    const label = el('span');
    const box = el('button.panel.travel-pin', { hidden: true, 'aria-label': 'Open galaxy map',
        click: () => api.open('minimap') }, small.canvas, label);
    document.body.append(box);
    let previous = -Infinity;
    const draw = now => {
        box.hidden = Boolean(space.telescope);
        if (box.hidden || now - previous < 125) return;
        previous = now;
        small.draw(space.camera.position);
        label.textContent = distance(length(space.camera.position)) + ' to Sun';
    };
    function pin(enabled) {
        box.hidden = !enabled;
        space.drawLocator = enabled ? draw : null;
        previous = -Infinity;
        if (enabled && space.active) draw(performance.now());
    }
    try { pin(localStorage.getItem(SETTINGS) === 'true'); } catch { /* Optional preference. */ }

    return body => {
        space.updateWorld();
        const galaxy = chart();
        const here = el('strong');
        const center = el('strong');
        const height = el('strong');
        const scale = picker([['72', 'Milky Way'], ['36', 'Inner galaxy'], ['fit', 'Fit my location']]);
        const tilt = el('input', { type: 'range', min: 0, max: 90, value: 0 });
        const angle = el('span');
        const pinned = el('input', { type: 'checkbox', checked: Boolean(space.drawLocator) });
        pinned.addEventListener('change', () => {
            pin(pinned.checked);
            try { localStorage.setItem(SETTINGS, String(pinned.checked)); } catch { /* Keep for this visit. */ }
        });
        const message = note('');
        function update() {
            const eye = observer(space);
            const radius = length(subtract(eye, GALAXY_CENTER));
            const span = scale.value === 'fit' ? Math.max(72, radius * 1.06 / (1000 * LIGHT_YEAR)) : Number(scale.value);
            const { location, outside } = galaxy.draw(eye, Number(tilt.value) * Math.PI / 180, span);
            here.textContent = distance(length(eye));
            center.textContent = distance(radius);
            height.textContent = distance(Math.abs(location[2]) * 1000 * LIGHT_YEAR) + (location[2] > 0 ? ' north' : ' south');
            angle.textContent = 'Tilt · ' + tilt.value + '°';
            message.textContent = outside ? 'Your position is beyond the rim of this chart. Choose Fit my location to zoom out.'
                : 'The cyan ring marks your location. Tilt the disk to see your height above or below its plane. The bright dots trace the simulated spiral arms.';
        }
        tilt.addEventListener('input', update);
        scale.addEventListener('change', update);
        const visit = name => {
            api.close();
            foldOptions();
            api.map.visit(PLACES['Sun and planets'].find(p => p.name === name) ?? PLACES.Galaxies[0]);
        };
        const links = el('div.travel-buttons', {}, button('View from above', () => visit('Milky Way')),
            button('Visit Earth', () => visit('Earth')), button('Plan a journey', () => api.open('travel')));
        body.append(el('div.travel-grid', {},
            el('div.travel-sky', {}, galaxy.canvas),
            el('div.travel-controls', {},
                el('div.travel-stats', {}, stat('From the Sun', here), stat('From the core', center), stat('Disk height', height)),
                field('Map scale', scale), el('label.travel-field', {}, angle, tilt),
                el('label.travel-pin-control', {}, pinned, 'Pin the mini-map during space flight'), message,
                api.map.sky.available ? links : note('Space flight needs WebGL 2.'))));
        update();
        const timer = setInterval(update, 300);
        return () => clearInterval(timer);
    };
}

function flight(api, route, preview, cruise) {
    const { map } = api;
    const { space } = map;
    const back = map.keepView();
    const playing = map.isPlaying;
    const previousLock = space.isLocked;
    map.stopKeys();
    map.glide.stop();
    map.stopPlayback();
    map.setDate(map.currentDate); // Positions are held at departure to isolate speed and distance.
    space.enter();
    space.stopDrifting();
    space.dismissHint?.();
    space.isLocked = true;
    space.faintStar = route.target.faintIndex != null ? findMovingStar(route.target) : null;
    space.target = route.target;
    space.anchor = null;
    map.selectedObject = route.target;
    map.updateDisplay();
    const eta = arrival(map.currentDate, route.duration);
    const elapsed = el('strong');
    const covered = el('strong');
    const remaining = el('strong');
    const clock = el('div.travel-mode');
    const slider = el('input', { type: 'range', min: 0, max: 10000, step: 1, value: 0, 'aria-label': 'Journey progress' });
    const pause = button('Pause', toggle);
    const rate = button('', () => { preview = !preview; previous = null; show(); });
    const skip = button('Arrive', () => seek(1));
    const explore = button('Explore here', () => {
        stop();
        if (progress < 1) space.release();
        map.requestRender();
    });
    const miniature = chart(true);
    const expand = el('button.travel-route-map', { title: 'Toggle galaxy map size', 'aria-label': 'Toggle galaxy map size',
        'aria-expanded': 'false', click: () => {
            expand.setAttribute('aria-expanded', String(expand.classList.toggle('large')));
        } }, miniature.canvas);
    const hud = el('section.travel-hud', { 'aria-label': 'Journey controls' },
        el('div.travel-title', {}, el('strong', { text: destinationName(route.target) + ' · Cruise ' + cruise }), clock),
        el('div.travel-stats', {}, stat('Earth time elapsed', elapsed), stat('Distance traveled', covered), stat('Time left', remaining)),
        slider, el('div.travel-buttons', {}, pause, rate, skip, explore, button('Return', restore)));
    let progress = 0, paused = false, previous = null, shown = -Infinity;
    // Leave room for the controls on short phones, including landscape mode.
    function frame() {
        flyFraction(space.camera, route, progress);
        const lift = Math.max(0, Math.min(0.19, (630 - map.size.height) / 700));
        if (lift) space.camera.turn(0, -lift);
    }
    function show() {
        const done = progress === 1;
        elapsed.textContent = interval(progress * route.duration);
        covered.textContent = distance(progress * route.total);
        remaining.textContent = interval((1 - progress) * route.duration);
        slider.value = Math.round(progress * 10000);
        slider.setAttribute('aria-valuetext', digits(100 * progress) + '%');
        clock.textContent = done ? 'Arrived' + (eta.startsWith('In ') ? '' : ' · ' + eta)
            : (preview ? '24 s preview' : 'Real time') + ' · ETA ' + eta;
        pause.textContent = done ? 'Replay' : paused ? 'Resume' : 'Pause';
        rate.textContent = preview ? 'Use real time' : 'Preview';
        skip.disabled = done;
        miniature.draw(space.camera.position, 0, 72, route);
    }
    function seek(fraction) {
        progress = fraction;
        previous = null;
        frame();
        show();
        map.requestRender();
    }
    function toggle() {
        if (progress === 1) {
            paused = false;
            seek(0);
        } else {
            paused = !paused;
            previous = null;
            show();
        }
    }
    // Advance from frame timestamps so that even slow renders keep real-time mode honest.
    function advance(now) {
        const dt = previous === null ? 0 : Math.max(0, (now - previous) / 1000);
        previous = now;
        if (paused || progress === 1 || !dt) return 0;
        progress = Math.min(1, progress + dt / (preview ? PREVIEW_SECONDS : route.duration));
        frame();
        if (progress === 1 || now - shown > 85) {
            shown = now;
            show();
        }
        return 1;
    }
    function restore() {
        stop();
        back();
        if (playing) map.startPlayback();
    }
    function key(e) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
            stop();
            return;
        }
        if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'Escape') restore();
        else if (e.key === ' ' && !hud.contains(e.target)) {
            e.preventDefault();
            if (!e.repeat) toggle();
        }
        e.stopPropagation();
    }
    function stop() {
        if (space.journey?.stop !== stop) return;
        space.journey = null;
        space.camera.rotation = route.rotation;
        space.isLocked = previousLock;
        window.removeEventListener('resize', frame);
        window.removeEventListener('keydown', key, true);
        window.removeEventListener('viewer:mode', stop);
        document.body.classList.remove('travel-active');
        hud.remove();
        expand.remove();
    }
    slider.addEventListener('input', () => seek(Number(slider.value) / 10000));
    window.addEventListener('resize', frame);
    window.addEventListener('keydown', key, true);
    window.addEventListener('viewer:mode', stop);
    document.body.classList.add('travel-active');
    document.body.append(hud, expand);
    space.journey = { advance, stop };
    seek(0);
    pause.focus({ preventScroll: true });
}

function destinations(space, wanted) {
    const available = item => item.type !== 'satellite' || space.body(item.name);
    const objects = Object.values(PLACES).flat().filter(available);
    if (wanted && wanted.type !== 'constellation' && available(wanted)) {
        return [wanted, ...objects.filter(item => item.name !== wanted.name)];
    }
    return objects;
}

function planner(api, body, context) {
    const { map } = api;
    const { space } = map;
    space.updateWorld();
    const wanted = context?.object ?? map.selectedObject;
    const objects = destinations(space, wanted);
    const from = picker([...(space.active ? [['', 'Current position']] : []), ...['Earth', 'Moon', 'Mars', 'Sun', 'Saturn'].map(name => [name, name])]);
    const to = picker(objects.map((object, index) => [index, destinationName(object)]));
    const engine = picker(ENGINES.map(([name, speed], i) => {
        if (i === 0) name += ' · ' + speedLabel(speed, map.speedUnits);
        if (i === 1) name += ' · ≈' + speedLabel(speed, map.speedUnits);
        return [i, name];
    }));
    engine.value = '3';
    if (objects[0] !== wanted) to.value = String(objects.findIndex(item => item.name === 'Saturn'));
    if (!space.active || !plan(space, '', objects[Number(to.value)], C)) from.value = wanted?.name === 'Earth' ? 'Moon' : 'Earth';
    const warp = el('input', { type: 'number', min: 0.000001, max: 1e12, step: 'any', value: 10000 });
    const cruise = route => speedLabel(route.speed, map.speedUnits, engine.value === '5' ? Number(warp.value) : undefined);
    const custom = field('Multiples of light speed', warp);
    const heading = el('strong');
    const duration = el('strong');
    const total = el('strong');
    const eta = el('strong');
    const pace = el('strong');
    const status = note('');
    status.setAttribute('role', 'status');
    function calculate() {
        const speed = velocity(engine.value, Number(warp.value));
        if (!speed || (engine.value === '5' && !warp.validity.valid)) return null;
        const target = objects[Number(to.value)];
        if (map.arsenal.isGone(target) || map.arsenal.eaten.has(from.value)) return null;
        return plan(space, from.value, target, speed);
    }
    function run(preview) {
        if (map.challenge || space.telescope) return api.notify('Finish the challenge or telescope view before starting a journey.');
        window.dispatchEvent(new CustomEvent('viewer:mode', { detail: 'travel' }));
        api.player?.close();
        api.explore?.close();
        space.updateWorld();
        const route = calculate();
        if (!route || !map.sky.available) {
            update();
            return;
        }
        api.close();
        foldOptions();
        flight(api, route, preview, cruise(route));
    }
    const real = button('Fly in real time', () => run(false));
    const preview = button('Preview in 24 seconds', () => run(true));
    preview.className = 'main-button';
    function update() {
        custom.hidden = engine.value !== '5';
        const route = calculate();
        heading.textContent = (from.value || 'Here') + ' → ' + to.selectedOptions[0].textContent;
        total.textContent = route ? distance(route.total) : '—';
        duration.textContent = route ? interval(route.duration) : '—';
        eta.textContent = route ? arrival(map.currentDate, route.duration) : '—';
        pace.textContent = route ? cruise(route) : '—';
        preview.disabled = real.disabled = !route || !map.sky.available;
        status.textContent = !route ? (!custom.hidden && (!warp.validity.valid || !Number(warp.value))
            ? 'Choose a speed from 0.000001 to 1 trillion times light speed.'
            : 'Pick a different destination or starting point. Restore the sky if the object is missing.')
            : !map.sky.available ? 'The 3D flight needs WebGL 2. You can still compare travel times.' : '';
    }
    const stages = el('div.travel-stages', {}, heading,
        el('div.travel-track', {}, el('span'), el('span'), el('span')),
        el('div.travel-stat-main', {}, el('span', { text: 'Travel time on Earth' }), duration),
        el('div.travel-stats', {}, stat('Route length', total), stat('Cruise speed', pace), stat('Arrival', eta)));
    const controls = el('div.travel-controls', {},
        field('Depart from', from), field('Destination', to), field('Cruise speed', engine), custom, status,
        preview, real, button('Galaxy map', () => api.open('minimap')));
    for (const input of [from, to, engine, warp]) input.addEventListener('input', update);
    body.append(el('div.travel-grid', {}, el('div', {}, stages,
        note('The route goes straight to a viewing point near the destination. The sky stays at the departure date. No acceleration, gravity or relativistic effects. Warp is fictional.'),
        note('For another destination, select it on the sky before opening this planner.')), controls));
    update();
}

export function setupTravel(api) {
    api.register({ id: 'travel', title: 'Journey planner', group: 'Fly',
        description: 'Compare flight times from jet speed to warp. Fly the route with a live clock.',
        open: (body, context) => planner(api, body, context) });
    api.register({ id: 'minimap', title: 'Galaxy map', group: 'Fly',
        description: 'Tilt the Milky Way and pin your location to the flight display.',
        open: locator(api) });
}
