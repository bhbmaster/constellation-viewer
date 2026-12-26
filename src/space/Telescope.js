// A telescope on the surface of Earth. It follows an object through the sky while Earth turns, and knows how
// bright the air above it is: by day, at dusk, and in the shadow of an eclipse.
import { coveredPart } from '../components/Eclipses.js';
import { altitudeOf, azimuthOf, litPart, nameOfWind, standOn } from '../utils/Horizon.js';
import { MathUtils } from '../utils/MathUtils.js';
import { KM } from '../utils/Units.js';
import { turnAround } from '../utils/Compass.js';
import { add, angleBetween, dot, length, lookRotation, mix, normalize, scale, smoothstep, subtract } from '../utils/Vector.js';

const RAD = Math.PI / 180;
export const FIELDS = { min: 0.01, max: 110 }; // degrees
const DARK_FROM = 0.32; // brightness of the air above which only a part of the starlight gets through

/** Brightness of the air for a height of the Sun in degrees, on the scale of the eye: 0 at night, 1 by day */
export const daylight = altitude => MathUtils.clamp((altitude + 17) / 25, 0, 1) ** 1.25;

/** How dim the daylight looks when only a part of the Sun shines. The eye adapts, so most of the change comes at the end. */
export const eclipseLight = visible => MathUtils.clamp((Math.log10(visible + 3e-4) + 6) / 6, 0, 1);

export class Telescope {
    /**
     * @param {Object|null} place - {name, latitude, longitude}, or null for a telescope in space close to Earth
     * @param {Object|null} object - What to follow
     * @param {number} field - Width of the view in degrees
     * @param {Object|null} aim - {azimuth, altitude} in degrees, to look at a fixed part of the sky instead
     */
    constructor(place, object, field, aim = null) {
        this.place = place;
        this.aim = aim;
        this.object = object;
        this.field = MathUtils.clamp(field, FIELDS.min, FIELDS.max);
        this.turned = [0, 0]; // how far the view is turned away from the object to the left and up, in radians
        this.isTouched = false; // whether the user has zoomed or turned
        this.pose = null; // {forward, up} of a phone that points it, as [east, north, up]
        this.correction = 0; // by how much the user has turned the sky to fit, in degrees
        this.isClear = false; // show the stars by day too, and through the ground
    }

    /** Let a phone point it. The hand trembles, so follow small moves slowly and large ones at once. */
    hold(pose) {
        const last = this.pose;
        const share = last ? MathUtils.clamp(0.12 + angleBetween(last.forward, pose.forward) * 6, 0, 1) : 1;
        this.pose = last ? {
            forward: normalize(mix(last.forward, pose.forward, share)), up: normalize(mix(last.up, pose.up, share))
        } : pose;
    }

    /** Move the camera to the telescope and point it. earth: body from SolarSystem. */
    point(camera, date, earth, target) {
        camera.flight = null;
        if (!this.place) {
            camera.position = earth.position; // Earth itself is not drawn
            camera.rotation = lookRotation(subtract(target, earth.position), [0, 0, 1]);
            camera.turn(...this.turned);
            return;
        }
        this.stand = standOn(this.place, date);
        camera.position = add(earth.position, scale(this.stand.position, KM * 1.0000005));
        const way = this.aim ? null : normalize(subtract(target, camera.position));
        this.altitude = this.aim?.altitude ?? altitudeOf(way, this.stand);
        this.azimuth = this.aim?.azimuth ?? azimuthOf(way, this.stand);
        if (this.pose) {
            const { east, north, up } = this.stand;
            const [forward, top] = [this.pose.forward, this.pose.up].map((vector) => {
                const [e, n, u] = turnAround(vector, this.correction);
                return add(add(scale(east, e), scale(north, n)), scale(up, u));
            });
            this.altitude = altitudeOf(forward, this.stand);
            this.azimuth = azimuthOf(forward, this.stand);
            camera.rotation = lookRotation(forward, top);
            return;
        }
        // Turn along the horizon and up or down, so that the ground stays level
        const { up, north, east } = this.stand;
        const height = MathUtils.clamp(this.altitude * RAD + this.turned[1], -1.5707, 1.5707);
        const side = this.azimuth * RAD - this.turned[0] / Math.max(Math.cos(this.altitude * RAD), 0.05);
        const level = add(scale(north, Math.cos(side)), scale(east, Math.sin(side)));
        camera.rotation = lookRotation(add(scale(level, Math.cos(height)), scale(up, Math.sin(height))), up);
    }

