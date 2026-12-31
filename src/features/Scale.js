import { el } from '../utils/Dom.js';
import { measureBodies, encounter, supernovaLight } from './ScaleModels.js';
import { drawEncounter, drawEra, drawFlash, drawLineup, drawPair, textureOf } from './ScaleArt.js';

const button = (text, click, primary = false) => el(primary ? 'button.main-button' : 'button', { text, click });
const row = (...items) => el('div.scale-row', {}, ...items);
const note = (...items) => el('p.scale-note', {}, ...items);
const link = (text, href) => el('a', { href, text: text + ' ↗', target: '_blank', rel: 'noopener noreferrer' });
const format = (n, digits = 3) => n.toLocaleString('en-US', { maximumSignificantDigits: digits });
const nasa = 'https://science.nasa.gov/';
const collisionSource = nasa + 'missions/hubble/apocalypse-when-hubble-casts-doubt-on-certainty-of-galactic-collision/';

function panel(body, title) {
    const canvas = el('canvas', { role: 'img', 'aria-label': title });
    const caption = el('div.scale-caption');
    const main = el('section.scale-scene', {}, canvas, caption);
    const controls = el('section.scale-choices');
    body.append(el('div.scale-layout', {}, main, controls));
    const ctx = canvas.getContext('2d');
    let draw = () => {};
    const paint = () => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h || !ctx) return;
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const width = Math.round(w * ratio), height = Math.round(h * ratio);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        ctx.setTransform(width / w, 0, 0, height / h, 0, 0);
        draw(ctx, w, h);
    };
    const observer = window.ResizeObserver && new ResizeObserver(paint);
    observer?.observe(canvas);
    window.addEventListener('resize', paint);
    return {
        main, controls, caption, canvas, paint,
        reveal() { body.scrollTop = 0; },
        draw(fn) { draw = fn; paint(); },
        close() { observer?.disconnect(); window.removeEventListener('resize', paint); }
    };
}

function slider(label, min, max, step, initial, display, onInput) {
    const input = el('input', { type: 'range', min, max, step, value: initial, 'aria-label': label });
    const value = el('strong');
    function update(n) {
        input.value = n;
        value.textContent = display(+input.value);
        input.setAttribute('aria-valuetext', value.textContent);
    }
    update(initial);
    input.addEventListener('input', () => { update(input.value); onInput(+input.value); });
    return {
        label: el('label.scale-slider', {}, el('span', {}, label, value), input),
        update, get value() { return +input.value; }
    };
}

// No animation starts until requested. The range can be scrubbed even while paused.
function player(view, label, limit, duration, stamp, render) {
    let frame = 0, started = 0;
    const progress = slider('Time', 0, limit, 1, 0, stamp, seek);
    const run = button(label, () => {
        if (frame) return stop();
        view.reveal();
        if (progress.value === limit) seek(0);
        run.textContent = 'Pause';
        started = performance.now() - progress.value / limit * duration;
        frame = requestAnimationFrame(tick);
    }, true);
    function stop() {
        cancelAnimationFrame(frame);
        frame = 0;
        run.textContent = progress.value === limit ? 'Replay' : progress.value ? 'Continue' : label;
    }
    function seek(value) {
        progress.update(value);
        stop();
        render(value);
    }
    function tick(now) {
        const value = Math.min(limit, Math.max(0, Math.floor((now - started) * limit / duration)));
        if (value !== progress.value) {
            progress.update(value);
            render(value);
        }
        if (value === limit) stop();
        else frame = requestAnimationFrame(tick);
    }
    const buttons = row(run, button('Rewind', () => { seek(0); view.reveal(); }));
    view.main.append(progress.label, buttons);
    return { stop, seek, buttons };
}

