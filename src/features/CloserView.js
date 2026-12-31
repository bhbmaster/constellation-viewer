import { BODIES } from '../components/SolarSystem.js';
import { focalFor } from '../space/Telescope.js';
import { drawStar, textureOf } from './ScaleArt.js';
import { drawDeepObject } from './CloserDeepSky.js';
import { drawLandscape, drawNightSky, drawReflection } from './SkyLandscape.js';

const TAU = Math.PI * 2;
const colors = { Sun: '#ffb747', 'Sirius A': '#85ccff', Betelgeuse: '#fb5429' };
const canvas = () => document.createElement('canvas');

export const diskRadius = (width, fov, pixels) => focalFor(fov, pixels) * Math.tan(width * Math.PI / 360);

// Use the same radial strip and inner/outer ring limits as the flight renderer.
function ringProfile(image) {
    const strip = canvas();
    strip.width = 300;
    strip.height = 1;
    const ctx = strip.getContext('2d');
    ctx.drawImage(image, 0, 0, strip.width, 1);
    const data = ctx.getImageData(0, 0, strip.width, 1).data;
    return Array.from({ length: strip.width }, (_, i) => {
        const [r, g, b, a] = data.subarray(i * 4, i * 4 + 4);
        return [i / (strip.width - 1), 'rgba(' + [r, g, b, a / 255].join(',') + ')'];
    });
}

function rings(ctx, r, profile, front) {
    ctx.save();
    ctx.scale(1, 0.34);
    const start = front ? 0 : Math.PI;
    const inner = r * 1.236, outer = r * 2.327;
    const fill = ctx.createRadialGradient(0, 0, inner, 0, 0, outer);
    for (const [at, color] of profile) fill.addColorStop(at, color);
    ctx.strokeStyle = fill;
    ctx.lineWidth = outer - inner;
    ctx.beginPath();
    ctx.arc(0, 0, (inner + outer) / 2, start, start + Math.PI);
    ctx.stroke();
    ctx.restore();
}

function planet(ctx, id, x, y, r, surface, profile) {
    ctx.save();
    ctx.translate(x, y);
    const saturn = id === 'Saturn';
    ctx.rotate(saturn ? -0.32 : id === 'Uranus' ? 1.46 : 0.12);
    if (saturn) rings(ctx, r, profile, false);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = BODIES[id]?.color ?? '#d7ccba';
    ctx.fill();
    ctx.clip();
    if (surface) ctx.drawImage(surface, -r, -r, r * 2, r * 2);
    const shade = ctx.createRadialGradient(-0.55 * r, -0.48 * r, 0, -0.28 * r, -0.24 * r, r * 1.38);
    for (const [at, color] of [[0, '#fff3dd38'], [0.38, '#fff9e600'], [0.65, '#08224a28'],
        [0.83, '#04102cc9'], [1, '#03091df5']]) shade.addColorStop(at, color);
    ctx.fillStyle = shade;
    ctx.fill();
    if (saturn) {
        ctx.beginPath();
        ctx.ellipse(0, -0.09 * r, 1.46 * r, 0.37 * r, 0, 0, Math.PI);
        ctx.strokeStyle = '#20153648';
        ctx.lineWidth = 0.066 * r;
        ctx.stroke();
    }
    ctx.restore();
    if (saturn) rings(ctx, r, profile, true);
    ctx.restore();
}

function marker(ctx, x, y) {
    // A locator makes an unresolved point easy to find without enlarging its disk.
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = '#c6eaffc9';
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, TAU);
    ctx.stroke();
    ctx.restore();
}

