// Small, self-contained illustrations for the timeline and the two experiments.
import { randomStream, sizeGeometry } from './ScaleModels.js';

const TAU = 2 * Math.PI;
const disk = (ctx, x, y, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
};

function glow(ctx, x, y, r, ...colors) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    colors.forEach((color, i) => g.addColorStop(i / colors.length, color));
    g.addColorStop(1, colors.at(-1).slice(0, 7) + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function flare(ctx, x, y, radius, tint) {
    glow(ctx, x, y, radius, '#ffffff', tint + '7d', tint + '20');
    glow(ctx, x, y, radius / 3, '#ffffff', '#ffffff9d', tint + '4d');
    ctx.save();
    ctx.translate(x, y);
    for (let i = 0; i < 2; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.save();
        ctx.scale(1, 0.026);
        glow(ctx, 0, 0, radius * 1.15, '#ffffff', tint + '88');
        ctx.restore();
    }
    ctx.restore();
}

export function sky(ctx, w, h, blue = true) {
    ctx.fillStyle = '#030610';
    ctx.fillRect(0, 0, w, h);
    if (blue) glow(ctx, 0.65 * w, 0.48 * h, 0.6 * w, '#39467c44', '#243d7124');
    const rand = randomStream(2830);
    for (let i = 0; i < w * h / 440; i++) {
        const x = rand() * w, y = rand() * h;
        const size = 0.6 + rand() ** 3;
        if (i % 66 === 0) glow(ctx, x, y, 5, '#aecbffcc', '#4766cb30');
        ctx.fillStyle = i % 5 === 0 ? '#fceead83' : '#c9e2ff85';
        ctx.fillRect(x, y, size, size);
    }
}

export function drawStar(ctx, x, y, r, shade, texture) {
    glow(ctx, x, y, r * 1.65, shade + 'bb', shade + '99', shade + '47', shade + '17');
    disk(ctx, x, y, r, shade);
    if (texture) {
        ctx.globalAlpha = 0.56;
        ctx.drawImage(texture, x - r, y - r, 2 * r, 2 * r);
        ctx.globalAlpha = 1;
    } else {
        const rand = randomStream(410);
        // Render granulation only on the visible part of a magnified surface.
        const right = ctx.canvas.width / ctx.getTransform().a;
        const bottom = ctx.canvas.height / ctx.getTransform().d;
        const left = Math.max(0, x - r), top = Math.max(0, y - r);
        const width = Math.min(right, x + r) - left, height = Math.min(bottom, y + r) - top;
        const grain = Math.min(6, r * 0.024);
        for (let i = 0; i < Math.min(4000, r * 58); i++) {
            const u = left + rand() * width, v = top + rand() * height;
            if ((u - x) ** 2 + (v - y) ** 2 < (r - grain) ** 2) {
                disk(ctx, u, v, grain * rand(), i % 3 ? '#ffd57135' : '#58123022');
            }
        }
    }
    glow(ctx, x, y, r, '#ffffffc0', '#fffee097', '#fff7d75c');
}

/** Orthographic projection. Use the same equirectangular maps as the flight renderer. */
export function textureOf(image, size = 512) {
    const surface = document.createElement('canvas');
    const ctx = surface.getContext('2d');
    surface.width = size * 2;
    surface.height = size;
    ctx.drawImage(image, 0, 0, surface.width, surface.height);
    const source = ctx.getImageData(0, 0, surface.width, surface.height).data;
    surface.width = size;
    const out = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
        const v = (y + 0.5) / size * 2 - 1;
        const row = Math.floor((Math.asin(v) / Math.PI + 0.5) * size);
        for (let x = 0; x < size; x++) {
            const u = (x + 0.5) / size * 2 - 1;
            const z2 = 1 - u * u - v * v;
            if (z2 <= 0) continue;
            const column = Math.floor((Math.atan2(u, Math.sqrt(z2)) / TAU + 0.57) * size * 2);
            const i = (row * 2 * size + column) * 4, j = (y * size + x) * 4;
            for (let k = 0; k < 4; k++) out.data[j + k] = source[i + k];
        }
    }
    ctx.putImageData(out, 0, 0);
    return surface;
}

function body(ctx, x, y, r, item, texture) {
    if (r < 3) {
        // A dashed locator is separate from the tiny object. Never clamp its actual radius.
        ctx.strokeStyle = '#b0deff';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    if (item.kind === 'hole') {
        glow(ctx, x, y, r * 1.6, '#fffbbf', '#ffc077', '#ff903a6d', '#fb563121');
        disk(ctx, x, y, r, '#000000');
    } else if (item.kind === 'star' || item.kind === 'sun') {
        const hue = { 'Sirius A': '#8bcfff', Betelgeuse: '#ec4d25', Sun: '#ffb747' }[item.name];
        drawStar(ctx, x, y, r, hue, texture);
    } else {
        if (texture) ctx.drawImage(texture, x - r, y - r, r * 2, r * 2);
        else disk(ctx, x, y, r, item.kind === 'moon' ? '#ccbeb5' : '#6b95d7');
        const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x - r * 0.4, y - r * 0.4, r * 1.54);
        g.addColorStop(0, '#fffbe339');
        g.addColorStop(0.48, '#f5faff03');
        g.addColorStop(0.83, '#000a20b8');
        g.addColorStop(1, '#000414ee');
        disk(ctx, x, y, r, g);
    }
}

