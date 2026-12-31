// Distances in the orbit view and slingshot view use different units.
// In both, artwork is drawn in CSS pixels so labels stay readable on a phone.
import { KM } from '../utils/Units.js';
import { centerOf } from './GravitySystem.js';

const turn = Math.PI * 2;
const font = '600 12px system-ui, sans-serif';
const noise = i => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
const stars = Array.from({ length: 210 }, (_, i) => [noise(2 * i + 1), noise(2 * i + 2)]);

function circle(ctx, x, y, radius, color, fill = false) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, turn);
    if (fill) {
        ctx.fillStyle = color;
        ctx.fill();
    } else {
        ctx.strokeStyle = color;
        ctx.stroke();
    }
}

function field(canvas) {
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 280;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.font = font;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cfe1ff60';
    for (const [u, v] of stars) {
        const x = u * width, y = v * height;
        ctx.fillRect(x, y, 1.3, 1.3);
        if (u * v > 0.85 || v < 0.05) {
            ctx.fillRect(x - 1.4, y, 4, 1);
            ctx.fillRect(x, y - 1.4, 1, 4);
        }
    }
    return { ctx, width, height };
}

function planet(ctx, x, y, radius, color, name) {
    ctx.save();
    ctx.translate(x, y);
    const star = name?.startsWith('Sun') || name === 'Visitor';
    ctx.shadowColor = color;
    ctx.shadowBlur = star || name === 'Black hole' ? 22 : 8;
    if (name === 'Black hole') {
        circle(ctx, 0, 0, radius, color, true);
        circle(ctx, 0, 0, radius * 0.85, '#02030a', true);
    } else {
        const shade = ctx.createRadialGradient(-radius * 0.4, -radius * 0.4, 0, 0, 0, radius);
        shade?.addColorStop(0, '#fffcf1');
        shade?.addColorStop(0.52, color);
        shade?.addColorStop(1, star ? '#ff842b' : '#202541');
        circle(ctx, 0, 0, radius, shade, true);
    }
    if (name === 'Saturn' || name === 'Black hole') {
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * 1.85, radius * 0.3, -0.4, 0, turn);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
    }
    ctx.restore();
}

export const scaleOf = (width, height, extent) => Math.min(width, height) * 0.465 / extent;

export function drawSystem(canvas, system, marker, original) {
    const { ctx, width, height } = field(canvas);
    const { bodies, extent, mode } = system;
    const cx = width / 2, cy = height / 2;
    const scale = scaleOf(width, height, extent);
    const host = centerOf(system);
    ctx.setLineDash([3, 5]);
    circle(ctx, cx, cy, extent * scale, '#96baff61');
    for (const r of system.guides) circle(ctx, cx, cy, r * scale, '#9dbaf535');
    ctx.setLineDash([]);
    const trails = (model, ghost) => {
        const origin = centerOf(model);
        ctx.save();
        if (ghost) ctx.setLineDash([2, 4]);
        ctx.lineWidth = ghost ? 1.5 : 1.3;
        for (const p of [...model.paths, ...model.bodies]) {
            if (p === origin) continue;
            ctx.beginPath();
            for (const [x, y] of p.trail) ctx.lineTo(cx + scale * x, cy - scale * y);
            if (p.x != null) {
                const x = cx + (p.x - origin.x) * scale, y = cy - (p.y - origin.y) * scale;
                ctx.lineTo(x, y);
                if (ghost) {
                    ctx.moveTo(x + 7, y);
                    ctx.arc(x, y, 7, 0, turn);
                }
            }
            ctx.strokeStyle = ghost ? '#ebf2ffb3' : p.color + 'ab';
            ctx.stroke();
        }
        ctx.restore();
    };
    trails(system, false);
    if (system.pair) {
        ctx.fillStyle = '#fff9';
        ctx.fillRect(cx - 5, cy, 10, 1);
        ctx.fillRect(cx, cy - 5, 1, 10);
    }
    if (marker) {
        const r = marker.distance * scale;
        const x = cx + r * Math.cos(marker.angle), y = cy - r * Math.sin(marker.angle);
        ctx.setLineDash([3, 4]);
        circle(ctx, cx, cy, r, '#74fdda99');
        ctx.setLineDash([]);
        circle(ctx, x, y, 8, '#74fdda');
        ctx.fillStyle = '#74fdda';
        ctx.fillRect(x - 4, y - 0.7, 8, 1.4);
        ctx.fillRect(x - 0.7, y - 4, 1.4, 8);
    }
    const dots = bodies.map(p => {
        const x = cx + (p.x - host.x) * scale, y = cy - (p.y - host.y) * scale;
        let radius = p === host ? Math.min(13, scale * 0.18) : Math.max(4, 5 + 1.35 * Math.log10(p.mass));
        if (mode === 'giant' || mode === 'deflect') radius = Math.max(radius, p.radius * scale);
        if (mode === 'twins') radius = 10;
        return { p, x, y, radius };
    });
    const labels = dots.map(({ x, y, radius }) => ({
        left: x - radius, right: x + radius, top: y - radius, bottom: y + radius
    }));
    for (const { p, x, y, radius } of dots) {
        if (p.name === 'Comet') {
            // A symbolic ion tail always points away from the Sun.
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(Math.atan2(y - cy, x - cx));
            const tail = Math.min(65, 38 / Math.hypot(p.x - host.x, p.y - host.y));
            const gradient = ctx.createLinearGradient(0, 0, tail, 0);
            gradient?.addColorStop(0, '#c0ffecbd');
            gradient?.addColorStop(1, '#83e6ff00');
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.moveTo(0, -2);
            ctx.lineTo(tail, -8);
            ctx.lineTo(tail, 8);
            ctx.lineTo(0, 2);
            ctx.fill();
            ctx.restore();
        }
        planet(ctx, x, y, radius, p.color, p.name);
    }
    if (original) trails(original, true);
    for (const { p, x, y, radius } of dots) {
        const w = ctx.measureText(p.name).width;
        const centered = Math.min(width - w - 4, Math.max(4, x - w / 2));
        for (const [left, bottom] of [[centered, y - radius - 6], [centered, y + radius + 16],
            [x + radius + 6, y + 4], [x - radius - 6 - w, y + 4]]) {
            const top = bottom - 12, right = left + w;
            if (top < 2 || bottom > height - 3 || left < 2 || right > width - 2) continue;
            if (labels.some(l => top < l.bottom + 3 && bottom > l.top - 3 && left < l.right + 3 && right > l.left - 3)) continue;
            labels.push({ left, right, top, bottom });
            ctx.fillStyle = p.color;
            ctx.fillText(p.name, left, bottom);
            break;
        }
    }
    ctx.fillStyle = '#b7c9ed';
    ctx.fillText(extent < 0.01 ? Math.round(extent / KM).toLocaleString('en-US') + ' km' : extent + ' AU', 10, height - 10);
}

