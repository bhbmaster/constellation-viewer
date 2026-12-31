// A rotatable orthographic view of each flyby and an optional path on the main map.
import { add, cross, dot, normalize, scale, toSky } from '../utils/Vector.js';
import { KM } from '../utils/Units.js';
import { DAY, EARTH_RADIUS, earthAt, pointAt, stateAt, tailVectors } from './CometsOrbit.js';

const TAU = Math.PI * 2;
const BLUE = '#7edbff';
const ROCK = '#ffbb80';
const ZERO = [0, 0, 0];

function circle(ctx, { x, y }, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
}

function glow(ctx, at, radius, tint) {
    const paint = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius);
    paint.addColorStop(0, tint);
    paint.addColorStop(0.28, tint + '77');
    paint.addColorStop(1, tint + '00');
    circle(ctx, at, radius, paint);
}

function earth(ctx, at, radius) {
    const { x, y } = at;
    glow(ctx, at, radius * 2.3, '#317bcc');
    const paint = ctx.createRadialGradient(x - radius * 0.5, y - radius * 0.4, 0, x, y, radius);
    paint.addColorStop(0, '#e0feff');
    paint.addColorStop(0.58, '#3484d4');
    paint.addColorStop(0.94, '#102d6b');
    paint.addColorStop(1, '#85d5ff');
    circle(ctx, at, radius, paint);
}

/** A straight blue plasma tail and a second, wider fan swept back by the comet's motion. */
function tails(ctx, { ion, drift }, origin, project) {
    const at = project(origin);
    const tail = (tint, outward, bend, width) => {
        const tip = project(add(origin, add(scale(ion, outward), scale(drift, bend))));
        const middle = project(add(origin, scale(ion, outward / 2)));
        if (!tip || !middle) return;
        const dx = tip.x - at.x, dy = tip.y - at.y;
        const size = Math.hypot(dx, dy);
        if (size < 2) return;
        const spread = Math.min(1.5, 230 / size) * width;
        const paint = ctx.createLinearGradient(at.x, at.y, tip.x, tip.y);
        paint.addColorStop(0, tint + 'cf');
        paint.addColorStop(0.35, tint + '6a');
        paint.addColorStop(1, tint + '00');
        ctx.fillStyle = paint;
        ctx.beginPath();
        ctx.moveTo(at.x, at.y);
        ctx.quadraticCurveTo(middle.x, middle.y, tip.x - dy * spread, tip.y + dx * spread);
        ctx.lineTo(tip.x + dy * spread, tip.y - dx * spread);
        ctx.quadraticCurveTo(middle.x, middle.y, at.x, at.y);
        ctx.fill();
    };
    tail('#ffd5a1', 0.8, 1, 0.17);
    tail('#78cdff', 1, 0, 0.056);
    tail('#dbfaff', 0.96, 0, 0.015);
}

function object(ctx, tail, origin, project) {
    if (tail) tails(ctx, tail, origin, project);
    const at = project(origin);
    glow(ctx, at, tail ? 18 : 11, tail ? '#7affe1' : ROCK);
    circle(ctx, at, 3.2, '#ffffff');
}

/** Break the path where it crosses the back of the sky globe. */
function path(ctx, points, color, dashed = false) {
    ctx.beginPath();
    let previous;
    for (const at of points) {
        if (at) {
            if (previous) ctx.lineTo(at.x, at.y);
            else ctx.moveTo(at.x, at.y);
        }
        previous = at;
    }
    ctx.setLineDash(dashed ? [3, 5] : []);
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 1.2 : 1.8;
    ctx.stroke();
    ctx.setLineDash([]);
}

/** Project a body into the regular sky when the user opts into an encounter. */
export function showTrack(map, event) {
    const arc = event.rows.map(([x, y, z]) => toSky([x, y, z]));
    let last, current, tail;
    return () => {
        const ms = map.currentDate.getTime();
        if (ms !== last) {
            last = ms;
            current = pointAt(event, ms);
            tail = current && event.comet && tailVectors(event, ms, current.point);
        }
        if (!current) return;
        const { ctx, project } = map;
        const at = project(current.sky.ra, current.sky.dec);
        const color = event.comet ? BLUE : ROCK;
        ctx.save();
        path(ctx, arc.map(({ ra, dec }) => project(ra, dec)), color + '99', true);
        if (at) {
            object(ctx, tail, current.geocentric, v => {
                const { ra, dec } = toSky(v);
                return project(ra, dec);
            });
            map.addLabel(event.name, at.x, at.y - 15, {
                font: 'bold 13px system-ui', color, align: 'center', priority: -1, fallbackY: at.y + 26
            });
        }
        ctx.restore();
    };
}

// Show the bending of the asteroid path in its encounter plane. On the first
// frame, the closest point lies directly above Earth's center.
export function chart(event, nearest) {
    const hit = stateAt(event, nearest);
    const up = event.comet ? [0, 0.917482, 0.397777] : normalize(hit.position);
    const right = event.comet ? [1, 0, 0] : normalize(cross(up, cross(hit.velocity, up)));
    const arc = event.rows.map((_, i) => pointAt(event, event.start + i * event.step).point);
    const orbit = event.comet ? Array.from({ length: 121 }, (_, i) => earthAt(nearest + 365.256 * DAY * i / 120)) : [];
    return { event, arc, orbit, up, right, normal: cross(right, up), yaw: 0, pitch: 0, zoom: 1 };
}

