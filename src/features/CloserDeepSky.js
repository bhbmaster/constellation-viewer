// Illustrative long-exposure colors. The viewer caches each transparent portrait
// at one resolution so the filaments stay fixed while distance and lens change.
import { SHAPES } from '../graphics/deepSkyShapes.js';
import { randomStream } from './ScaleModels.js';

const clamp = n => Math.max(0, Math.min(1, n));
const bell = n => Math.exp(-n * n);

// A repeatable, smoothly interpolated field, sampled at multiple scales.
function clouds(seed) {
    const random = randomStream(seed);
    const grid = Float32Array.from({ length: 256 * 256 }, () => random() - 0.5);
    const at = (x, y) => grid[(x & 255) + ((y & 255) << 8)];
    const noise = (x, y) => {
        const i = Math.floor(x), j = Math.floor(y);
        const u = x - i, v = y - j;
        const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
        return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b)
            + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
    return (x, y) => {
        let sum = 0, weight = 1;
        for (let i = 0; i < 5; i++) {
            sum += weight * noise(x, y);
            [x, y] = [1.7 * x - 1.2 * y + 31, 1.2 * x + 1.7 * y + 21];
            weight *= 0.57;
        }
        return sum;
    };
}

// A warm bulge behind a tilted disk. Dust obscures the near side, with
// pockets of hot blue stars just beyond the winding lanes.
function andromeda(x, y, noise) {
    const v = y / SHAPES.M31.flat;
    const d = Math.sqrt(x * x + v * v);
    const bulge = Math.sqrt(x * x + 2.2 * y * y);
    const core = 3.6 * Math.exp(-bulge * 13) + 6 * Math.exp(-bulge * 88);
    const gas = noise(x * 13, v * 13);
    const wind = 28 * d + 2 * Math.atan2(v, x) + 2 * noise(x * 4, v * 4) + gas;
    const spiral = Math.cos(wind);
    const lane = clamp((spiral - 0.36 - gas) * 1.55) * clamp(0.71 + v) * clamp(d * 5);
    const dust = 1 - 0.72 * lane;
    const disk = Math.exp(-2.35 * d) * clamp(5.8 * (1 - d));
    const halo = 0.48 * bell(x * 1.9) * bell(y * 5.4);
    const old = core + halo + disk * (0.62 + 0.38 * gas);
    const young = disk * clamp(d * 4 - 0.61) * (1.32 - spiral) * clamp(0.57 + gas * 1.34);
    return [
        (old + 0.56 * young) * dust,
        (old * 0.84 + young) * dust,
        (old * 0.63 + 2.03 * young) * dust * dust
    ];
}

// The bright central cavity, two swept wings, a dark cleft and an outer
// ionization front. Warping their contours keeps the cloud asymmetric.
function orion(x, y, noise) {
    const broad = noise(3 * x, 3 * y);
    const fine = noise(18 * x, 18 * y);
    const u = x + 0.16 * broad + 0.03 * fine;
    const v = y + 0.19 * noise(3 * y + 11, 4 * x) + 0.044 * fine;
    const d = Math.sqrt(u * u + v * v);
    const edge = Math.sqrt(u * u + (v - 0.22) ** 2);
    const wing = v + 0.57 * Math.abs(u) - 0.14 * u;
    const folds = bell(wing * 5) + 0.42 * bell(10 * (wing + 0.2));
    const rim = bell(12 * (edge - 0.54)) + 0.6 * bell(34 * (edge - 0.45));
    const cleft = 1 - 0.95 * clamp(-v * 9) * bell((u - 0.44 * v) / (0.04 + Math.abs(v) * 0.46));
    const light = cleft * Math.max(0, 1 + broad * 0.7 + fine * 0.74);
    const shell = light * (0.48 * folds + 0.29 * rim + 0.13) * clamp(2 - d * 2.3);
    const center = light * (1.45 * bell(d * 4) + 0.92 * bell(d * 10));
    return [1.9 * shell + 0.64 * center, 0.38 * shell + 1.25 * center, 0.79 * shell + 1.39 * center];
}

// Offsets from Alcyone in units of the cluster's angular radius and
// visual magnitudes, rounded from SkyCatalog.js and faint-stars.bin.
const sisters = [
    [0, 0, 2.85], [-0.331, 0.045, 3.62], [0.514, -0.007, 3.72],
    [0.326, -0.226, 3.87], [0.228, 0.135, 4.14], [0.448, -0.312, 4.3],
    [-0.334, -0.027, 5.05], [-0.169, 0.589, 5.43], [0.527, -0.159, 5.45],
    [0.458, -0.633, 5.67], [0.311, -0.387, 5.77], [-0.442, 0.338, 6.17], [0.281, -0.365, 6.43]
];

