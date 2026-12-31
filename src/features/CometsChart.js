// A rotatable orthographic view of each flyby and an optional path on the main map.
import { add, cross, direction, dot, normalize, scale, toSky } from '../utils/Vector.js';
import { LAND } from '../data/Earth.js';
import { axesOfEarth } from '../components/SolarSystem.js';
import { TimeUtils } from '../utils/TimeUtils.js';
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

// Geographic outlines in Earth-fixed coordinates. Use the same UT and viewing
// axes as the flyby so the planet turns with both the clock and the camera.
const continents = LAND.map(outline => outline.map(([lon, lat]) => direction(lon / 15, lat)));
function continentsAt(ctx, ms, right, up) {
    const axes = axesOfEarth(TimeUtils.getDaysSinceJ2000(new Date(ms)));
    const local = axis => axes.map(v => dot(axis, v));
    const east = local(right), north = local(up), front = cross(east, north);
    ctx.fillStyle = '#69b6a1';
    for (const outline of continents) {
        const start = outline.findIndex(point => dot(front, point) >= 0);
        if (start === -1) continue;
        ctx.beginPath();
        let previous;
        for (let i = 0; i < outline.length; i++) {
            const point = outline[(start + i) % outline.length];
            const x = dot(east, point), y = -dot(north, point);
            if (dot(front, point) >= 0) {
                ctx.lineTo(x, y);
                previous = undefined;
            } else {
                // Run the hidden portion along the limb rather than taking
                // a shortcut across the visible face of the planet.
                const angle = Math.atan2(y, x);
                if (previous === undefined) ctx.lineTo(Math.cos(angle), Math.sin(angle));
                else ctx.arc(0, 0, 1, previous, angle, Math.sin(angle - previous) < 0);
                previous = angle;
            }
        }
        ctx.fill();
    }
}

function earth(ctx, at, radius, ms, right, up) {
    const { x, y } = at;
    glow(ctx, at, Math.max(14, radius * 1.65), '#317bcc');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(radius, radius);
    const center = { x: 0, y: 0 };
    circle(ctx, center, 1, '#236bc6');
    if (radius >= 8) {
        continentsAt(ctx, ms, right, up);
        const sun = normalize(scale(earthAt(ms), -1));
        const phase = dot(sun, cross(right, up));
        ctx.rotate(Math.atan2(-dot(sun, up), dot(sun, right)));
        // The terminator is a great circle projected to half an ellipse.
        ctx.fillStyle = '#020b29cd';
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.abs(phase), 1, 0, -TAU / 4, TAU / 4, phase > 0);
        ctx.arc(0, 0, 1, TAU / 4, 3 * TAU / 4);
        ctx.fill();
    } else ctx.rotate(-2.45);
    const light = ctx.createRadialGradient(0.58, 0, 0, 0, 0, 1);
    light.addColorStop(0, radius >= 8 ? '#e5fbff50' : '#e5fbffdf');
    light.addColorStop(0.45, '#62c9ff08');
    light.addColorStop(1, '#0713389e');
    circle(ctx, center, 1, light);
    const rim = ctx.createRadialGradient(0, 0, 0.8, 0, 0, 1.12);
    rim.addColorStop(0, '#54adff00');
    rim.addColorStop(0.54, '#54adff59');
    rim.addColorStop(0.62, '#acfaffee');
    rim.addColorStop(0.73, '#54adff61');
    rim.addColorStop(1, '#338bff00');
    circle(ctx, center, 1.12, rim);
    ctx.restore();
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
        paint.addColorStop(0.35, tint + '93');
        paint.addColorStop(1, tint + '00');
        ctx.fillStyle = paint;
        ctx.beginPath();
        ctx.moveTo(at.x, at.y);
        ctx.quadraticCurveTo(middle.x - dy * spread * 0.6, middle.y + dx * spread * 0.6, tip.x - dy * spread, tip.y + dx * spread);
        ctx.lineTo(tip.x + dy * spread, tip.y - dx * spread);
        ctx.quadraticCurveTo(middle.x + dy * spread * 0.6, middle.y - dx * spread * 0.6, at.x, at.y);
        ctx.fill();
    };
    tail('#ffd5a1', 0.8, 1, 0.17);
    tail('#ffedcb', 0.77, 0.86, 0.058);
    tail('#78cdff', 1, 0, 0.074);
    tail('#dbfaff', 0.96, 0, 0.015);
}