function size(body, api, context) {
    const view = panel(body, 'Two objects at the same scale');
    const catalog = measureBodies(api.map.system());
    const bodies = new Map(catalog.map(item => [item.name, item]));
    const requested = (context.object || api.map.selectedObject)?.name;
    const a = bodies.has(requested) ? requested : 'Earth';
    const pair = [a, a === 'Jupiter' ? 'Sun' : 'Jupiter'];
    const textures = new Map(), loading = new Map();
    let maxZoom = 1;
    function preload(item) {
        const name = item.texture;
        if (!name || textures.has(name) || loading.has(name)) return;
        const image = new Image();
        loading.set(name, image);
        image.onload = () => {
            loading.delete(name);
            // The largest eight projected maps take at most 8 MiB.
            if (textures.size >= 8) textures.delete(textures.keys().next().value);
            textures.set(name, textureOf(image));
            view.paint();
        };
        image.onerror = () => loading.delete(name);
        image.src = new URL('textures/' + name + '-2048.webp', document.baseURI);
    }
    const selects = pair.map((choice, i) => {
        const select = el('select', { 'aria-label': i ? 'Right object' : 'Left object',
            change: () => { pair[i] = select.value; refresh(); } },
        ...catalog.map(item => el('option', { text: item.name, selected: item.name === choice })));
        return select;
    });
    const fields = selects.map((select, i) => el('label', {}, i ? 'Right' : 'Left', select));
    const meters = el('div.scale-meters');
    const marker = note();
    const zoom = slider('Magnification', 0, 100, 1, 0, n => format(maxZoom ** (n / 100)) + '×', () => view.paint());
    function change(x, y) {
        selects[0].value = pair[0] = x;
        selects[1].value = pair[1] = y;
        refresh();
    }
    const presets = [
        ['Earth', 'Jupiter'], ['Jupiter', 'Sun'], ['Sun', 'Betelgeuse'],
        ['Sun', 'Sagittarius A*'], ['Betelgeuse', 'M87*'], ['Cygnus X-1', 'Moon']
    ];
    const lineups = [
        ['Mixed', ['Earth', 'Jupiter', 'Sun', 'Sagittarius A*', 'Betelgeuse']],
        ['Planets', ['Mercury', 'Mars', 'Earth', 'Neptune', 'Saturn', 'Jupiter']],
        ['Stars', ['Sun', 'Sirius A', 'Betelgeuse']],
        ['Black holes', ['Gaia BH1', 'Cygnus X-1', 'Sagittarius A*', 'M87*', 'TON 618']]
    ];
    const modes = lineups.map(([title, names]) => button(title, () => lineup(title, names)));
    const pairs = row(button('Swap sides', () => change(pair[1], pair[0])), button('Fit both', () => { zoom.update(0); view.paint(); }));
    const returnToPair = button('Compare two', refresh);
    view.main.append(meters, zoom.label, marker);
    view.controls.append(el('h3', { text: 'Line up objects' }), row(...modes),
        el('h3', { text: 'Choose two objects' }), el('div.scale-fields', {}, ...fields), pairs, returnToPair,
        el('h3', { text: 'Try a pair' }),
        el('div.scale-pairs', {}, ...presets.map(([x, y]) => button(x + '  /  ' + y, () => change(x, y)))),
        note('The viewer uses equatorial diameters for planets and a nonrotating event horizon for each black hole. Spacing is arbitrary.'),
        note(link('JPL', 'https://ssd.jpl.nasa.gov/planets/phys_par.html'), ' · ',
            link('Sirius A', 'https://arxiv.org/abs/1703.10625'), ' · ',
            link('Betelgeuse estimate', 'https://arxiv.org/abs/2006.09837')));
    function showItems(items, title) {
        pairs.hidden = zoom.label.hidden = Boolean(title);
        returnToPair.hidden = !title;
        modes.forEach(node => node.setAttribute('aria-pressed', String(node.textContent === title)));
        items.forEach(preload);
        meters.replaceChildren(...items.map((item, i) =>
            el('div', {}, (title ? (i + 1) + ' · ' : '') + item.name,
                el('strong', { text: format(item.diameter, item.kind === 'planet' ? 6 : 4) + ' km' }))));
        view.reveal();
    }
    function lineup(title, names) {
        const items = names.map(name => bodies.get(name));
        showItems(items, title);
        view.caption.textContent = title + ' · diameters to scale';
        view.canvas.setAttribute('aria-label', 'In order of size, ' + names.join(', '));
        marker.textContent = 'Dashed markers locate objects smaller than six pixels. Choose a pair to magnify them.';
        view.draw((ctx, w, h) => drawLineup(ctx, w, h, items, textures));
    }
    function refresh() {
        const items = pair.map(name => bodies.get(name));
        const [small, large] = items.slice().sort((x, y) => x.diameter - y.diameter);
        const times = large.diameter / small.diameter;
        maxZoom = Math.min(250, Math.max(1.2, times * 0.35));
        zoom.update(0);
        showItems(items);
        const name = ['Sun', 'Moon'].includes(small.name) ? 'the ' + small.name : small.name;
        const larger = ['Sun', 'Moon'].includes(large.name) ? 'The ' + large.name : large.name;
        const text = times === 1 ? 'Both diameters are equal.' : larger + ' is ' + format(times, 4) + '× as wide as ' + name + '.';
        view.caption.textContent = text;
        view.canvas.setAttribute('aria-label', text);
        view.draw((ctx, w, h) => {
            const magnification = maxZoom ** (zoom.value / 100);
            const factor = drawPair(ctx, w, h, items[0], items[1], magnification, textures);
            marker.textContent = factor * small.diameter < 6
                ? 'The dashed marker locates ' + small.name + '. Its diameter here is ' + format(small.diameter * factor) + ' px.'
                : 'Diameters share one linear scale. The ruler shows the current magnification.';
        });
    }
    refresh();
    return () => {
        view.close();
        loading.forEach(image => { image.onload = image.onerror = null; });
        loading.clear();
        textures.clear();
    };
}

