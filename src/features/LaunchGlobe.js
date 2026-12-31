// Earth-fixed orthographic chart. Studio lighting and clouds keep the map
// legible throughout the flight. Only the supplied positions form a trail.
import { sky } from './ScaleArt.js';
import { EARTH_RADIUS } from '../utils/Horizon.js';

const RAD = Math.PI / 180;
const colors = { Starship: '#67ffdc', 'Super Heavy': '#ffbf72' };
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const valid = point => point && Number.isFinite(point.lat) && Math.abs(point.lat) <= 90 && Number.isFinite(point.lon);
const world = { lat: 18, lon: -60 };

/** Project to units of Earth radii, clipping behind Earth but retaining
 * vehicles above the limb, even after their ground track has disappeared. */
export function launchProjection(center) {
    const c = Math.cos(center.lat * RAD), s = Math.sin(center.lat * RAD);
    return ({ lat, lon, altitude }) => {
        const height = 1 + Math.max(0, altitude || 0) / EARTH_RADIUS;
        const angle = (lon - center.lon) * RAD;
        const parallel = height * Math.cos(lat * RAD);
        const toward = parallel * Math.cos(angle), up = height * Math.sin(lat * RAD);
        const x = parallel * Math.sin(angle), y = toward * s - up * c;
        if (toward * c + up * s < 0 && x * x + y * y < 1) return null;
        return { x, y };
    };
}

const width = 2048, height = width / 2;
async function texture(name) {
    const image = new Image();
    image.src = 'textures/' + name + '-2048.webp';
    await image.decode();
    const buffer = document.createElement('canvas');
    buffer.width = width;
    buffer.height = height;
    const paint = buffer.getContext('2d');
    paint.drawImage(image, 0, 0, width, height);
    return paint.getImageData(0, 0, width, height).data;
}

// Interpolate when zoomed in. Wrap longitude across the date line.
function filter(map, a, b, c, d, fx, fy) {
    const top = map[a] + (map[b] - map[a]) * fx;
    const bottom = map[c] + (map[d] - map[c]) * fx;
    return top + (bottom - top) * fy;
}

// The inverse of launchProjection for points on the surface. Only rasterize
// the visible part of the disk, so zooming in needs no larger textures.
function paintEarth(buffer, center, radius, maps) {
    const [ground, clouds, night] = maps;
    const { width: w, height: h } = buffer;
    const ctx = buffer.getContext('2d');
    const frame = ctx.createImageData(w, h);
    const out = frame.data;
    const c = Math.cos(center.lat * RAD), s = Math.sin(center.lat * RAD);
    const meridian = center.lon / 360 + 0.5;
    const smooth = radius * 2 * Math.PI > width;
    for (let j = 0; j < h; j++) {
        const y = (h / 2 - j - 0.5) / radius;
        for (let i = 0; i < w; i++) {
            const x = (i + 0.5 - w / 2) / radius;
            const length = x * x + y * y;
            if (length > 1) continue;
            const z = Math.sqrt(1 - length);
            const lat = Math.asin(clamp(c * y + s * z, -1, 1));
            const lon = Math.atan2(x, c * z - s * y);
            const u = width * (meridian + lon / (2 * Math.PI)) - (smooth ? 0.5 : 0);
            const v = clamp(height * (0.5 - lat / Math.PI) - (smooth ? 0.5 : 0), 0, height - 1);
            const column = Math.floor(u) & (width - 1), row = Math.floor(v);
            const a = (row * width + column) * 4, b = (j * w + i) * 4;
            let red = ground[a], green = ground[a + 1], blue = ground[a + 2];
            let cloud = clouds ? clouds[a] : 0, city = night ? night[a] : 0;
            if (smooth) {
                const right = column === width - 1 ? a - 4 * (width - 1) : a + 4;
                const down = row === height - 1 ? 0 : width * 4;
                const dx = u - Math.floor(u), dy = v - row;
                red = filter(ground, a, right, a + down, right + down, dx, dy);
                green = filter(ground, a + 1, right + 1, a + down + 1, right + down + 1, dx, dy);
                blue = filter(ground, a + 2, right + 2, a + down + 2, right + down + 2, dx, dy);
                if (clouds) cloud = filter(clouds, a, right, a + down, right + down, dx, dy);
                if (night) city = filter(night, a, right, a + down, right + down, dx, dy);
            }
            const sun = -0.64 * x + 0.47 * y + 0.61 * z;
            cloud /= 405;
            const light = 0.11 + Math.sqrt(clamp(sun + 0.07, 0, 1));
            const shade = light * (1 - cloud);
            const cities = city * clamp(-sun * 6, 0, 1) * (1 - cloud) * 1.65;
            const rim = (1 - z) ** 3 * (0.48 + light);
            const mist = cloud * light * 245;
            out[b] = red * shade + mist + cities + rim * 64;
            out[b + 1] = green * shade + mist + cities * 0.68 + rim * 151 + 7;
            out[b + 2] = blue * shade + mist + cities * 0.32 + rim * 228 + 21;
            out[b + 3] = 255;
        }
    }
    ctx.putImageData(frame, 0, 0);
}

