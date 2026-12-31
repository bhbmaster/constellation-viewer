// A visual thought experiment. Only the angular size follows the distance.
import { el } from '../utils/Dom.js';
import { KM, LIGHT_YEAR } from '../utils/Units.js';
import { angularWidth, closerCatalog, distanceAt, distanceForWidth, fractionAt, skyChoices } from './CloserModel.js';
import { closerView } from './CloserView.js';

const button = (text, click, label) => el('button', { type: 'button', text, click, 'aria-label': label });
const compact = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
const number = n => compact.format(n);
const precise = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });
const home = { x: 0.5, y: 0.38 };
const defaultField = 56;

export function formatWidth(degrees) {
    if (degrees >= 1) return number(degrees) + '°';
    if (degrees >= 1 / 60) return number(degrees * 60) + '′';
    return number(degrees * 3600) + '″';
}

// Preserve small changes as the slider moves, even at interstellar scales.
export function closerDistance(au) {
    const km = au / KM;
    const ly = au / LIGHT_YEAR;
    if (km < 1e6) return Math.round(km).toLocaleString('en-US') + ' km';
    if (au < 1) return precise.format(km / 1e6) + ' million km';
    if (ly < 0.1) return precise.format(au) + ' AU';
    if (ly < 1e6) return precise.format(ly) + ' light years';
    return precise.format(ly / 1e6) + ' million light years';
}