const chapters = [
    ['About 13.8 billion years ago', 'The hot, early universe', 'Space itself expanded. From any viewpoint, distant regions would have receded in every direction. The glowing plasma was so dense that light could barely travel before scattering.', 'expansion', 'universe/overview/'],
    ['380,000 years after the Big Bang', 'The first light we can see', 'The expanding universe cooled enough for electrons to bind to nuclei. Light could stream through the gas. Today we detect a faint microwave glow from that time.', 'dawn', 'mission/hubble/science/science-behind-the-discoveries/hubble-big-bang/'],
    ['Within the first 300 million years', 'Stars ignite', 'Gravity gathered gas into dense knots. The first stars lit up a universe that had gone dark. When exactly they switched on remains uncertain.', 'stars', 'mission/webb/early-universe/'],
    ['4.6 billion years ago', 'The Sun takes shape', 'A cloud of dust and gas flattened into a spinning disk. Most of it fell into our young Sun. The remaining grains and rocks gradually built planets.', 'formation', 'solar-system/solar-system-facts/', 'Sun'],
    ['66 million years ago', 'The end of the dinosaurs’ age', 'A space rock struck near today’s Yucatán Peninsula. Debris dimmed daylight and cooled the climate. The mass extinction that followed wiped out the non-avian dinosaurs.', 'impact', 'earth/earth-observatory/sediment-swirls-off-the-yucatan-149114/', 'Earth'],
    ['Seen from Earth in 1054', 'A new star in daylight', 'Chinese astronomers recorded a guest star that shone even during the day for weeks. The fading explosion left the Crab Nebula and a spinning neutron star.', 'flash', 'mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-1/', 'Crab Pulsar'],
    ['Seen from Earth in 1987', 'Three rings of light', 'A massive star exploded in the Large Magellanic Cloud. Its blast wave later reached a ring of gas the star had already shed. The remnant still changes today.', 'rings', '3d-resources/sn-1987a/', 'SN 1987A'],
    ['About 5 billion years from now', 'Our Sun grows into a red giant', 'When the Sun runs low on hydrogen in its core, its outer layers will expand far into the inner solar system. Eventually it will leave behind a white dwarf.', 'giant', 'missions/tess/caught-in-the-act-astronomers-detect-a-star-devouring-a-planet/', 'Sun'],
    ['Over the next 10 billion years', 'Will our galaxies meet?', 'Andromeda and the Milky Way could collide or pass each other. A 2025 study found roughly even odds of a collision within this interval. Try changing the approach in the experiment.', 'pair', collisionSource.slice(nasa.length), 'Milky Way']
];

