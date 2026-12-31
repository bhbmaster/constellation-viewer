// Illustrative exoplanet portraits. Size and equilibrium temperature guide the
// palette, but the clouds, terrain and apparent spin are invented.
const TAU = 2 * Math.PI;
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

// A few hues from deep to bright, followed by the light along the limb.
const palettes = {
    ember: ['22182e', '413040', '78504a', 'ac7352', 'ffc680', 'ff894d'],
    ochre: ['492836', '904a36', 'c4764d', 'e6ad72', 'ffe3bb', 'ffb479'],
    coast: ['071a40', '11397a', '2898ac', 'a3c9a5', 'efcf93', '6fc9ff'],
    frost: ['133263', '2e7194', '88c8d2', 'b7d8ea', 'ffffff', '92dcff'],
    amber: ['632638', 'a44935', 'd18954', 'f5cd94', 'fff1d2', 'ffbb74'],
    rose: ['311f46', '743557', 'b05462', 'ee9879', 'ffe7c6', 'f5977a'],
    cobalt: ['10124a', '42307e', '4a70d5', '85cce7', 'ebf7ff', '79bbff'],
    jade: ['102249', '144c6e', '2c94a4', '74d6c2', 'd8ffff', '6fffe8']
};

function palette(gas, temp, pick) {
    if (gas) {
        if (temp > 560 || (!temp && pick > 0.67)) return pick < 0.33 ? palettes.rose : palettes.amber;
        return pick > 0.5 ? palettes.jade : palettes.cobalt;
    }
    if (temp > 900) return palettes.ember;
    if (temp && temp < 235) return palettes.frost;
    if (temp && temp < 335) return palettes.coast;
    return palettes.ochre;
}

function surface({ name, radius, temp }, size) {
    // Wrap at a power of two, sampling roughly one pixel per pixel at the equator.
    const stride = 2 ** Math.ceil(Math.log2(size * Math.PI));
    let seed = 12345;
    for (const letter of name) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const gas = radius > 2;
    const hot = temp > 900;
    const colors = palette(gas, temp, random());
    const rgb = colors.map(hex => hex.match(/../g).map(byte => parseInt(byte, 16)));

    // Smooth value noise that wraps in longitude, even when the bands are bent.
    const field = Float32Array.from({ length: 256 * 256 }, () => random() - 0.5);
    function noise(u, v, width, height) {
        const x = Math.floor(u * width), y = Math.floor(v * height);
        const a = smooth(u * width - x), b = smooth(v * height - y);
        const left = x & (width - 1), right = (x + 1) & (width - 1);
        const top = (y & 255) * 256, bottom = ((y + 1) & 255) * 256;
        return lerp(lerp(field[top + left], field[top + right], a), lerp(field[bottom + left], field[bottom + right], a), b);
    }
    const detail = (u, v) => noise(u, v, 32, 16) + noise(u, v, 64, 32) * 0.62 +
        noise(u, v, 128, 64) * 0.39 + noise(u, v, 256, 128) * 0.25;
    const eye = random() * 0.18 + 0.41;
    const belt = 0.5 + (random() > 0.5 ? 1 : -1) * (0.06 + random() * 0.16);
    const width = 13 + random() * 14;
    const pitch = 5 + 5 * random();
    const pixels = new Uint8ClampedArray(size * stride * 4);
    for (let y = 0; y < size; y++) {
        const v = 0.5 + Math.asin(2 * (y + 0.5) / size - 1) / Math.PI;
        for (let x = 0; x < stride; x++) {
            const u = x / stride;
            const index = (y * stride + x) * 4;
            const rough = detail(u, v);
            const warp = noise(u, v, 8, 5) + 0.3 * rough;
            let value, cloud;
            if (gas) {
                // Curve the jet streams around a large oval storm.
                const dx = (u - eye) * width, dy = (v - belt) * width * 1.25;
                const storm = clamp(1 - dx * dx - dy * dy);
                const lat = v + 0.015 * warp + storm * (0.17 * dx - 0.05 * dy);
                const turbulence = detail(u + lat * 0.7, 4 * lat);
                value = 0.55 + 0.22 * Math.sin(lat * TAU * pitch) + 0.45 * noise(0, lat, 1, 46)
                    + 0.24 * noise(0, lat, 1, 150) + 0.13 * turbulence - 0.46 * storm;
                cloud = clamp(0.24 * rough + 0.18 * turbulence + 0.1);
            } else {
                const altitude = noise(u + 0.07 * warp, v, 8, 4) + 0.31 * rough;
                value = 0.46 + 0.88 * altitude + random() * 0.09;
                const wisps = detail(u + 0.08 * warp, v * 2 + 0.12 * altitude);
                cloud = clamp(0.22 + wisps + 0.3 * warp) * (hot ? 0.12 : 0.86);
                if (hot) pixels[index + 3] = 255 * clamp(1 - 28 * Math.abs(altitude));
            }
            const color = clamp(value) * 4;
            const i = Math.min(3, Math.floor(color));
            for (let c = 0; c < 3; c++) pixels[index + c] = lerp(lerp(rgb[i][c], rgb[i + 1][c], color - i), 255, cloud);
        }
    }
    return { pixels, rim: rgb[5], tilt: (random() - 0.5) * 0.8, size, stride };
}

