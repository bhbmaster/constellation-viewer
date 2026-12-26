// Turns the original planet and moon maps into the small ones in src/textures/.
//   node scripts/maps.mjs <folder with the originals> [name ...]
// Needs ffmpeg, cwebp and, for the TIFF files, the sips command of macOS. THIRD_PARTY_NOTICES.md lists where each original comes from.
// All maps end up with longitude 0 in the middle and north at the top.
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../src/textures/', import.meta.url));
const [, , source, ...only] = process.argv;

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const step = (from, to, v) => {
    const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
    return t * t * (3 - 2 * t);
};
const gray = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
const saturate = (c, amount) => mix([gray(c), gray(c), gray(c)], c, amount);
const contrast = (c, amount, middle = 0.5) => c.map(v => (v - middle) * amount + middle);

// Icy moons are among the brightest things in the solar system, but the maps show them gray
const brighten = (c, amount) => c.map(v => 1 - Math.pow(1 - v, amount));

/**
 * widths: sizes to write. turn: the original has longitude 180 in the middle.
 * color: corrects a colour (0 to 1). quality: of the picture, 0 to 100
 */
const MAPS = {
    sun: { widths: [2048] },
    mercury: { widths: [2048, 4096], color: c => contrast(c, 1.3, 0.45).map((v, i) => v * [1.04, 1, 0.94][i]) },
    venus: { widths: [2048, 4096], color: c => saturate(c, 0.8) },
    earth: { widths: [2048, 4096, 8192], color: ([r, g, b]) => mix([r, g, b], [r * 0.25, g * 0.42, b * 0.55], step(0.10, 0.25, b - Math.max(r, g * 0.9))) },
    'earth-night': { widths: [2048, 4096], color: c => c.map(v => Math.max(0, v * 1.25 - 0.10)) },
    'earth-clouds': { widths: [2048, 4096], quality: 60 },
    moon: { widths: [2048, 4096, 8192], quality: 66, color: c => contrast(c, 1.25, 0.55) },
    mars: { widths: [2048, 4096, 8192], color: c => saturate(c, 0.72).map((v, i) => v * [0.98, 1.06, 1.05][i]) },
    jupiter: { widths: [2048, 4096], color: c => contrast(saturate(c, 0.9), 1.12, 0.6) },
    saturn: { widths: [2048, 4096] },
    uranus: { widths: [2048] },
    neptune: { widths: [2048] },
    io: { widths: [2048, 4096], color: c => saturate(c, 0.85).map(v => v * 1.18) },
    europa: { widths: [2048, 4096], turn: true, color: c => mix([0.46, 0.30, 0.21], [0.97, 0.94, 0.88], step(0.25, 0.80, gray(c))) },
    ganymede: { widths: [2048, 4096], turn: true, color: c => contrast(saturate(c, 0.75), 1.25, 0.42).map(v => v * 1.15) },
    callisto: { widths: [2048, 4096], turn: true, color: c => mix([0.17, 0.14, 0.11], [0.98, 0.95, 0.90], step(0.05, 0.95, gray(c) * 1.35)) },
    titan: { widths: [2048, 4096], turn: true, color: c => mix([0.40, 0.20, 0.07], [0.97, 0.70, 0.34], step(0.05, 0.95, gray(c))) },
    triton: { widths: [2048, 4096], color: c => saturate(c, 0.28).map((v, i) => v * [1.10, 1.0, 0.97][i]) },
    enceladus: { widths: [2048, 4096], turn: true, color: c => brighten(saturate(c, 0.4), 1.6) },
    tethys: { widths: [2048, 4096], turn: true, color: c => brighten(saturate(c, 0.2), 1.45) },
    dione: { widths: [2048, 4096], turn: true, color: c => brighten(saturate(c, 0.2), 1.45) },
    rhea: { widths: [2048, 4096], turn: true, color: c => brighten(saturate(c, 0.2), 1.45) },
    iapetus: { widths: [2048, 4096], turn: true, color: c => saturate(c, 0.6) }
};

