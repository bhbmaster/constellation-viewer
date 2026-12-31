// Draws neutron stars, close pairs of stars and jets: see Wonders.js for what they are and wonderShaders.js for how they look
import { BOX_VERTEX } from './nebulaShaders.js';
import { JET, PAIR, PULSAR } from './wonderShaders.js';
import { intoAxes } from './BodyRenderer.js';
import { axesOf, boxOf } from './DeepSkyRenderer.js';
import { pointDetail } from './sizes.js';
import { LIGHT_YEAR } from '../utils/Units.js';
import { add, dot, length, scale, smoothstep } from '../utils/Vector.js';

const PIXELS = 1.5e6; // in the picture they are drawn into
const PULSAR_REACH = 62; // see the programs
const PAIR_REACH = 2.6;
const SMALLEST = 1.2; // px radius below which only a dot is left
const DOT_FROM = 400 * LIGHT_YEAR; // how far away this dot can be seen
const SPINNER = 1.5; // potential at the surface of a star that spins as fast as it can hold together
const RAD = Math.PI / 180;

/** Pull of two stars and of their turning at a place on the line between them. mass: share of the second one */
export const potential = (x, mass) => (1 - mass) / Math.abs(x) + mass / Math.abs(x - 1) + 0.5 * (x - mass) ** 2;

/** The place between two stars where the pull of both is in balance, measured from the first one */
export function balancePoint(mass) {
    let [low, high] = [0.01, 0.99];
    for (let i = 0; i < 50; i++) {
        const x = (low + high) / 2;
        const slope = -(1 - mass) / (x * x) + mass / ((1 - x) * (1 - x)) + x - mass;
        if (slope < 0) low = x;
        else high = x;
    }
    return (low + high) / 2;
}

/** Axes of a wonder: the third one is what it turns around */
export function axesOfWonder(object) {
    const { inclination = 60, turned = 0 } = object.look;
    return axesOf(object, turned * RAD, Math.cos(inclination * RAD));
}

/** Where the two stars of a pair stand, which only the time of the animation decides */
const angleOf = (look, time) => (look.pace * time) % (2 * Math.PI);

/** The ball around the star next to a black hole: {way: from the hole, radius} in AU */
export function companionAt({ star, axes: [x, y] }, time) {
    const angle = angleOf(star, time);
    return { way: scale(add(scale(x, Math.cos(angle)), scale(y, Math.sin(angle))), star.distance), radius: star.distance * (1 - balancePoint(star.mass)) };
}

export class WonderRenderer {
    /** @param {SkyRenderer} sky */
    constructor(sky) {
        this.sky = sky;
        this.programs = {};
        this.target = null;
    }

    /** Programs are only made when the first object of a kind comes close, because that takes a moment */
    program(name) {
        this.programs[name] ??= this.sky.createProgram(BOX_VERTEX, { pulsar: PULSAR, pair: PAIR, jet: JET }[name]);
        return this.programs[name];
    }

    /**
     * Add things to the picture
     * @param {Array} items - From describe, companion or jets, the farthest first
     * @param {Object} common - Uniforms of the camera (see SpaceRenderer)
     * @param {number} ratio - Pixels for each CSS pixel
     */
    draw(items, common, ratio) {
        if (!items.length) return;
        const { sky } = this;
        const { gl } = sky;
        const { width, height } = sky.scene;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        for (const { dot: point } of items) {
            if (point) sky.bodies.drawDot({ center: point.center, sizeInPixels: point.size }, common, ratio, point.tint);
        }
        gl.disable(gl.DEPTH_TEST);
        const large = items.filter(({ program }) => program);
        if (!large.length) return;

        // Count pixels inside the projected boxes. A small jet in a large window can
        // go straight onto the scene without clearing and copying a second image.
        const area = large.reduce((sum, { values: { u_box: [left, bottom, right, top] } }) =>
            sum + (right - left) * (top - bottom) * 0.25, 0);
        const budget = PIXELS * (sky.isExact ? 5 : 1) * sky.quality ** 2;
        if (width * height * Math.min(1, area) <= budget) {
            for (const { program, values } of large) sky.drawSprite(this.program(program), { ...common, ...values });
            return;
        }
        // Keep the smaller framebuffer size stable while the camera moves.
        const shrink = Math.sqrt(budget / (width * height));
        const size = [width, height].map(value => Math.max(2, Math.round(value * shrink)));
        if (this.target?.width !== size[0] || this.target?.height !== size[1]) {
            sky.deleteTarget(this.target);
            this.target = sky.createTarget(...size);
        }
        sky.bindTarget(this.target);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (const { program, values } of large) {
            const uniforms = { ...common, ...values, u_resolution: size, u_focal: common.u_focal * shrink };
            sky.drawSprite(this.program(program), uniforms);
        }
        sky.bindTarget(sky.scene);
        sky.bindTexture(1, this.target);
        sky.drawSprite(sky.programs.texturedSprite, { u_resolution: [2, 2], u_position: [0, 0], u_radius: 1, u_extent: 1, u_image: 1 });
    }

    /** The part of the screen that a ball covers, or null when it is out of sight. The unit is that of the center. */
    findBox(center, reach, common) {
        const box = boxOf(center, reach, common.u_focal)?.map((value, i) => Math.min(1, Math.max(-1, value * 2 / common.u_resolution[i % 2])));
        return box && box[0] < box[2] && box[1] < box[3] ? box : null;
    }

