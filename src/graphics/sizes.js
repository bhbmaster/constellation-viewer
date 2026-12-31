// How large objects are drawn. Real planets and galaxies would be invisible dots at these zoom
// levels, so symbols are enlarged and grow as you zoom in.
import { smoothstep } from '../utils/Vector.js';

/**
 * In flight, the distant point stays behind the model until the model spans it.
 * All radii are in CSS pixels, including when rendering at reduced resolution.
 */
export function pointDetail(pixels, start, filled, end) {
    return { resolved: smoothstep(start, filled, pixels), point: 1 - smoothstep(filled, end, pixels) };
}

/** Radius in pixels of any object other than a star */
export function objectRadius({ type, size }, zoom) {
    const z = Math.max(0.7, zoom);
    if (type === 'blackhole') return size * 1.3 * z;
    if (type === 'sun' || type === 'moon' || type === 'planet') return size * Math.pow(z, 0.7);
    return size * 1.5 * Math.pow(z, 0.75);
}
