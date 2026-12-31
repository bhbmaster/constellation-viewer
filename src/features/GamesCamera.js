// Match the composition of a reference photo. The illustrations are deliberately
// staged, so the same puzzle works on every screen and without WebGL.
import { MOON_ORBITS } from '../data/MoonOrbits.js';
import { el, svg } from '../utils/Dom.js';
import { MathUtils } from '../utils/MathUtils.js';

const subjects = [
    { moon: 'Titan', radius: 43, tilt: -17, colors: ['#efbc79', '#ffebbd', '#ad824e', '#ffd490'] },
    { moon: 'Europa', radius: 62, tilt: 9, colors: ['#f3d7b9', '#f7efe0', '#b15637', '#c5bfd4'] },
    { moon: 'Triton', radius: 59, tilt: -27, colors: ['#4784ef', '#badfff', '#2c3fb0', '#fce4de'] }
];
const directions = { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0] };
const threshold = 90;
let sceneNumber = 0;

// Frame coordinates stay in a 300 × 240 viewBox. Scale is expressed in percent.
export function cameraMatch(goal, shot) {
    const error = Math.hypot(goal.x - shot.x, goal.y - shot.y, goal.zoom - shot.zoom);
    return Math.max(0, 100 - Math.round(error));
}

function illustration(random, subject, goal, prefix) {
    const { radius, tilt, moon, colors: [base, light, dark, satellite] } = subject;
    const gradient = (id, props, stops) => ['radialGradient', { id: prefix + id, ...props },
        ...stops.map(([offset, color, opacity = 1]) => ['stop', { offset, 'stop-color': color, 'stop-opacity': opacity }])];
    const glow = gradient('glow', {}, [[0, base, 0.6], [0.6, dark, 0.27], [1, dark, 0]]);
    const shade = gradient('shade', { cx: '28%', cy: '26%', r: '78%' }, [
        [0, '#fff4da', 0.5], [0.36, '#fff', 0], [0.61, '#141731', 0.35],
        [0.69, '#0b1024', 0.86], [0.9, '#020412', 0.99], [1, '#090b1f', 0.97]
    ]);
    const disk = { cx: 0, cy: 0, r: radius };
    const bands = Array.from({ length: 32 }, (_, i) => {
        const y = (i / 16 - 1) * radius;
        const drift = (1 - Math.abs(y / radius)) * radius * 0.17;
        return ['path', { d: `M${-radius} ${y} q${radius} ${drift} ${radius * 2} 0`, fill: 'none',
            stroke: i % 7 < 3 ? light : dark, 'stroke-width': 0.6 + random() * 4, opacity: random() * 0.55 }];
    });
    if (moon === 'Europa') bands.push(['ellipse', { cx: -19, cy: 21, rx: 11, ry: 5, fill: '#b34a24', stroke: light, 'stroke-width': 1.5 }]);
    const rings = moon === 'Titan' ? [59, 64, 68, 71, 79, 82, 86].map((r, i) =>
        ['ellipse', { rx: r, ry: r * 0.24, fill: 'none', stroke: i % 2 ? base : light,
            'stroke-width': i % 2 ? 1.4 : 0.65, opacity: 0.5 + (i % 3) * 0.15 }]) : [];
    const stars = Array.from({ length: 320 }, () => {
        const cx = random() * 600 - 300, cy = random() * 480 - 240;
        const r = 0.25 + random() ** 5 * 1.2;
        const fill = random() < 0.2 ? '#ffe4bc' : '#c7e4ff';
        const star = ['circle', { cx, cy, r, fill, opacity: random() * 0.75 + 0.2 }];
        if (r < 1.35) return star;
        return ['g', {}, ['circle', { cx, cy, r: 5, fill, opacity: 0.09 }],
            ['path', { d: `M${cx} ${cy - 6}v12m-6 -6h12`, stroke: fill, 'stroke-width': 0.35 }], star];
    });
    // Keep the moon inside the reference frame, opposite the planet's offset.
    const satelliteDisk = { cx: -Math.sign(goal.x) * 77, cy: -Math.sign(goal.y) * 61, r: 11 };
    const shaded = shape => ['circle', {
        ...shape, fill: `url(#${prefix}shade)`, stroke: light, 'stroke-opacity': 0.45, 'stroke-width': 0.5
    }];
    return svg('defs', {}, glow, shade,
        ['clipPath', { id: prefix + 'planet' }, ['circle', disk]],
        ['clipPath', { id: prefix + 'near' }, ['rect', { x: -100, width: 200, height: 30 }]],
        ['g', { id: prefix + 'scene' },
            ...stars,
            ['circle', { r: radius * 2.45, fill: `url(#${prefix}glow)` }],
            ['g', { transform: `rotate(${tilt})` },
                ...rings, ['circle', { ...disk, fill: base }],
                ['g', { 'clip-path': `url(#${prefix}planet)` }, ...bands], shaded(disk),
                ['g', { 'clip-path': `url(#${prefix}near)` }, ...rings]],
            ['circle', { ...satelliteDisk, fill: satellite }], shaded(satelliteDisk)]);
}