function experiment(body, api, { target } = {}) {
    const items = closerCatalog(api.map.system());
    const moon = items.find(row => row.id === 'Moon');
    const lunarWidth = angularWidth(moon, moon.actual);
    const canvas = el('canvas', { tabindex: 0, role: 'img', 'aria-label': 'Night sky. Drag or use arrow keys to position the object.' });
    const scene = closerView(canvas);
    let item, distance, drag, animation, presets;
    let center = home;

    const select = el('select', { 'aria-label': 'Object in the night sky', change: () => choose(select.value) });
    for (const entry of items) {
        if (select.lastChild?.label !== entry.group) select.append(el('optgroup', { label: entry.group }));
        const name = entry.deep ? entry.name.replace(/^M\d+ \((.*)\)$/, '$1') : entry.name;
        select.lastChild.append(el('option', { value: entry.id, text: name }));
    }
    const step = dir => button(dir < 0 ? '‹' : '›', () => {
        choose(items[(select.selectedIndex + dir + items.length) % items.length].id);
    }, dir < 0 ? 'Previous sky object' : 'Next sky object');
    const approach = button('▶ Approach', animate);
    const title = el('span');
    const size = el('strong');
    const ratio = el('span');
    const from = el('strong');
    const zoom = el('strong');
    const slider = el('input', {
        type: 'range', min: 0, max: 1000, step: 1, 'aria-label': 'Bring object closer',
        input: () => move(distanceAt(item, slider.valueAsNumber / 1000))
    });
    const field = el('input', {
        type: 'range', min: 20, max: 110, step: 1, value: defaultField, 'aria-label': 'Night sky field of view', input: paint
    });
    const compare = el('input', { type: 'checkbox', change: paint });
    const actions = el('div.closer-presets');
    const actual = el('span');
    const info = el('details', {}, el('summary', { text: 'About this view' }), actual,
        el('p', { text: 'Distance runs from the camera to the object’s center. The camera starts at Earth’s center and ignores Earth’s size, so extreme close-ups can overlap Earth.' }),
        el('p', { text: 'The Moon scale uses its diameter at the map date. Saturn’s width excludes its rings. A dotted circle locates very small objects.' }),
        el('p', { text: 'The angle spans the shorter side of the scene. Drag the object to reframe it. The landscape, lighting, star colors and deep sky art are illustrative. This experiment ignores gravity, tides and changes in daylight.' }));
    const control = (name, reading, input, left, right) => el('label.closer-range', {},
        el('span', {}, name, reading), input, el('small', {}, left, el('span', { text: right })));
    const reset = button('Reset view', () => {
        center = home;
        field.value = defaultField;
        compare.checked = false;
        choose(item.id);
        body.scrollTop = 0;
        controls.scrollTop = 0;
    });
    const controls = el('section.closer-controls', {},
        el('div.closer-picker', {}, step(-1), select, step(1)),
        control('Distance', from, slider, 'Actual', 'Closer'),
        actions,
        control('Field of view', zoom, field, 'Narrow', 'Wide'),
        el('div.closer-options', {}, el('label', {}, compare, 'Moon for scale'), reset), info);
    const view = el('section.closer-vista', {}, canvas,
        el('div.closer-caption', {}, title, approach),
        el('div.closer-stats', {}, el('div', {}, 'Apparent width', size), el('div', {}, 'Across the sky', ratio)));
    body.append(el('div.closer-sky', {}, view, controls));

    function paint() {
        const angle = angularWidth(item, distance);
        const fov = field.valueAsNumber;
        const moons = angle / lunarWidth;
        const unit = moons < 0.01 ? '<0.01' : number(moons);
        size.textContent = formatWidth(angle);
        ratio.textContent = unit + (unit === '1' ? ' Moon' : ' Moons');
        title.textContent = distance === item.actual ? 'Actual distance' : number(item.actual / distance) + '× closer';
        zoom.textContent = fov + '°';
        from.textContent = closerDistance(distance);
        slider.value = Math.round(fractionAt(item, distance) * 1000);
        slider.setAttribute('aria-valuetext', from.textContent);
        field.setAttribute('aria-valuetext', zoom.textContent);
        presets.forEach(([, value], i) => actions.children[i].setAttribute('aria-pressed', String(value === distance)));
        scene.update({ item, angle, fov, center, moonAngle: compare.checked ? lunarWidth : 0 });
    }

    function stop() {
        if (animation) cancelAnimationFrame(animation);
        animation = null;
        approach.textContent = '▶ Approach';
    }
    function move(value) {
        stop();
        distance = value;
        paint();
    }

    function choose(id) {
        item = items.find(row => row.id === id) ?? items[0];
        select.value = item.id;
        const atMoon = item.radius * 3 < moon.actual && item !== moon;
        const middle = atMoon ? ['Moon orbit', moon.actual] : ['5° wide', distanceForWidth(item, 5)];
        const giant = item.id === 'Jupiter' || item.id === 'Saturn';
        const close = distanceForWidth(item, item.deep || giant ? 28 : 20);
        presets = [['Actual', item.actual], middle, ['Close-up', close]];
        actions.replaceChildren(...presets.map(([text, value]) => button(text, () => move(value))));
        actual.textContent = 'Reference distance for ' + item.name + ' is ' + closerDistance(item.actual) +
            (item.deep || item.kind === 'star' ? ' from the catalog.' : ' at the time you opened this view.');
        move(giant ? moon.actual : close);
    }

    // Interpolate apparent width so the disk grows steadily even from light-years away.
    function animate() {
        if (animation) return stop();
        const start = performance.now();
        const a = angularWidth(item, item.actual);
        const end = distance === item.actual ? presets[2][1] : distance;
        const b = angularWidth(item, end);
        const tick = now => {
            const t = Math.min(1, Math.max(0, (now - start) / 5500));
            if (t === 1) return move(end);
            distance = distanceForWidth(item, a + (b - a) * t * t * (3 - 2 * t));
            paint();
            animation = requestAnimationFrame(tick);
        };
        approach.textContent = 'Ⅱ Stop';
        animation = requestAnimationFrame(tick);
    }

    function place(x, y) {
        center = { x: Math.max(0.04, Math.min(0.96, x)), y: Math.max(0.1, Math.min(0.65, y)) };
        paint();
    }
    canvas.addEventListener('pointerdown', event => {
        if (drag || event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, center };
    });
    canvas.addEventListener('pointermove', event => {
        if (event.pointerId !== drag?.id) return;
        place(drag.center.x + (event.clientX - drag.x) / canvas.clientWidth,
            drag.center.y + (event.clientY - drag.y) / canvas.clientHeight);
    });
    canvas.addEventListener('lostpointercapture', () => { drag = null; });
    canvas.addEventListener('keydown', e => {
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        place(center.x + 0.035 * step[0], center.y + 0.035 * step[1]);
    });

    choose(target);
    return () => { stop(); scene.close(); };
}

export function setupCloserSky(api) {
    api.register({
        id: 'closer-sky', group: 'Explore', title: 'Closer night sky',
        description: `Put Saturn at the Moon’s distance. Bring ${skyChoices.length} objects closer and change your field of view.`,
        aliases: ['What if'],
        entries: skyChoices.map(({ name, id }) => ({
            title: name + ' in a closer sky', description: 'See it over the mountains at a distance you choose.',
            subject: name, keywords: 'night sky', context: { target: id }
        })),
        open: (body, context) => experiment(body, api, context)
    });
}
