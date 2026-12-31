// An illustrated alpine viewing site. The sky and shoreline are separate layers
// so that a body can set behind the ridges without redrawing the scenery.
import { randomStream } from './ScaleModels.js';

const WATER = 0.76;
const TAU = Math.PI * 2;
const zoom = fov => Math.tan(28 * Math.PI / 180) / Math.tan(fov * Math.PI / 360);

function light(ctx, x, y, radius, color) {
    const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
    halo.addColorStop(0, color);
    halo.addColorStop(1, color.slice(0, 7) + '00');
    ctx.fillStyle = halo;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function wash(ctx, w, y, height, stops) {
    const color = ctx.createLinearGradient(0, y, 0, y + height);
    for (const [at, shade] of stops) color.addColorStop(at, shade);
    ctx.fillStyle = color;
    ctx.fillRect(0, y, w, height);
}

export function drawNightSky(ctx, w, h, fov = 56) {
    ctx.save();
    wash(ctx, w, 0, h, [
        [0, '#02071a'], [0.37, '#0b1b39'], [0.57, '#223e66'],
        [0.69, '#697b9d'], [WATER, '#dac0b0'], [1, '#314870']
    ]);
    const base = h * WATER;
    const s = Math.min(w, h);
    light(ctx, w * 0.48, base, s * 0.66, '#4098e62e');
    light(ctx, w * 0.31, base + s * 0.09, s * 0.31, '#ff956d9c');

    // Fixed samples for every field angle. Narrowing the lens moves the same
    // stars outwards rather than replacing them with a fresh random sky.
    const z = zoom(fov);
    const rand = randomStream(77086);
    const scatter = () => rand() + rand() + rand() - 1.5;
    ctx.translate(w / 2, h * 0.38);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 560; i++) {
        const t = 3 * (rand() - 0.5);
        const x = (t - 0.19) * w * z;
        const y = h * z * (t * 1.1 + Math.sin(t * 13) * 0.025 + scatter() * 0.095);
        const r = s * Math.sqrt(z) * (0.014 + rand() ** 2 * 0.13);
        if (Math.abs(x) > w / 2 + r || Math.abs(y) > h * 0.38 + r) continue;
        light(ctx, x, y, r, i % 3 ? '#94bfff04' : '#f9a48306');
    }
    const colors = ['#a3cdff', '#ffdbab', '#dee8ff', '#c4ebff', '#fbf7ed'];
    for (let i = 0; i < 11000; i++) {
        const x = (rand() - 0.5) * 2.8;
        const y = i < 7500 ? (rand() - 0.5) * 2.3 : (x + 0.19) * 1.1 + scatter() * 0.13;
        const px = x * w * z, py = y * h * z;
        const radiance = rand(), color = colors[Math.floor(rand() * colors.length)];
        if (Math.abs(px) > w / 2 || Math.abs(py) > h * 0.39) continue;
        const size = (0.36 + 0.91 * radiance ** 6) * Math.min(1.15, s / 1100 + 0.65);
        ctx.globalAlpha = (0.33 + 0.65 * radiance) * Math.min(1, (0.4 - py / h) * 6, 0.51 + z / 2);
        if (radiance > 0.958) light(ctx, px, py, (radiance > 0.991 ? 6 : 3) * size, color + '26');
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px, py, size * 0.72, 0, TAU);
        ctx.fill();
    }
    ctx.restore();
}

// Midpoint displacement preserves the major peaks, adding successively finer
// rock detail to each slope. A different seed gives every layer its own profile.
function ridge(ctx, w, h, heights, color, seed, snow = false) {
    const rand = randomStream(seed);
    const floor = h * WATER;
    const line = heights.map(v => floor - v * h);
    for (let n = line.length - 1; n < w; n *= 2) {
        for (let i = n; i > 0; i--) {
            line[2 * i] = line[i];
            line[2 * i - 1] = (line[i] + line[i - 1]) / 2 + (rand() - 0.5) * h * 0.19 / n ** 0.78;
        }
    }
    const step = w / (line.length - 1);
    ctx.beginPath();
    ctx.moveTo(0, floor + 1);
    line.forEach((y, i) => ctx.lineTo(i * step, y));
    ctx.lineTo(w, floor + 1);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (!snow) return;
    ctx.save();
    ctx.clip();
    // Fine streaks on the sunward faces follow the folds of the rock.
    for (let i = 1; i < line.length; i++) {
        const y = line[i], depth = Math.max(0, floor - y - h * 0.04);
        const slope = line[Math.max(0, i - 8)] - y;
        const streak = depth * (0.05 + rand() * 0.44);
        ctx.fillStyle = slope > 0 ? '#acc4e072' : '#8490bc33';
        ctx.beginPath();
        ctx.moveTo(i * step, y - 1);
        ctx.lineTo(i * step - streak * 0.72, y + streak);
        ctx.lineTo(i * step + 2 * step, y - 1);
        ctx.fill();
    }
    ctx.restore();
}