function viewfinder(prefix, active) {
    const scene = svg('use', { href: '#' + prefix + 'scene' });
    const frame = svg('svg', { viewBox: '0 0 300 240', role: 'img', 'aria-label': active ? 'Your frame' : 'Reference' },
        scene,
        ['path', { d: 'M100 0V240M200 0V240M0 80H300M0 160H300', stroke: '#bcd2ff', opacity: 0.18 }],
        ['path', { d: 'M12 30V12H30M270 12H288V30M288 210V228H270M30 228H12V210M143 120H157M150 113V127',
            stroke: active ? '#8ce6ff' : '#fff', fill: 'none', 'stroke-width': 1.5, opacity: 0.8 }]);
    const container = el('div.camera-frame', {}, el('strong', { text: active ? 'Your frame' : 'Reference' }), frame);
    return { container, frame, position: ({ x, y, zoom }) => {
        scene.setAttribute('transform', `translate(${150 + x} ${120 + y}) scale(${zoom / 100})`);
    } };
}

export function playCamera(body, { random, finish }) {
    const subject = subjects[Math.floor(random() * subjects.length)];
    const offset = (count) => (random() < 0.5 ? -1 : 1) * 6 * (3 + Math.floor(random() * count));
    const goal = { x: offset(6), y: offset(3), zoom: 115 + 5 * Math.floor(random() * 6) };
    const prefix = `skyShot${++sceneNumber}-`;
    const target = viewfinder(prefix, false);
    const camera = viewfinder(prefix, true);
    target.frame.prepend(illustration(random, subject, goal, prefix));
    target.position(goal);

    const shot = { x: 0, y: 0, zoom: 85 };
    const match = el('strong');
    const meter = el('progress', { max: 100, 'aria-label': 'Composition match' });
    const feedback = el('div', { role: 'status' });
    const zoom = el('input', { type: 'range', min: 70, max: 160, step: 5, value: shot.zoom, 'aria-label': 'Camera zoom' });
    const zoomText = el('strong');
    let done = false;
    function update(x, y) {
        if (done) return;
        shot.x = MathUtils.clamp(Math.round(x), -90, 90);
        shot.y = MathUtils.clamp(Math.round(y), -65, 65);
        shot.zoom = Number(zoom.value);
        camera.position(shot);
        meter.value = cameraMatch(goal, shot);
        zoomText.textContent = shot.zoom + '%';
        match.textContent = meter.value + '% match';
        feedback.textContent = meter.value >= threshold ? 'Ready to shoot!' : '';
    }
    function shoot() {
        if (done) return;
        const score = cameraMatch(goal, shot);
        if (score >= threshold) {
            done = true;
            finish(score, `You matched ${score}% of the composition with ${MOON_ORBITS[subject.moon].parent} and ${subject.moon}.`);
            return;
        }
        const hints = [];
        if (Math.abs(goal.x - shot.x) > 5) hints.push(goal.x > shot.x ? 'right' : 'left');
        if (Math.abs(goal.y - shot.y) > 5) hints.push(goal.y > shot.y ? 'down' : 'up');
        const scale = Math.abs(goal.zoom - shot.zoom) > 5 ? (goal.zoom > shot.zoom ? 'Zoom in.' : 'Zoom out.') : '';
        feedback.textContent = [hints.length ? `Move the planet ${hints.join(' and ')}.` : '', scale].filter(Boolean).join(' ');
    }
    const nudge = ([dx, dy]) => update(shot.x + 6 * dx, shot.y + 6 * dy);
    const { frame } = camera;
    frame.setAttribute('tabindex', '0');
    frame.addEventListener('keydown', e => {
        if (!Object.hasOwn(directions, e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        nudge(directions[e.key]);
    });
    let drag;
    frame.addEventListener('pointerdown', event => {
        if (event.button !== 0 || drag) return;
        frame.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: { ...shot } };
    });
    frame.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        const scale = 300 / frame.getBoundingClientRect().width;
        update(drag.start.x + (event.clientX - drag.x) * scale, drag.start.y + (event.clientY - drag.y) * scale);
    });
    frame.addEventListener('lostpointercapture', () => { drag = null; });
    zoom.addEventListener('input', () => update(shot.x, shot.y));

    body.append(el('div.camera-puzzle', {},
        el('p', {}, el('strong', { text: `${MOON_ORBITS[subject.moon].parent} and ${subject.moon}. ` }),
            `Drag your frame or use the arrows. Adjust zoom and take a shot at ${threshold}% or better.`),
        el('div.camera-pair', {}, target.container, camera.container),
        el('div.camera-adjust', {},
            el('div.camera-arrows', {}, ...Object.entries(directions).map(([key, step], i) =>
                el('button', { 'aria-label': 'Move planet ' + key.slice(5).toLowerCase(), text: '←↑↓→'[i], click: () => nudge(step) }))),
            el('label', {}, 'Zoom', zoom, zoomText)),
        el('div.camera-reading', {}, meter, match),
        el('button.main-button', { text: 'Take shot', click: shoot }), feedback,
        el('small.muted', { text: 'Illustration. Sizes and distances are exaggerated.' })));
    update(0, 0);
}