    /** Whether the ground covers a direction. way: vector from the camera */
    isBelowGround(way) {
        return Boolean(this.place) && !this.isClear && dot(way, this.stand.up) < 0;
    }

    /** Look a little to the left and up, in radians */
    turn(left, up) {
        this.isTouched = true;
        if (this.pose) this.correction -= left / RAD / Math.max(Math.cos(this.altitude * RAD), 0.2);
        // On the ground the view ends straight up and straight down, and from there the way back starts at once
        const [lowest, highest] = this.place ? [-90, 90].map(limit => (limit - (this.altitude ?? 0)) * RAD) : [-Infinity, Infinity];
        this.turned = [this.turned[0] + left, MathUtils.clamp(this.turned[1] + up, lowest, highest)];
    }

    /** Narrow or widen the view */
    zoom(amount) {
        this.isTouched = true;
        this.field = MathUtils.clamp(this.field * Math.exp(-amount), FIELDS.min, FIELDS.max);
    }

    /**
     * What the air above looks like
     * @param {Array} position - Of the camera (AU)
     * @param {Function} find - Returns a body by name
     * @param {number} years - Years since 2000
     * @returns {Object|null} See SpaceRenderer.drawGround. null in space, where there is no air
     */
    describe(position, find, years) {
        if (!this.place) return null;
        const { up, east } = this.stand;
        const look = (name) => {
            const body = find(name);
            const way = subtract(body.position, position);
            return { body, way, size: Math.asin(Math.min(1, body.radius / length(way))) };
        };
        const sun = look('Sun');
        const moon = look('Moon');
        const apart = angleBetween(sun.way, moon.way);
        if (this.isClear) return { up, east, sun: normalize(sun.way), light: 0.04, filter: 1, visible: 1, stars: 1, front: null, moonBoost: 1, sheer: 0.45 };
        const visible = 1 - coveredPart(sun.size, moon.size, apart);
        const altitude = altitudeOf(sun.way, this.stand);
        const isUp = altitude > -0.9;

        // The full Moon brightens the night, unless it is in the shadow of Earth
        const shadow = this.shadeOnMoon(find('Earth'), moon.body);
        const moonlight = 0.17 * litPart(moon.way, sun.way) ** 2 * smoothstep(-2, 25, altitudeOf(moon.way, this.stand)) * (1 - shadow);
        const light = Math.max(moonlight, daylight(altitude) * (isUp ? eclipseLight(visible) : 1));
        return {
            up, east, sun: normalize(sun.way), light, filter: 0.3 + 0.7 * smoothstep(0.7, 8, this.field), visible: isUp ? visible : 1,
            stars: light < DARK_FROM ? 1 - 0.55 * light / DARK_FROM : 0.45 * Math.max(0, 1 - (light - DARK_FROM) / 0.38) ** 2,
            front: visible < 0.9999 ? moon.body : null,
            // The Sun was most active in 2024 and repeats that about every 11 years
            activity: 0.5 + 0.5 * Math.cos((years - 24.8) / 11.1 * 2 * Math.PI), seed: Math.floor(years * 12.37) % 97 + 1.5,
            moonBoost: 1 + 5.5 * smoothstep(0.80, 1, shadow) - 0.25 * (1 - shadow)
        };
    }

    /** Part of the Moon that lies in the dark core of Earth's shadow */
    shadeOnMoon(earth, moon) {
        const way = normalize(earth.position);
        const offset = subtract(moon.position, earth.position);
        const behind = dot(offset, way);
        if (behind < 0) return 0;
        const core = earth.radius * 1.01 - behind * 0.00461;
        return coveredPart(moon.radius, core, length(subtract(offset, scale(way, behind))));
    }

    /** Words for the status display */
    get status() {
        const round = value => (value < 9.95 ? value.toPrecision(2) : Math.round(value));
        const field = this.field < 1 ? `${round(this.field * 60)} arcminutes` : `${round(this.field)}°`;
        if (!this.place) return ['Seen from Earth', `Width of the view: ${field}`];
        const height = this.altitude < 0 ? 'below the horizon' : `${Math.round(this.altitude)}° high in the ${nameOfWind(this.azimuth)}`;
        return [`Seen from ${this.place.name}`, height.replace(/^./, letter => letter.toUpperCase()), `Width of the view: ${field}`];
    }
}

/** Focal length for a field of view given in degrees */
export const focalFor = (field, pixels) => pixels / 2 / Math.tan(field / 2 * RAD);
