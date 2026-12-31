// Flight through space: input, movement, travel to objects, and labels. The picture itself comes from
// SpaceRenderer. StarMap owns the date, the display options and the selected object.
import { BODIES } from '../components/SolarSystem.js';
import { FlightHud } from '../components/FlightHud.js';
import { CruiseControl, MAX_CRUISE_PACE } from './CruiseControl.js';
import { magnitudeOf } from './Passes.js';
import { GROUPS } from './Satellites.js';
import { SpaceCamera } from './SpaceCamera.js';
import { Telescope, focalFor } from './Telescope.js';
import { BLACK_HOLES } from '../data/ConstellationData.js';
import { PLACED_DEEP_SKY } from '../data/Distances.js';
import { CLOUD_JETS, HOLE_EXTRAS, SPINNING_STARS } from '../data/Wonders.js';
import { FIGURES, MOVING_STARS, findMovingStar, starPosition } from '../data/StarMotion.js';
import { CoordinateUtils } from '../utils/CoordinateUtils.js';
import { CONSTANTS, DEFAULT_FLIGHT_FOV, validFlightFov } from '../utils/Constants.js';
import { MathUtils } from '../utils/MathUtils.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { readStarKey, starKey } from '../utils/ViewLink.js';
import { dragThreshold, pick, readModifiers, readWheel } from '../utils/Pointing.js';
import { LIGHT_YEAR, KM, PARSEC, formatDistance, formatSpeed } from '../utils/Units.js';
import {
    smoothstep, add, angleBetween, cross, direction, dot, length, lookRotation, normalizeRotation, mix, normalize, scale, subtract, toSky
} from '../utils/Vector.js';
import { intoAxes } from '../graphics/BodyRenderer.js';
import { GALAXY_RADIUS, outsideGalaxy } from '../graphics/SpaceRenderer.js';
import { insideGalaxy } from '../graphics/GalaxyRenderer.js';
import { companionAt } from '../graphics/WonderRenderer.js';
import { axesOf } from '../graphics/DeepSkyRenderer.js';
import { lookOf } from '../graphics/deepSkyShapes.js';
import { trail } from '../graphics/SkyRenderer.js';

const FONT = '"Avenir Next", "Segoe UI", Inter, system-ui, sans-serif';
const VIEW_SHARE = 0.95; // original projection, 55.517° across the shorter side
const AMBIENT_INTERVAL = 1000 / 31;
// Far beyond the last catalog galaxy. Leave headroom under the 10^16 AU
// coordinate limit of saved views and tours, even after link rounding.
const FLIGHT_LIMIT = 9e15;
const HOLE_HORIZON = 2.953 * KM; // radius of a black hole for each Sun of mass
const KEYS = {
    w: 'forward', s: 'back', a: 'left', d: 'right', r: 'up', f: 'down', q: 'rollLeft', e: 'rollRight',
    arrowup: 'lookUp', arrowdown: 'lookDown', arrowleft: 'lookLeft', arrowright: 'lookRight',
    '+': 'closer', '=': 'closer', '-': 'farther', '_': 'farther', shift: 'boost', alt: 'careful'
};
const MOVES = ['forward', 'back', 'left', 'right', 'up', 'down'];
const SOLID = ['sun', 'moon', 'planet', 'star', 'blackhole', 'satellite', 'pulsar', 'binary', 'spinner']; // what we cannot fly or look through
const HOLLOW = ['galaxy', 'nebula', 'dark', 'globular', 'open']; // and what we can fly into

/** Our galaxy as a place to look at from outside */
export const MILKY_WAY = {
    name: 'Milky Way', type: 'galaxy', ra: 17.7611, dec: -29.0078, note: 'Our home galaxy, seen from outside'
};

// Black holes and deep sky objects do not move here, so place them once
export const HOLES = BLACK_HOLES.map((hole) => {
    const toward = direction(hole.ra, hole.dec);
    // Tilt the disk so that a visitor from Earth arrives slightly above it
    const side = normalize(cross(toward, [0.3, 0.2, 1]));
    const axis = normalize(add(cross(side, toward), scale(toward, -0.15)));
    const x = normalize(cross(axis, [1, 0, 0]));
    return {
        name: hole.name, type: hole.type, note: hole.note, ra: hole.ra, dec: hole.dec,
        position: scale(toward, hole.lightYears * LIGHT_YEAR), radius: hole.suns * HOLE_HORIZON,
        axes: [x, cross(axis, x), axis], seed: hole.ra * 3.1, ...HOLE_EXTRAS[hole.name]
    };
});
export const CLOUDS = PLACED_DEEP_SKY.map(object => ({
    ...object, position: scale(direction(object.ra, object.dec), object.lightYears * LIGHT_YEAR),
    radius: object.span * LIGHT_YEAR, jets: CLOUD_JETS[object.name]
}));
const LABELED_FROM = 60 * LIGHT_YEAR; // how far away neutron stars and doubles have a name
const MIN_CLOUD_ROOM = 0.3; // as a fraction of the radius
const DISK_PACE = 0.16; // free flight slows among the stars in a galaxy's disk

const RAD = Math.PI / 180;

/**
 * Free space around a place near or inside a cloud (AU), which sets how fast we fly there. Inside a disk full of stars
 * it is small, so that they do not rush past unseen. way: from its middle to the place
 */
export function roomIn(cloud, position, way = subtract(position, cloud.position)) {
    const { radius, type, look: wonder } = cloud;
    const distance = length(way);
    if (wonder) return Math.max(distance - radius * wonder.near, radius * 0.02);
    const room = Math.max(distance - radius * 0.5, radius * MIN_CLOUD_ROOM);
    if (type !== 'galaxy' || distance > radius * 2) return room;
    const look = lookOf(cloud);
    const height = Math.abs(dot(way, axesOf(cloud, look.angle, look.flat)[2]));
    const outside = Math.max(Math.sqrt(Math.max(distance * distance - height * height, 0)) - radius, 0);
    return room * (DISK_PACE + (1 - DISK_PACE) * smoothstep(0.03, 0.45, Math.hypot(height, outside) / radius));
}