// The observer and light stay still. Precompute longitude, shading, atmospheric
// scattering and edge coverage, then only shift the texture during a spin.
let projection;
function project(size, stride) {
    const field = new Float32Array(size * size * 4);
    for (let i = 0; i < field.length; i += 4) {
        const x = ((i / 4) % size + 0.5) * 2 / size - 1;
        const y = (Math.floor(i / 4 / size) + 0.5) * 2 / size - 1;
        const coverage = clamp((1 - Math.sqrt(x * x + y * y)) * size / 2 + 0.5);
        if (!coverage) continue;
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        const light = clamp(-0.75 * x - 0.36 * y + 0.55 * z + 0.05);
        field[i] = stride * (0.5 + Math.atan2(x, z) / TAU);
        field[i + 1] = 0.065 + light ** 0.58;
        field[i + 2] = (1 - z) ** 3 * (0.33 + light);
        field[i + 3] = 255 * coverage;
    }
    return field;
}

function paint({ pixels, rim, size, stride }, data, phase) {
    if (projection?.length !== data.length) projection = project(size, stride);
    for (let i = 0; i < data.length; i += 4) {
        if (!projection[i + 3]) continue;
        const u = projection[i] - phase, x = Math.floor(u);
        const row = Math.floor(i / 4 / size) * stride;
        const a = (row + (x & (stride - 1))) * 4, b = (row + ((x + 1) & (stride - 1))) * 4;
        const lava = lerp(pixels[a + 3], pixels[b + 3], u - x);
        for (let c = 0; c < 3; c++) {
            const base = lerp(pixels[a + c], pixels[b + c], u - x);
            data[i + c] = base * projection[i + 1] + rim[c] * projection[i + 2] + lava * (c === 0 ? 1 : c === 1 ? 0.32 : 0);
        }
        data[i + 3] = projection[i + 3];
    }
}

/** One reusable portrait per visit. Radius and temperature are in Earth radii and kelvin. */
export function createGlobe(planet, size = 320) {
    let texture, buffer, frame, last;
    return (ctx, x, y, radius, rotation = 0) => {
        if (radius <= 0) return;
        if (!buffer) {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = size;
            buffer = canvas.getContext('2d');
            frame = buffer.createImageData(size, size);
            texture = surface(planet, size);
        }
        const { stride } = texture;
        const phase = (Math.round(rotation / TAU * stride * 8) / 8 % stride + stride) % stride;
        if (phase !== last) {
            paint(texture, frame.data, phase);
            buffer.putImageData(frame, 0, 0);
            last = phase;
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(texture.tilt);
        const color = texture.rim.join(',');
        const glow = ctx.createRadialGradient(0, 0, radius * 0.98, 0, 0, radius * 1.32);
        glow.addColorStop(0, `rgba(${color},0.5)`);
        glow.addColorStop(0.15, `rgba(${color},0.12)`);
        glow.addColorStop(1, `rgba(${color},0)`);
        ctx.fillStyle = glow;
        ctx.fillRect(-radius * 1.32, -radius * 1.32, radius * 2.64, radius * 2.64);
        ctx.drawImage(buffer.canvas, -radius, -radius, radius * 2, radius * 2);
        ctx.restore();
    };
}