export function drawLaunch(canvas, level, angle, speed, path) {
    const { ctx, width, height } = field(canvas);
    const { start, gate, planet: giant } = level;
    const s = Math.min(width / 100, height / 72);
    ctx.save();
    ctx.translate((width - 100 * s) / 2, (height - 72 * s) / 2);
    const probe = path.at(-1);
    const t = probe?.t ?? 0;
    const gx = (giant.x + t * giant.vx) * s, gy = (giant.y + t * giant.vy) * s;
    for (const r of [1.5, 2, 2.5]) circle(ctx, gx, gy, giant.radius * s * r, '#ffae651f');
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(giant.x * s, giant.y * s);
    ctx.lineTo((giant.x + 8 * giant.vx) * s, (giant.y + 8 * giant.vy) * s);
    ctx.strokeStyle = '#f7be81cc';
    ctx.stroke();
    ctx.setLineDash([]);
    planet(ctx, gx, gy, giant.radius * s, '#ffab62');
    ctx.lineWidth = 2;
    circle(ctx, gate.x * s, gate.y * s, gate.radius * s, '#71ffcc');
    circle(ctx, gate.x * s, gate.y * s, gate.radius * s, '#71ffcc27', true);
    circle(ctx, gate.x * s, gate.y * s, 2, '#71ffcc', true);
    ctx.fillStyle = '#71ffcc';
    ctx.textAlign = 'center';
    ctx.fillText('Gate', gate.x * s, (gate.y + (gate.y < 36 ? gate.radius + 5 : -gate.radius - 2)) * s);
    ctx.strokeStyle = '#96dfff';
    ctx.beginPath();
    ctx.moveTo(start.x * s, start.y * s);
    if (probe) {
        for (const p of path) ctx.lineTo(p.x * s, p.y * s);
        ctx.stroke();
    } else {
        ctx.translate(start.x * s, start.y * s);
        ctx.rotate(-angle * Math.PI / 180);
        const len = speed * s * 0.85;
        ctx.lineTo(len, 0);
        ctx.lineTo(len - 7, 4);
        ctx.moveTo(len, 0);
        ctx.lineTo(len - 7, -4);
        ctx.stroke();
    }
    ctx.restore();
    const point = probe ?? start;
    planet(ctx, (width - 100 * s) / 2 + point.x * s, (height - 72 * s) / 2 + point.y * s, 5, '#72dfff');
}