function backdrop(ctx, width, height) {
    const g = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.72);
    g.addColorStop(0, '#112242');
    g.addColorStop(1, '#040918');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    // Low-contrast, fixed speckles, independent of animation time.
    for (let i = 0; i < 240; i++) {
        ctx.fillStyle = i % 7 ? '#9db3ff40' : '#adcfff80';
        ctx.fillRect(width * ((i * 0.414214) % 1), height * ((i * i * 0.732051) % 1), 1, 1);
    }
}

function labels(ctx, width, height, items) {
    // Never cover a marker with another body's label during a close pass.
    const boxes = items.map(([, { x, y }, r]) => ({ left: x - r - 3, top: y - r - 3, right: x + r + 3, bottom: y + r + 3 }));
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = '#e7f4ff';
    ctx.strokeStyle = '#060d20';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    for (const [text, { x, y }, radius] of items) {
        if (x < 0 || x > width || y < 0 || y > height) continue;
        const w = ctx.measureText(text).width;
        const center = Math.max(6, Math.min(width - w - 6, x - w / 2));
        const options = [[center, y - radius - 8], [center, y + radius + 19],
            [x + radius + 8, y + 4], [x - radius - 8 - w, y + 4]];
        const place = options.find(([left, yy]) => yy > 36 && yy < height - 50 && left > 4 && left + w < width - 4 &&
            !boxes.some(b => left < b.right && left + w > b.left && yy - 12 < b.bottom && yy + 4 > b.top));
        if (!place) continue;
        const [left, yy] = place;
        boxes.push({ left, right: left + w, top: yy - 12, bottom: yy + 4 });
        ctx.strokeText(text, left, yy);
        ctx.fillText(text, left, yy);
    }
}

function ruler(ctx, w, h, pixels, comet) {
    const units = comet ? 1 : KM;
    const max = Math.min(100, w * 0.27) / (units * pixels);
    const power = 10 ** Math.floor(Math.log10(max));
    const value = [5, 2, 1].find(n => n * power <= max) * power;
    const span = value * units * pixels;
    ctx.fillStyle = '#adc4e4';
    ctx.fillRect(14, h - 14, span, 1);
    for (const x of [14, 14 + span]) ctx.fillRect(x, h - 17, 1, 7);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(value.toLocaleString('en-US') + (comet ? ' AU' : ' km'), 14, h - 22);
}

export function drawChart(canvas, view, ms, current) {
    const { event, right, up, normal, yaw, pitch, zoom, arc, orbit } = view;
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
    if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    backdrop(ctx, w, h);
    const xAxis = add(scale(right, Math.cos(yaw)), scale(normal, Math.sin(yaw)));
    const yAxis = add(scale(up, Math.cos(pitch)), scale(cross(xAxis, up), Math.sin(pitch)));
    const extents = [...orbit, ...arc, ZERO];
    const limits = axis => {
        const values = extents.map(point => dot(axis, point));
        const lo = Math.min(...values), hi = Math.max(...values);
        return [(lo + hi) / 2, hi - lo];
    };
    const [cx, dx] = limits(xAxis), [cy, dy] = limits(yAxis);
    const radius = event.comet ? 0.35 : EARTH_RADIUS * 4;
    const fit = Math.min(w * 0.82 / Math.max(radius, dx), (h - 110) / Math.max(radius, dy));
    // Zoom toward the visitor so that it stays visible even at the ends of a path.
    const pixels = fit * zoom;
    const follow = Math.max(0, Math.min(1, 2 * (zoom - 1)));
    const centerX = cx + follow * (dot(xAxis, current.point) - cx);
    const centerY = cy + follow * (dot(yAxis, current.point) - cy);
    const project = v => ({
        x: w / 2 + pixels * (dot(xAxis, v) - centerX),
        y: h / 2 - 9 - pixels * (dot(yAxis, v) - centerY)
    });
    const at = project(current.point), home = project(current.earth);
    const color = event.comet ? BLUE : ROCK;
    const split = Math.ceil((ms - event.start) / event.step);
    const projected = arc.map(project);
    const tags = [[event.name, at, 8]];
    if (event.comet) {
        path(ctx, orbit.map(project), '#5294da79', true);
        const sun = project(ZERO);
        glow(ctx, sun, 41, '#f9ab46');
        circle(ctx, sun, 6, '#fff2bd');
        tags.push(['Sun', sun, 8]);
    }
    path(ctx, [...projected.slice(0, split), at], color);
    path(ctx, [at, ...projected.slice(split)], color + 'ba', true);
    path(ctx, [home, at], '#cde4fc60', true);
    const size = event.comet ? 5 : Math.max(2, EARTH_RADIUS * pixels);
    earth(ctx, home, size);
    tags.push(['Earth', home, size]);
    object(ctx, event.comet && tailVectors(event, ms, current.point), current.point, project);
    labels(ctx, w, h, tags);
    ruler(ctx, w, h, pixels, event.comet);
}
