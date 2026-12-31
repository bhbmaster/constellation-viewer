// Two views of the same sky. Session-only light pollution affects the map and
// this finder chart. Cinematic space flight and the eclipse player keep their own light.
import { el } from '../utils/Dom.js';
import { fieldOfView, makeChart, skyglow } from './OpticsChart.js';

const PRESETS = {
    eye: { name: 'Naked eye', aperture: 7, focal: 1, eyepiece: 1, apparent: 80 },
    binoculars: { name: 'Binoculars · 10×50', aperture: 50, focal: 200, eyepiece: 20, apparent: 65 },
    backyard: { name: 'Backyard telescope · 130 mm', aperture: 130, focal: 650, eyepiece: 25, apparent: 52 },
    custom: { name: 'Custom telescope', aperture: 200, focal: 1200, eyepiece: 10, apparent: 60 },
    camera: { name: 'Camera sensor', aperture: 80, focal: 400, sensorX: 36, sensorY: 24, rotation: 0 }
};
const FIELDS = {
    aperture: ['Aperture · mm', 20, 600], focal: ['Focal length · mm', 100, 5000],
    eyepiece: ['Eyepiece · mm', 2, 50], apparent: ['Apparent field · °', 30, 100],
    sensorX: ['Sensor width · mm', 3, 60], sensorY: ['Sensor height · mm', 3, 60]
};

const button = (text, click, main = false) => el(main ? 'button.main-button' : 'button', { text, click });
const note = text => el('p.optics-note', { text });
const option = (text, value) => el('option', { text, value });
const label = (name, control) => el('label.optics-field', {}, name, control);
const fmt = value => Number(value.toPrecision(3)).toString();
const degrees = value => value < 0.1 ? fmt(value * 60) + '′' : fmt(value) + '°';
const skyName = value => ['Desert', 'Rural', 'Suburbs', 'City', 'Downtown Manhattan'][Math.round(value / 25)];

function presets(select, items) {
    return el('div.optics-presets', {}, ...items.map(([name, value]) =>
        button(name, () => { select.value = value; select.dispatchEvent(new Event('input', { bubbles: true })); })));
}

// Width of the short screen axis needed to fit a whole rotated sensor in the 3D view.
export function fittedField(field, degrees, { width, height }) {
    if (!field.ratio) return field.width;
    const angle = degrees * Math.PI / 180;
    const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
    const x = Math.tan(field.width * Math.PI / 360), y = Math.tan(field.height * Math.PI / 360);
    const size = Math.max((x * cos + y * sin) / width, (x * sin + y * cos) / height);
    return Math.atan(size * Math.min(width, height)) * 360 / Math.PI;
}

function makeTargets(map, object, lighting) {
    const standard = lighting ? ['Orion', 'Cygnus', 'Ursa Major', 'Scorpius', 'M45'] :
        ['Moon', 'M45', 'M42', 'M31', 'Jupiter', 'Saturn', 'Mars', 'Venus', 'Sirius', 'Orion'];
    const targets = standard.map(name => map.search.findByName(name)).filter(Boolean);
    if (!object || ['Sun', 'Earth', 'Milky Way'].includes(object.name) || object.type === 'satellite') return targets;
    if ((lighting || !map.sky.available) && (!map.isOnMap(object) || object.type === 'blackhole')) return targets;
    return [object, ...targets.filter(t => t.name !== object.name)];
}

function hiddenFraction({ total, visible }) {
    if (!total) return '—';
    const hidden = Math.round(100 * (1 - visible / total));
    if (hidden === 100 && visible) return '>99%';
    if (hidden === 0 && visible < total) return '<1%';
    return hidden + '%';
}

