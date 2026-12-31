// A virtual camera starts at the Sun, then backs away and rotates around the
// figure. Star coordinates stay fixed while the perspective flattens.
import { FIGURES } from '../data/StarMotion.js';
import { STAR_ROWS } from '../data/SkyCatalog.js';
import { catalog } from '../components/Profile.js';
import { FAINT_STARS_URL } from '../graphics/assets.js';
import { el, foldOptions } from '../utils/Dom.js';
import { MathUtils } from '../utils/MathUtils.js';
import { PARSEC, LIGHT_YEAR } from '../utils/Units.js';
import { add, cross, direction, dot, normalize, scale } from '../utils/Vector.js';

const degrees = Math.PI / 180;
const distance = ly => ly ? `${ly.toLocaleString('en-US', { maximumSignificantDigits: 3 })} ly` : 'Distance unknown';
const button = (text, click) => el('button', { text, click });
const axisInput = (label, max) => el('input', { type: 'range', min: -max, max, value: 0, 'aria-label': label });

/** A few corners are below the magnitude limit of the bright-star catalog.
 * Match the Hipparcos J2000 directions before applying display motion. */
function faintCorner(start, stars) {
    const tolerance = 0.006;
    const latitude = Math.asin(start[2]) / degrees;
    let score = Math.cos(tolerance * degrees);
    let index;
    for (let i = 0; i < stars.length; i++) {
        const { ra, dec } = stars[i];
        if (Math.abs(latitude - dec) > tolerance) continue;
        const alignment = dot(start, direction(ra, dec));
        if (alignment > score) {
            score = alignment;
            index = i;
        }
    }
    return index;
}

// On a 2D-only device the WebGL renderer never loads the binary star catalog.
async function faintPositions(sky) {
    await sky.faintReady;
    if (sky.faintStars) return sky.faintStars;
    const response = await fetch(FAINT_STARS_URL);
    if (!response.ok) throw new Error('Missing stars');
    const data = new DataView(await response.arrayBuffer());
    return Array.from({ length: data.byteLength / 12 }, (_, i) => ({
        ra: data.getUint16(i * 12, true) / 65535 * 24,
        dec: data.getUint16(i * 12 + 2, true) / 65535 * 180 - 90,
        mag: data.getUint8(i * 12 + 4) / 60 + 5,
        bv: data.getUint8(i * 12 + 5) / 100 - 0.5
    }));
}

export function buildFigure(figure, brightRows, faintRows = [], faintStars = []) {
    const corners = [...new Set(figure.lines.flat())];
    const forward = normalize(corners.map(point => point.start).reduce(add));
    const west = normalize(cross(forward, [0, 0, 1]));
    const up = cross(west, forward);
    const points = corners.map(({ star, start }, i) => {
        const faintIndex = star ? null : faintCorner(start, faintStars);
        const entry = star ?? faintStars[faintIndex];
        const row = star ? brightRows[star.id] : faintRows[faintIndex];
        const [hip, , pc, error] = row ?? [];
        // The map expands π1 and π6 to the same name. Keep the suffix here.
        const bayer = star && STAR_ROWS[star.id][5];
        const name = bayer && /\d/.test(bayer) && star.name === star.designation ?
            `${bayer} ${figure.constellation.genitive}` : star?.name || (hip ? `HIP ${hip}` : 'Unidentified');
        const ly = pc > 0 ? pc * PARSEC / LIGHT_YEAR : null;
        const color = MathUtils.getStarColor(entry?.bv ?? 0.4);
        const unit = [dot(start, west), dot(start, up), dot(start, forward)];
        return { i, name, hip, ly, error, unit, color, mag: entry?.mag ?? 6, faintIndex, id: star?.id };
    });
    const known = points.filter(point => point.ly).sort((a, b) => a.ly - b.ly);
    const middle = known[Math.floor(known.length / 2)]?.ly ?? 1;
    for (const point of points) point.xyz = scale(point.unit, point.ly ?? middle);
    const edges = figure.lines.flatMap(line => line.slice(1).map((node, i) => [corners.indexOf(line[i]), corners.indexOf(node)]));
    return { points, edges, known, pivot: Math.max(...points.map(p => p.xyz[2])) / 2 };
}