/** How flat a star is, and its axes, which turn with it. time: of the animation in seconds */
function spinOf(star, time) {
    const spin = SPINNING_STARS[star.name];
    if (!spin) return { flat: 0, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
    const [x, y, z] = axesOf(star, spin.turned * RAD, Math.cos(spin.inclination * RAD));
    const [c, s] = [Math.cos(spin.pace * time), Math.sin(spin.pace * time)];
    return { flat: spin.flat, axes: [add(scale(x, c), scale(y, s)), subtract(scale(y, c), scale(x, s)), z] };
}

/** Direction from the centre of a body to a place on it. axes: axes of the turning body. */
export function placeOnBody({ latitude, longitude }, axes) {
    const [x, y, z] = [
        Math.cos(latitude * RAD) * Math.cos(longitude * RAD), Math.cos(latitude * RAD) * Math.sin(longitude * RAD), Math.sin(latitude * RAD)
    ];
    return add(add(scale(axes[0], x), scale(axes[1], y)), scale(axes[2], z));
}

/** Rough size (AU), and true brightness of a star, from its colour and distance */
function describeStar({ mag, bv }, distance) {
    const absolute = mag - 5 * Math.log10(distance / PARSEC / 10);
    const temperature = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
    const suns = Math.sqrt(Math.pow(10, -0.4 * (absolute - 4.83))) * Math.pow(5772 / temperature, 2);
    return { absolute, kelvin: temperature, radius: Math.min(1500, Math.max(0.1, suns)) * 695700 * KM };
}

export class SpaceView {
    /** @param {StarMap} starMap */
    constructor(starMap) {
        this.map = starMap;
        this.camera = new SpaceCamera();
        this.active = false;
        this.target = null; // object we circle around, or null when flying freely
        this.faintStar = null; // only a visited faint star needs a solid surface
        this.anchor = null; // name of the body that carries us along
        this.telescope = null; // set while looking up from the surface of Earth
        this.meteors = null; // Meteors of a shower that is watched
        this.track = null; // way of a satellite across the sky: {points: [{altitude, azimuth, light}], labels: [{text, altitude, azimuth}]}
        this.path = null; // places on Earth along which the shadow of the Moon runs: [{latitude, longitude}]
        this.guests = null; // function that returns more to draw: {bodies, lines}, such as the rocks of a challenge
        this.isLocked = false; // the view cannot be moved
        this.viewFov = null; // temporary framing from a shared view or a cinematic tour
        this.isFast = false; // the 4× button for fingers
        this.pointers = new Map(); // fingers and buttons that are down
        this.pressed = new Set(); // what the keys and buttons that are down do
        this.velocity = [0, 0, 0]; // smoothed movement along right, up and forward, from -1 to 1
        this.push = 0; // way toward the target that the wheel still has to go, as in dolly
        this.spin = null; // the last step of a drag, which runs on for a moment
        this.speed = 0;
        this.hud = new FlightHud();
        this.cruise = new CruiseControl(this);
        this.warp = 0;
        this.marks = [];
        this.setupInput();
    }

    // ---------------------------------------------------------------- Entering and leaving

    /** Leave the sky map and stand at the home base on Earth */
    enter() {
        this.dismissHint?.();
        if (this.active || !this.map.sky.available) return;
        const { viewCenter } = this.map;
        this.active = true;
        document.body.classList.add('in-space');
        this.system = null;
        this.updateWorld();
        const earth = this.body('Earth');
        this.camera.flight = null;
        const home = placeOnBody(this.map.homeBase, earth.axes);
        this.camera.position = add(earth.position, scale(home, earth.radius * 1.006));
        // Look over the horizon toward the part of the sky that the map showed
        const wanted = direction(viewCenter.ra, viewCenter.dec);
        const flat = subtract(wanted, scale(home, dot(wanted, home)));
        this.camera.rotation = lookRotation(add(length(flat) > 0.05 ? normalize(flat) : earth.axes[2], scale(home, 0.02)), home);
        this.anchor = 'Earth';
        this.map.flight = null;
        this.map.followingObject = null;
        this.map.updateSpaceControls();
        if (!this.hasExplained && this.map.size.height > 380) {
            this.hasExplained = true;
            const isTouch = window.matchMedia?.('(pointer: coarse)')?.matches;
            this.dismissHint = this.map.showNotice(isTouch
                ? 'Drag to look around, pinch to move closer, and use the buttons to fly.'
                : 'Drag or swipe to look around. Scroll or pinch to move closer. Fly with W A S D. Press ? for all controls.', 9000);
        }
        this.previous = null;
        this.fade();
        cancelAnimationFrame(this.loop);
        this.loop = requestAnimationFrame(now => this.animate(now));
    }

    /**
     * Go straight to a place in space
     * @param {Object} view - Position in AU from the optional anchor or the Sun, camera rotation and optional fov in degrees
     * @param {Object|null} target - What to circle around
     */
    jumpTo({ position, rotation, anchor, fov }, target) {
        this.enter();
        if (!this.active) return;
        this.stopDrifting();
        this.viewFov = validFlightFov(fov) ? fov : null;
        this.updateWorld();
        const center = anchor && this.body(anchor)?.position;
        const key = readStarKey(anchor);
        const star = key ? this.map.findObject(key) : findMovingStar({ name: anchor }) && { type: 'star', name: anchor };
        const faint = star?.faintIndex != null ? star : target;
        this.faintStar = faint?.faintIndex != null ? findMovingStar(faint) : null;
        const far = anchor && !center && ([...HOLES, ...CLOUDS].find(({ name }) => name === anchor)
            ?? (star && this.locate(star)))?.position;
        this.camera.flight = null;
        if (center || far) this.camera.standAt(center ?? far, position);
        else this.camera.position = position;
        this.camera.rotation = normalizeRotation(rotation);
        this.anchor = center ? anchor : null;
        // Only circle around it if it is in the middle of the view, as when visiting it
        const way = target && this.camera.toward(this.locate(target).position);
        this.target = way && dot(normalize(way), this.camera.axes.forward) > 0.999 ? target : null;
    }

    /**
     * Look at something through a telescope on Earth
     * @param {Object|null} place - {name, latitude, longitude}, or null to stay above the air
     * @param {Object|null} object - What to follow
     * @param {number} field - Width of the view in degrees
     * @param {Object} [aim] - {azimuth, altitude}: a fixed part of the sky to look at, without an object
     */
    watch(place, object, field, aim = null) {
        const wasActive = this.active;
        this.enter();
        if (!this.active) return;
        this.stopDrifting();
        this.target = null;
        this.viewFov = null;
        this.telescope = new Telescope(place, object, field, aim);
        this.map.selectedObject = object;
        this.updateWorld();
        if (wasActive) this.fade();
        this.map.updateDisplay();
    }

    /** Go back to the sky as seen from Earth, looking the same way */
    leave() {
        if (!this.active) return;
        this.dismissHint?.();
        this.active = false;
        this.viewFov = null;
        cancelAnimationFrame(this.loop);
        document.body.classList.remove('in-space');
        this.pressed.clear();
        this.setFast(false);
        this.pointers.clear();
        this.isHeld = false;
        this.stopDrifting();
        this.target = null;
        this.faintStar = null;
        const { ra, dec } = toSky(this.camera.axes.forward);
        this.map.viewCenter = { ra, dec: CoordinateUtils.clampDec(dec) };
        this.map.followingObject = null;
        // The map has no place for Earth itself, moons of other planets or our galaxy
        if (this.map.selectedObject && !this.map.isOnMap(this.map.selectedObject)) this.map.selectedObject = null;
        this.map.updateSpaceControls();
        this.fade();
        this.map.updateDisplay();
    }

    /** Where the camera is, in the form that jumpTo takes. anchor: what to measure from, by default what carries us along */
    describePlace(anchor = this.anchor && this.body(this.anchor)) {
        const { camera } = this;
        const { rotation } = camera;
        // Next to something small and far away, the distance from the Sun would be much too coarse
        const { target } = this;
        const nearby = target?.type === 'star' ? target : this.nearest?.star;
        const star = nearby && { ...this.locate({ ...nearby, type: 'star' }), name: starKey(nearby) };
        const near = [...HOLES, ...CLOUDS, ...(star ? [star] : [])].map(thing => ({ thing, distance: length(camera.toward(thing.position)) }))
            .filter(({ thing, distance }) => distance < length(thing.position) * 1e-4).sort((a, b) => a.distance - b.distance);
        const from = anchor ?? near[0]?.thing;
        const position = from ? scale(camera.toward(from.position), -1) : camera.position;
        return { rotation, position, anchor: from?.name, fov: this.viewFov };
    }

    /** Soften the cut between the map and space */
    fade() {
        if (!this.map.animated) return;
        this.map.sky.canvas.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
    }

    // ---------------------------------------------------------------- The world around us

    /** Bring the positions of all bodies up to the shown date and move along with the nearest one */
    updateWorld() {
        const time = this.map.currentDate.getTime();
        const { arsenal } = this.map;
        if (this.system && this.time === time && this.version === arsenal.version) return;
        // What carries us along: the body close by, or the star that we circle
        const { anchor, target } = this;
        const findCarrier = () => (anchor ? this.body(anchor) : target?.type === 'star' ? this.locate(target) : null);
        const before = this.system && findCarrier()?.position;
        this.time = time;
        this.system = this.map.system();
        this.forgetLost();
        arsenal.carry();
        this.years = TimeUtils.getDaysSinceJ2000(this.map.currentDate) / 365.25;
        if (this.starYears === undefined || Math.abs(this.years - this.starYears) > 1 || this.version !== arsenal.version) {
            this.starYears = this.years;
            this.version = arsenal.version;
            const place = star => scale(starPosition(star, this.years), PARSEC);
            this.stars = MOVING_STARS
                .map(entry => ({ star: entry.star, position: arsenal.isDamaged ? arsenal.place(entry, this.years) : place(entry) }))
                .filter(({ position }) => position);
            this.lines = FIGURES.flatMap(({ lines }) => lines.flatMap(line =>
                line.slice(1).map((point, i) => ({ from: place(line[i]), to: place(point) }))));
        }
        const after = before && findCarrier()?.position;
        if (!after) return;
        const { camera } = this;
        const shift = subtract(after, before);
        camera.standAt(camera.position, add(camera.rest, shift));
        if (camera.flight) camera.flight.start = add(camera.flight.start, shift);
    }

    /** Satellites are only there for a few weeks around the day of their orbits */
    forgetLost() {
        if (this.anchor && !this.body(this.anchor)) this.anchor = null;
        const isLost = object => object?.type === 'satellite' && !this.body(object.name);
        if (isLost(this.telescope?.object)) this.telescope = null;
        if (isLost(this.map.selectedObject)) this.map.selectedObject = null;
        if (!isLost(this.target)) return;
        this.target = null;
        this.camera.flight = null;
        this.map.showNotice('The orbits of satellites are only known for a few weeks around today.', 8000);
    }

    body(name) {
        return this.system.find(body => body.name === name);
    }

    /**
     * Position and size of any object the map knows
     * @returns {Object} {position, radius} in AU
     */
    locate(object) {
        const found = this.body(object.name) ?? [...HOLES, ...CLOUDS, ...this.map.arsenal.clouds].find(item => item.name === object.name);
        if (found) return found;
        if (object.name === MILKY_WAY.name) {
            return { position: scale(direction(object.ra, object.dec), 26700 * LIGHT_YEAR), radius: GALAXY_RADIUS };
        }
        const entry = object.type === 'star' && findMovingStar(object);
        if (entry) {
            // A star that was blown up keeps its place, so that the view around it stays where it is
            const position = this.map.arsenal.bend(scale(starPosition(entry, this.starYears), PARSEC));
            return { position, radius: describeStar(entry.star, length(position)).radius };
        }
        // A constellation: a point in the middle of its stars
        return { position: scale(direction(object.ra, object.dec), 100 * LIGHT_YEAR), radius: 10 * LIGHT_YEAR };
    }

    /** The nearest thing and the free space up to its surface (AU). Sets how fast we move. */
    findNearest(position = this.camera.position, now = performance.now()) {
        let best = { name: '', distance: Infinity };
        // Next to something small and far away only the camera itself knows exactly where it is
        const wayFrom = position === this.camera.position ? center => scale(this.camera.toward(center), -1) : center => subtract(position, center);
        const { eaten } = this.map.arsenal;
        const consider = (name, center, radius, type) => {
            if (eaten.has(name)) return;
            const distance = Math.max(length(wayFrom(center)) - radius, radius * 0.02);
            if (distance < best.distance) best = { name, distance, type, center, radius };
        };
        for (const { name, position: at, radius, type } of this.system) consider(name, at, radius, type);
        for (const hole of HOLES) {
            const { name, position: at, radius, type } = hole;
            consider(name, at, radius * 1.5, type);
            if (!hole.star || length(wayFrom(at)) > hole.star.distance * 20) continue;
            const { way, radius: size } = companionAt(hole, this.map.animated ? now / 1000 : 20);
            consider(name, add(at, way), size, type);
        }
        for (const cloud of CLOUDS) {
            const { name, position: at, radius, type } = cloud;
            const distance = roomIn(cloud, position, wayFrom(at));
            if (distance < best.distance && !eaten.has(name)) best = { name, distance, type, center: at, radius, near: cloud.look?.near };
        }
        if (outsideGalaxy(position) < 1) {
            // Keep the visited faint star's surface even after we start flying freely.
            if (this.faintStar) {
                const center = this.map.arsenal.place(this.faintStar, this.starYears);
                const distance = center && length(wayFrom(center));
                const { star } = this.faintStar;
                if (center && distance < best.distance) best = { name: star.name, distance, type: 'star', center, radius: 0, star };
            }
            for (const { star, position: at } of this.stars) {
                const dx = at[0] - position[0];
                const dy = at[1] - position[1];
                const dz = at[2] - position[2];
                const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (distance < best.distance) {
                    best = { name: star.name || 'a star', distance, type: 'star', center: at, radius: 0, star };
                }
            }
            if (best.star) {
                best.radius = describeStar(best.star, length(best.center)).radius;
                best.distance = Math.max(best.distance - best.radius, best.radius * 0.02);
            }
        }
        return best;
    }

    /** Beyond the catalog the Milky Way still contains a dense generated star field.
     * Ease down to the same cruising speed as in the inner disk of other galaxies. */
    get flightRoom() {
        const { distance } = this.nearest;
        const room = MIN_CLOUD_ROOM * DISK_PACE * GALAXY_RADIUS;
        return distance <= room ? distance : distance - (distance - room) * insideGalaxy(this.camera.position);
    }

    /** Name of the body that carries us along: the target, or the one that looks largest from here */
    findAnchor() {
        if (this.target && this.body(this.target.name)) return this.target.name;
        const station = this.system.find(({ type, position, radius }) => type === 'satellite' && length(subtract(position, this.camera.position)) < radius * 60);
        if (station) return station.name;
        const size = body => body.radius / length(subtract(body.position, this.camera.position));
        const largest = this.system.reduce((a, b) => (size(b) > size(a) ? b : a));
        return size(largest) > 1 / 400 ? largest.name : null;
    }

    /** Keep the camera out of planets, stars and black holes */
    avoidCollision() {
        const { nearest, camera } = this;
        if (!nearest.center || !SOLID.includes(nearest.type)) return;
        const offset = scale(camera.toward(nearest.center), -1);
        const closest = nearest.radius * (nearest.near ?? { moon: 1.004, planet: 1.004, satellite: 0.32 }[nearest.type] ?? 1.15);
        if (length(offset) < closest) {
            camera.standAt(nearest.center, scale(normalize(offset), closest));
            this.cruise.stop();
        }
    }

    /** Unbounded acceleration in empty space would eventually overflow the GPU. */
    limitFlight() {
        const distance = length(this.camera.position);
        if (distance > FLIGHT_LIMIT) {
            this.camera.position = scale(this.camera.position, FLIGHT_LIMIT / distance);
            this.cruise.stop();
            if (!this.atLimit) this.map.showNotice('Edge of the flight area. Turn around or choose a destination.', 4000);
            this.atLimit = true;
        } else if (distance < FLIGHT_LIMIT * 0.99) this.atLimit = false;
    }

    // ---------------------------------------------------------------- Travel

    /** Rise from the home base until the whole Earth is in view */
    takeOff() {
        if (this.active) this.leave();
        this.enter();
        if (!this.active) return;
        const getPlace = () => this.body('Earth').position;
        const getOffset = () => {
            const { axes, position, radius } = this.body('Earth');
            const reach = this.map.size.width < this.map.size.height ? 4.6 : 3.5;
            // Swing toward the day side, so that Earth is not only a dark disc when we leave at night
            const home = placeOnBody(this.map.homeBase, axes);
            const side = normalize(add(add(home, scale(normalize(position), -0.6)), scale(axes[2], 0.2)));
            return scale(side, radius * reach);
        };
        const { radius } = this.body('Earth');
        this.target = { name: 'Earth', type: 'planet' };
        this.map.arsenal.tellIfGone(this.target);
        this.map.selectedObject = this.target;
        const { camera } = this;
        const trip = {
            getPlace, getOffset, getWay: () => camera.toward(getPlace()), up: this.body('Earth').axes[2],
            room: radius * 0.006, goalRoom: radius * 1.5, holdLook: 0.35
        };
        if (this.map.animated) {
            camera.flyTo(trip);
            camera.flight.duration = 6.5;
        } else {
            camera.standAt(getPlace(), getOffset());
            camera.rotation = lookRotation(trip.getWay(), trip.up);
        }
        this.map.updateDisplay();
    }

    /**
     * Fly to an object and circle around it
     * @param {Object} object
     * @param {Object} [options] - {close: distance as a share of the usual one, calm: only move closer or farther, on a straight line,
     *   lift: how far above the middle of the window the object ends up, as a share of its height,
     *   whole: for a black hole that eats a star, whether to show both. Without it, the first visit does, and the next one goes to the hole}
     */
    visit(object, { close = 1, calm = false, lift = 0, whole } = {}) {
        const wasActive = this.active;
        const isKnown = this.hasExplained; // or the notice about the controls is still up
        this.enter();
        if (!this.active) return;
        this.updateWorld();
        this.map.arsenal.tellIfGone(object);
        if (object.faintIndex != null) this.faintStar = findMovingStar(object);
        const { camera } = this;
        const place = this.locate(object);
        const { radius } = place;
        if (!wasActive) {
            // Start high above the home base, on the side of Earth from which the way is free,
            // with a last look back
            const earth = this.body('Earth');
            const home = placeOnBody(this.map.homeBase, earth.axes);
            const way = normalize(subtract(place.position, earth.position));
            const side = object.name === 'Earth' ? home : normalize(add(way, scale(home, 0.6)));
            camera.position = add(earth.position, scale(side, earth.radius * 2.9));
            camera.rotation = lookRotation(scale(side, -1), earth.axes[2]);
        }
        const isBody = Boolean(this.body(object.name));
        const fromHere = normalize(scale(camera.toward(place.position), -1));

        let side = fromHere;
        let share = 3.4;
        let up = camera.axes.up;
        if (place.type === 'satellite') {
            // From behind and above, so that it flies over Earth in front of us, on the sunny side
            const [forward, right, down] = place.axes;
            const toSun = normalize(scale(place.position, -1));
            const [along, across] = [forward, right].map(axis => (dot(axis, toSun) < 0 ? -1 : 1));
            side = normalize(add(add(scale(forward, along * 0.62), scale(right, across * 0.55)), scale(down, -0.40)));
            up = scale(down, -1);
            share = 2.5;
        } else if (isBody && object.name !== 'Sun') {
            // Arrive over the day side, slightly to the north, with part of the night in view
            const pole = place.axes[2];
            const north = pole[2] < 0 ? scale(pole, -1) : pole;
            const sun = normalize(scale(place.position, -1));
            side = normalize(add(add(scale(sun, 0.85), scale(cross(north, sun), 0.55)), scale(north, 0.28)));
            share = object.name === 'Saturn' ? 5.6 : 3.4;
            up = north;
        } else if (object.type === 'blackhole') {
            const { star, feast } = place;
            const away = length(camera.toward(place.position));
            // From the pair down to the hole, and from there back out, unless someone flew around there
            const isThere = this.target?.name === object.name && away < radius * 60;
            const isWhole = star && (whole ?? !(away < star.distance * star.share * 1.6 && !isThere));
            share = isWhole ? star.distance * star.share / radius : feast ? 46 : 24;
            up = place.axes[2];
            // Look down on the gas that streams in
            if (isWhole || feast) side = normalize(add(subtract(fromHere, scale(up, dot(fromHere, up))), scale(up, 0.55)));
            if (isWhole && whole === undefined && isKnown && !this.map.arsenal.isGone(object)) {
                this.dismissHint = this.map.showNotice(`${object.name} and its companion. Choose Fly there again to approach the black hole.`, 8000);
            }
        } else if (object.name === MILKY_WAY.name) {
            const pole = direction(12.857, 27.13);
            side = normalize(add(scale(pole, 0.75), scale(fromHere, 0.8)));
            share = 1.9;
            up = pole;
        } else if (CLOUDS.includes(place)) {
            share = place.look?.share ?? 2.6;
        } else if (object.type === 'constellation') {
            share = 0.1;
        }
        share *= close;
        if (calm) {
            side = fromHere;
            up = camera.axes.up;
        }
        const narrow = this.map.size.width < this.map.size.height ? 1.35 : 1; // narrow screens need more room
        const offset = scale(side, radius * share * narrow);
        const getWay = () => {
            const way = camera.toward(this.locate(object).position);
            // Look below it, by the same angle all the way there
            const slope = lift * this.map.size.height / this.focal();
            return lift ? add(way, scale(normalize(cross(way, cross(up, way))), -length(way) * slope)) : way;
        };

        this.target = object;
        this.map.selectedObject = object;
        this.stopDrifting();
        const distance = length(camera.toward(place.position));
        const trip = {
            getPlace: () => this.locate(object).position, getOffset: () => offset, getWay, up,
            room: Math.max(this.findNearest().distance, radius * 0.01, 1e-7), goalRoom: radius * share
        };
        if (this.map.animated && distance > 0) camera.flyTo(trip);
        else {
            camera.standAt(place.position, offset);
            camera.rotation = lookRotation(getWay(), up);
            // A name for the body that carries us only makes sense inside the solar system
            this.anchor = isBody ? object.name : null;
        }
        if (!wasActive) this.map.selectedObject = object;
        this.map.updateDisplay();
    }

    stopDrifting() {
        this.cruise.stop();
        this.journey?.stop();
        this.gestureStart = null;
        this.atLimit = false;
        this.speed = this.warp = 0;
        this.hud.hide();
        this.telescope = null;
        this.velocity = [0, 0, 0];
        this.push = 0;
        this.spin = null;
        this.camera.flight = null;
    }

    /** Fly freely instead of circling around the target */
    release() {
        this.target = null;
        if (this.telescope) {
            this.telescope = null; // take off from there
            this.fade();
        }
        this.camera.flight = null;
        this.map.updateObjectInfo();
    }

    // ---------------------------------------------------------------- Input

    setupInput() {
        const { canvas } = this.map;
        const { pointers } = this;
        let moved = false;
        let lastTap = null;
        const active = handler => (event) => {
            if (this.active && !this.isLocked) handler(event);
        };
        const pair = () => {
            const [a, b] = [...pointers.values()];
            return {
                distance: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x),
                x: (a.x + b.x) / 2, y: (a.y + b.y) / 2
            };
        };

        canvas.addEventListener('pointerdown', active((e) => {
            canvas.setPointerCapture?.(e.pointerId);
            document.activeElement?.blur?.();
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
            moved = pointers.size > 1;
            this.isHeld = true;
            this.spin = null;
        }));
        canvas.addEventListener('pointermove', active((e) => {
            const pointer = pointers.get(e.pointerId);
            if (!pointer) return;
            if (!moved && Math.hypot(e.clientX - pointer.startX, e.clientY - pointer.startY) < dragThreshold(e)) return;
            moved = true;
            const before = pointers.size === 2 && pair();
            const [dx, dy] = [e.clientX - pointer.x, e.clientY - pointer.y];
            pointer.x = e.clientX;
            pointer.y = e.clientY;
            if (pointers.size === 1) {
                this.act(dx, dy, e);
                this.spin = { x: dx, y: dy, time: performance.now(), event: e };
            }
            else if (before) {
                const after = pair();
                this.dolly(Math.log(Math.max(after.distance, 1) / Math.max(before.distance, 1)) * 1.6);
                this.camera.turn(0, 0, after.angle - before.angle);
                const step = this.flightRoom / this.focal();
                this.camera.move(-(after.x - before.x) * step, (after.y - before.y) * step, 0);
                this.limitFlight();
            }
        }));
        const end = (e) => {
            // Also when the view was left or locked meanwhile
            const wasDown = pointers.delete(e.pointerId);
            this.isHeld = pointers.size > 0;
            if (!wasDown || !this.active || this.isLocked) return;
            // Turning runs on a little after a quick drag
            if (this.spin && performance.now() - this.spin.time > 60) this.spin = null;
            if (moved || e.type !== 'pointerup' || e.button !== 0) return;
            const tap = { x: e.clientX, y: e.clientY, time: Date.now() };
            if (this.map.revealPanels() || this.map.onTap?.(tap)) return;
            const object = this.findObjectAt(tap.x, tap.y);
            const { DOUBLE_CLICK_TIME, MAX_CLICK_DISTANCE } = CONSTANTS.INTERACTION;
            const isDouble = lastTap && tap.time - lastTap.time < DOUBLE_CLICK_TIME &&
                CoordinateUtils.distance(lastTap, tap) < MAX_CLICK_DISTANCE;
            lastTap = isDouble ? null : tap;
            if (isDouble && object) {
                this.visit(object);
                return;
            }
            this.map.selectObject(object);
            this.map.offerHomeBase(object?.name === 'Earth' ? this.findPlace(tap.x, tap.y) : null);
        };
        canvas.addEventListener('pointerup', end);
        canvas.addEventListener('pointercancel', end);
        canvas.addEventListener('contextmenu', active(e => e.preventDefault()));
        canvas.addEventListener('wheel', active((e) => {
            e.preventDefault();
            const { kind, x, y, notches } = readWheel(e, this.map.scrolling);
            const { shift, option, command } = readModifiers(e);
            this.spin = null;
            if (kind === 'pinch') this.dolly(-y * 0.012);
            else if (kind === 'swipe' && command) this.dolly(-y * 0.006);
            else if (kind === 'swipe') this.act(-x, -y, e);
            else if (shift) this.slide((x ? -Math.sign(x) : -notches) * 60, 0);
            else if (notches) {
                this.cruise.stop();
                this.push -= notches * (option ? 0.05 : 0.2);
            }
        }), { passive: false });

        for (const button of document.querySelectorAll('[data-move]')) {
            const { move } = button.dataset;
            if (move === 'boost') {
                // A switch, because one thumb cannot hold it and steer
                button.addEventListener('click', () => {
                    if (this.cruise.active) this.cruise.set(this.cruise.direction, this.isFast ? 1 : 4);
                    else this.setFast(!this.isFast);
                });
                continue;
            }
            button.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                button.setPointerCapture?.(e.pointerId);
                this.press(move);
            });
            for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
                button.addEventListener(type, () => this.pressed.delete(move));
            }
        }
    }

    /** Fly four times as fast until switched off */
    setFast(isFast) {
        this.isFast = isFast;
        document.querySelector('[data-move="boost"]')?.setAttribute('aria-pressed', String(isFast));
    }

    /** Cruise takes over the throttle while leaving steering to the pilot. */
    get pace() {
        if (this.cruise.active) return this.cruise.pace;
        if (this.isFast || this.pressed.has('boost')) return 4;
        return this.pressed.has('careful') ? 0.2 : 1;
    }

    /** Handle a key. Returns whether it belongs to the flight. */
    keyDown(key, { shift, option } = {}, repeat = false) {
        if (key === 'c' && !option) {
            if (!repeat) this.cruise.toggle(shift);
            return true;
        }
        if (key === 'escape' && this.cruise.active) {
            this.cruise.stop();
            this.map.revealPanels();
            return true;
        }
        const action = KEYS[key];
        if (!action || this.isLocked) return false;
        // Shift is part of the '+' key on many keyboards. It must not
        // override the chosen pace or leave a dolly running after a stop.
        if (this.cruise.active && (action === 'closer' || action === 'farther')) {
            this.cruise.adjust(action === 'closer' ? 1 : -1);
            return true;
        }
        // A held cruise key must not start manual flight after an automatic stop.
        if (repeat && ['forward', 'back', 'closer', 'farther'].includes(action)) return true;
        // These may have gone down or up while another window had the keyboard
        for (const [isDown, name] of [[shift, 'boost'], [option, 'careful']]) {
            if (isDown) this.pressed.add(name);
            else if (isDown === false) this.pressed.delete(name);
        }
        this.press(action);
        return true;
    }

    keyUp(key) {
        this.pressed.delete(KEYS[key]);
    }

    press(action) {
        if (this.cruise.active && (action === 'forward' || action === 'back')) {
            this.cruise.set(action === 'forward' ? 1 : -1, this.cruise.pace);
            return;
        }
        this.pressed.add(action);
        if (MOVES.includes(action)) this.release();
    }

    /** Do what a drag means with the held buttons and modifier keys */
    act(dx, dy, event) {
        const { shift, option, command } = readModifiers(event);
        const buttons = event.type === 'wheel' ? 0 : event.buttons;
        if (shift || buttons & 4) this.slide(dx, dy);
        else if (command && !(buttons & 2)) this.dolly(-dy * 0.008);
        else this.drag(dx, dy, Boolean(option || buttons & 2));
    }

    /** Move sideways, so that things at the distance of the target follow the pointer */
    slide(dx, dy) {
        if (this.telescope) {
            this.drag(dx, dy);
            return;
        }
        this.camera.flight = null;
        this.rememberGesture();
        const distance = this.target ? length(this.camera.toward(this.locate(this.target).position)) : this.flightRoom;
        const step = distance / this.focal();
        this.camera.move(-dx * step, dy * step, 0);
        this.limitFlight();
        this.map.requestRender();
    }

    /** A pinch or twist on a trackpad, as Safari reports it */
    pinch(zoom, turn) {
        this.dolly(Math.log(zoom) * 1.6);
        if (turn) this.camera.turn(0, 0, turn);
    }

    /** Circle around the target, or look around when flying freely */
    drag(dx, dy, look) {
        if (this.camera.flight) this.camera.flight = null;
        if (this.telescope) this.telescope.turn(dx / this.focal(), dy / this.focal());
        else if (this.target && !look) {
            this.rememberGesture();
            this.camera.circle(this.locate(this.target).position, -dx * 0.005, -dy * 0.005);
            this.limitFlight();
        } else this.camera.turn(dx / this.focal(), dy / this.focal());
        this.map.requestRender();
    }

    /** Move toward what is in front, or away from it, by a share of the distance to it */
    dolly(amount) {
        if (amount) this.cruise.stop();
        if (this.camera.flight) this.camera.flight = null;
        if (this.telescope) {
            this.telescope.zoom(amount);
            this.map.requestRender();
            return;
        }
        this.rememberGesture();
        if (this.target) {
            const { position, radius } = this.locate(this.target);
            const offset = scale(this.camera.toward(position), -1);
            const distance = length(offset);
            // Into clouds and galaxies we can fly all the way to the middle
            const near = CLOUDS.find(({ name }) => name === this.target.name)?.look?.near;
            const surface = radius * (near ?? (HOLLOW.includes(this.target.type) ? 0 : { blackhole: 1.6, satellite: 0.35 }[this.target.type] ?? 1.004));
            const gap = Math.max(distance - surface, radius * 0.001) * Math.exp(Math.min(60, -amount));
            const away = distance ? scale(offset, 1 / distance) : scale(this.camera.axes.forward, -1);
            this.camera.standAt(position, scale(away, surface + gap));
        } else {
            this.camera.move(0, 0, this.flightRoom * MathUtils.clamp(amount, -0.6, 0.6));
        }
        this.limitFlight();
        this.map.requestRender();
    }

    // Pinches and slides move the camera between animation frames. Its position
    // and precision offset are replaced together, so we can keep both by reference.
    rememberGesture() {
        const { position, rest } = this.camera;
        this.gestureStart ??= { position, rest };
    }

    /** Keep turning for a moment after a drag, slower and slower */
    spinOn(seconds) {
        const { x, y, event } = this.spin;
        this.act(x, y, event);
        const slower = Math.exp(-seconds * 9);
        this.spin = Math.hypot(x, y) < 0.3 ? null : { ...this.spin, x: x * slower, y: y * slower };
    }

    /** Move and turn according to the pressed keys. Returns whether anything moved. */
    applyKeys(seconds, now = performance.now()) {
        const has = name => (this.pressed.has(name) ? 1 : 0);
        const { pace } = this;
        const roll = has('rollRight') - has('rollLeft');
        if (roll && !this.telescope) this.camera.turn(0, 0, roll * seconds * 1.1);
        const look = [has('lookLeft') - has('lookRight'), has('lookUp') - has('lookDown')];
        const isLooking = Boolean(look[0] || look[1]);
        const turning = 480 * seconds * (this.cruise.active ? 1 : Math.min(pace, 2));
        if (isLooking) this.drag(look[0] * turning, look[1] * turning, !this.target);
        if (this.spin && !this.isHeld) this.spinOn(seconds);
        this.push += (has('closer') - has('farther')) * seconds * 1.6 * pace;
        const isPushed = Math.abs(this.push) > 0.0005;
        if (isPushed) {
            const part = this.push * (1 - Math.exp(-seconds * 12));
            this.dolly(part);
            this.push -= part;
        } else this.push = 0;
        const isTurned = roll !== 0 || isLooking || Boolean(this.spin) || isPushed;
        const forward = this.cruise.direction || (has('forward') - has('back'));
        const wanted = [has('right') - has('left'), has('up') - has('down'), forward];
        const follow = 1 - Math.exp(-seconds * 5);
        this.velocity = this.velocity.map((value, i) => value + (wanted[i] - value) * follow);
        const amount = length(this.velocity);
        if (amount < 0.002) {
            this.velocity = [0, 0, 0];
            return isTurned;
        }
        if (this.cruise.active) this.flyCruise(seconds, now, amount);
        else {
            if (this.gestureStart) this.nearest = this.findNearest(this.camera.position, now);
            this.camera.move(...scale(this.velocity, this.flightRoom * 1.1 * pace * seconds));
            this.limitFlight();
        }
        return true;
    }

    /** Steering changes the heading without adding to the locked speed. */
    flyCruise(seconds, now, amount) {
        const heading = scale(this.velocity, 1 / amount);
        const locked = this.cruise.speed;
        const rate = 1.1 * this.pace * amount;
        // One frame at 100× can cross an entire star. Spend at most 35% of
        // current clearance per step. In very dense regions discard excess
        // time instead of skipping a surface or delaying the next input.
        for (let i = 0; i < 256 && seconds > 0; i++) {
            this.nearest = this.findNearest(this.camera.position, now);
            if (i) {
                this.avoidCollision();
                if (!this.cruise.active) break;
            }
            const room = this.flightRoom;
            const step = Math.min(seconds, locked === null ? 0.35 / rate : 0.35 * room / locked);
            const speed = locked ?? rate * this.cruise.flightRoom(room, step);
            this.camera.move(...scale(heading, speed * step));
            this.limitFlight();
            if (!this.cruise.active) break;
            seconds -= step;
        }
    }

    // ---------------------------------------------------------------- Animation

    animate(now) {
        if (!this.active) return;
        this.loop = requestAnimationFrame(next => this.animate(next));
        const seconds = Math.min(0.1, (now - (this.previous ?? now)) / 1000);
        this.previous = now;
        // Satellites are so fast that the clock must not jump from second to second
        const { satellites, isLive, isPlaying } = this.map;
        if (satellites.isOn && isLive && !isPlaying && this.isNearEarth) this.map.currentDate = new Date();
        if (!this.map.sky.available) {
            this.leave();
            return;
        }

        const gesture = this.gestureStart && add(this.camera.toward(this.gestureStart.position), this.gestureStart.rest);
        this.updateWorld(); // being carried along by the clock does not count as speed
        const { position, rest } = this.camera;
        const rush = this.journey ? this.journey.advance(now) : this.camera.stepFlight(seconds);
        const moved = this.applyKeys(seconds, now) || rush > 0 || Boolean(gesture);
        this.gestureStart = null; // any wheel movement from applyKeys is already in this frame
        const isShooting = [this.map.arsenal.step(now), this.meteors?.step(now)].some(Boolean);
        if (moved && !this.telescope) {
            this.nearest = this.findNearest(this.camera.position, now);
            this.avoidCollision();
        }
        const back = add(this.camera.toward(position), rest);
        const motion = gesture ? add(back, gesture) : back;
        const travelled = length(motion);
        const wasMoving = this.speed > 0;
        // Ignore the last few bits of drift when pressing against the outer limit.
        this.speed = seconds > 0 && !(this.atLimit && travelled < 16) ? travelled / seconds : 0;
        // Keep rounding noise from flickering in the last digits of a large light-speed multiple.
        const locked = this.cruise.speed;
        if (locked !== null && Math.abs(this.speed - locked) < locked * 1e-12) this.speed = locked;
        if (this.speed > 0) this.warpDirection = scale(motion, -1 / travelled);
        const boost = !rush && this.pace >= 4;
        if (this.map.speedDisplay === 'hud' && !this.telescope && !this.isLocked) {
            this.hud.update(now, this.speed, this.map.speedUnits, boost, this.cruise.direction);
        } else this.hud.hide();
        // Light trails show once we outrun light by a wide margin, on the way between stars
        const fast = this.map.animated && this.nearest && this.speed > this.nearest.distance * 0.3 && this.nearest.distance > 200;
        const strength = boost ? 0.7 + 0.3 * Math.log(this.pace / 4) / Math.log(MAX_CRUISE_PACE / 4) : Math.min(1, 0.35 + rush);
        this.warp += ((fast ? strength : 0) - this.warp) * Math.min(1, seconds * 4);
        const stopped = wasMoving && !this.speed && this.map.speedDisplay === 'panel';
        if (moved || stopped || isShooting || this.warp > 0.01 || (this.map.animated && now - this.lastDraw > AMBIENT_INTERVAL - 4)) {
            this.map.render(now);
        }
        this.map.watchSpeed(moved ? seconds * 1000 : 0);
    }

    // ---------------------------------------------------------------- Drawing

    get flightFov() {
        if (this.isLocked || this.map.challenge) return DEFAULT_FLIGHT_FOV;
        return this.viewFov ?? this.map.flightFov ?? DEFAULT_FLIGHT_FOV;
    }

    focal() {
        const side = Math.min(this.map.size.width, this.map.size.height);
        if (this.telescope) return focalFor(this.telescope.field, side);
        const angle = this.flightFov;
        if (angle === DEFAULT_FLIGHT_FOV) return side * VIEW_SHARE;
        return focalFor(angle, side);
    }

    /** Draw the picture and collect labels in the map's list */
    render(now = performance.now()) {
        this.lastDraw = now;
        this.updateWorld();
        const { map, camera } = this;
        const { sky, size } = map;
        const { telescope } = this;
        const controls = this.cruise.panel;
        if (controls && controls.hidden !== Boolean(telescope)) controls.hidden = Boolean(telescope);
        const earth = this.body('Earth');
        telescope?.point(camera, map.currentDate, earth, telescope.object ? this.locate(telescope.object).position : [0, 0, 0]);
        this.nearest = this.findNearest(camera.position, now);
        const { nearest } = this;
        // A companion can sweep across the camera even while the observer rests.
        if (nearest.type === 'blackhole' && !telescope) this.avoidCollision();
        this.anchor = this.findAnchor();

        const { axes, position } = camera;
        const focal = this.focal();
        this.marks = [];
        const projectWay = (way) => {
            const [x, y, z] = intoAxes(way, axes);
            if (z <= 0) return null;
            return { x: size.width / 2 + x / z * focal, y: size.height / 2 - y / z * focal, z };
        };
        const project = point => projectWay(camera.toward(point));

        const sunDistance = length(position);
        const magnitude = distance => 4.83 + 5 * Math.log10(distance / PARSEC / 10);
        const { arsenal } = map;
        const isShown = object => arsenal.shows(object, object.position, position);
        const bodies = this.system
            .filter(body => (body.type === 'sun' || sunDistance < 5000) && isShown(body))
            .map(body => ({ ...body, magnitude: body.type === 'sun' ? magnitude(sunDistance) : undefined }));
        if (nearest.star) {
            // Use the camera's precise offset before the disc reaches half
            // a pixel or float rounding could move the point by ~0.1 pixel.
            const fromSun = length(nearest.center);
            const { absolute, radius, kelvin } = describeStar(nearest.star, fromSun);
            const distance = length(camera.toward(nearest.center));
            if (distance < focal * Math.max(2 * radius, fromSun * 1e-6)) {
                const { flat, axes: turned } = spinOf(nearest.star, map.animated ? now / 1000 : 20);
                bodies.push({
                    name: nearest.name, star: nearest.star, type: 'sun', parent: null, position: nearest.center, radius, kelvin, flat,
                    axes: turned, color: MathUtils.getStarColor(nearest.star.bv),
                    magnitude: absolute + 5 * Math.log10(distance / PARSEC / 10)
                });
            }
        }

        const ground = telescope?.describe(position, name => this.body(name), this.years);
        if (telescope) {
            for (const body of bodies) {
                body.bare = true;
                body.isUnderfoot = body.name === 'Earth'; // drawn as the ground, but it still throws its shadow
                if (BODIES[body.name]) body.shine = MathUtils.clamp(1.4 - BODIES[body.name].mag * 0.45, 0.2, 3);
                if (body.name === 'Sun') body.boost = 0.95;
                if (body.type === 'satellite') body.shine = this.shineOf(body);
                if (body.name === 'Moon' && ground) body.boost = ground.moonBoost;
            }
        }

        const orbits = map.showOrbits && !telescope && !this.journey && sunDistance < 5000 ? this.describeOrbits(bodies, focal) : [];
        if (this.path && !telescope) orbits.push(this.describePath(earth));
        if (this.track && telescope?.stand) orbits.push(this.describeTrack());
        const guests = this.guests?.() ?? { bodies: [], lines: [] };
        orbits.push(...guests.lines);
        // Let the depth cues take over from the constellation lines during a fast flight.
        const clarity = map.animated ? 1 - smoothstep(0.02, 0.45, this.warp) : 1;
        this.labelOpacity = clarity;
        const strength = map.showConstellations && !this.journey && !(telescope?.field < 12)
            ? 0.16 * clarity * (1 - smoothstep(60, 300, sunDistance / LIGHT_YEAR)) : 0;
        const figures = strength > 0.01
            ? this.lines.flatMap(({ from, to }) => this.cutLine(from, to, strength))
            : [];
        const things = map.showDeepSky || this.journey ? { clouds: [...CLOUDS, ...arsenal.clouds].filter(isShown), holes: HOLES.filter(isShown) } : { clouds: [], holes: [] };
        this.things = things;
        sky.drawSpace({
            size, ratio: map.ratio, focal, position, rest: camera.rest, axes, years: this.starYears,
            bodies: [...bodies, ...guests.bodies], orbits, figures, deepSky: things.clouds, holes: things.holes,
            damage: arsenal.uniforms(position), effects: arsenal.effects(), isDark: arsenal.eaten.has('Sun'),
            warp: map.animated ? this.warp * 0.8 : 0,
            warpDirection: this.warpDirection,
            ground, swarm: this.describeSwarm(earth), sunVisible: !telescope && bodies.some(body => body.name === 'Sun') && !this.isHidden([0, 0, 0], bodies.filter(body => body.name !== 'Sun'))
        }, map.animated ? now / 1000 : 20);

        this.project = project;
        if (!this.journey) this.labelEverything(bodies, project, focal);
        if (this.track && telescope?.stand) this.labelTrack(project);
        if (!telescope && !this.journey) this.markHomeBase(project, focal);
        this.drawSelection(project, focal);
        if (this.meteors && ground) this.meteors.draw(map.ctx, project, position, { now, up: ground.up, light: ground.light });
        this.updateStatus();
        this.drawLocator?.(now);
    }

    /** Bend a line of a constellation with the twists in the sky, and leave out what voids hide */
    cutLine(from, to, light) {
        const { arsenal } = this.map;
        if (!arsenal.isDamaged) return [{ from, to, light }];
        const pieces = 12;
        const eye = this.camera.position;
        const points = Array.from({ length: pieces + 1 }, (_, i) => arsenal.bend(mix(from, to, i / pieces)));
        const seen = points.map(point => arsenal.seesPoint(point, eye));
        return points.slice(1).flatMap((point, i) =>
            (seen[i] && seen[i + 1] ? [{ from: points[i], to: point, light }] : []));
    }

    get isNearEarth() {
        const earth = this.body('Earth');
        return Boolean(earth) && length(subtract(this.camera.position, earth.position)) < 0.004;
    }

    /** How bright a satellite looks from the ground, for its dot */
    shineOf({ bright, position, lit }) {
        const way = subtract(position, this.camera.position);
        const magnitude = magnitudeOf(bright, length(way) / KM, angleBetween(scale(way, -1), scale(position, -1)));
        return lit > 0.01 ? MathUtils.clamp(1.3 - magnitude * 0.45, 0.2, 3) : 0;
    }

    /** Direction to a place in the sky of the telescope */
    towardSky({ altitude, azimuth }) {
        const { east, north, up } = this.telescope.stand;
        const [height, side] = [altitude * RAD, azimuth * RAD];
        return add(scale(add(scale(east, Math.sin(side)), scale(north, Math.cos(side))), Math.cos(height)), scale(up, Math.sin(height)));
    }

    /** The way of a satellite across the sky, on a dome above us */
    describeTrack() {
        return {
            origin: this.camera.position, color: [0.30, 0.62, 1], strength: 1,
            points: this.track.points.map(point => ({ at: scale(this.towardSky(point), 1e-3), light: point.light }))
        };
    }

    labelTrack(project) {
        for (const label of this.track.labels) {
            const at = project(add(this.camera.position, scale(this.towardSky(label), 1e-3)));
            if (!at) continue;
            this.map.fillCircle(at.x, at.y, 2.4, 'rgba(150, 205, 255, 0.9)');
            this.map.addLabel(label.text, at.x + 9, at.y + 17, { font: `600 12px ${FONT}`, color: '#A9CFFF', priority: -1 });
        }
    }

    /** Many satellites as points in camera axes */
    describeSwarm(earth) {
        const { satellites, currentDate, arsenal } = this.map;
        if (!satellites.isOn || !satellites.swarm.length || arsenal.eaten.has('Earth') || length(subtract(this.camera.position, earth.position)) > 0.02) return null;
        const count = satellites.swarm.length;
        if (!(this.swarmData?.length >= count * 4)) this.swarmData = new Float32Array(count * 4);
        const { axes: { right, up, forward }, position } = this.camera;
        const [x, y, z] = scale(subtract(earth.position, position), 1 / KM);
        const data = this.swarmData;
        let used = 0;
        satellites.eachOfSwarm(currentDate, normalize(scale(earth.position, -1)), ([a, b, c], light) => {
            // From the ground only those in sunlight show
            if (this.telescope && light < 0.3) return;
            const way = [a + x, b + y, c + z];
            data[used++] = dot(way, right) * KM;
            data[used++] = dot(way, up) * KM;
            data[used++] = dot(way, forward) * KM;
            data[used++] = light;
        });
        const { color } = GROUPS[satellites.group];
        return { data, count: used / 4, color: this.telescope ? scale(color, 0.5) : color, size: this.telescope ? 1.7 : count > 1000 ? 1.8 : 2.8 };
    }

    /** The satellite of the swarm that is closest to a screen point */
    findInSwarm(x, y, reach) {
        const { satellites, currentDate } = this.map;
        const earth = this.body('Earth');
        if (!satellites.isOn || !satellites.swarm.length || !earth) return null;
        let best = null;
        let closest = reach;
        satellites.eachOfSwarm(currentDate, normalize(scale(earth.position, -1)), (offset, light, item) => {
            const point = add(earth.position, scale(offset, KM));
            const at = this.project(point);
            const away = at ? Math.hypot(at.x - x, at.y - y) : Infinity;
            if (away >= closest || this.isHidden(point, [earth]) || this.telescope?.isBelowGround(subtract(point, this.camera.position))) return;
            closest = away;
            best = item;
        });
        if (!best) return null;
        const object = satellites.choose(best);
        this.map.systemTime = null; // it becomes a body of its own
        this.time = null;
        this.updateWorld();
        return object;
    }

    /** The way of the shadow over Earth as a line just above the ground */
    describePath({ position, axes, radius }) {
        return {
            origin: position, color: [1, 0.35, 0.12], strength: 1,
            points: this.path.map(place => ({ at: scale(placeOnBody(place, axes), radius * 1.004), light: 0.9 }))
        };
    }

    describeOrbits(bodies, focal) {
        const lines = [];
        const earth = this.body('Earth');
        const height = (length(subtract(this.camera.position, earth.position)) - earth.radius) / KM;
        for (const { name, type, parent, color } of bodies) {
            if (type === 'sun' || this.map.arsenal.eaten.has(parent)) continue;
            const isAround = type === 'moon' || type === 'satellite';
            const origin = isAround ? this.body(parent).position : [0, 0, 0];
            const points = type === 'satellite' ? this.map.satellites.path(name, this.map.currentDate) : this.map.orbit(name);
            if (!points.length) continue;
            const reach = length(points[0]);
            const distance = length(subtract(this.camera.position, origin));
            // Orbits of moons fade in once their planet is near enough to tell them apart
            const pixels = reach / distance * focal;
            const strength = Math.min(1, (pixels - 5) / 40) * (isAround ? 0.75 : 1) * (type === 'satellite' ? smoothstep(1200, 6000, height) : 1); // in the way when flying along
            if (strength <= 0) continue;
            const last = points.length - 1;
            const tint = [1, 3, 5].map(i => 0.25 + 0.75 * parseInt(color.slice(i, i + 2), 16) / 255);
            lines.push({
                origin, strength, color: isAround ? [0.35, 0.6, 1] : tint.map(v => v * v),
                points: points.map((at, i) => ({ at, light: 0.05 + 0.34 * trail(i / last) }))
            });
        }
        return lines;
    }

    /** Whether a large body covers a point in space */
    isHidden(point, bodies) {
        const offset = subtract(point, this.camera.position);
        const distance = length(offset);
        const ray = scale(offset, 1 / distance);
        return bodies.some(({ position, radius }) => {
            const center = subtract(position, this.camera.position);
            const along = dot(center, ray);
            // Not hidden by itself: the point must lie beyond the middle of the body
            return along > 0 && distance > along + radius * 0.5 && length(subtract(center, scale(ray, along))) < radius;
        });
    }

    labelEverything(bodies, project, focal) {
        const { map } = this;
        const { size } = map;
        const large = bodies.filter(({ position, radius, isUnderfoot }) => !isUnderfoot &&
            radius / length(subtract(position, this.camera.position)) * focal > 6)
            .map(body => (body.type === 'satellite' ? { ...body, radius: body.radius * 1.2 } : body)); // corners of the wings
        const place = (object, point, radius, label, magnitude) => {
            const at = project(point);
            if (!at || at.x < -40 || at.y < -40 || at.x > size.width + 40 || at.y > size.height + 40) return;
            if (this.isHidden(point, large) || this.telescope?.isBelowGround(subtract(point, this.camera.position))) return;
            // Up close we see less than half of a ball, and its edge looks wider
            const pixels = radius / Math.sqrt(Math.max(at.z * at.z - radius * radius, at.z * at.z * 0.02)) * focal;
            this.marks.push({ object, x: at.x, y: at.y, pixels, depth: at.z, isSolid: SOLID.includes(object.type) });
            // Something that fills the window needs no name on it
            if (!label || pixels > size.height * (this.telescope ? 0.05 : 0.45)) return;
            // Clear the glare of a bright star even before its disc is visible.
            const clearance = Math.max(pixels, magnitude == null ? 3 : MathUtils.clamp(7 - 1.1 * magnitude, 3, 24));
            map.addLabel(object.name, at.x, at.y - clearance - 8, {
                align: 'center', fallbackY: at.y + clearance + 18, ...label
            });
        };

        const placeStar = (star, position, seen, radius = 0) => {
            place({ ...star, type: 'star' }, position, radius, map.showStarNames && star.name && seen < 2 && {
                font: `500 12px ${FONT}`, color: CONSTANTS.COLORS.UI.STAR_NAME, priority: 2 + seen / 10
            }, seen);
        };
        for (const body of bodies) {
            if (body.isUnderfoot) continue;
            const { name, star, type, parent, color, position, radius } = body;
            if (star) {
                placeStar(star, position, body.magnitude, radius);
                continue;
            }
            const isMoon = type === 'moon' || type === 'satellite';
            if (isMoon) {
                const reach = length(subtract(position, this.body(parent).position)) /
                    length(subtract(position, this.camera.position)) * focal;
                if (reach < 26) continue;
            }
            const isNamed = type !== 'satellite' || !this.telescope || body.shine > 0;
            place({ name, type, note: body.note }, position, radius, isNamed && {
                font: `600 ${isMoon ? 12 : 14}px ${FONT}`, color: isMoon ? '#C9D6F2' : color,
                priority: isMoon ? 1 - radius : 0
            }, body.magnitude);
        }
        const outside = outsideGalaxy(this.camera.position);
        if (map.showDeepSky) {
            const colors = CONSTANTS.COLORS.DEEP_SKY;
            for (const hole of this.things.holes) {
                place(hole, hole.position, hole.radius * 9, {
                    font: `600 12px ${FONT}`, color: colors.BLACKHOLE ?? '#ffb060', priority: 1.5
                });
            }
            for (const cloud of this.things.clouds) {
                const distance = length(this.camera.toward(cloud.position));
                const pixels = cloud.radius / distance * focal;
                if (cloud.look && pixels < 40) {
                    // Too small to see from far away, but worth a name for those who pass by
                    if (distance < LABELED_FROM && !this.telescope) {
                        place(cloud, cloud.position, cloud.radius, { font: `600 12px ${FONT}`, color: colors[cloud.type.toUpperCase()], priority: 1.6 });
                    }
                    continue;
                }
                if (pixels < 1) continue;
                place(cloud, cloud.position, cloud.radius * 0.7, (pixels > 6 || outside > 0.5) && {
                    font: `11px ${FONT}`, color: colors[cloud.type.toUpperCase()] ?? '#CCCCCC', priority: 3
                });
            }
        }
        if (outside > 0.6) {
            const galaxy = this.locate(MILKY_WAY);
            place(MILKY_WAY, galaxy.position, GALAXY_RADIUS * 0.4, { font: `600 14px ${FONT}`, color: '#CFE0FF', priority: 0.5 });
        }
        if (outside < 1) this.labelStars(placeStar, bodies.find(body => body.star)?.star.id);
    }

    labelStars(place, surfaceId) {
        const [x, y, z] = this.camera.position;
        for (let i = 0; i < this.stars.length; i++) {
            const { star, position } = this.stars[i];
            const distance = Math.hypot(position[0] - x, position[1] - y, position[2] - z);
            const fromSun = Math.hypot(...position);
            const seen = star.mag + 5 * Math.log10(distance / fromSun);
            if (seen > 4.5 || star.id === surfaceId) continue;
            if (this.map.arsenal.hides(position, this.camera.position)) continue;
            place(star, position, seen);
        }
    }

    /** Ring around the selected object */
    drawSelection(project, focal) {
        const object = this.map.selectedObject;
        if (!object || object.type === 'constellation') return;
        const { position, radius } = this.locate(object);
        const at = project(position);
        if (!at) return;
        const pixels = radius / at.z * focal;
        if (pixels > 30) return;
        const { ctx } = this.map;
        const opacity = 0.75 * (1 - smoothstep(18, 30, pixels));
        ctx.strokeStyle = `rgba(140, 225, 255, ${opacity})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(at.x, at.y, Math.max(12, pixels * 1.3 + 6), 0, Math.PI * 2);
        ctx.stroke();
    }

    /** Direction toward a point in the window */
    wayTo(x, y) {
        const { size } = this.map;
        const { right, up, forward } = this.camera.axes;
        return normalize(add(add(scale(right, (x - size.width / 2) / this.focal()), scale(up, (size.height / 2 - y) / this.focal())), forward));
    }

    /** The place on Earth under a screen point, or null when the point misses Earth */
    findPlace(x, y) {
        const { position } = this.camera;
        const { axes: [ax, ay, az], position: center, radius } = this.body('Earth');
        const ray = this.wayTo(x, y);
        const offset = subtract(position, center);
        const along = dot(ray, offset);
        const square = along * along - dot(offset, offset) + radius * radius;
        if (square < 0) return null;
        const point = normalize(add(offset, scale(ray, -along - Math.sqrt(square))));
        return {
            latitude: Math.asin(MathUtils.clamp(dot(point, az), -1, 1)) / RAD,
            longitude: Math.atan2(dot(point, ay), dot(point, ax)) / RAD
        };
    }

    /** Pin and name of the home base while Earth is close */
    markHomeBase(project, focal) {
        const earth = this.body('Earth');
        if (this.map.arsenal.eaten.has('Earth')) return;
        const home = placeOnBody(this.map.homeBase, earth.axes);
        const offset = subtract(this.camera.position, earth.position);
        const pixels = earth.radius / length(offset) * focal;
        // Only from the side that can see it
        if (pixels < 40 || dot(offset, home) < earth.radius * 1.01) return;
        const at = project(add(earth.position, scale(home, earth.radius)));
        if (!at) return;
        const { ctx } = this.map;
        ctx.strokeStyle = '#8fd8ff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(at.x, at.y, 6, 0, Math.PI * 2);
        ctx.stroke();
        this.map.fillCircle(at.x, at.y, 2.2, '#ffffff');
        this.map.addLabel(this.map.homeBase.name, at.x + 11, at.y + 4, {
            font: `600 12px ${FONT}`, color: '#CFEFFF', priority: -1
        });
    }

    /** The marked object that a click at a screen point means */
    findObjectAt(x, y) {
        const best = pick(this.marks, x, y)?.object;
        return best && best.type !== 'constellation' && best.name !== 'Earth' ? best : this.findInSwarm(x, y, 14) ?? best;
    }

    updateStatus() {
        if (this.telescope) {
            this.map.showSpaceStatus(this.telescope.status.join('\n'));
            return;
        }
        const lines = [];
        const object = this.map.selectedObject;
        if (object && object.type !== 'constellation') {
            const place = this.locate(object);
            const distance = length(this.camera.toward(place.position));
            // To the surface of a planet, but to the middle of what has none
            if (HOLLOW.includes(object.type)) lines.push(`${distance < place.radius ? 'Inside, to the center' : 'Distance'}: ${formatDistance(distance)}`);
            else lines.push(`Distance: ${formatDistance(Math.max(0, distance - place.radius))}`);
        }
        if (object?.type === 'satellite') {
            const { height, speed, lit } = this.body(object.name);
            lines.push(`${Math.round(height).toLocaleString('en-US')} km above Earth, ${formatSpeed(speed * KM, this.map.speedUnits)}`, lit > 0.5 ? 'In sunlight' : 'In the shadow of Earth');
        }
        if (this.nearest.name && this.nearest.name !== object?.name) {
            lines.push(`Nearest: ${this.nearest.name}, ${formatDistance(this.nearest.distance)}`);
        }
        if (this.map.speedDisplay === 'panel' && this.speed > 0) lines.push(`Speed: ${formatSpeed(this.speed, this.map.speedUnits)}`);
        this.map.showSpaceStatus(lines.join('\n'));
    }
}
