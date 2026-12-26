// Coordinate transformation utilities
import { CONSTANTS } from './Constants.js';

const RAD = Math.PI / 180;

export class CoordinateUtils {
    /**
     * Screen radius of the visible hemisphere
     * @param {number} zoom - Current zoom level
     * @param {Object} canvas - Canvas dimensions {width, height}
     * @returns {number} Radius in pixels
     */
    static getScale(zoom, canvas) {
        return zoom * Math.min(canvas.width, canvas.height) * CONSTANTS.PROJECTION.BASE_SCALE;
    }

    /**
     * Build a fast RA/Dec to screen function for one view. Use this when projecting many points.
     *
     * Stereographic projection of the hemisphere around the view center, drawn the way the sky
     * looks from the ground: with north up, east (increasing RA) is to the LEFT.
     *
     * @param {Object} viewCenter - Current view center {ra, dec}
     * @param {number} zoom - Current zoom level
     * @param {Object} canvas - Canvas dimensions {width, height}
     * @returns {Function} (ra, dec) => {x, y}, or null when the point is behind the viewer
     */
    static createProjector(viewCenter, zoom, canvas) {
        const sinCenter = Math.sin(viewCenter.dec * RAD);
        const cosCenter = Math.cos(viewCenter.dec * RAD);
        const scale = this.getScale(zoom, canvas);
        const centerX = canvas.width / 2;
        const centerY = canvas.height / 2;

        return (ra, dec) => {
            const raRad = (ra - viewCenter.ra) * 15 * RAD;
            const sinDec = Math.sin(dec * RAD);
            const cosDec = Math.cos(dec * RAD);
            const cosRa = Math.cos(raRad);
            const cosC = sinCenter * sinDec + cosCenter * cosDec * cosRa;

            if (!(cosC > 0) || Math.abs(dec) > 90) return null;

            const k = scale / (1 + cosC);
            return {
                x: centerX - k * cosDec * Math.sin(raRad),
                y: centerY - k * (cosCenter * sinDec - sinCenter * cosDec * cosRa)
            };
        };
    }

    /**
     * Convert RA/Dec to screen coordinates
     * @param {number} ra - Right Ascension in hours
     * @param {number} dec - Declination in degrees
     * @param {Object} viewCenter - Current view center {ra, dec}
     * @param {number} zoom - Current zoom level
     * @param {Object} canvas - Canvas dimensions {width, height}
     * @returns {Object|null} Screen coordinates {x, y} or null if behind viewer
     */
    static skyToScreen(ra, dec, viewCenter, zoom, canvas) {
        return this.createProjector(viewCenter, zoom, canvas)(ra, dec);
    }

    /**
     * Convert screen coordinates to RA/Dec. Exact inverse of skyToScreen.
     * @param {number} x - Screen x coordinate
     * @param {number} y - Screen y coordinate
     * @param {Object} viewCenter - Current view center {ra, dec}
     * @param {number} zoom - Current zoom level
     * @param {Object} canvas - Canvas dimensions {width, height}
     * @returns {Object} {ra, dec, visible}; visible is false outside the drawn hemisphere
     */
    static screenToSky(x, y, viewCenter, zoom, canvas) {
        const scale = this.getScale(zoom, canvas);
        const dx = (canvas.width / 2 - x) / scale;
        const dy = (canvas.height / 2 - y) / scale;
        const rho = Math.hypot(dx, dy);

        if (rho === 0) {
            return { ra: this.normalizeRA(viewCenter.ra), dec: viewCenter.dec, visible: true };
        }

        const c = 2 * Math.atan(rho);
        const sinC = Math.sin(c);
        const cosC = Math.cos(c);
        const sinCenter = Math.sin(viewCenter.dec * RAD);
        const cosCenter = Math.cos(viewCenter.dec * RAD);

        const sinDec = cosC * sinCenter + dy * sinC * cosCenter / rho;
        const ra = Math.atan2(dx * sinC, rho * cosCenter * cosC - dy * sinCenter * sinC);

        return {
            ra: this.normalizeRA(viewCenter.ra + ra / RAD / 15),
            dec: Math.asin(Math.max(-1, Math.min(1, sinDec))) / RAD,
            visible: rho <= 1
        };
    }

    /**
     * Angle on the sky between two positions
     * @param {Object} a - {ra, dec}
     * @param {Object} b - {ra, dec}
     * @returns {number} Separation in degrees
     */
    static angularSeparation(a, b) {
        const cos = Math.sin(a.dec * RAD) * Math.sin(b.dec * RAD) +
                    Math.cos(a.dec * RAD) * Math.cos(b.dec * RAD) * Math.cos((a.ra - b.ra) * 15 * RAD);
        return Math.acos(Math.max(-1, Math.min(1, cos))) / RAD;
    }

    /**
     * A point on the shortest path between two sky positions
     * @param {Object} a - {ra, dec} at t = 0
     * @param {Object} b - {ra, dec} at t = 1
     * @param {number} t - Fraction of the way
     * @returns {Object} {ra, dec}
     */
    static interpolate(a, b, t) {
        const angle = this.angularSeparation(a, b) * RAD;
        if (angle < 1e-6 || Math.PI - angle < 1e-6 || t >= 1) return { ra: b.ra, dec: b.dec };
        const [u, v] = [Math.sin((1 - t) * angle), Math.sin(t * angle)].map(w => w / Math.sin(angle));
        const along = pick => u * pick(a.ra * 15 * RAD, a.dec * RAD) + v * pick(b.ra * 15 * RAD, b.dec * RAD);
        const x = along((ra, dec) => Math.cos(dec) * Math.cos(ra));
        const y = along((ra, dec) => Math.cos(dec) * Math.sin(ra));
        const z = along((ra, dec) => Math.sin(dec));
        return {
            ra: this.normalizeRA(Math.atan2(y, x) / RAD / 15),
            dec: Math.atan2(z, Math.hypot(x, y)) / RAD
        };
    }

    /**
     * Calculate distance between two screen points
     * @param {Object} point1 - {x, y}
     * @param {Object} point2 - {x, y}
     * @returns {number} Distance in pixels
     */
    static distance(point1, point2) {
        return Math.hypot(point1.x - point2.x, point1.y - point2.y);
    }

    /**
     * Normalize RA to 0-24 range
     * @param {number} ra - Right Ascension in hours
     * @returns {number} Normalized RA
     */
    static normalizeRA(ra) {
        return ((ra % 24) + 24) % 24;
    }

    /**
     * Clamp declination to -90 to 90 range
     * @param {number} dec - Declination in degrees
     * @returns {number} Clamped declination
     */
    static clampDec(dec) {
        return Math.max(-90, Math.min(90, dec));
    }

    /**
     * Format a position the way star charts do
     * @param {number} ra - Right Ascension in hours
     * @param {number} dec - Declination in degrees
     * @returns {string} For example 'RA 05h 55m, Dec +7.4°'
     */
    static format(ra, dec) {
        const minutes = Math.round(this.normalizeRA(ra) * 60) % 1440;
        const pad = value => String(value).padStart(2, '0');
        const sign = dec < 0 ? '−' : '+';
        return `RA ${pad(Math.floor(minutes / 60))}h ${pad(minutes % 60)}m, Dec ${sign}${Math.abs(dec).toFixed(1)}°`;
    }
}