/** Fill the parts no spacecraft has seen (black) with the average around them and detail from the other side */
function fillGaps(data, width, height) {
    const levels = [];
    let level = { width, height, sum: new Float32Array(width * height * 4) };
    let missing = 0;
    for (let i = 0; i < width * height; i++) {
        const seen = Math.max(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) > 7;
        if (!seen) missing++;
        else level.sum.set([data[i * 3], data[i * 3 + 1], data[i * 3 + 2], 1], i * 4);
    }
    if (missing < width * height * 0.002) return;
    // Average down until nothing is missing, then fill each finer picture from the coarser one
    while (level.height > 1) {
        levels.push(level);
        const next = { width: level.width / 2, height: level.height / 2 };
        next.sum = new Float32Array(next.width * next.height * 4);
        for (let y = 0; y < level.height; y++) for (let x = 0; x < level.width; x++) {
            const from = (y * level.width + x) * 4;
            const to = ((y >> 1) * next.width + (x >> 1)) * 4;
            for (let k = 0; k < 4; k++) next.sum[to + k] += level.sum[from + k] / 4;
        }
        level = next;
    }
    let filled = level;
    for (const fine of levels.reverse()) {
        for (let y = 0; y < fine.height; y++) for (let x = 0; x < fine.width; x++) {
            const i = (y * fine.width + x) * 4;
            const have = Math.min(1, fine.sum[i + 3]);
            if (have >= 1) continue;
            const [fx, fy] = [x / 2 - 0.25, y / 2 - 0.25];
            const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
            const total = [0, 0, 0, 0];
            for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
                const share = Math.abs(1 - dx - (fx - x0)) * Math.abs(1 - dy - (fy - y0));
                const at = (Math.min(filled.height - 1, Math.max(0, y0 + dy)) * filled.width + (x0 + dx + filled.width) % filled.width) * 4;
                for (let k = 0; k < 4; k++) total[k] += share * filled.sum[at + k];
            }
            if (!total[3]) continue;
            for (let k = 0; k < 3; k++) fine.sum[i + k] += (1 - have) * total[k] / total[3];
            fine.sum[i + 3] = 1;
        }
        filled = fine;
    }
    // Soft edges between seen and filled ground hide the outlines of the photos
    const smooth = levels[levels.length - 1].sum;
    const coarse = levels[Math.max(0, levels.length - 6)];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (Math.max(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) > 7) continue;
        const [ox, oy] = [(x + width / 2) % width, height - 1 - y];
        const from = (oy * width + ox) * 3;
        const low = (Math.floor(oy / height * coarse.height) * coarse.width + Math.floor(ox / width * coarse.width)) * 4;
        const seen = Math.max(data[from], data[from + 1], data[from + 2]) > 7;
        for (let k = 0; k < 3; k++) {
            const detail = seen ? (data[from + k] - coarse.sum[low + k] / Math.max(coarse.sum[low + 3], 0.01)) * 0.7 : 0;
            smooth[i * 4 + k] += detail;
        }
    }
    for (let i = 0; i < width * height; i++) {
        for (let k = 0; k < 3; k++) data[i * 3 + k] = Math.max(8, Math.min(255, smooth[i * 4 + k]));
    }
}

/** Make the left and right edges of a map meet, which would show as a line around the world */
function closeSeam(data, width, height) {
    const reach = width >> 5;
    const last = width - 3; // the outermost columns of some originals are dark or white
    for (let k = 0; k < 3; k++) {
        const gaps = Float32Array.from({ length: height }, (_, y) => data[(y * width + 2) * 3 + k] - data[(y * width + last) * 3 + k]);
        for (let y = 0; y < height; y++) {
            // Average over neighboring rows, so that craters are not smeared sideways
            let gap = 0;
            let count = 0;
            for (let row = Math.max(0, y - 24); row <= Math.min(height - 1, y + 24); row++, count++) gap += gaps[row];
            gap /= count;
            const line = y * width;
            for (const x of [0, 1]) data[(line + x) * 3 + k] = data[(line + 2) * 3 + k];
            for (const x of [last + 1, last + 2]) data[(line + x) * 3 + k] = data[(line + last) * 3 + k];
            for (let x = 0; x < reach; x++) {
                const shift = gap / 2 * (1 - step(0, 1, x / reach));
                for (const [at, sign] of [[line + x, -1], [line + width - 1 - x, 1]]) {
                    data[at * 3 + k] = Math.min(255, Math.max(0, data[at * 3 + k] + sign * shift));
                }
            }
        }
    }
}

await mkdir(out, { recursive: true });
const files = await readdir(source);
for (const [name, { widths, turn, color, quality = 80 }] of Object.entries(MAPS)) {
    const file = files.find(entry => entry.replace(/\.\w+$/, '') === name);
    if (!file || (only.length && !only.includes(name))) continue;
    const width = Math.max(...widths);
    const height = width / 2;
    let original = path.join(source, file);
    const copy = path.join(tmpdir(), `map-${name}.png`);
    if (file.endsWith('.tif')) {
        execFileSync('sips', ['-s', 'format', 'png', original, '--out', copy], { stdio: 'ignore' });
        original = copy;
    }
    const data = execFileSync('ffmpeg', [
        '-v', 'fatal', '-i', original, '-vf', `scale=${width}:${height}:flags=lanczos`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'
    ], { maxBuffer: width * height * 3 + 1000 });
    await rm(copy, { force: true });
    fillGaps(data, width, height);
    closeSeam(data, width, height);
    const table = new Map();
    const row = Buffer.alloc(width * 3);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 3;
            const key = data[i] << 16 | data[i + 1] << 8 | data[i + 2];
            let value = color ? table.get(key) : key;
            if (value === undefined) {
                const [r, g, b] = color([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255])
                    .map(v => Math.round(Math.min(1, Math.max(0, v)) * 255));
                value = r << 16 | g << 8 | b;
                table.set(key, value);
            }
            const to = (turn ? (x + width / 2) % width : x) * 3;
            row[to] = value >> 16;
            row[to + 1] = value >> 8 & 255;
            row[to + 2] = value & 255;
        }
        row.copy(data, y * width * 3);
    }
    for (const size of widths) {
        const png = path.join(out, `${name}-${size}.png`);
        execFileSync('ffmpeg', [
            '-v', 'fatal', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-i', '-',
            '-vf', `scale=${size}:${size / 2}:flags=area`, png
        ], { input: data });
        execFileSync('cwebp', ['-quiet', '-mt', '-m', '6', '-q', String(size > 4096 ? quality - 6 : quality), png, '-o', path.join(out, `${name}-${size}.webp`)]);
        await rm(png);
    }
    console.log(name);
}
if (files.includes('saturn-ring.png') && (!only.length || only.includes('saturn-ring'))) {
    // The rings are the same all around, so one line of the picture is enough
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(source, 'saturn-ring.png'), '-vf', 'crop=iw:1:0:ih/2,scale=4096:1', path.join(out, 'saturn-ring.png')]);
    console.log('saturn-ring');
}
