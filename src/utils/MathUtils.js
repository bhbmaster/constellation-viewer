// Mathematical utilities

export class MathUtils {
    /**
     * Get star size based on magnitude. Magnitude is logarithmic, so size falls off smoothly.
     * @param {number} magnitude - Star magnitude (lower is brighter)
     * @returns {number} Star radius in pixels
     */
    static getStarSize(magnitude) {
        return Math.max(0.7, Math.min(4.6, 3.1 * Math.pow(10, -0.11 * magnitude)));
    }

    /**
     * Get a star's real tint from its B-V colour index
     * @param {number} bv - B-V colour index (about -0.3 for blue stars, 2 for red ones)
     * @returns {string} Color hex string
     */
    static getStarColor(bv) {
        if (bv < -0.1) return '#AABFFF';
        if (bv < 0.15) return '#D5E0FF';
        if (bv < 0.45) return '#F9F5FF';
        if (bv < 0.8) return '#FFF4E8';
        if (bv < 1.2) return '#FFDDB4';
        return '#FFBB7B';
    }

    /**
     * Clamp value between min and max
     * @param {number} value - Value to clamp
     * @param {number} min - Minimum value
     * @param {number} max - Maximum value
     * @returns {number} Clamped value
     */
    static clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    /**
     * Convert degrees to radians
     * @param {number} degrees - Angle in degrees
     * @returns {number} Angle in radians
     */
    static degToRad(degrees) {
        return degrees * Math.PI / 180;
    }

    /**
     * Convert radians to degrees
     * @param {number} radians - Angle in radians
     * @returns {number} Angle in degrees
     */
    static radToDeg(radians) {
        return radians * 180 / Math.PI;
    }
}
