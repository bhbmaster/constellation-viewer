// A local view of a hypothetical solar eclipse. The Events panel handles real dates and places.
import { coveredPart } from '../components/Eclipses.js';
import { el } from '../utils/Dom.js';
import { KM } from '../utils/Units.js';
import { randomStream } from './ScaleModels.js';

const ARC_MINUTES = 60 * 180 / Math.PI;
const SUN = Math.asin(695700 * KM) * ARC_MINUTES; // angular radius at 1 AU
const MOON_KM = 1737.4;
const SPAN = 36; // arcminutes on either side of midpass
const PRESETS = [
    { key: 'total', label: 'Total', distance: 355000, height: 0, hint: 'Bring the Moon close enough to reveal the solar corona.' },
    { key: 'annular', label: 'Annular', distance: 405000, height: 0, hint: 'Push the Moon farther away to leave a ring of fire.' },
    { key: 'partial', label: 'Partial', distance: 370000, height: 14, hint: 'Move the Moon off center to leave a crescent of sunlight.' }
];
const explain = {
    Total: 'The Moon hides the entire bright disk. The silvery glow around it is the Sun’s outer atmosphere, the corona.',
    Annular: 'The Moon looks smaller than the Sun. Even with their centers aligned, a ring of sunlight remains.',
    Partial: 'The two disks overlap, leaving a crescent of sunlight. Move their centers closer together to cover more of the Sun.',
    Clear: 'The disks are separate. Drag the Moon toward the Sun to begin the eclipse.'
};

/** Circular disks on the sky. x and y are angular offsets in arcminutes, distance is observer to lunar center. */
export function eclipseAt(distance, x, y) {
    const moon = Math.asin(MOON_KM / distance) * ARC_MINUTES;
    const separation = Math.hypot(x, y);
    const kind = separation >= SUN + moon ? 'Clear' : separation <= Math.abs(SUN - moon)
        ? moon >= SUN ? 'Total' : 'Annular'
        : 'Partial';
    return { kind, moon, sun: SUN, covered: coveredPart(SUN, moon, separation) };
}

const TAU = 2 * Math.PI;
function disk(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
}

function glow(ctx, radius, stops) {
    const paint = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    for (const [at, color] of stops) paint.addColorStop(at, color);
    disk(ctx, 0, 0, radius, paint);
}

// Paint the filaments and granulation only once, in units of one solar radius.
function layer(radius, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    ctx.translate(512, 512);
    ctx.scale(512 / radius, 512 / radius);
    paint(ctx);
    return canvas;
}

function corona(ctx) {
    const rand = randomStream(275);
    glow(ctx, 3, [[0.333, '#ffffff'], [0.36, '#d8eeffbd'], [0.45, '#90baff58'], [0.64, '#5279b71f'], [1, '#314c9500']]);
    // Bundles of streamers fan out from the limb, longer near the solar equator.
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 140; i++) {
        const angle = rand() * TAU;
        const reach = 0.16 + (0.32 + 1.48 * Math.cos(angle) ** 2) * rand() ** 2;
        const bend = (rand() - 0.5) * 0.6;
        ctx.save();
        ctx.rotate(angle + 0.23);
        const paint = ctx.createLinearGradient(1, 0, 1 + reach, 0);
        paint.addColorStop(0, '#e0f3ff61');
        paint.addColorStop(0.4, '#a2c8ff25');
        paint.addColorStop(1, '#749eff00');
        ctx.strokeStyle = paint;
        for (let j = 0; j < 34; j++) {
            const offset = (rand() - 0.5) * 0.18;
            ctx.beginPath();
            ctx.moveTo(0.97, offset);
            ctx.quadraticCurveTo(1 + reach * 0.36, offset * 1.45, 1 + reach, bend * reach + offset * 0.85);
            ctx.lineWidth = 0.002 + rand() * 0.012;
            ctx.globalAlpha = 0.12 + rand() * 0.27;
            ctx.stroke();
        }
        ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 14; i++) {
        ctx.rotate(rand() * TAU);
        disk(ctx, 1.035, 0, rand() * 0.04 + 0.02, '#ff4044ad');
    }
}