function openOptics(api, body, context, lighting) {
    const { map } = api;
    const targets = makeTargets(map, context?.object ?? map.selectedObject, lighting);
    const target = el('select', {}, ...targets.map((obj, i) => option(obj.name || 'Selected star', i)));
    const mode = el('select', {}, ...Object.entries(PRESETS).map(([key, preset]) => option(preset.name, key)));
    mode.value = lighting ? 'eye' : 'backyard';
    const controls = el('div.optics-controls');
    const dimensions = el('div.optics-inputs');
    const readout = el('div.optics-data', { 'aria-live': 'polite' });
    const title = el('strong');
    const summary = el('span');
    const canvas = el('canvas', { role: 'img', 'aria-label': 'Simulated field of view' });
    const chart = makeChart(map, request);
    const date = map.currentDate.toLocaleString();
    const view = el('div.optics-view', {}, canvas, el('div.optics-caption', {}, title, summary));
    const root = el('div.optics', {}, view, controls);
    const initial = map.sky.pollution?.level ?? 0;
    const glow = el('input', { type: 'range', min: 0, max: 100, step: 1, value: Math.round(initial * 100) });
    const glowLabel = el('strong');
    const custom = { ...PRESETS.custom };
    const camera = { ...PRESETS.camera };
    let center, frame, active = true;

    const current = () => mode.value === 'custom' ? custom : mode.value === 'camera' ? camera : PRESETS[mode.value];
    function buildInputs() {
        dimensions.replaceChildren();
        if (!['custom', 'camera'].includes(mode.value)) return;
        const values = current();
        for (const key of Object.keys(values)) {
            if (!FIELDS[key]) continue;
            const [name, lower, max] = FIELDS[key];
            const min = mode.value === 'camera' && key === 'focal' ? 25 : lower;
            const control = el('input', { type: 'number', inputmode: 'decimal', min, max, step: 'any',
                value: values[key], required: true, title: name + ' (' + min + '–' + max + ')' });
            control.addEventListener('input', () => {
                if (control.validity.valid) values[key] = control.valueAsNumber;
            });
            control.addEventListener('change', () => {
                if (!control.validity.valid) control.value = values[key];
                request();
            });
            dimensions.append(label(name, control));
        }
        if (mode.value === 'camera') {
            const text = el('strong', { text: 'Rotation · ' + values.rotation + '°' });
            const rotation = el('input', { type: 'range', min: 0, max: 180, value: values.rotation, input: e => {
                values.rotation = e.target.valueAsNumber;
                text.textContent = 'Rotation · ' + values.rotation + '°';
            } });
            dimensions.append(label(text, rotation));
        }
    }
    function updateTarget() {
        center = chart.position(targets[target.selectedIndex]);
    }
    const equipment = () => ({ ...current(), mode: mode.value });
    function show() {
        const object = targets[target.selectedIndex];
        const settings = equipment();
        const field = fieldOfView(settings);
        api.close();
        if (lighting || !map.sky.available) {
            if (map.space.active) map.space.leave();
            if (lighting) map.sky.pollution = glow.valueAsNumber ? skyglow(glow.valueAsNumber) : null;
            map.followObject(object);
            map.requestRender();
            if (lighting) api.notify(map.sky.pollution ? 'Light pollution applied to the sky map' : 'Dark sky restored');
        } else map.space.watch(null, object, fittedField(field, settings.rotation ?? 0, map.size));
    }
    const action = button(lighting ? 'Apply to sky map' : map.sky.available ? 'Explore in 3D' : 'Show on sky map', show, true);

    function render() {
        frame = null;
        if (!active) return;
        const instrument = equipment();
        const field = fieldOfView(instrument);
        const pollution = skyglow(glow.valueAsNumber);
        const { width, height, magnification, ratio, pupil } = field;
        // A 7 mm dark-adapted pupil is the reference for the illustrative star cutoff.
        const aperture = Math.min(instrument.aperture, (magnification ?? Infinity) * 7);
        const gain = lighting ? 0 : 5 * Math.log10(aperture / 7);
        const count = chart.draw(canvas, center, field, pollution, instrument.rotation ?? 0, gain);
        const frameSize = ratio ? degrees(width) + ' × ' + degrees(height) : degrees(width) + ' field';
        title.textContent = targets[target.selectedIndex].name || 'Selected star';
        summary.textContent = frameSize;
        glowLabel.textContent = 'Skyglow · ' + skyName(glow.valueAsNumber);
        glow.setAttribute('aria-valuetext', skyName(glow.valueAsNumber) + ', ' + glow.value + '%');
        canvas.setAttribute('aria-label', [title.textContent, frameSize, count.visible + ' catalog stars'].join(', '));
        const data = lighting ? [
            ['Catalog stars', count.visible.toLocaleString()], ['Magnitude limit', pollution.limit.toFixed(1)],
            ['Hidden by glow', hiddenFraction(count)]
        ] : [
            [ratio ? 'Focal ratio' : 'Power', ratio ? 'ƒ/' + fmt(ratio) : fmt(magnification) + '×'],
            [ratio ? 'Rotation' : 'Exit pupil', ratio ? instrument.rotation + '°' : fmt(pupil) + ' mm'],
            ['Catalog stars', count.visible.toLocaleString()]
        ];
        readout.replaceChildren(...data.map(([name, value]) => el('div', {}, el('small', { text: name }), el('strong', { text: value }))));
        const invalid = dimensions.querySelector(':invalid');
        action.disabled = Boolean(invalid);
        if (invalid) readout.append(note(invalid.title + '. The chart keeps the last valid value.'));
    }
    function request() {
        if (active && frame == null) frame = requestAnimationFrame(render);
    }

    controls.append(label('Target', target));
    if (lighting) {
        controls.append(label(glowLabel, glow), presets(glow, [['Dark sky', 0], ['Suburb', 50], ['City', 80], ['Downtown', 100]]));
    } else controls.append(label('Instrument', mode), dimensions);
    controls.append(readout, action);
    if (lighting) {
        controls.append(note('Move the slider to wash out faint stars. Apply keeps this setting on the sky map until you choose Dark sky and apply again, or reload.'),
            note('This is an illustrative scale. The star count uses this 80° field and the loaded catalog. It does not measure the sky at a location.'));
    } else {
        controls.append(note('Approximate framing from Earth. The chart shows the catalog through magnitude 8 and simplified planets and nebulae.'),
            note('Visual fields use apparent angle divided by magnification. The star cutoff assumes a 7 mm pupil. Aperture and skyglow affect star visibility.'),
            button('Adjust light pollution', () => api.open('pollution', { object: targets[target.selectedIndex] })));
    }
    controls.append(note('Snapshot · ' + date));
    body.append(root);
    mode.addEventListener('change', () => { buildInputs(); request(); });
    target.addEventListener('change', () => { updateTarget(); request(); });
    controls.addEventListener('input', request);
    updateTarget();
    render();
    const observer = window.ResizeObserver && new ResizeObserver(request);
    observer?.observe(canvas);
    map.sky.faintReady?.then(request);

    return () => {
        active = false;
        chart.dispose();
        observer?.disconnect();
        cancelAnimationFrame(frame);
    };
}

export function setupOptics(api) {
    api.register({
        id: 'telescope', title: 'Telescope', group: 'Observe',
        description: 'Try eyepieces, binoculars and camera sensors on a target.',
        open: (body, context) => openOptics(api, body, context, false)
    });
    api.register({
        id: 'pollution', title: 'Light pollution', group: 'Observe',
        description: 'Compare a dark desert sky with downtown Manhattan.',
        open: (body, context) => openOptics(api, body, context, true)
    });
}