export function closerView(scene) {
    const sky = canvas(), horizon = canvas(), layer = canvas();
    const surfaces = new Map();
    const pending = new Map();
    const fallbackRings = [[0, '#ecd5b42b'], [0.3, '#f9dfb9'], [0.68, '#d0b8a2'], [0.7, '#241b2444'],
        [0.77, '#241b2444'], [0.79, '#dfc9afbb'], [1, '#e6dad4aa']];
    let closed = false, frame, view, cachedField, profile;
    function request() {
        if (!closed && !frame) frame = requestAnimationFrame(draw);
    }

    function load(key) {
        if (pending.has(key) || surfaces.has(key)) return;
        const image = new Image();
        pending.set(key, image);
        image.onload = () => {
            if (closed) return;
            if (key === 'saturn-ring') profile = ringProfile(image);
            else if (view.item.texture === key) cache(key, textureOf(image, 768));
            pending.delete(key);
            request();
        };
        image.onerror = () => {
            pending.delete(key);
            surfaces.set(key, null);
        };
        image.src = new URL('textures/' + key + (key === 'saturn-ring' ? '.png' : '-2048.webp'), document.baseURI);
    }

    function cache(key, surface) {
        // Three recent textures fit in about 10 MiB on a phone.
        if (surfaces.size >= 3) surfaces.delete(surfaces.keys().next().value);
        surfaces.set(key, surface);
    }

    function draw() {
        frame = null;
        const w = scene.clientWidth, h = scene.clientHeight;
        if (!view || !w || !h) return;
        const { item, fov, angle, center, moonAngle } = view;
        const scale = Math.min(devicePixelRatio || 1, 2);
        const width = Math.round(w * scale), height = Math.round(h * scale);
        const resize = scene.width !== width || scene.height !== height;
        if (resize) {
            for (const c of [scene, sky, horizon, layer]) {
                c.width = width;
                c.height = height;
                c.getContext('2d').setTransform(width / w, 0, 0, height / h, 0, 0);
            }
        }
        if (resize || cachedField !== fov) {
            cachedField = fov;
            drawNightSky(sky.getContext('2d'), w, h, fov);
            horizon.getContext('2d').clearRect(0, 0, w, h);
            drawLandscape(horizon.getContext('2d'), w, h, fov);
        }
        const pixels = Math.min(w, h);
        const x = w * center.x, y = h * center.y;
        const r = diskRadius(angle, fov, pixels);
        const art = layer.getContext('2d');
        art.clearRect(0, 0, w, h);
        if (item.deep) {
            if (!surfaces.has(item.id)) {
                const texture = canvas();
                const half = pixels < 450 ? 320 : 480;
                texture.width = texture.height = half * 2;
                drawDeepObject(texture.getContext('2d'), item.id, half, half, half * 380 / 480);
                cache(item.id, texture);
            }
            const extent = 480 * r / 380;
            art.drawImage(surfaces.get(item.id), x - extent, y - extent, 2 * extent, 2 * extent);
        } else if (r >= 0.5) {
            const surface = surfaces.get(item.texture);
            if (colors[item.id]) drawStar(art, x, y, r, colors[item.id], surface);
            else planet(art, item.id, x, y, r, surface, profile ?? fallbackRings);
        } else {
            art.fillStyle = '#fffbeb';
            art.fillRect(x - 0.5, y - 0.5, 1, 1);
        }
        const ctx = scene.getContext('2d');
        ctx.drawImage(sky, 0, 0, w, h);
        ctx.drawImage(layer, 0, 0, w, h);
        if (r < 4) marker(ctx, x, y);
        if (moonAngle) {
            const moon = diskRadius(moonAngle, fov, pixels);
            const mx = x < w / 2 ? w * 0.87 : w * 0.13;
            const my = h * 0.44;
            ctx.save();
            ctx.fillStyle = '#fffbeb';
            ctx.shadowColor = '#bbdeff';
            ctx.shadowBlur = 9;
            ctx.beginPath();
            ctx.arc(mx, my, moon, 0, TAU);
            ctx.fill();
            ctx.font = '12px system-ui';
            ctx.textAlign = 'center';
            ctx.fillText('Moon', mx, my + moon + 16);
            ctx.restore();
        }
        ctx.drawImage(horizon, 0, 0, w, h);
        if (r > 3) drawReflection(ctx, w, h, layer);
    }

    const observer = window.ResizeObserver && new ResizeObserver(request);
    observer?.observe(scene);
    window.addEventListener('resize', request);
    return {
        update(state) {
            if (state.item !== view?.item) {
                if (state.item.texture) load(state.item.texture);
                if (state.item.id === 'Saturn' && !profile) load('saturn-ring');
            }
            view = state;
            request();
        },
        close() {
            closed = true;
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', request);
            observer?.disconnect();
            for (const image of pending.values()) image.onload = image.onerror = null;
            surfaces.clear();
        }
    };
}