function timeline(body, api) {
    const view = panel(body, 'Illustrated universe timeline');
    let index = 0;
    const story = el('div.scale-story', { 'aria-live': 'polite' });
    const previous = button('← Previous', () => select(index - 1));
    const next = button('Next →', () => select(index + 1), true);
    const choices = chapters.map(([when, title], i) => el('button', { click: () => { select(i); body.scrollTop = 0; } },
        el('small', { text: when }), el('strong', { text: title })));
    const track = slider('Chapter', 1, chapters.length, 1, 1, n => n + ' of ' + chapters.length, n => select(n - 1));
    view.main.append(track.label, row(previous, next), story);
    view.controls.append(el('h3', { text: 'Across cosmic time' }),
        note('Illustrations follow key moments in a 13.8-billion-year history. Each chapter covers a different span. Future events are model projections.'),
        el('div.scale-chapters', {}, ...choices));
    function select(i) {
        index = i;
        const [when, title, text, scene, source, target] = chapters[index];
        track.update(index + 1);
        previous.disabled = index === 0;
        next.disabled = index === chapters.length - 1;
        choices.forEach((node, j) => node.setAttribute('aria-pressed', String(index === j)));
        view.caption.textContent = when;
        view.canvas.setAttribute('aria-label', title);
        const actions = row();
        if (target) actions.append(button('Visit ' + target, () => {
            const object = api.map.search.findByName(target);
            if (object) {
                api.close();
                api.map.visit(object);
            }
        }));
        if (['pair', 'flash', 'rings'].includes(scene)) {
            const pair = scene === 'pair';
            actions.append(button(pair ? 'Collide galaxies' : 'Trigger a supernova', () => api.open(pair ? 'collision' : 'supernova')));
        }
        actions.append(link('NASA', nasa + source));
        story.replaceChildren(el('h3', { text: title }), el('p', { text }), actions);
        view.draw((ctx, w, h) => drawEra(ctx, w, h, scene));
    }
    select(0);
    return view.close;
}

function collision(body) {
    const view = panel(body, 'Star paths during a simulated galaxy encounter');
    const meters = el('div.scale-meters');
    let frames, position = 0;
    const offset = slider('Sideways offset', 0, 2.5, 0.05, 1, n => n.toFixed(2), rebuild);
    const speed = slider('Approach speed', 0.4, 1.6, 0.05, 0.8, n => n.toFixed(2), rebuild);
    const ratio = slider('Orange core mass', 0.25, 2, 0.05, 1, n => format(n) + '× blue', rebuild);
    const rotate = slider('Rotate view', -180, 180, 1, -16, n => n + '°', () => view.paint());
    const play = player(view, 'Start encounter', 150, 12000, n => (n * 0.048).toFixed(2) + ' units', render);
    function render(i) {
        position = i;
        const frame = frames[i];
        const separation = Math.hypot(frame[0] - frame[2], frame[1] - frame[3]);
        view.caption.textContent = 'Core separation · ' + separation.toFixed(2) + ' units';
        view.draw((ctx, w, h) => drawEncounter(ctx, w, h, frame, rotate.value * Math.PI / 180));
    }
    function rebuild() {
        frames = encounter(offset.value, speed.value, ratio.value);
        let closest = Infinity, when = 0;
        frames.forEach(([x, y, u, v], i) => {
            const d = Math.hypot(x - u, y - v);
            if (d < closest) { closest = d; when = i; }
        });
        meters.replaceChildren(el('div', {}, 'Closest pass', el('strong', { text: closest.toFixed(2) + ' units' })),
            button('Show closest pass', () => { play.seek(when); view.reveal(); }));
        render(position);
    }
    function preset(b, v, q) {
        offset.update(b);
        speed.update(v);
        ratio.update(q);
        position = 0;
        rebuild();
        play.seek(0);
        view.reveal();
    }
    view.main.append(meters);
    view.controls.append(el('h3', { text: 'What if two galaxies collide?' }),
        note('Compare a direct hit with a glancing pass. Watch how stars from the outer arms trail behind the cores.'),
        row(button('Head-on', () => preset(0, 0.8, 1)), button('Grazing', () => preset(1, 0.8, 1)),
            button('Flyby', () => preset(2.2, 1.3, 0.55))),
        offset.label, speed.label, ratio.label, rotate.label,
        note('Gravity model in arbitrary units. Two softened cores pull on 1,600 test stars in one plane. Only the cores exert gravity. Gas and orbital drag are omitted.'),
        link('How likely is a real collision?', collisionSource));
    rebuild();
    return () => { play.stop(); view.close(); };
}

