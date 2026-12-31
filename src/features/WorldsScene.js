// A face-on orbital diagram and an imagined visit. The same drawing surface serves both.
import { createGlobe } from './WorldsGlobe.js';
import { orbitAt, TURN } from './WorldsModel.js';

const ink = '#d5e3ff';
const teal = '#81f3d2';
const palette = ['#ceb092', '#a8bdff', '#f7b377', '#9fddf0', '#e7bfee', '#f2d48d', '#8adabb', '#c9def8'];

export const planetLabel = planet => /\.\d+$/.exec(planet.name)?.[0] ?? planet.name.split(' ').pop();

function glow(ctx, x, y, radius, color) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function disk(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TURN);
    ctx.fill();
}

function stars(ctx, w, h) {
    let seed = 149;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    ctx.fillStyle = '#030718';
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.15, h * 0.25, w * 0.65, '#293e7950');
    glow(ctx, w * 0.86, h * 0.94, w * 0.68, '#37287168');
    ctx.fillStyle = ink;
    for (let i = 0; i < 240; i++) {
        ctx.globalAlpha = random() * 0.6;
        const size = random() * 1.15 + 0.25;
        ctx.fillRect(random() * w, random() * h, size, size);
    }
    ctx.globalAlpha = 1;
}

function orbits(ctx, w, h, state) {
    const { system, planet, compressed, days, bearing, tilt } = state;
    const { zone, planets } = system;
    const limit = Math.max(...planets.map(p => p.far), zone?.outer || 0) || 1;
    const inner = Math.min(...planets.map(p => p.near || limit), zone?.inner || limit);
    const max = Math.max(1, Math.min(w, h) * 0.5 - 30);
    const radius = r => max * (compressed ? Math.log1p(3 * r / inner) / Math.log1p(3 * limit / inner) : r / limit);
    const x = w / 2, y = h / 2;
    const squash = Math.cos(tilt);
    if (zone) {
        const ring = r => ctx.ellipse(x, y, radius(r), radius(r) * squash, 0, 0, TURN);
        ctx.beginPath();
        ring(zone.outer);
        ring(zone.inner);
        ctx.fillStyle = '#26ddb829';
        ctx.fill('evenodd');
        ctx.beginPath();
        ring(zone.outer);
        ctx.strokeStyle = '#60ddbd66';
        ctx.stroke();
        ctx.beginPath();
        ring(zone.inner);
        ctx.stroke();
    }

    const starColor = system.temperature && system.temperature < 4000 ? '#ff935d' : system.temperature > 6500 ? '#d0eaff' : '#ffdc94';
    glow(ctx, x, y, 68, starColor + '55');
    glow(ctx, x, y, 26, starColor + 'aa');
    disk(ctx, x, y, 9, starColor);
    disk(ctx, x - 1, y - 1, 6, '#fffbec');

    const marks = [];
    planets.forEach((p, i) => {
        if (!p.axis) return;
        const angle = bearing + i * 1.14;
        const cosine = Math.cos(angle), sine = Math.sin(angle);
        const { axis, eccentricity: e } = p;
        const minor = axis * Math.sqrt(1 - e * e);
        // Apply compression after placing the focus at the star so the orbital path
        // and the habitable zone remain comparable at every point, even for high e.
        const at = anomaly => {
            const dx = axis * (Math.cos(anomaly) - e), dy = minor * Math.sin(anomaly);
            const length = Math.hypot(dx, dy);
            const scale = radius(length) / length;
            return [x + (cosine * dx - sine * dy) * scale, y + (sine * dx + cosine * dy) * scale * squash];
        };
        ctx.beginPath();
        for (let j = 0; j <= 128; j++) ctx.lineTo(...at(TURN * j / 128));
        ctx.lineWidth = p === planet ? 1.6 : 1;
        ctx.strokeStyle = p === planet ? '#b6deff' : '#849ac880';
        if (p.projected) ctx.setLineDash([3, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        const [px, py] = at(orbitAt(p, days, (i * 1.38 + 0.36) % TURN));
        marks.push({ x: px, y: py, planet: p, color: palette[i % palette.length] });
    });
    ctx.lineWidth = 1;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const mark of marks.sort((a, b) => Number(a.planet === planet) - Number(b.planet === planet))) {
        const { planet: p, x: px, y: py, color } = mark;
        const r = Math.min(9, 3 + Math.sqrt(p.radius || 1) * 1.4);
        if (p === planet) {
            glow(ctx, px, py, 24, '#99dfffaa');
            ctx.beginPath();
            ctx.arc(px, py, r + 4, 0, TURN);
            ctx.strokeStyle = '#cbe8ff';
            ctx.stroke();
        }
        disk(ctx, px, py, r + 1, '#0a1224');
        disk(ctx, px, py, r, color);
        disk(ctx, px - r * 0.3, py - r * 0.3, r * 0.38, '#ffffff66');
        const label = planetLabel(p);
        const labelY = py < 40 ? py + r + 19 : py - r - 8;
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#030718';
        ctx.strokeText(label, px, labelY, 48);
        ctx.fillStyle = p === planet ? 'white' : ink;
        ctx.fillText(label, px, labelY, 48);
        ctx.lineWidth = 1;
    }
    return marks;
}

/** Pointer gestures change the view. An ordinary tap chooses a planet. */
export function createScene(canvas, onPick) {
    const ctx = canvas.getContext('2d');
    const state = { bearing: -0.7, tilt: 0.55, rotation: 0, days: 0 };
    let marks = [], drag = null, globe = null;
    let frame = 0, last = 0;
    const draw = () => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!state.planet || !w || !h || !ctx) return;
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
            canvas.width = Math.round(w * ratio);
            canvas.height = Math.round(h * ratio);
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        stars(ctx, w, h);
        if (state.visit) {
            marks = [];
            globe ??= createGlobe(state.planet);
            glow(ctx, 0, 0, w * 0.7, '#ffd9a928');
            globe(ctx, w / 2, h / 2, Math.min(w, h) * 0.37, state.rotation);
        } else marks = orbits(ctx, w, h, state);
        ctx.font = '500 11px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = state.visit ? ink : teal;
        const description = state.compressed ? 'Compressed distances' : 'Linear distances';
        ctx.fillText(state.visit ? 'Imagined appearance' : description, 12, h - 12);
        if (!state.visit && state.planet.period && !state.planet.projected) {
            ctx.textAlign = 'right';
            ctx.fillStyle = ink;
            ctx.fillText('+' + Number(state.days.toPrecision(3)).toLocaleString('en-US') + ' d', w - 12, h - 12);
        }
        ctx.textAlign = 'left';
        ctx.font = '600 14px system-ui, sans-serif';
        ctx.fillStyle = '#e5efff';
        ctx.fillText(state.planet.name, 12, 23, w - 24);
    };
    const tick = time => {
        frame = requestAnimationFrame(tick);
        if (time - last < 1000 / 30) return;
        const dt = last ? Math.min(0.1, (time - last) / 1000) : 0;
        last = time;
        if (drag || document.hidden) return;
        if (state.visit) state.rotation += dt * 0.23;
        else state.days += dt * (state.planet.period || 365.25) / 18;
        draw();
    };
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(draw) : null;
    resize?.observe(canvas);
    canvas.onpointerdown = event => {
        if (drag || event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, tilt: state.tilt, bearing: state.bearing, rotation: state.rotation };
    };
    canvas.onpointermove = event => {
        if (event.pointerId !== drag?.id) return;
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (Math.hypot(dx, dy) < 5 && !drag.moved) return;
        drag.moved = true;
        if (state.visit) state.rotation = drag.rotation + dx * 0.016;
        else {
            state.bearing = drag.bearing + dx * 0.012;
            state.tilt = Math.max(0, Math.min(1.37, drag.tilt + dy * 0.009));
        }
        draw();
    };
    canvas.onpointerup = event => {
        if (event.pointerId !== drag?.id) return;
        const { moved } = drag;
        drag = null;
        if (moved) return;
        const rect = canvas.getBoundingClientRect();
        let best = 19, picked;
        for (const mark of marks) {
            const d = Math.hypot(event.clientX - rect.left - mark.x, event.clientY - rect.top - mark.y);
            if (d <= best) {
                best = d;
                picked = mark.planet;
            }
        }
        if (picked) onPick(picked);
    };
    canvas.onlostpointercapture = canvas.onpointercancel = () => { drag = null; };

    return {
        update(next) {
            if (next.system !== state.system) state.days = 0;
            if (next.planet !== state.planet) globe = null;
            Object.assign(state, next);
            draw();
            cancelAnimationFrame(frame);
            last = 0;
            if (state.playing) frame = requestAnimationFrame(tick);
        },
        close() {
            cancelAnimationFrame(frame);
            resize?.disconnect();
            canvas.onpointerdown = canvas.onpointermove = canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = null;
        }
    };
}
