// A film is a camera track and timed captions. No screenshots, microphone or camera access.
// Each frame begins with elapsed milliseconds and simulated date in milliseconds, followed by
// either RA, Dec and zoom, or a position, rotation quaternion, rounding residual,
// faint star and flight angle. The original 13-value space frames omit the angle.
import { motionVectors } from '../data/StarMotion.js';
import { CONSTANTS, DEFAULT_FLIGHT_FOV, validFlightFov } from '../utils/Constants.js';
import { add, mix, normalizeRotation, scale, slerp, subtract } from '../utils/Vector.js';

export const LIMIT = 60000;
export const INTERVAL = 125;
export const CAPTIONS = 24;
const MAX_BYTES = 180000;
const fixed = n => Number(n.toFixed(8));

export function sample(map, ms) {
    const { currentDate, viewCenter, zoom, space } = map;
    const frame = [ms, currentDate.getTime()];
    if (!space.active) return [...frame, fixed(viewCenter.ra), fixed(viewCenter.dec), fixed(zoom)];
    const { position, rotation, rest } = space.camera;
    return [...frame, ...position, ...rotation.map(fixed), ...rest, space.faintStar?.star?.faintIndex ?? -1, space.flightFov];
}

export function addFrame(frames, frame) {
    // While parked, keep just the first and last frame of the hold.
    const last = frames.at(-1);
    const same = other => frame.length === other.length && frame.every((v, i) => !i || v === other[i]);
    if (last && last[0] === frame[0]) frames.pop();
    else if (frames.length >= 2 && same(last) && same(frames.at(-2))) frames.pop();
    frames.push(frame);
}

/** Interpolate on the short arc across midnight in RA and between camera orientations. */
export function frameAt(frames, ms) {
    let i = 1;
    while (i < frames.length - 1 && frames[i][0] <= ms) i++;
    const a = frames[i - 1], b = frames[i];
    if (ms >= b[0]) return b;
    if (ms <= a[0] || (a.length === 5) !== (b.length === 5)) return a;
    const u = (ms - a[0]) / (b[0] - a[0]);
    const date = Math.round(a[1] + (b[1] - a[1]) * u);
    if (a.length === 5) {
        const delta = (b[2] - a[2] + 36) % 24 - 12;
        return [ms, date, (a[2] + delta * u + 24) % 24, a[3] + (b[3] - a[3]) * u, a[4] * (b[4] / a[4]) ** u];
    }
    const p = a.slice(2, 5), q = b.slice(2, 5);
    const offset = add(scale(subtract(q, p), u), mix(a.slice(9, 12), b.slice(9, 12), u));
    const turn = slerp(a.slice(5, 9), b.slice(5, 9), u);
    const start = a[13] ?? DEFAULT_FLIGHT_FOV, end = b[13] ?? DEFAULT_FLIGHT_FOV;
    return [ms, date, ...p, ...turn, ...offset, a[12], start + (end - start) * u];
}

function validFrame(f) {
    if (!Array.isArray(f) || ![5, 13, 14].includes(f.length) || !f.every(Number.isFinite)) return false;
    if (!Number.isInteger(f[0]) || !Number.isInteger(f[1]) || f[1] < CONSTANTS.TIME.MIN || f[1] > CONSTANTS.TIME.MAX) return false;
    if (f.length === 5) return f[2] >= 0 && f[2] <= 24 && Math.abs(f[3]) <= 90 && f[4] >= 0.5 && f[4] <= 80;
    if (f.length === 14 && !validFlightFov(f[13])) return false;
    return f.slice(2, 5).every(x => Math.abs(x) <= 1e16) && f.slice(9, 12).every(x => Math.abs(x) <= 2) &&
        Math.abs(Math.hypot(...f.slice(5, 9)) - 1) < 0.0001 && Number.isInteger(f[12]) && f[12] >= -1 && f[12] < 100000;
}

/** Only camera data and plain text may cross from a URL or local storage into playback. */
export function parseFilm(value) {
    if (!value || typeof value.title !== 'string' || value.title.length > 64) return null;
    const { title, frames, captions } = value;
    if (!Array.isArray(frames) || frames.length < 2 || frames.length > LIMIT / INTERVAL + 2 ||
        !frames.every((f, i) => validFrame(f) && (i ? f[0] > frames[i - 1][0] : f[0] === 0))) return null;
    const end = frames.at(-1)[0];
    if (end > LIMIT || !Array.isArray(captions) || captions.length > CAPTIONS ||
        !captions.every(c => Array.isArray(c) && c.length === 2 && Number.isInteger(c[0]) && c[0] >= 0 &&
            c[0] < end && typeof c[1] === 'string' && c[1].length <= 140)) return null;
    return { title, frames, captions };
}

export function showFrame(map, frame) {
    const { space } = map;
    map.currentDate = new Date(frame[1]);
    if (frame.length === 5) {
        space.leave();
        map.viewCenter = { ra: frame[2], dec: frame[3] };
        map.zoom = frame[4];
    } else {
        if (!space.active) space.enter();
        space.viewFov = frame[13] ?? DEFAULT_FLIGHT_FOV;
        space.anchor = null;
        space.updateWorld();
        space.camera.standAt(frame.slice(2, 5), frame.slice(9, 12));
        space.camera.rotation = normalizeRotation(frame.slice(5, 9));
        if ((space.faintStar?.star?.faintIndex ?? -1) !== frame[12]) {
            const target = map.findObject({ type: 'star', faintIndex: frame[12] });
            space.faintStar = target && { star: target, ...motionVectors(target) };
        }
    }
    map.requestRender();
}

// A fragment stays in the browser. Gzip shortens moving tracks on browsers with native streams.
export async function encodeFilm(film) {
    const raw = JSON.stringify(film);
    if (raw.length < 900 || !window.CompressionStream || !window.DecompressionStream) return encodeURIComponent(raw);
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    return 'z' + btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_');
}

export async function decodeFilm(token) {
    if (!token || token.length > MAX_BYTES * 3) return null;
    try {
        if (token[0] !== 'z') return parseFilm(JSON.parse(decodeURIComponent(token)));
        const packed = atob(token.slice(1).replaceAll('-', '+').replaceAll('_', '/'));
        const bytes = Uint8Array.from(packed, b => b.charCodeAt(0));
        const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
        const raw = new Uint8Array(MAX_BYTES);
        let at = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (at + value.length > MAX_BYTES) {
                await reader.cancel();
                return null;
            }
            raw.set(value, at);
            at += value.length;
        }
        return parseFilm(JSON.parse(new TextDecoder().decode(raw.subarray(0, at))));
    } catch {
        return null;
    }
}