function pleiades(x, y, noise) {
    const dust = noise(x * 6, y * 5);
    const streak = noise((x + 0.45 * y) * 64 + dust, y * 2);
    const reflection = bell((x - 0.21) * 2.4) * bell(y * 2.6);
    const veil = bell((x - 0.22 + 0.29 * y) * 5) * bell((y - 0.34) * 4);
    const light = (0.22 * reflection + 0.56 * veil) * Math.max(0, 0.69 + dust + 0.54 * streak);
    return [0.26 * light, 0.73 * light, 1.54 * light];
}

// Render in object coordinates. The peak channel gives the opacity, so
// dim wisps let the sky show through without a dark rectangular border.
function paint(ctx, r, id, sample, random) {
    const layer = document.createElement('canvas');
    const width = layer.width = Math.min(768, Math.ceil(2 * r));
    const height = layer.height = id === 'M31' ? Math.ceil(width / 2) : width;
    const buffer = layer.getContext('2d');
    const image = buffer?.createImageData(width, height);
    if (!image) return;
    const noise = clouds(Number(id.slice(1)));
    const { data } = image;
    for (let j = 0; j < height; j++) {
        const y = (2 * j + 1 - height) / width;
        for (let i = 0; i < width; i++) {
            const x = (2 * i + 1 - width) / width;
            const fade = clamp((1 - x * x - y * y) * 3.5) * clamp((height / width - Math.abs(y)) * 10);
            if (!fade) continue;
            const rgb = sample(x, y, noise);
            const grain = fade * (0.91 + 0.18 * random());
            for (let k = 0; k < 3; k++) rgb[k] = 1 - Math.exp(-rgb[k] * grain);
            const alpha = Math.max(...rgb);
            if (!alpha) continue;
            const index = (j * width + i) * 4;
            for (let k = 0; k < 3; k++) data[index + k] = 255 * rgb[k] / alpha;
            data[index + 3] = 255 * alpha;
        }
    }
    buffer.putImageData(image, 0, 0);
    const half = r * height / width;
    ctx.drawImage(layer, -r, -half, r * 2, half * 2);
}

function star(ctx, x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    const radius = size * 14;
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    glow.addColorStop(0, '#ffffff');
    glow.addColorStop(0.056, '#f3ffff');
    glow.addColorStop(0.115, '#ace1ffc0');
    glow.addColorStop(0.24, '#6aafff70');
    glow.addColorStop(0.54, '#477de027');
    glow.addColorStop(1, '#344fba00');
    ctx.fillStyle = glow;
    ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
    if (size > 2) {
        ctx.rotate(-0.16);
        ctx.scale(1, 0.029);
        ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
        ctx.scale(0.029, 1 / 0.029);
        ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
    }
    ctx.restore();
}

export function drawDeepObject(ctx, id, x, y, r) {
    const sample = { M31: andromeda, M42: orion, M45: pleiades }[id];
    if (!sample || !(r > 0)) return;
    const random = randomStream(1439 + Number(id.slice(1)));
    ctx.save();
    ctx.translate(x, y);
    if (id === 'M31') ctx.rotate(SHAPES.M31.angle);
    paint(ctx, r, id, sample, random);
    ctx.globalCompositeOperation = 'lighter';
    const count = id === 'M31' ? 2700 : 220;
    for (let i = 0; i < count; i++) {
        const angle = random() * 2 * Math.PI, distance = r * random() ** 0.72 * 0.91;
        const dx = Math.cos(angle) * distance, dy = Math.sin(angle) * distance;
        if (id === 'M31') {
            ctx.fillStyle = i % 43 ? '#bfddff5c' : '#ff8dadde';
            const size = r * (i % 43 ? 0.002 : 0.004);
            ctx.fillRect(dx, dy * SHAPES.M31.flat, size, size);
        } else star(ctx, dx, dy, r * (0.00065 + 0.0024 * random() ** 7));
    }
    if (id === 'M45') {
        for (const [u, v, mag] of sisters) star(ctx, u * r, v * r, r * 0.021 * 10 ** ((2.85 - mag) / 5));
    } else if (id === 'M42') {
        for (const [u, v] of [[0, 0], [0.014, -0.02], [0.035, 0.005], [0.011, 0.035]]) star(ctx, u * r, v * r, r * 0.005);
    }
    ctx.restore();
}
