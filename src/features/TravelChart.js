// The same galactic axes and procedurally scattered stars used in the main scene.
import { inGalaxy, scatterStars } from '../graphics/GalaxyRenderer.js';
import { el } from '../utils/Dom.js';
import { LIGHT_YEAR } from '../utils/Units.js';
import { distance } from './TravelModel.js';

const EDGE = 72; // thousand light years
const SUN = inGalaxy([0, 0, 0]);
let stars;

export function chartPosition(position, tilt, span) {
    const [x, y, z] = position;
    const height = y * Math.cos(tilt) + z * Math.sin(tilt);
    const reach = Math.hypot(x, height);
    const scale = 125 / Math.max(span, reach);
    return { x: 160 + x * scale, y: 137 - height * scale, outside: reach > span };
}

function marker(ctx, xy, name, color, radius) {
    const { x, y, outside } = xy;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (!name) return;
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#090e22';
    const right = name === 'Core' || x > 220;
    ctx.textAlign = right ? 'right' : 'left';
    const left = x + (right ? -9 : 9);
    const baseline = Math.max(14, y + 4);
    const text = name + (outside ? ' ↗' : '');
    ctx.strokeText(text, left, baseline);
    ctx.fillText(text, left, baseline);
}

export function chart(small = false) {
    const canvas = el('canvas.travel-chart', { width: 640, height: 548, 'aria-label': 'Observer position in the Milky Way' });
    const ctx = canvas.getContext('2d');
    const back = el('canvas', { width: 640, height: 548 });
    const field = back.getContext('2d');
    let last;
    const point = (tilt, span) => position => chartPosition(position, tilt, span);
    function background(tilt, span) {
        const screen = point(tilt, span);
        field.setTransform(2, 0, 0, 2, 0, 0);
        field.clearRect(0, 0, 320, 274);
        field.lineWidth = 0.6;
        field.strokeStyle = '#98baff36';
        const outer = Math.max(0.05, Math.cos(tilt));
        for (const radius of [32, 64, 96, 125]) {
            field.beginPath();
            field.ellipse(160, 137, radius, radius * outer, 0, 0, 2 * Math.PI);
            field.stroke();
        }
        stars ??= scatterStars(14000);
        for (let i = 0; i < stars.length; i += 5) {
            const { x, y, outside } = screen(stars.subarray(i, i + 3));
            if (outside) continue;
            const size = (0.8 + stars[i + 3] * 0.7) * Math.min(1, EDGE / span);
            field.globalAlpha = 0.17 + stars[i + 3] * 0.32;
            field.fillStyle = stars[i + 4] > 0.64 ? '#ffe4b0' : '#96c8fb';
            field.fillRect(x, y, size, size);
        }
        field.globalAlpha = 1;
        field.font = '600 11px system-ui';
        marker(field, screen([0, 0, 0]), small ? null : 'Core', '#f5c2dd', 2.3);
        marker(field, screen(SUN), small ? null : 'Sun', '#ffdf82', small ? 5 : 3.5);
        field.fillStyle = '#a9c2de';
        if (!small) field.fillText(distance(span * LIGHT_YEAR * 1000) + ' radius', 12, 260);
        last = { tilt, span };
    }

    function draw(eye, tilt = 0, span = EDGE, route = null) {
        if (last?.tilt !== tilt || last.span !== span) background(tilt, span);
        const screen = point(tilt, span);
        const location = inGalaxy(eye);
        const here = screen(location);
        ctx.setTransform(2, 0, 0, 2, 0, 0);
        ctx.clearRect(0, 0, 320, 274);
        ctx.drawImage(back, 0, 0, 320, 274);
        if (route) {
            const start = screen(inGalaxy(route.origin));
            const end = screen(inGalaxy(route.destination));
            ctx.beginPath();
            ctx.strokeStyle = '#e0fffccc';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([3, 4]);
            ctx.moveTo(start.x, start.y);
            ctx.lineTo(end.x, end.y);
            ctx.stroke();
            ctx.setLineDash([]);
            marker(ctx, end, null, '#d2abff', 4);
        }
        ctx.font = '700 11px system-ui';
        ctx.lineWidth = small ? 4 : 1.6;
        ctx.strokeStyle = '#86f7ff';
        ctx.beginPath();
        ctx.arc(here.x, here.y, small ? 14 : 9, 0, 2 * Math.PI);
        ctx.stroke();
        marker(ctx, { ...here, y: here.y + (here.y < 231 ? 19 : -19) }, small ? null : 'You', '#86f7ff', 0);
        return { location, outside: here.outside };
    }
    return { canvas, draw };
}