function pine(ctx, x, y, height, rand) {
    ctx.fillRect(x - height * 0.009, y - height * 0.95, height * 0.018, height);
    ctx.beginPath();
    for (const side of [-1, 1]) {
        ctx.moveTo(x, y - height);
        for (let i = 1; i <= 52; i++) {
            const t = i / 52;
            const width = (0.02 + t ** 0.8 * 0.16) * (0.4 + rand() * 0.6);
            const top = y - height * (1 - t * 0.8);
            ctx.lineTo(x + side * height * width, top + width * height * 0.43);
            ctx.lineTo(x + side * height * width * 0.4, top);
        }
        ctx.lineTo(x, y - height * 0.15);
    }
    ctx.fill();
}

export function drawLandscape(ctx, w, h, fov = 56, objectCanvas) {
    const y = h * WATER;
    const rand = randomStream(1843);
    ctx.save();
    // Let the shoreline widen a little in a narrower view. Preserve the
    // horizon and framing at either end of the camera control.
    const scale = 0.95 + Math.min(2.5, zoom(fov)) * 0.15;
    ctx.translate(w * (1 - scale) / 2, y * (1 - scale));
    ctx.scale(scale, scale);
    const far = [.093, .114, .098, .136, .071, .093, .057, .067, .041, .059, .068, .103, .096, .132, .085, .075, .106];
    const middle = [.128, .093, .074, .05, .062, .045, .027, .044, .013, .037, .033, .04, .057, .052, .078, .097, .104];
    const near = [.081, .049, .042, .029, .008, .017, .023, .009, .006, .014, .021, .018, .032, .025, .042, .074, .087];
    ridge(ctx, w, h, far, '#394973', 400, true);
    ridge(ctx, w, h, middle, '#223257', 105);
    ridge(ctx, w, h, near, '#101d37', 39);
    ctx.restore();
    ctx.save();
    wash(ctx, w, y, h - y, [[0, '#727f96'], [0.23, '#364d71'], [0.58, '#162b4c'], [1, '#071429']]);
    ctx.save();
    ctx.translate(w * (1 - scale) / 2, y * (1 + scale));
    ctx.scale(scale, -scale);
    ctx.globalAlpha = 0.56;
    ridge(ctx, w, h, far, '#34456a', 400);
    ridge(ctx, w, h, middle, '#1b2949', 105);
    ridge(ctx, w, h, near, '#0e1632', 39);
    ctx.restore();
    for (let i = 0; i < w * 2; i++) {
        const t = rand();
        ctx.fillStyle = i % 3 ? '#070b1d29' : '#9dc4e927';
        ctx.fillRect(rand() * w, y + t * (h - y), (0.35 + t * 1.6) * w * rand() * 0.058, 0.3 + t * 0.85);
    }
    for (const center of [0.245, 0.31, 0.62, 0.72]) {
        for (let i = 0; i < 8; i++) {
            const x = w * (center + (rand() - 0.5) * 0.057);
            const strength = (0.35 + rand()) * Math.min(1, h / 540 + 0.12);
            light(ctx, x, y - 2, 4 * strength, '#ff99406a');
            ctx.fillStyle = '#ffe4ad';
            ctx.fillRect(x, y - 2 - rand() * h * 0.005, strength * 1.6, 1);
            ctx.fillStyle = '#ffc77870';
            for (let j = 0; j < 5; j++) ctx.fillRect(x + rand() * 3 - 1.5, y + rand() * h * 0.031, rand() * 2.7, 0.8);
        }
    }
    // Frame the water with dark headlands and a few taller firs.
    for (const side of [1, -1]) {
        ctx.save();
        if (side < 0) {
            ctx.translate(w, 0);
            ctx.scale(-1, 1);
        }
        const width = w * (side > 0 ? 0.32 : 0.265);
        const shore = t => h * (0.85 + 0.17 * t + 0.011 * Math.sin(11 * t + side) + rand() * 0.009);
        ctx.fillStyle = '#040b19';
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i <= 96; i++) ctx.lineTo(width * i / 96, shore(i / 96));
        ctx.lineTo(0, h);
        ctx.fill();
        for (let i = 0; i < 105; i++) {
            const t = rand();
            pine(ctx, width * t, shore(t) + 0.01 * h, h * (0.026 + (1 - t) ** 2 * rand() * 0.24), rand);
        }
        ctx.restore();
    }
    ctx.restore();
    if (objectCanvas) drawReflection(ctx, w, h, objectCanvas);
}

/** Ripples break the celestial reflection into short, wavering strokes. */
export function drawReflection(ctx, w, h, objectCanvas) {
    const rand = randomStream(7645);
    const base = h * WATER;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0.17 * w, base + 1);
    ctx.lineTo(0.86 * w, base + 1);
    ctx.lineTo(0.7 * w, h);
    ctx.lineTo(0.34 * w, h);
    ctx.clip();
    ctx.translate(0, base);
    ctx.scale(1, -0.48);
    ctx.globalCompositeOperation = 'screen';
    for (let y = 0; y < h / 2; y += 3) {
        ctx.globalAlpha = (0.03 + rand() ** 2 * 0.28) * (1 - y / h);
        const offset = (rand() - 0.5) * y * 0.15;
        ctx.drawImage(objectCanvas, 0, (base - y - 3) * objectCanvas.height / h,
            objectCanvas.width, 3 * objectCanvas.height / h, offset, -y - 3, w, 3);
    }
    ctx.restore();
}
