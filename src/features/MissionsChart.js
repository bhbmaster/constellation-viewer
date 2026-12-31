// Orthographic plot. Each axis shares one scale so distances remain comparable.
import { sample } from './MissionsModel.js';
import { KM } from '../utils/Units.js';

const TAU = 2 * Math.PI;

function disc(ctx, x, y, radius, fill) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
}

function world(ctx, [x, y], name, radius) {
    const palette = {
        Earth: ['#c5f3ff', '#276ce0', '#081844'],
        Moon: ['#eeeef6', '#9697b1', '#242842'],
        Sun: ['#fffce2', '#ffcb72', '#fd802b']
    }[name];
    const halo = ctx.createRadialGradient(x, y, radius, x, y, radius * 3.6);
    halo.addColorStop(0, palette[1] + '66');
    halo.addColorStop(1, palette[1] + '00');
    disc(ctx, x, y, radius * 3.6, halo);
    const light = ctx.createRadialGradient(x - radius * .36, y - radius * .36, 0, x, y, radius);
    light.addColorStop(0, palette[0]);
    light.addColorStop(.64, palette[1]);
    light.addColorStop(1, palette[2]);
    disc(ctx, x, y, radius, light);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d0ddf7';
    ctx.fillText(name, x, y + radius + 16);
}

function scaleBar(ctx, scale, maxWidth, height, units) {
    const max = maxWidth / scale;
    const power = 10 ** Math.floor(Math.log10(max));
    const value = [5, 2, 1].find(k => k * power <= max) * power;
    const x = 14, y = height - 16;
    ctx.fillStyle = '#acc3dd';
    ctx.fillRect(x, y, value * scale, 1);
    for (const end of [x, x + value * scale]) ctx.fillRect(end, y - 3, 1, 7);
    ctx.textAlign = 'left';
    ctx.fillText(value.toLocaleString('en-US', { maximumSignificantDigits: 3 }) + ' ' + units, x, y - 8);
}

function bounds(path, vertical, origin, center, zoom) {
    let xmin = origin ? 0 : Infinity, xmax = -xmin;
    let ymin = xmin, ymax = xmax;
    for (const row of path) {
        xmin = Math.min(xmin, row[1]);
        xmax = Math.max(xmax, row[1]);
        ymin = Math.min(ymin, row[vertical]);
        ymax = Math.max(ymax, row[vertical]);
    }
    return {
        x: zoom > 1 ? center[1] : (xmin + xmax) / 2, y: zoom > 1 ? center[vertical] : (ymin + ymax) / 2,
        width: (xmax - xmin) / zoom, height: (ymax - ymin) / zoom
    };
}

function route(ctx, path, project, time, at, tint, tail) {
    // Only the most recent orbit is highlighted on repeating tracks.
    ctx.beginPath();
    for (const row of path) ctx.lineTo(...project(row));
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#7698c04d';
    ctx.stroke();
    ctx.beginPath();
    for (const row of path) {
        if (row[0] > time) break;
        if (row[0] >= time - tail) ctx.lineTo(...project(row));
    }
    ctx.lineTo(...at);
    ctx.strokeStyle = tint;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    ctx.stroke();
}

function beacon(ctx, [x, y], color) {
    disc(ctx, x, y, 13, color + '33');
    disc(ctx, x, y, 8, '#040d22');
    disc(ctx, x, y, 6, color);
    disc(ctx, x, y, 3, '#ffffff');
}

function label(ctx, [x, y], text, color, w, h, occupied) {
    const width = ctx.measureText(text).width;
    for (const right of [x < w / 2, x >= w / 2]) {
        const left = right ? x + 19 : x - 19 - width;
        if (left < 8 || left + width > w - 8 || y < 40 || y > h - 35) continue;
        if (occupied.some(([a, b, r]) => y > b - 18 && y < b + 18 && left < a + r && left + width > a)) continue;
        occupied.push([left - 9, y, width + 18]);
        ctx.textAlign = 'left';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#080f1c';
        ctx.strokeText(text, left, y + 4);
        ctx.fillStyle = color;
        ctx.fillText(text, left, y + 4);
        return;
    }
}

