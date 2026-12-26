// Where a phone points: from its motion sensors to a direction in the sky
const RAD = Math.PI / 180;

// Magnetic field of Earth in nT for 2025, by degree and order: [g, h]. From IGRF-14, up to degree 8.
// https://www.ngdc.noaa.gov/IAGA/vmod/coeffs/igrf14coeffs.txt
const FIELD = [
    [[-29350, 0], [-1410.3, 4545.5]],
    [[-2556.2, 0], [2950.9, -3133.6], [1648.7, -814.2]],
    [[1360.9, 0], [-2404.2, -56.9], [1243.8, 237.6], [453.4, -549.6]],
    [[894.7, 0], [799.6, 278.6], [55.8, -134], [-281.1, 212], [12, -375.4]],
    [[-232.9, 0], [369, 45.3], [187.2, 220], [-138.7, -122.9], [-141.9, 42.9], [20.9, 106.2]],
    [[64.3, 0], [63.8, -18.4], [76.7, 16.8], [-115.7, 48.9], [-40.9, -59.8], [14.9, 10.9], [-60.8, 72.8]],
    [[79.6, 0], [-76.9, -48.9], [-8.8, -14.4], [59.3, -1], [15.8, 23.5], [2.5, -7.4], [-11.2, -25.1], [14.3, -2.2]],
    [[23.1, 0], [10.9, 7.2], [-17.5, -12.6], [2, 11.5], [-21.8, -9.7], [16.9, 12.7], [14.9, 0.7], [-16.8, -5.2], [1, 3.9]]
];

/** How far a compass needle points to the east of true north, in degrees. It drifts by about 0.1 degrees a year. */
export function declination({ latitude, longitude }) {
    const [lat, lon] = [Math.min(89.9, Math.max(-89.9, latitude)) * RAD, longitude * RAD];
    // The model counts from the center of the round Earth, places on maps from the flattened one
    const flat = Math.atan(0.99330562 * Math.tan(lat));
    const radius = 6371.2 / (6378.137 * (1 - Math.sin(flat) ** 2 / 298.257));
    const [cos, sin] = [Math.sin(flat), Math.cos(flat)]; // of the angle from the north pole
    let north = 0;
    let east = 0;
    // Legendre functions P and their slopes D, normalized after Schmidt
    const P = [[1]];
    const D = [[0]];
    for (let n = 1; n <= FIELD.length; n++) {
        P[n] = [];
        D[n] = [];
        const power = radius ** (n + 2);
        for (let m = 0; m <= n; m++) {
            if (m === n) {
                const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n));
                P[n][m] = k * sin * P[n - 1][m - 1];
                D[n][m] = k * (sin * D[n - 1][m - 1] + cos * P[n - 1][m - 1]);
            } else {
                const root = Math.sqrt(n * n - m * m);
                const k = Math.sqrt((n - 1) ** 2 - m * m) / root;
                P[n][m] = (2 * n - 1) / root * cos * P[n - 1][m] - k * (P[n - 2]?.[m] ?? 0);
                D[n][m] = (2 * n - 1) / root * (cos * D[n - 1][m] - sin * P[n - 1][m]) - k * (D[n - 2]?.[m] ?? 0);
            }
            const [g, h] = FIELD[n - 1][m];
            north += power * (g * Math.cos(m * lon) + h * Math.sin(m * lon)) * D[n][m];
            east += power * m * (g * Math.sin(m * lon) - h * Math.cos(m * lon)) * P[n][m] / sin;
        }
    }
    return Math.atan2(east, north) / RAD;
}

/**
 * Direction in which the camera on the back of a phone looks, and which way is up on its screen
 * @param {Object} event - {alpha, beta, gamma} in degrees, as browsers report them
 * @param {number} [turned] - Angle of the screen: 0 upright, 90 or 270 on its side
 * @returns {Object} {forward, up, top}: unit vectors [east, north, up]. top points out of the upper edge of the phone
 */
export function readPose({ alpha, beta, gamma }, turned = 0) {
    const [ca, cb, cg] = [alpha, beta, gamma].map(v => Math.cos(v * RAD));
    const [sa, sb, sg] = [alpha, beta, gamma].map(v => Math.sin(v * RAD));
    const right = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg];
    const top = [-sa * cb, ca * cb, sb];
    const forward = [-(ca * sg + sa * sb * cg), -(sa * sg - ca * sb * cg), -cb * cg];
    const [c, s] = [Math.cos(turned * RAD), Math.sin(turned * RAD)];
    return { forward, top, up: top.map((v, i) => v * c + right[i] * s) };
}

/** Turn a direction [east, north, up] around the vertical, clockwise as seen from above */
export function turnAround([east, north, up], degrees) {
    const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
    return [east * c + north * s, north * c - east * s, up];
}

/** Compass direction of a vector [east, north, up] in degrees */
export const headingOf = ([east, north]) => (Math.atan2(east, north) / RAD + 360) % 360;

/** Listens to the sensors and works out the direction, corrected for true north */
export class PhoneSensor {
    /**
     * @param {Object} place - {latitude, longitude} of the phone
     * @param {Function} onPose - Called with {forward, up} for each reading
     */
    constructor(place, onPose) {
        this.onPose = onPose;
        this.declination = declination(place);
        this.offset = null; // what to add to the direction that the sensors give to get the one of the compass
        this.hasCompass = false;
        this.listener = event => this.read(event);
    }

    /** Whether this browser could have sensors at all. Computers have the events but never send them. */
    static get isPossible() {
        return typeof window.DeviceOrientationEvent === 'function' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    }

    /**
     * Start listening. Must be called from a click, since iPhones then ask for permission.
     * @returns {Promise<boolean>} Whether it was allowed
     */
    async start() {
        const { requestPermission } = window.DeviceOrientationEvent;
        if (requestPermission) {
            const answer = await requestPermission.call(window.DeviceOrientationEvent).catch(() => 'denied');
            if (answer !== 'granted') return false;
        }
        // Android has a separate event for directions that are tied to north
        this.eventName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
        window.addEventListener(this.eventName, this.listener);
        return true;
    }

    stop() {
        window.removeEventListener(this.eventName, this.listener);
    }

    read(event) {
        if (event.alpha === null || event.beta === null) return;
        const pose = readPose(event, window.screen?.orientation?.angle ?? window.orientation ?? 0);
        if (Number.isFinite(event.webkitCompassHeading)) this.follow(event.webkitCompassHeading, pose, event);
        else if (event.absolute || this.eventName === 'deviceorientationabsolute') {
            this.offset = 0;
            this.hasCompass = true;
        }
        const turn = (this.offset ?? 0) + (this.hasCompass ? this.declination : 0);
        this.onPose({ forward: turnAround(pose.forward, turn), up: turnAround(pose.up, turn) });
    }

    /**
     * iPhones count from wherever the phone pointed at first, and report the compass separately. That is the direction
     * of the upper edge, which only means something while the phone is neither flat, nor upright, nor on its side.
     */
    follow(heading, { top }, { beta, gamma, webkitCompassAccuracy = 0 }) {
        if (webkitCompassAccuracy < 0) return; // not calibrated
        const isClear = beta > 10 && beta < 78 && Math.abs(gamma) < 35;
        if (!isClear && this.offset !== null) return;
        const wanted = heading - headingOf(top);
        if (this.offset === null) this.offset = wanted;
        else this.offset += (((wanted - this.offset) % 360 + 540) % 360 - 180) * 0.05; // the compass trembles
        this.hasCompass = true;
    }
}