function globe(ctx, w, h, radius, center, maps, moving) {
    sky(ctx, w, h);
    const halo = ctx.createRadialGradient(w / 2, h / 2, radius * 0.98, w / 2, h / 2, radius * 1.27);
    halo.addColorStop(0, '#a2f4ff');
    halo.addColorStop(0.12, '#3f95ff77');
    halo.addColorStop(0.32, '#2962da38');
    halo.addColorStop(1, '#224fba00');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, radius, 0, 2 * Math.PI);
    ctx.clip();
    ctx.fillStyle = '#09264a';
    ctx.fillRect(0, 0, w, h);
    if (maps?.[0]) {
        const buffer = document.createElement('canvas');
        const bw = Math.min(w, 2 * radius), bh = Math.min(h, 2 * radius);
        const scale = Math.min(window.devicePixelRatio || 1, (moving ? 320 : 600) / bw);
        buffer.width = Math.ceil(bw * scale);
        buffer.height = Math.ceil(bh * scale);
        paintEarth(buffer, center, radius * scale, maps);
        ctx.drawImage(buffer, (w - bw) / 2, (h - bh) / 2, bw, bh);
    }
    ctx.restore();
    const project = launchProjection(center);
    ctx.beginPath();
    function gridLine(points) {
        let last;
        for (const point of points) {
            const at = project(point);
            if (at) ctx[last ? 'lineTo' : 'moveTo'](w / 2 + radius * at.x, h / 2 + radius * at.y);
            last = at;
        }
    }
    for (let lat = -60; lat <= 60; lat += 30) gridLine(Array.from({ length: 181 }, (_, i) => ({ lat, lon: 2 * i })));
    for (let lon = 0; lon < 360; lon += 30) gridLine(Array.from({ length: 91 }, (_, i) => ({ lon, lat: 2 * i - 90 })));
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = '#c0eeff33';
    ctx.stroke();
}

function marks(ctx, w, h, radius, center, pad, points, focus) {
    const project = launchProjection(center);
    const place = point => {
        const at = project(point);
        return at && { x: w / 2 + at.x * radius, y: h / 2 + at.y * radius };
    };
    const labels = [];
    function label(point, text, color, side, dy) {
        const at = place(point);
        if (!at || at.x < 0 || at.y < 0 || at.x > w || at.y > h) return;
        const { x, y } = at;
        const small = w < 420;
        ctx.font = '600 ' + (small ? 11 : 13) + 'px system-ui, sans-serif';
        const max = Math.min(w / 2 - 30, 156);
        if (ctx.measureText(text).width > max) text = 'Launch pad';
        const length = ctx.measureText(text).width + 16;
        const offset = small ? 16 : 34;
        const left = clamp(x + (side > 0 ? offset : -offset - length), 5, w - length - 5);
        const top = clamp(y + dy * (small ? 30 : 45), 16, h - 16);
        const free = t => labels.every(other => Math.abs(other.top - t) > 25 || other.left > left + length || other.right < left);
        let line = top;
        for (let d = 26; !free(line) && d < h; d += 26) {
            if (top + d <= h - 16 && free(top + d)) line = top + d;
            else if (top - d >= 16 && free(top - d)) line = top - d;
        }
        labels.push({ top: line, left, right: left + length });
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(clamp(x, left + 6, left + length - 6), line);
        ctx.lineWidth = 1;
        ctx.strokeStyle = color + 'cf';
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(left, line - 11, length, 22, 6);
        ctx.fillStyle = '#031225eb';
        ctx.fill();
        ctx.fillStyle = color;
        ctx.textBaseline = 'middle';
        ctx.fillText(text, left + 8, line);
        ctx.beginPath();
        ctx.arc(x, y, point.vehicle === focus ? 6 : 4, 0, Math.PI * 2);
        ctx.fillStyle = '#031225';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }

    const trails = new Map();
    for (const point of points) {
        if (!trails.has(point.vehicle)) trails.set(point.vehicle, []);
        trails.get(point.vehicle).push(point);
    }
    for (const [name, trail] of trails) {
        ctx.beginPath();
        let last;
        for (const point of trail) {
            const at = place(point);
            if (at) ctx[last && point.time - last.time < 180000 ? 'lineTo' : 'moveTo'](at.x, at.y);
            last = at && point;
        }
        ctx.strokeStyle = '#061a3ac0';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = colors[name];
        ctx.lineWidth = 2;
        ctx.stroke();
    }
    if (valid(pad)) label(pad, pad.name || 'Launch pad', '#e8f2ff', -1, 1);
    for (const name of [focus === 'Starship' ? 'Super Heavy' : 'Starship', focus]) {
        const point = trails.get(name)?.at(-1);
        if (point) label(point, name, colors[name], name === 'Starship' ? 1 : -1, -1);
    }
}