function photosphere(ctx) {
    glow(ctx, 1, [[0, '#ffffe2'], [0.7, '#ffe99b'], [0.93, '#ffc54f'], [1, '#ff9135']]);
    const rand = randomStream(355);
    for (let i = 0; i < 9000; i++) {
        const angle = rand() * TAU, r = Math.sqrt(rand()) * 0.99;
        disk(ctx, r * Math.cos(angle), r * Math.sin(angle), 0.002 + 0.008 * rand(), i % 2 ? '#db51131c' : '#ffffff52');
    }
    for (const [x, y] of [[0.52, 0.31], [0.48, 0.33], [-0.63, -0.27]]) {
        disk(ctx, x, y, 0.026, '#b2552175');
        disk(ctx, x, y, 0.014, '#703516');
    }
}

function scene(canvas) {
    let rays, surface;
    const ctx = canvas.getContext('2d');
    const radius = () => Math.min(canvas.clientWidth * 0.18, canvas.clientHeight * 0.225);
    const draw = ({ moon, covered }, x, y) => {
        const width = canvas.clientWidth, height = canvas.clientHeight;
        if (!ctx || !width || !height) return;
        const scale = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.round(width * scale), h = Math.round(height * scale);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        rays ??= layer(3, corona);
        surface ??= layer(1.5, photosphere);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#030610';
        ctx.fillRect(0, 0, w, h);
        const light = Math.pow(covered, 30);
        ctx.globalAlpha = 1 - light;
        ctx.fillStyle = '#101c38';
        ctx.fillRect(0, 0, w, h);
        const r = radius() * scale;
        ctx.setTransform(r, 0, 0, r, w / 2, h / 2);
        glow(ctx, 1.5, [[0.666, '#ffbc51dd'], [0.7, '#ff943e63'], [0.84, '#ff913716'], [1, '#ff802000']]);
        ctx.globalAlpha = light;
        const rand = randomStream(123);
        for (let i = 0; i < 180; i++) {
            disk(ctx, (rand() - 0.5) * w / r, (rand() - 0.5) * h / r, 0.002 + rand() ** 4 * 0.009, '#bcdcff98');
        }
        ctx.drawImage(rays, -3, -3, 6, 6);
        ctx.globalAlpha = 1;
        ctx.drawImage(surface, -1.5, -1.5, 3, 3);
        disk(ctx, x / SUN, -y / SUN, moon / SUN, '#02040c');
    };
    return { draw, radius };
}