    /**
     * What to draw for one of WONDERS
     * @param {Object} item - {object, center: in camera axes (AU)}
     * @returns {Array} Items for draw
     */
    describe({ object, center }, common, axes, ratio) {
        const { look, radius } = object;
        const distance = length(center);
        const isPulsar = look.form === 'pulsar';
        const pixels = radius / distance * common.u_focal * (isPulsar ? 8 : 1);
        const glow = isPulsar ? look.glow : look.tints[0];
        const { resolved, point } = pointDetail(pixels / ratio, SMALLEST, isPulsar ? 2.2 : 4, isPulsar ? 3.5 : 6);
        let dot;
        if (point) {
            const light = 1 - smoothstep(DOT_FROM * 0.4, DOT_FROM, distance);
            if (light > 0) dot = { center, size: 1.8 + light, tint: scale(glow, 1.6 * light * point) };
            if (!resolved) return dot ? [{ dot }] : [];
        }
        const own = axesOfWonder(object).map(axis => intoAxes(axis, axes));
        if (!isPulsar) return this.describePair({ look, radius, own, center, angle: angleOf(look, common.u_time), seed: object.ra, dot, resolved }, common);
        const box = this.findBox(center, radius * PULSAR_REACH, common);
        if (!box) return [];
        const [u_axisX, u_axisY, u_axisZ] = own;
        const { u_time: time } = common;
        // A magnetar flares up every now and then, rises within half a second and fades slowly
        const since = time % 13;
        const flare = look.flare * smoothstep(0, 0.6, since) * Math.exp(-since / 1.8);
        return [{
            program: 'pulsar', dot,
            values: {
                u_box: box, u_fade: resolved, u_seed: object.ra, u_center: scale(center, 1 / radius), u_axisX, u_axisY, u_axisZ,
                u_spin: (look.pace * time) % (2 * Math.PI), u_tilt: look.tilt, u_ring: look.ring, u_beam: look.beam, u_flare: flare, u_tint: look.tint, u_glow: look.glow
            }
        }];
    }

    /** Two stars. center: of their orbits, or of the first one when `isFixed` */
    describePair({ look, radius, own, center, angle, seed, isFixed = false, dot, resolved = 1 }, common) {
        const [x, y] = own;
        const { mass } = look;
        // Both circle around the center of their mass
        const first = isFixed ? center : add(center, scale(add(scale(x, Math.cos(angle)), scale(y, Math.sin(angle))), -mass * radius));
        const box = this.findBox(first, radius * PAIR_REACH, common);
        if (!box) return [];
        const between = mass ? balancePoint(mass) : 1;
        const near = length(first) / radius;
        return [{
            program: 'pair', dot,
            values: {
                u_box: box, u_fade: resolved, u_seed: seed, u_center: scale(first, 1 / radius), u_axisX: x, u_axisY: y, u_axisZ: own[2],
                u_angle: angle, u_share: mass, u_edge: mass ? [potential(between, mass) * 1.001 / look.fill, between] : [SPINNER * 1.004, between],
                u_first: look.stars[0], u_second: look.stars[1], u_sizes: [look.sizes[0], look.sizes[1] || 1 - between],
                u_tintA: look.tints[0], u_tintB: look.tints[1], u_gasTint: look.gas, u_disk: look.disk, u_stream: look.stream,
                u_gas: isFixed ? smoothstep(0.02, 0.4, near) : 1, // next to a black hole its own disk takes over
                u_waves: look.waves, u_tail: look.tail, u_heat: look.heat, u_beams: look.beams, u_poles: look.poles
            }
        }];
    }

    /** The star that circles a black hole. center: of the hole, in camera axes */
    companion({ star, axes: own, seed }, center, common, axes) {
        const radius = star.distance;
        if (radius / length(center) * common.u_focal < 1.5) return [];
        return this.describePair({
            look: star, radius, center, seed, isFixed: true, angle: angleOf(star, common.u_time), own: own.map(axis => intoAxes(axis, axes))
        }, common);
    }

    /**
     * Two jets
     * @param {Object} jets - See HOLE_EXTRAS
     * @param {Object} source - {center: in camera axes (AU), axis: in camera axes, radius: of what they come from (AU), seed}
     */
    jets(jets, { center, axis, radius, seed, fade = 1 }, common) {
        // Clouds can be flown through, including the exact center of their jets.
        const base = (jets.root ?? 2.2) * radius;
        const distance = Math.max(length(center), base);
        const reach = jets.length * LIGHT_YEAR / distance;
        if (reach * common.u_focal < 6 || fade <= 0) return [];
        const root = Math.max(base / distance, Math.min(1e-5, reach * 1e-3));
        // Enclose both cones, including the swing and the bow shocks (see JET).
        const end = reach * 1.12;
        const wide = end * (jets.spread * 2.2 + (jets.swing ?? 0) * 1.15) + root * 2.2;
        const box = this.findBox(center, Math.hypot(end, wide) * distance, common);
        if (!box) return [];
        const side = Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
        const x = scale(add(side, scale(axis, -dot(side, axis))), 1 / Math.sqrt(1 - dot(side, axis) ** 2));
        const y = [axis[1] * x[2] - axis[2] * x[1], axis[2] * x[0] - axis[0] * x[2], axis[0] * x[1] - axis[1] * x[0]];
        return [{
            program: 'jet',
            values: {
                u_fade: fade, u_seed: seed, u_center: scale(center, 1 / distance), u_axisX: x, u_axisY: y, u_axisZ: axis,
                u_box: box, u_jetTint: jets.tint, u_jetEnd: jets.end, u_length: reach, u_root: root,
                u_spread: jets.spread, u_pace: jets.pace, u_scale: Math.log(distance / LIGHT_YEAR), u_shadow: (jets.shadow ?? 2.6) * radius / distance,
                u_head: jets.head ?? 0, u_swing: jets.swing ? [jets.swing, jets.turns * 2 * Math.PI] : [0, 0], u_power: jets.power
            }
        }];
    }
}