export function plotMission(canvas, mission, point, { side, zoom }) {
    const { kind, origin, events, id } = mission;
    const rover = kind === 'rover', apollo = kind === 'apollo';
    const ctx = canvas.getContext('2d');
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!ctx || w < 100 || h < 100) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = '600 11px system-ui, sans-serif';
    // Turn the plan view a quarter turn when a long outbound route would
    // otherwise be squeezed against the short axis of a landscape screen.
    const turn = origin === 'Sun' && !side && id !== -96 && w > 1.25 * h;
    const rotate = ([t, x, y, z]) => [t, -y, x, z];
    const path = turn ? mission.path.map(rotate) : mission.path;
    if (turn) point = rotate(point);
    const vertical = side ? 3 : 2;
    const frame = bounds(path, vertical, !rover, point, zoom);
    const scale = Math.min((w - 80) / frame.width, (h - 104) / frame.height);
    const project = row => [(row[1] - frame.x) * scale + w / 2, h / 2 - (row[vertical] - frame.y) * scale];
    const at = project(point);
    const tint = rover ? '#ffbf82' : '#6ce4fc';
    if (rover) {
        // A map grid in surveyed coordinates. North is up.
        ctx.fillStyle = '#ffd0ac17';
        const spacing = scale * 1000;
        for (let i = project(path[0])[0] % spacing; i < w; i += spacing) ctx.fillRect(i, 0, 1, h);
        for (let i = project(path[0])[1] % spacing; i < h; i += spacing) ctx.fillRect(0, i, w, 1);
    } else {
        for (let i = 1; i < w * h / 1050; i++) {
            const x = (Math.sin(i * 32.13) * 1353 % 1 + 1) % 1;
            const y = (Math.sin(i * 56.5) * 1831 % 1 + 1) % 1;
            ctx.fillStyle = i % 6 === 0 ? '#b1ccfb90' : '#b1ccfb42';
            ctx.fillRect(w * x, h * y, i % 6 === 0 ? 1.8 : 1, 1);
        }
    }
    const start = [0, 0, 0, 0];
    if (origin && !side) {
        const [x, y] = project(start);
        ctx.strokeStyle = '#81a7dc30';
        ctx.lineWidth = 1;
        const circles = origin === 'Earth' ? [0.00257] : [0.39, 0.72, 1, 1.52, 5.2, 9.58, 19.2, 30];
        for (const orbit of circles) {
            const pixels = orbit * scale;
            if (pixels < 12 || pixels > 3 * w) continue;
            ctx.beginPath();
            ctx.arc(x, y, pixels, 0, TAU);
            ctx.stroke();
        }
    }
    route(ctx, path, project, point[0], at, tint, id === -96 ? 90 : id === -170 ? 365 : Infinity);
    const marks = [];
    for (const [text, time] of events) {
        const event = sample(path, time, rover);
        if (event) {
            const position = project(event);
            disc(ctx, ...position, 3, '#e9d5ac');
            marks.push([text, position]);
        }
    }
    if (apollo) {
        world(ctx, project(start), 'Earth', Math.min(23, w / 14));
        world(ctx, project([0, 1, 0]), 'Moon', 11);
    } else if (rover) {
        disc(ctx, ...project(path[0]), 4, '#ffe2c7');
        scaleBar(ctx, scale, w / 4, h, 'm');
    } else {
        world(ctx, project(start), origin, 10);
        if (origin === 'Earth') scaleBar(ctx, scale * KM, w / 4, h, 'km');
        else scaleBar(ctx, scale, w / 4, h, 'AU');
    }
    beacon(ctx, at, tint);
    const [x, y] = project(start);
    const occupied = [[at[0] - 15, at[1], 30]];
    if (!rover) occupied.push([x - 30, y, 60], [x - 30, y + 25, 60]);
    if (apollo) {
        const [mx, my] = project([0, 1, 0]);
        occupied.push([mx - 26, my, 52], [mx - 26, my + 25, 52]);
    }
    label(ctx, at, id === -170 ? 'Webb' : mission.name, tint, w, h, occupied);
    for (const [text, [a, b]] of marks) {
        if (Math.hypot(a - at[0], b - at[1]) < 20 || a < 6 || a > w - 6) continue;
        if (!rover && Math.hypot(x - a, y - b) < 18) continue;
        if (apollo && text !== 'Oxygen tank failure') continue;
        label(ctx, [a, b], text, '#ecd9bd', w, h, occupied);
    }
    ctx.fillStyle = '#b8cdeb';
    ctx.textAlign = 'left';
    ctx.fillText(rover ? 'N ↑   •   ' + mission.place : apollo ? 'Earth–Moon schematic' :
        origin + ' centered   •   ' + (side ? 'Side view' : 'Ecliptic view'), 14, 23);
}
