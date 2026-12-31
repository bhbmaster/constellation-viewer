// A gnomonic finder chart. A rectilinear sensor records points at f * tan(angle).
// The sky map exaggerates object sizes, so use the actual angles here.
import { MOVING_STARS } from '../data/StarMotion.js';
import { PLACED_DEEP_SKY } from '../data/Distances.js';
import { MathUtils } from '../utils/MathUtils.js';
import { cross, direction, dot, length, normalize, scale, subtract } from '../utils/Vector.js';

const RAD = Math.PI / 180;
const TAU = 2 * Math.PI;

export function fieldOfView({ mode, focal, apparent, eyepiece, aperture, sensorX, sensorY }) {
    if (mode === 'camera') {
        const angle = axis => 2 * Math.atan(axis / (2 * focal)) / RAD;
        return { width: angle(sensorX), height: angle(sensorY), aspect: sensorX / sensorY, ratio: focal / aperture };
    }
    // Apparent field divided by magnification is approximate for a real eyepiece.
    const magnification = focal / eyepiece;
    const field = apparent / magnification;
    return { width: field, height: field, aspect: 1, magnification, pupil: aperture / magnification };
}

// An illustrative visual scale, not a conversion from a measured Bortle rating.
// Match the dark endpoint to the magnitude-8 catalog and keep the unfiltered sky intact.
export function skyglow(percent) {
    const level = MathUtils.clamp(percent / 100, 0, 1);
    const limit = 8 - 6 * level ** 0.68;
    const tint = [7 + 81 * level, 13 + 56 * level, 30 + 48 * level].map(Math.round);
    return { level, limit, background: 'rgb(' + tint.join(',') + ')' };
}

function dotAt(ctx, x, y, radius, color) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
}

function glow(ctx, x, y, radius, tint) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, tint + 'a8');
    gradient.addColorStop(0.24, tint + '40');
    gradient.addColorStop(1, tint + '00');
    dotAt(ctx, x, y, radius, gradient);
}