function lab(body, { preset } = {}) {
    const canvas = el('canvas', { role: 'img' });
    const view = scene(canvas);
    const type = el('strong', { role: 'status' }), percent = el('strong');
    const description = el('p.eclipse-explanation');
    const diameter = el('strong');
    const play = el('button.main-button', { text: 'Play pass', click: toggle });
    const choices = el('div.eclipse-presets', { role: 'group', 'aria-label': 'Eclipse presets' });
    const range = (name, min, max, step) => el('input', { type: 'range', min, max, step, 'aria-label': name, input: edit });
    const position = range('Pass position', -SPAN, SPAN, 0.1);
    const distance = range('Moon distance', 350000, 410000, 100);
    const height = range('Path offset', -18, 18, 0.1);
    const km = el('span'), offset = el('span');
    const field = (input, value) => el('label', {}, el('strong', { text: input.getAttribute('aria-label') }), value, input);
    const format = n => Math.round(n).toLocaleString('en-US') + ' km';
    const angle = n => n.toFixed(2) + '′';
    let frame = null;
    let previous, phase, drag;

    for (const option of PRESETS) {
        choices.append(el('button', { text: option.label, click: () => select(option) }));
    }
    body.append(el('div.eclipse-lab', {},
        el('div.eclipse-scene', {}, canvas,
            el('div.eclipse-legend', {}, type, percent),
            el('small', { text: 'Drag the Moon' })),
        el('div.eclipse-pass', {}, play, position,
            el('button', { text: 'Midpass', click() { position.value = 0; edit(); } })),
        el('section.eclipse-controls', {}, choices, field(distance, km), field(height, offset)),
        el('section.eclipse-facts', {}, description,
            el('div.eclipse-angles', {}, el('span', {}, 'Sun ', el('strong', { text: angle(2 * SUN) })), el('span', {}, 'Moon ', diameter)),
            el('p', { text: 'Apparent diameters in arcminutes (′). With the Sun at 1 AU, both disks look the same size when the Moon is about ' +
                format(Math.round(MOON_KM / Math.sin(SUN / ARC_MINUTES) / 100) * 100) + ' away.' }),
            el('p', {}, 'Simulated view with circular disks, a straight path and slow motion near midpass. The glow is illustrative. ',
                el('a', { text: 'NASA eclipse guide ↗', href: 'https://science.nasa.gov/eclipses/types/', target: '_blank', rel: 'noopener noreferrer' })))));

    function update() {
        const x = position.valueAsNumber, y = height.valueAsNumber, d = distance.valueAsNumber;
        const model = eclipseAt(d, x, y);
        const { kind, covered } = model;
        const title = kind === 'Clear' ? 'No eclipse' : kind + ' eclipse';
        if (type.textContent !== title) {
            type.textContent = title;
            description.textContent = explain[kind];
        }
        const share = covered >= 1 ? '100' : covered === 0 ? '0' : covered > 0.999 ? '>99.9' : covered < 0.001 ? '<0.1' : (covered * 100).toFixed(1);
        percent.textContent = share + '% covered';
        canvas.setAttribute('aria-label', title + ', ' + percent.textContent);
        if (frame === null) {
            km.textContent = format(d);
            diameter.textContent = angle(2 * model.moon);
            offset.textContent = y === 0 ? 'Centered' : Math.abs(y).toFixed(1) + '′ ' + (y > 0 ? 'above' : 'below');
            distance.setAttribute('aria-valuetext', km.textContent);
            height.setAttribute('aria-valuetext', offset.textContent.replace('′', ' arcminutes'));
            PRESETS.forEach((option, i) => choices.children[i].setAttribute('aria-pressed', String(option.distance === d && option.height === y)));
        }
        position.setAttribute('aria-valuetext', x === 0 ? 'Midpass' : Math.abs(x).toFixed(1) + ' arcminutes ' + (x < 0 ? 'left' : 'right'));
        view.draw(model, x, y);
    }

    function select(option) {
        position.value = 0;
        height.value = option.height;
        distance.value = option.distance;
        edit();
    }

    function pause() {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        play.textContent = 'Play pass';
    }

    function edit() {
        pause();
        phase = undefined;
        update();
    }

    function advance(now) {
        phase = Math.min(1, phase + Math.min(100, now - previous) / 6000);
        previous = now;
        // Ease through midpass slowly enough to see a short totality, without stopping.
        position.value = SPAN * phase * (0.1 + 0.9 * phase ** 2);
        update();
        if (phase === 1) {
            pause();
            phase = undefined;
        } else frame = requestAnimationFrame(advance);
    }

    function toggle() {
        if (frame !== null) {
            pause();
            play.textContent = 'Resume';
            return;
        }
        phase ??= -1;
        previous = performance.now();
        play.textContent = 'Pause';
        frame = requestAnimationFrame(advance);
    }

    canvas.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0) return;
        canvas.setPointerCapture(e.pointerId);
        pause();
        phase = undefined;
        drag = { x: e.clientX, y: e.clientY, at: position.valueAsNumber, offset: height.valueAsNumber };
    });
    canvas.addEventListener('pointermove', e => {
        if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
        const factor = SUN / view.radius();
        position.value = drag.at + (e.clientX - drag.x) * factor;
        height.value = drag.offset - (e.clientY - drag.y) * factor;
        edit();
    });
    canvas.addEventListener('lostpointercapture', () => { drag = null; });
    select(PRESETS.find(choice => choice.key === preset) ?? PRESETS[0]);
    const observer = window.ResizeObserver && new ResizeObserver(update);
    observer?.observe(canvas);
    return () => {
        pause();
        observer?.disconnect();
    };
}

export function setupEclipseLab(api) {
    api.register({
        id: 'eclipse-lab', title: 'Eclipse lab', group: 'Explore',
        description: 'Move the Moon to make a total, partial or annular solar eclipse.',
        entries: PRESETS.map(({ key, label, hint }) => ({
            title: label + ' solar eclipse', description: hint, context: { preset: key }
        })),
        open: lab
    });
}