export function drawPair(ctx, w, h, first, second, zoom, textures) {
    sky(ctx, w, h);
    const geometry = sizeGeometry(first.diameter, second.diameter, w, h, zoom);
    const y = h * 0.49;
    for (const [item, x] of [[first, geometry.left], [second, geometry.right]]) {
        body(ctx, x, y, item.diameter * geometry.pixels / 2, item, textures.get(item.texture));
    }
    const ruler = 10 ** Math.floor(Math.log10(0.4 * w / geometry.pixels));
    const extent = ruler * geometry.pixels;
    ctx.fillStyle = '#d6f0ff';
    ctx.fillRect(16, h - 17, extent, 1);
    for (const x of [16, 16 + extent]) ctx.fillRect(x, h - 20, 1, 7);
    ctx.font = '12px system-ui';
    ctx.fillText(ruler.toLocaleString('en-US') + ' km', 16, h - 25);
    return geometry.pixels;
}

/** Shared linear scale with space reserved for the numbered position markers. */
export function drawLineup(ctx, w, h, items, textures) {
    sky(ctx, w, h);
    const total = items.reduce((sum, item) => sum + item.diameter, 0);
    const pixels = Math.min(w * 0.44 / total, h * 0.65 / items.at(-1).diameter);
    const gap = (w - pixels * total) / items.length;
    const y = h * 0.45;
    let left = 0;
    items.forEach((item, i) => {
        const r = pixels * item.diameter / 2;
        const x = left + gap / 2 + r;
        body(ctx, x, y, r, item, textures.get(item.texture));
        ctx.fillStyle = '#9fd7ff55';
        ctx.fillRect(x - 0.5, y + Math.max(12, r + 3), 1, h - y - Math.max(12, r + 3) - 33);
        disk(ctx, x, h - 19, 11, '#2a4768');
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = 'bold 12px system-ui';
        ctx.fillText(i + 1, x, h - 15);
        ctx.textAlign = 'start';
        left += gap + 2 * r;
    });
}

export function drawEncounter(ctx, w, h, frame, angle) {
    sky(ctx, w, h);
    const dx = w / 2, dy = h / 2;
    const c = Math.cos(angle), s = Math.sin(angle);
    let scale = Math.min(w / 7.6, h / 5.2);
    for (const i of [0, 2]) {
        const x = c * frame[i] - s * frame[i + 1], y = s * frame[i] + c * frame[i + 1];
        scale = Math.min(scale, dx / (Math.abs(x) + 0.7), dy / (Math.abs(y) + 0.7));
    }
    const cos = c * scale, sin = s * scale;
    ctx.globalCompositeOperation = 'lighter';
    for (let g = 0; g < 4; g += 2) {
        const tint = g ? '#ffad79' : '#8fabff';
        for (let i = g; i < frame.length; i += 4) {
            const x = dx + cos * frame[i] - sin * frame[i + 1];
            const y = dy + sin * frame[i] + cos * frame[i + 1];
            if (i < 4) {
                glow(ctx, x, y, scale * 1.2, '#ffebdfcc', tint + '33', tint + '0e');
                glow(ctx, x, y, scale * 0.27, '#fff7dc', tint + '76');
            } else {
                ctx.fillStyle = tint + '0e';
                ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
                ctx.fillStyle = i % 3 ? tint + 'ab' : '#fff3dbbb';
                const s = i % 7 === 0 ? 1.9 : 1;
                ctx.fillRect(x - s / 2, y - s / 2, s, s);
            }
        }
    }
    ctx.globalCompositeOperation = 'source-over';
}

export function drawFlash(ctx, w, h, magnitude) {
    sky(ctx, w, h);
    const power = Math.min(1, Math.max(0.01, (2 - magnitude) / 24));
    const x = w * 0.61, y = h * 0.38;
    const atmosphere = ctx.createLinearGradient(0, 0, 0, h);
    atmosphere.addColorStop(0, '#080c2000');
    atmosphere.addColorStop(0.65, '#36438c4d');
    atmosphere.addColorStop(0.92, '#eb9ac6cb');
    ctx.fillStyle = atmosphere;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, x, y, power * w, '#bce9ffc0', '#70aeff55');
    flare(ctx, x, y, power ** 2 * h * 0.7, '#d9ecff');
    const rand = randomStream(437);
    for (let layer = 0; layer < 3; layer++) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i < w + 3; i += 2) {
            const t = i / w;
            const lift = Math.abs(t - 0.54) * 0.23 + Math.sin(17 * t + layer) * 0.04 + Math.sin(47 * t) * 0.016 + rand() * 0.018;
            ctx.lineTo(i, h * (0.8 - lift + 0.075 * layer));
        }
        ctx.lineTo(w, h);
        ctx.fillStyle = ['#3b4361', '#19233f', '#060d1f'][layer];
        ctx.fill();
    }
}