function object(ctx, tail, origin, project, enlarged = false) {
    if (tail) tails(ctx, tail, origin, project);
    const at = project(origin);
    glow(ctx, at, tail ? 19 : 14, tail ? '#7affe1' : ROCK);
    if (tail || !enlarged) return circle(ctx, at, 3.2, '#ffffff');
    // An enlarged marker, not a shape model of the individual asteroid.
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.beginPath();
    for (const [x, y] of [[-6, 1], [-3, -4], [2, -5], [6, -2], [5, 2], [1, 5], [-4, 4]]) ctx.lineTo(x, y);
    ctx.closePath();
    const shade = ctx.createLinearGradient(-3, -4, 3, 4);
    shade.addColorStop(0, '#fff6da');
    shade.addColorStop(0.54, '#df9662');
    shade.addColorStop(1, '#603e35');
    ctx.fillStyle = shade;
    ctx.fill();
    ctx.strokeStyle = '#fee4bc';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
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
    const approach = pointAt(event, nearest).point;
    return { event, arc, orbit, approach, up, right, normal: cross(right, up), yaw: 0, pitch: 0, zoom: 1 };
}

function backdrop(ctx, width, height) {
    const g = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.72);
    g.addColorStop(0, '#112242');
    g.addColorStop(1, '#040918');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    // Low-contrast, fixed speckles, independent of animation time.
    const stars = Math.min(630, width * height / 500);
    for (let i = 1; i < stars; i++) {
        const bright = i % 17 === 0;
        ctx.fillStyle = bright ? (i % 2 ? '#a9e2ffa8' : '#ffd59fa8') : '#bacaff55';
        const size = bright ? 1.55 : 1;
        ctx.fillRect(width * ((i * 0.414214) % 1), height * ((i * i * 0.732051) % 1), size, size);
    }
}

function labels(ctx, width, height, items, trajectory) {
    // Never cover a marker with another body's label during a close pass.
    const boxes = items.map(([, { x, y }, r]) => ({ left: x - r - 3, top: y - r - 3, right: x + r + 3, bottom: y + r + 3 }));
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.strokeStyle = '#060d20';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    for (const [text, { x, y }, radius, color = '#e7f4ff'] of items) {
        if (x < 0 || x > width || y < 0 || y > height) continue;
        const w = ctx.measureText(text).width;
        const center = Math.max(6, Math.min(width - w - 6, x - w / 2));
        const above = y - radius - 8, below = y + radius + 19;
        const options = [[center, above], [center, below], [x + radius + 8, y + 4], [x - radius - 8 - w, y + 4],
            [x - w, above], [x, above], [x - w, below], [x, below]];
        const free = options.filter(([left, yy]) => yy > 36 && yy < height - 50 && left > 4 && left + w < width - 4 &&
            !boxes.some(b => left < b.right && left + w > b.left && yy - 12 < b.bottom && yy + 4 > b.top));
        // Prefer open sky. In a crowded projection allow the orbit to run under a label.
        const place = free.find(([left, yy]) => !trajectory.some(p =>
            p.x > left - 2 && p.x < left + w + 2 && p.y > yy - 14 && p.y < yy + 5)) ?? free[0];
        if (!place) continue;
        const [left, yy] = place;
        boxes.push({ left, right: left + w, top: yy - 12, bottom: yy + 4 });
        ctx.fillStyle = color;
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
    const tags = [[event.name, at, 9, color]];
    if (event.comet) {
        path(ctx, orbit.map(project), '#5294da79', true);
        const sun = project(ZERO);
        glow(ctx, sun, 41, '#f9ab46');
        circle(ctx, sun, 6, '#fff2bd');
        tags.push(['Sun', sun, 8, '#ffe096']);
    }
    path(ctx, [...projected.slice(0, split), at], color);
    path(ctx, [at, ...projected.slice(split)], color + 'ba', true);
    path(ctx, [home, at], '#cde4fc60', true);
    const size = event.comet ? 5 : Math.max(2, EARTH_RADIUS * pixels);
    earth(ctx, home, size, ms, xAxis, yAxis);
    tags.push(['Earth', home, size, '#a7daff']);
    const near = project(view.approach);
    const separation = point => Math.hypot(point.x - near.x, point.y - near.y);
    if (separation(at) > 15 && tags.every(([, location, radius]) => separation(location) > radius + 6)) {
        ctx.save();
        ctx.translate(near.x, near.y);
        ctx.rotate(TAU / 8);
        ctx.fillStyle = '#0b1e38';
        ctx.strokeStyle = '#bad3e9';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-3, -3, 6, 6);
        ctx.strokeRect(-3, -3, 6, 6);
        ctx.restore();
        tags.push(['Closest to Earth', near, 5, '#bad3e9']);
    }
    object(ctx, event.comet && tailVectors(event, ms, current.point), current.point, project, true);
    labels(ctx, w, h, tags, projected);
    ruler(ctx, w, h, pixels, event.comet);
}