function supernova(body) {
    const view = panel(body, 'A model supernova over a mountain horizon');
    const meters = el('div.scale-meters');
    const delay = note();
    let day = 0;
    const distance = slider('Distance', 1, 4, 0.01, 2, n => format(10 ** n) + ' ly', () => render(day));
    const luminosity = slider('Peak absolute magnitude', -21, -14, 0.5, -17, n => format(n), () => render(day));
    const play = player(view, 'Trigger supernova', 365, 16000, n => 'Day ' + n, render);
    play.buttons.append(button('Peak light', () => { play.seek(18); view.reveal(); }));
    view.main.append(meters, delay);
    view.controls.append(el('h3', { text: 'A nearby star explodes' }),
        note('Set the distance, trigger the explosion and follow the first year of light as seen from Earth.'), distance.label, luminosity.label,
        row(button('Nearby · 10 ly', () => { distance.update(1); render(day); }),
            button('Distant · 1,000 ly', () => { distance.update(3); render(day); })),
        note('A lower magnitude means a brighter source. Move the explosion twice as far away and it delivers a quarter of the light.'),
        note('This fictional light curve peaks on day 18. It ignores intervening dust and uses −12.7 as the full Moon’s magnitude. The sky glow is illustrative.'),
        link('NASA on magnitude', nasa + 'universe/glossary/'));
    function render(n) {
        day = n;
        const ly = 10 ** distance.value;
        const { magnitude, moons } = supernovaLight(ly, luminosity.value, day);
        view.caption.textContent = day < 18 ? 'Rising toward maximum light' : day === 18 ? 'Maximum light' : 'Fading after the peak';
        meters.replaceChildren(el('div', {}, 'Apparent magnitude', el('strong', { text: magnitude.toFixed(2) })),
            el('div', {}, 'Full Moon brightness', el('strong', { text: format(moons) + '×' })));
        delay.textContent = 'Light takes ' + format(ly) + ' years to get here. Day 0 marks its arrival.';
        view.draw((ctx, w, h) => drawFlash(ctx, w, h, magnitude));
    }
    render(0);
    return () => { play.stop(); view.close(); };
}

export function setupScale(api) {
    for (const [id, title, description, open] of [
        ['size', 'Size comparison', 'Compare planets, stars and black hole horizons at true scale.', size],
        ['timeline', 'Universe timeline', 'Travel from the early universe to the future of the Sun.', timeline],
        ['collision', 'Galaxy collision', 'Change the approach and watch gravity pull two galaxies apart.', collision],
        ['supernova', 'Nearby supernova', 'Trigger a stellar explosion and compare its light to a full Moon.', supernova]
    ]) api.register({ id, title, description, group: 'Explore', open: (body, context = {}) => open(body, api, context) });
}