/** Perspective at zero degrees, true orthographic scale from the side. */
export function projectFigure({ points, pivot }, yaw, pitch, width, height) {
    const c = Math.cos(yaw * degrees), s = Math.sin(yaw * degrees);
    const u = Math.cos(pitch * degrees), v = Math.sin(pitch * degrees);
    const perspective = Math.max(0, 1 - Math.hypot(yaw, pitch) / 75) ** 2;
    const rotate = ([x, y, z]) => {
        const across = x * c + (z - pivot) * s;
        const away = -x * s + (z - pivot) * c;
        return [across, y * u - away * v, y * v + away * u];
    };
    const rotated = points.map(point => rotate(point.xyz));
    // Keep the near plane behind every point, also in very wide constellations.
    const strength = Math.min(perspective / pivot, -0.999999 / Math.min(-pivot, ...rotated.map(p => p[2])));
    const flat = rotated.map(([x, y, z]) => [x / (1 + z * strength), -y / (1 + z * strength)]);
    const extent = axis => {
        const values = flat.map(v => v[axis]);
        return [Math.min(...values), Math.max(...values)];
    };
    const [left, right] = extent(0);
    const [top, bottom] = extent(1);
    const k = Math.min((width - 58) / Math.max(1e-9, right - left), (height - 84) / Math.max(1e-9, bottom - top));
    const marks = flat.map(([x, y], i) => ({
        ...points[i], x: width / 2 + (x - (left + right) / 2) * k, y: height / 2 + (y - (top + bottom) / 2) * k
    }));
    return { marks, scale: perspective === 0 ? k : null };
}

function draw(canvas, model, yaw, tilt, focus) {
    const width = Math.max(175, canvas.clientWidth), height = Math.max(185, canvas.clientHeight);
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const { marks, scale: k } = projectFigure(model, yaw, tilt, width, height);
    const ctx = canvas.getContext('2d');
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#6f9fe71e';
    ctx.beginPath();
    for (let x = width / 2 % 44; x < width; x += 44) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
    }
    for (let y = height / 2 % 44; y < height; y += 44) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
    }
    ctx.stroke();
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#a5c6fc';
    ctx.fillText(yaw || tilt ? `Turn ${yaw}°  ·  Tilt ${tilt}°` : 'View from the Sun', 13, 22);
    if (k && model.known.length) {
        const ly = 10 ** Math.floor(Math.log10(Math.min(90, width / 5) / k));
        ctx.fillRect(14, height - 19, ly * k, 1);
        ctx.fillText(distance(ly), 22 + ly * k, height - 15);
    }
    for (const [a, b] of model.edges) {
        const p = marks[a], q = marks[b];
        ctx.strokeStyle = p === marks[focus] || q === marks[focus] ? '#83e3ff' : '#80adf9a6';
        ctx.setLineDash(p.ly && q.ly ? [] : [4, 4]);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
    }
    ctx.setLineDash([]);
    const used = [];
    const ordered = [...marks].sort((a, b) => (b.i === focus) - (a.i === focus) || a.mag - b.mag);
    for (const { x, y, i, color, ly, mag } of ordered) {
        const radius = Math.max(2, 4.7 - 0.52 * mag);
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        if (ly) ctx.fill();
        else ctx.stroke();
        ctx.shadowBlur = 0;
        if (i === focus) {
            ctx.strokeStyle = '#94eaff';
            ctx.beginPath();
            ctx.arc(x, y, 10, 0, 2 * Math.PI);
            ctx.stroke();
        }
    }
    for (const { x, y, name, i } of ordered) {
        const w = ctx.measureText(name).width;
        const left = Math.max(6, Math.min(width - w - 6, x - w / 2));
        for (const baseline of [y - 15, y + 23]) {
            if (baseline < 34 || baseline > height - 24 ||
                used.some(t => Math.abs(t.y - baseline) < 17 && left < t.right && left + w + 9 > t.left) ||
                marks.some(m => Math.abs(m.y - baseline + 4) < 13 && m.x > left - 7 && m.x < left + w + 7)) continue;
            used.push({ left, right: left + w + 9, y: baseline });
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#080f20';
            ctx.strokeText(name, left, baseline);
            ctx.fillStyle = focus === i ? '#94eaff' : '#e3edff';
            ctx.fillText(name, left, baseline);
            break;
        }
    }
    const selected = marks[focus];
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94eaff';
    ctx.fillText(`${selected.name} · ${distance(selected.ly)}`, width - 13, height - 15, k ? width * 0.53 : width - 26);
    return marks;
}