// Each timeline stop gets an illustration rather than extrapolating the sky beyond the ephemeris.
export function drawEra(ctx, w, h, scene) {
    const rand = randomStream(3351);
    const x = w / 2, y = h / 2, s = Math.min(w, h);
    if (scene === 'flash') return drawFlash(ctx, w, h, -15);
    sky(ctx, w, h);
    if (scene === 'expansion') {
        ctx.fillStyle = '#210f29';
        ctx.fillRect(0, 0, w, h);
        glow(ctx, x, y, w * 0.78, '#ffdfc3', '#f49865c2', '#933c6764');
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(w / h, 1);
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 1900; i++) {
            const a = rand() * TAU, r = h * 0.7 * rand(), end = r * (1 + rand() * 0.6);
            ctx.strokeStyle = i % 4 ? '#ffbb791f' : '#cfbeff48';
            ctx.beginPath();
            ctx.moveTo(r * Math.cos(a), r * Math.sin(a));
            ctx.lineTo(end * Math.cos(a), end * Math.sin(a));
            ctx.stroke();
        }
        ctx.restore();
    } else if (scene === 'dawn') {
        ctx.fillStyle = '#1d0c25';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 800; i++) {
            glow(ctx, rand() * w, rand() * h, rand() * s * 0.45, rand() > 0.6 ? '#77cdff42' : '#ff9d3c44');
        }
    } else if (scene === 'formation' || scene === 'rings') {
        const diskScene = scene === 'formation';
        const a = diskScene ? w * 0.47 : s * 0.43;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.24);
        const n = diskScene ? 7 : 3;
        for (let i = 0; i < n; i++) {
            const r = a * (0.28 + 0.1 * i);
            const tint = i % 2 ? '#fdb979' : '#ff9c9c';
            for (let j = 0; j < 900; j++) {
                const t = TAU * rand();
                const radius = r * (1 + (rand() - 0.5) * (diskScene ? 0.12 : 0.07));
                const p = Math.cos(t) * radius;
                const q = Math.sin(t) * radius * (diskScene ? 0.33 : 0.7) + (diskScene ? 0 : (i - 1) * s * 0.245);
                ctx.fillStyle = tint + '80';
                ctx.fillRect(p, q, rand() * 2.2, 1);
                if (j % 8 === 0) glow(ctx, p, q, s * 0.04, tint + (diskScene ? '1b' : '40'));
            }
        }
        ctx.restore();
        flare(ctx, x, y, s * (diskScene ? 0.41 : 0.13), '#ffbc84');
    } else if (scene === 'impact') {
        const earth = ctx.createRadialGradient(x, h * 1.45, 0, x, h * 1.45, h * 0.95);
        earth.addColorStop(0, '#071023');
        earth.addColorStop(0.82, '#0c2038');
        earth.addColorStop(0.955, '#215997');
        earth.addColorStop(1, '#8fdbff');
        glow(ctx, x, h * 1.4, h * 1.1, '#4c97fa', '#4c97fa', '#4c97faab');
        disk(ctx, x, h * 1.45, h * 0.95, earth);
        for (let i = 100; i >= 0; i--) {
            const t = i / 100;
            glow(ctx, x + t * s * 0.43, h * (0.5 - t * 0.5), (0.08 - t * 0.056) * s, '#ffedbc77', '#ff5c173a');
        }
        flare(ctx, x, h * 0.5, s * 0.27, '#ff9233');
    } else if (scene === 'giant') {
        drawStar(ctx, x - s * 0.39, y, s * 0.57, '#fc5929');
        disk(ctx, x + s * 0.32, y, s * 0.033, '#a0bce2');
    } else if (scene === 'pair') {
        for (let i = 0; i < 2; i++) {
            const u = w * (0.33 + 0.34 * i), v = h * (0.37 + 0.26 * i);
            const tint = i ? '#ffb38e' : '#84b4ff';
            glow(ctx, u, v, s * 0.44, '#fff7d3', tint + '47', tint + '1b');
            for (let j = 0; j < 3000; j++) {
                const r = rand(), a = r * 6.5 + Math.PI * (j % 2) + (rand() - 0.5) * 0.82;
                ctx.fillStyle = j % 3 ? tint + '88' : '#ffe9c5ad';
                ctx.fillRect(u + s * r * 0.35 * Math.cos(a), v + s * r * 0.23 * Math.sin(a), 1.1, 1.1);
            }
        }
    } else {
        for (let j = 0; j < 50; j++) {
            const u = rand() * w, v = rand() * h;
            flare(ctx, u, v, 4 + rand() ** 4 * s * 0.12, '#a6daff');
        }
        flare(ctx, x, y, s * 0.31, '#a6daff');
    }
}
