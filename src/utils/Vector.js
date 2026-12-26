// Small helpers for 3D vectors [x, y, z] and rotations stored as unit quaternions [x, y, z, w]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]
];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, factor) => [a[0] * factor, a[1] * factor, a[2] * factor];
export const length = a => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a) => {
    const size = length(a);
    return size > 0 ? scale(a, 1 / size) : [0, 0, 1];
};
/** Angle between two vectors in radians, also exact for tiny ones */
export const angleBetween = (a, b) => Math.atan2(length(cross(a, b)), dot(a, b));
export const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

/** Unit vector toward a sky position. RA in hours, Dec in degrees. */
export function direction(ra, dec) {
    const a = ra * Math.PI / 12;
    const d = dec * Math.PI / 180;
    return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/** Sky position {ra, dec} of a vector */
export function toSky([x, y, z]) {
    return {
        ra: ((Math.atan2(y, x) * 12 / Math.PI) + 24) % 24,
        dec: Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI
    };
}

/** Rotation that applies b first, then a */
export function multiply(a, b) {
    const [ax, ay, az, aw] = a;
    const [bx, by, bz, bw] = b;
    return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz
    ];
}

/** Rotation around a unit axis, counterclockwise seen from its tip */
export function rotation(axis, angle) {
    const s = Math.sin(angle / 2);
    return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

export function rotate(q, v) {
    const t = scale(cross(q, v), 2);
    return add(add(v, scale(t, q[3])), cross(q, t));
}

export const normalizeRotation = (q) => {
    const size = Math.hypot(...q);
    return q.map(value => value / size);
};

/** Turn smoothly from rotation a to b the short way */
export function slerp(a, b, t) {
    let cosine = a.reduce((sum, value, i) => sum + value * b[i], 0);
    const target = cosine < 0 ? b.map(value => -value) : b;
    cosine = Math.min(1, Math.abs(cosine));
    const angle = Math.acos(cosine);
    if (angle < 1e-5) return normalizeRotation(mix(a, target, t));
    return normalizeRotation(a.map((value, i) =>
        (value * Math.sin((1 - t) * angle) + target[i] * Math.sin(t * angle)) / Math.sin(angle)));
}

/** Rotation of a camera that looks along `forward`, with `up` as close to upward as possible */
export function lookRotation(forward, up) {
    const back = scale(normalize(forward), -1);
    let right = cross(up, back);
    if (length(right) < 1e-6) right = cross(Math.abs(back[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], back);
    right = normalize(right);
    const top = cross(back, right);

    // Matrix with columns right, top, back to quaternion
    const [m00, m10, m20] = right;
    const [m01, m11, m21] = top;
    const [m02, m12, m22] = back;
    const trace = m00 + m11 + m22;
    let q;
    if (trace > 0) q = [m21 - m12, m02 - m20, m10 - m01, 1 + trace];
    else if (m00 > m11 && m00 > m22) q = [1 + m00 - m11 - m22, m01 + m10, m02 + m20, m21 - m12];
    else if (m11 > m22) q = [m01 + m10, 1 + m11 - m00 - m22, m12 + m21, m02 - m20];
    else q = [m02 + m20, m12 + m21, 1 + m22 - m00 - m11, m10 - m01];
    return normalizeRotation(q);
}

/** Axes of a camera with the given rotation */
export const axesOf = q => ({
    right: rotate(q, [1, 0, 0]), up: rotate(q, [0, 1, 0]), forward: rotate(q, [0, 0, -1])
});

/** Goes smoothly from 0 at `from` to 1 at `to`, as in GLSL */
export function smoothstep(from, to, value) {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
}