export function depth(body, { map, close }, { object = map.selectedObject } = {}) {
    const initial = object?.type === 'constellation' ? object.name : object?.constellation;
    const list = el('select', { 'aria-label': 'Constellation' }, ...FIGURES.map(({ constellation: { name } }) =>
        el('option', { text: name, selected: name === (initial || 'Orion') })));
    const canvas = el('canvas.stars-depth', { 'aria-label': 'Constellation in three dimensions. Drag to rotate or use the sliders below.' });
    const yaw = axisInput('Turn', 180), tilt = axisInput('Tilt', 90);
    const pick = el('select', { 'aria-label': 'Star in this constellation' });
    const info = el('div.stars-note', { role: 'status' });
    const caption = el('p.stars-note');
    const fly = button('Show on sky map', () => {
        const p = model.points[pick.selectedIndex];
        const star = map.findObject({ type: 'star', id: p.id, faintIndex: p.faintIndex });
        if (!star) return;
        close();
        foldOptions();
        if (map.space.active) map.space.leave();
        map.followObject({ ...star, name: p.faintIndex == null ? star.name || p.name : p.name });
        if (p.faintIndex != null && map.zoom < 8) map.zoomToObject();
    });
    let model, marks, drag, frame, sequence = 0, faint;
    const render = () => {
        if (model) marks = draw(canvas, model, +yaw.value, +tilt.value, pick.selectedIndex);
    };
    const select = p => {
        pick.selectedIndex = p.i;
        const id = p.hip && p.name !== `HIP ${p.hip}` ? `HIP ${p.hip} · ` : '';
        info.textContent = id + distance(p.ly) + (p.error ? ` ± ${p.error}%` : '');
        fly.disabled = p.id == null && (p.faintIndex == null || !map.sky.faintStars || !map.sky.available);
        render();
    };
    const turn = (x, y) => {
        cancelAnimationFrame(frame);
        const a = +yaw.value, b = +tilt.value, start = performance.now();
        const step = now => {
            const t = map.animated ? Math.min(1, Math.max(0, (now - start) / 650)) : 1;
            const k = t * t * (3 - 2 * t);
            yaw.value = Math.round(a + k * (x - a));
            tilt.value = Math.round(b + k * (y - b));
            render();
            if (t < 1) frame = requestAnimationFrame(step);
        };
        step(start);
    };
    const load = async () => {
        const token = ++sequence;
        const figure = FIGURES[list.selectedIndex];
        cancelAnimationFrame(frame);
        info.textContent = 'Loading distances…';
        fly.disabled = pick.disabled = true;
        model = marks = drag = null;
        pick.replaceChildren();
        caption.textContent = '';
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        const brightRows = await catalog(false).catch(() => []);
        let faintRows = [], faintStars = [];
        if (figure.lines.flat().some(n => !n.star)) {
            faint ??= faintPositions(map.sky).catch(() => []);
            [faintRows, faintStars] = await Promise.all([catalog(true).catch(() => []), faint]);
        }
        if (sequence !== token) return;
        model = buildFigure(figure, brightRows, faintRows, faintStars);
        for (const p of model.points) pick.append(el('option', { text: `${p.name} · ${distance(p.ly)}` }));
        pick.disabled = false;
        const { known, points } = model;
        caption.textContent = known.length ? `From ${distance(known[0].ly)} to ${distance(known.at(-1).ly)}. ` +
            (known.length < points.length ? 'Hollow stars have no reliable distance here and sit at the median distance for context.' : 'XHIP distances, J2000 directions.') :
            'No distance data loaded. Only the outline is available. Reopen to retry.';
        select(points.find(p => p.id != null && p.id === object?.id) ?? points.reduce((a, b) => a.mag < b.mag ? a : b));
    };
    const presets = el('div.stars-row', {}, button('Sky view', () => turn(0, 0)), button('Side view', () => turn(90, 0)),
        button('Above', () => turn(0, 90)));
    for (const slider of [yaw, tilt]) slider.addEventListener('input', () => { cancelAnimationFrame(frame); render(); });
    list.addEventListener('change', load);
    pick.addEventListener('change', () => select(model.points[pick.selectedIndex]));
    canvas.addEventListener('pointerdown', e => {
        if (!marks || !e.isPrimary) return;
        cancelAnimationFrame(frame);
        drag = { x: e.clientX, y: e.clientY, yaw: +yaw.value, tilt: +tilt.value, id: e.pointerId };
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
        if (drag?.id !== e.pointerId) return;
        yaw.value = drag.yaw + (e.clientX - drag.x) * 180 / canvas.clientWidth;
        tilt.value = drag.tilt - (e.clientY - drag.y) * 140 / canvas.clientHeight;
        render();
    });
    canvas.addEventListener('pointerup', e => {
        if (drag?.id !== e.pointerId || !marks) return;
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) {
            const d = p => Math.hypot(e.offsetX - p.x, e.offsetY - p.y);
            const near = marks.reduce((a, b) => d(a) < d(b) ? a : b);
            if (d(near) < 24) select(near);
        }
        drag = null;
    });
    canvas.addEventListener('lostpointercapture', () => { drag = null; });
    body.append(el('div.stars-figure', {}, el('div.stars-plot', {}, list, canvas, presets),
        el('section.stars-card', {}, el('h3', { text: 'Look beyond the outline' }),
            el('p.stars-note', { text: 'Drag to orbit. Side view puts distance on the horizontal axis. Tap a star to inspect it.' }),
            el('label', {}, 'Turn', yaw), el('label', {}, 'Tilt', tilt), pick, info, fly, caption)));
    const observer = window.ResizeObserver && new ResizeObserver(render);
    observer?.observe(canvas);
    load();
    return () => { sequence++; observer?.disconnect(); cancelAnimationFrame(frame); };
}