/** Rotate with a drag or arrow keys. Recenter to resume following. */
export function createLaunchGlobe(canvas) {
    const ctx = canvas.getContext('2d');
    const background = document.createElement('canvas');
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let pad, maps, drag, manual, focus = 'Starship', points = [], zoom = 1;
    let pending, sharpen, previous, preview;
    const center = () => manual || points.findLast(p => p.vehicle === focus) || points.at(-1) || (valid(pad) ? pad : world);
    const draw = (moving = false) => {
        const { clientWidth: w, clientHeight: h } = canvas;
        if (!w || !h || !ctx) return;
        const at = center();
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const radius = Math.min(w, h) * 0.44 * zoom;
        const key = [w, h, ratio, zoom, at.lat, at.lon].join();
        if (key !== previous || (preview && !moving)) {
            previous = key;
            preview = moving;
            if (background.width !== Math.round(w * ratio) || background.height !== Math.round(h * ratio) ||
                background.width !== canvas.width || background.height !== canvas.height) {
                background.width = canvas.width = Math.round(w * ratio);
                background.height = canvas.height = Math.round(h * ratio);
            }
            const paint = background.getContext('2d');
            paint.setTransform(ratio, 0, 0, ratio, 0, 0);
            globe(paint, w, h, radius, at, maps, moving);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(background, 0, 0);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        marks(ctx, w, h, radius, at, pad, points, focus);
    };
    function schedule() {
        if (controller.signal.aborted || pending != null) return;
        pending = requestAnimationFrame(() => {
            pending = null;
            draw(true);
        });
        clearTimeout(sharpen);
        sharpen = setTimeout(() => { if (preview && pending == null) draw(); }, 135);
    }
    Promise.all(['earth', 'earth-clouds', 'earth-night'].map(name => texture(name).catch(() => null))).then(images => {
        if (controller.signal.aborted) return;
        maps = images;
        previous = null;
        schedule();
    });
    const observer = window.ResizeObserver && new ResizeObserver(schedule);
    observer?.observe(canvas);
    window.addEventListener('resize', schedule, options);
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    canvas.tabIndex = 0;
    if (!canvas.hasAttribute('aria-label')) canvas.setAttribute('aria-label', 'Launch globe. Rotate with arrows, zoom with plus or minus, recenter with Enter.');
    const rotate = (lat, lon) => {
        manual = { lat: clamp(lat, -90, 90), lon: lon % 360 };
        schedule();
    };
    function reset() {
        manual = null;
        zoom = 1;
        schedule();
    }
    function magnify(factor) {
        zoom = clamp(zoom * factor, 1, 8);
        schedule();
    }
    canvas.addEventListener('pointerdown', event => {
        if (event.button || drag) return;
        canvas.setPointerCapture?.(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: center() };
        canvas.style.cursor = 'grabbing';
    }, options);
    canvas.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        const step = 1 / (Math.min(canvas.clientWidth, canvas.clientHeight) * 0.44 * zoom * RAD);
        rotate(drag.origin.lat + (event.clientY - drag.y) * step, drag.origin.lon - (event.clientX - drag.x) * step);
    }, options);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, e => {
        if (drag?.id === e.pointerId) {
            drag = null;
            canvas.style.cursor = 'grab';
        }
    }, options);
    canvas.addEventListener('dblclick', reset, options);
    canvas.addEventListener('keydown', event => {
        const { lat, lon } = center();
        const step = 8 / zoom;
        switch (event.key) {
            case 'ArrowLeft': rotate(lat, lon - step); break;
            case 'ArrowRight': rotate(lat, lon + step); break;
            case 'ArrowUp': rotate(lat + step, lon); break;
            case 'ArrowDown': rotate(lat - step, lon); break;
            case 'Enter': reset(); break;
            case '+': case '=': magnify(2); break;
            case '-': magnify(0.5); break;
            default: return;
        }
        event.preventDefault();
    }, options);
    return {
        update(state) {
            if ((state.focus || 'Starship') !== focus || state.pad?.lat !== pad?.lat || state.pad?.lon !== pad?.lon) manual = null;
            pad = state.pad;
            points = (state.points ?? []).filter(valid);
            focus = state.focus || 'Starship';
            schedule();
        },
        reset, zoom: magnify,
        destroy() {
            controller.abort();
            observer?.disconnect();
            cancelAnimationFrame(pending);
            clearTimeout(sharpen);
            maps = null;
        }
    };
}