// Project the app's lunar surface map onto a ball. The axes and illumination
// come from the same date as the rest of the solar system. Cache the result
// across changes to the field of view.
function lunarDisk(body, way, texture) {
    const canvas = document.createElement('canvas');
    const size = canvas.width = canvas.height = texture ? 512 : 96;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);
    if (!image) return null;
    const near = normalize(scale(way, -1));
    const west = normalize(cross([0, 0, 1], near));
    const north = cross(near, west);
    const basis = axis => [dot(west, axis), dot(north, axis), dot(near, axis)];
    const [a, b, c] = body.axes.map(basis);
    const sun = basis(normalize(scale(body.position, -1)));
    for (let j = 0; j < size; j++) {
        const y = 1 - (j + 0.5) * 2 / size;
        for (let i = 0; i < size; i++) {
            const x = (i + 0.5) * 2 / size - 1;
            const z2 = 1 - x * x - y * y;
            if (z2 < 0) continue;
            const normal = [x, y, Math.sqrt(z2)];
            const light = 0.09 + 1.65 * Math.pow(Math.max(0, dot(normal, sun)), 0.46);
            const u = 0.5 + Math.atan2(dot(normal, b), dot(normal, a)) / TAU;
            const v = 0.5 - Math.asin(MathUtils.clamp(dot(normal, c), -1, 1)) / Math.PI;
            const source = texture && 4 * ((Math.floor(u * texture.width) % texture.width)
                + Math.min(texture.height - 1, Math.floor(v * texture.height)) * texture.width);
            const pixel = (j * size + i) * 4;
            for (let k = 0; k < 3; k++) image.data[pixel + k] = light * (texture ? texture.data[source + k] : 145);
            image.data[pixel + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
}

/** A fixed-time snapshot. Dragging the sliders changes only the optics. */
export function makeChart(map, redraw) {
    const system = map.system().filter(body => body.type !== 'satellite');
    const earth = system.find(body => body.name === 'Earth');
    const bodies = system.filter(body => body !== earth).map(body => {
        const way = subtract(body.position, earth.position);
        return { body, way, distance: length(way) };
    }).sort((a, b) => b.distance - a.distance);
    const years = map.years();
    let moon, image;
    // Only decode a surface map when the Moon is in frame and large enough.
    const loadMoon = (body, way) => {
        moon = lunarDisk(body, way, null);
        image = new Image();
        image.onload = () => {
            const source = document.createElement('canvas');
            source.width = 1024;
            source.height = 512;
            const ctx = source.getContext('2d');
            ctx.drawImage(image, 0, 0, source.width, source.height);
            moon = lunarDisk(body, way, ctx.getImageData(0, 0, source.width, source.height));
            redraw();
        };
        image.src = new URL('textures/moon-2048.webp', document.baseURI);
    };
    const draw = (canvas, center, field, pollution, rotation, gain) => {
        const ctx = canvas.getContext('2d');
        const width = canvas.clientWidth || 480, height = canvas.clientHeight || 380;
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, canvas.width / 2, canvas.height / 2);

        const rectangle = field.ratio != null;
        const angle = rotation * RAD;
        const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
        const h = 0.88 * Math.min(width / (field.aspect * cos + sin), height / (field.aspect * sin + cos));
        const w = h * field.aspect;
        const focal = w / 2 / Math.tan(field.width * RAD / 2);
        const extent = rectangle ? Math.hypot(w, h) / 2 : w / 2;
        const limit = Math.cos(Math.atan(extent / focal));
        const forward = center.way ? normalize(center.way) : direction(center.ra, center.dec);
        const east = normalize(cross([0, 0, 1], forward));
        const north = cross(forward, east);
        const project = point => {
            const z = dot(point, forward);
            if (z <= 0) return null;
            const x = -dot(point, east) * focal / z, y = -dot(point, north) * focal / z;
            return { x, y };
        };

        ctx.save();
        ctx.rotate(angle);
        ctx.beginPath();
        if (rectangle) ctx.rect(-w / 2, -h / 2, w, h);
        else ctx.arc(0, 0, w / 2, 0, TAU);
        ctx.fillStyle = pollution.background;
        ctx.fill();
        ctx.strokeStyle = '#9ecaffbe';
        ctx.lineWidth = 1.7;
        ctx.stroke();
        ctx.clip();
        ctx.rotate(-angle);
        ctx.globalAlpha = 0.12 + 0.45 * pollution.level;
        glow(ctx, 0, extent * 1.45, extent * 2.25, pollution.level > 0.1 ? '#ffab68' : '#579cfb');
        ctx.globalAlpha = 1;

        // Soft outlines mark the approximate footprints in the deep-sky catalog.
        for (const object of PLACED_DEEP_SKY) {
            if (object.look || object.spaceOnly || !object.span || object.type === 'dark') continue;
            const at = project(direction(object.ra, object.dec));
            const r = focal * object.span / object.lightYears;
            if (!at || r < 0.8 || Math.hypot(at.x, at.y) > extent + r) continue;
            ctx.save();
            ctx.translate(at.x, at.y);
            if (object.type === 'galaxy') {
                ctx.rotate(-0.69);
                ctx.scale(1, 0.34);
            }
            ctx.globalAlpha = (object.type === 'open' ? 0.24 : 0.88) * (1 - pollution.level);
            glow(ctx, 0, 0, r, object.type === 'nebula' ? '#fd80b4' : '#98b9ff');
            ctx.restore();
        }

        let total = 0, visible = 0;
        const plot = (point, mag, bv) => {
            const at = project(point);
            if (!at) return;
            const { x, y } = at;
            if (rectangle) {
                if (Math.abs(x * Math.cos(angle) + y * Math.sin(angle)) > w / 2 ||
                    Math.abs(-x * Math.sin(angle) + y * Math.cos(angle)) > h / 2) return;
            } else if (x * x + y * y > extent * extent) return;
            total++;
            if (mag > pollution.limit + gain) return;
            visible++;
            const tint = MathUtils.getStarColor(bv);
            const r = Math.max(0.55, MathUtils.getStarSize(mag - gain * 0.5) * 0.86);
            if (r > 1.45) glow(ctx, x, y, r * 5, tint);
            ctx.globalAlpha = MathUtils.clamp(1.5 - (mag - gain) * 0.15, 0.35, 1);
            dotAt(ctx, x, y, r, tint);
            ctx.globalAlpha = 1;
        };
        for (const { star, start, change } of MOVING_STARS) {
            plot(start.map((n, i) => n + years * change[i]), star.mag, star.bv);
        }
        const sky = map.sky;
        if (sky.faintBuffer) {
            for (const { index, position } of sky.faintNear(forward, limit, years, Infinity)) {
                const { mag, bv } = sky.faintStars[index];
                plot(position, mag, bv);
            }
        }
        for (const { body, way, distance } of bodies) {
            const at = project(way);
            const r = focal * Math.tan(Math.asin(body.radius / distance));
            if (!at || Math.hypot(at.x, at.y) > extent + r * 2.5) continue;
            const { x, y } = at;
            if (body.name === 'Moon' && r > 3) {
                if (!image) loadMoon(body, way);
                if (moon) {
                    ctx.drawImage(moon, x - r, y - r, 2 * r, 2 * r);
                    continue;
                }
            }
            if (body.parent !== 'Sun' && r < 0.2) continue;
            if (body.name === 'Saturn' && r > 2) {
                ctx.strokeStyle = '#dbc48b';
                ctx.lineWidth = 0.4 * r;
                ctx.beginPath();
                ctx.ellipse(x, y, 1.9 * r, 0.6 * r, -0.23, 0, TAU);
                ctx.stroke();
            }
            if (r < 3) glow(ctx, x, y, 7, body.color);
            dotAt(ctx, x, y, Math.max(0.9, r), body.color);
        }
        ctx.restore();
        // Small index marks at the field edge, clear of the target.
        ctx.rotate(angle);
        ctx.beginPath();
        for (const sign of [-1, 1]) {
            ctx.moveTo(0, sign * h / 2);
            ctx.lineTo(0, sign * (h / 2 - 9));
            ctx.moveTo(sign * w / 2, 0);
            ctx.lineTo(sign * (w / 2 - 9), 0);
        }
        ctx.strokeStyle = '#c7eaff';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        return { visible, total };
    };
    const position = object => bodies.find(({ body }) => body.name === object.name) ?? map.locate(object);
    return { draw, position, dispose() { if (image) image.onload = null; } };
}
