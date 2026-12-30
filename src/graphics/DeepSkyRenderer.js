// Nebulae, other galaxies and star clusters with real depth: from every side they look different, and the camera can
// fly through them. The block of clouds that shapes them is the one of GalaxyRenderer.
import { STAR_FRAGMENT } from './shaders.js';
import { CLUSTER_GLOW, CLUSTER_STARS, DISK_STARS, DISK_VOLUME, FIELD_STARS } from './clusterShaders.js';
import { BOX_VERTEX, NEBULA_SMOOTH, NEBULA_STARS, NEBULA_VOLUME, REACH } from './nebulaShaders.js';
import { intoAxes } from './BodyRenderer.js';
import { drawBlocks } from './fieldBlocks.js';
import { lookOf, seedOf } from './deepSkyShapes.js';
import { thingsNear } from './galaxyThings.js';
import { add, cross, direction, dot, length, normalize, scale, smoothstep } from '../utils/Vector.js';

const GAS_FORMS = { gas: 0, shell: 1, remnant: 2, dark: 3, veiled: 0, lobes: 4, pinwheel: 5, rings: 6, cradle: 7 }; // see NEBULA_VOLUME
const SISTERS = 2400; // stars to choose from for open clusters
const RESOLUTION = 0.5; // soft light needs fewer pixels than the rest
const MOST_PIXELS = 900000; // in the picture of the gas, for large windows
const FIELD = { sizes: [0.11, 0.055, 0.0275, 0.0138, 0.0069, 0.0034], cells: 14, each: 10, height: 0.16 }; // see fieldStars
const STARS_FROM = 14; // px radius of an object above which its own stars show

/**
 * Axes that stay with an object: seen from the Sun, x points to the right, y up and z away
 * @param {Object} object
 * @param {number} [angle] - Turned to the left by this much
 * @param {number} [flat] - For a disk in x and y: height by width as seen from the Sun
 */
export function axesOf(object, angle = 0, flat = 1) {
    // What a weapon left behind may ride along with a planet, so its place in our sky changes
    const away = object.seed === undefined ? direction(object.ra, object.dec) : normalize([Math.sin(object.seed), Math.cos(object.seed), 0.6]);
    const right = normalize(cross(away, [0, 0, 1]));
    const up = cross(right, away);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const x = right.map((value, i) => value * c + up[i] * s);
    const y = right.map((value, i) => up[i] * c - value * s);
    const deep = Math.sqrt(1 - flat * flat);
    return [x, y.map((value, i) => value * flat + away[i] * deep), away.map((value, i) => value * flat - y[i] * deep)];
}

/**
 * The part of the screen that a ball covers
 * @param {Array} center - In camera axes: right, up, forward
 * @param {number} radius - In the same unit
 * @param {number} focal - In pixels
 * @returns {Array|null} [left, bottom, right, top] in pixels from the middle of the screen, or null when the ball is behind us
 */
export function boxOf([x, y, z], radius, focal) {
    if (z <= -radius) return null;
    const sides = [x, y].map((offset) => {
        const distance = Math.hypot(offset, z);
        if (distance <= radius) return [-Infinity, Infinity];
        const middle = Math.atan2(offset, z);
        const half = Math.asin(radius / distance);
        const edge = angle => (Math.abs(angle) >= Math.PI / 2 ? Math.sign(angle) * Infinity : focal * Math.tan(angle));
        return [edge(middle - half), edge(middle + half)];
    });
    return sides.some(([from, to]) => from === to) ? null : [sides[0][0], sides[1][0], sides[0][1], sides[1][1]];
}

/** Random numbers that are the same on every visit */
function createRandom(seed) {
    return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** Stars around a middle: [x, y, z, brightness, warmth] each. describe: (random, i) => [distance, brightness, warmth] */
function scatter(count, seed, describe) {
    const random = createRandom(seed);
    const data = new Float32Array(count * 5);
    for (let i = 0; i < count; i++) {
        const height = random() * 2 - 1;
        const turn = random() * 2 * Math.PI;
        const flat = Math.sqrt(1 - height * height);
        const [reach, ...light] = describe(random, i);
        data.set([reach * flat * Math.cos(turn), reach * flat * Math.sin(turn), reach * height, ...light], i * 5);
    }
    return data;
}

/** Young stars in a nebula, with the hottest close together in the middle */
export const scatterYoungStars = count => scatter(count, 90210, (random, i) => {
    if (i === 0) return [0, 2.6, 0];
    if (i < 9) return [0.03 + 0.10 * random(), 1.2 + 2 * random(), 0];
    return [0.08 + 1.05 * Math.pow(random(), 0.8), 0.10 + 1.7 * Math.pow(random(), 6), Math.pow(random(), 2)];
});

/** Old stars, packed ever closer toward the middle */
export const scatterOldStars = count => scatter(count, 1764, (random) => {
    let reach;
    do reach = 0.17 / Math.sqrt(Math.pow(random(), -2 / 3) - 1 + 1e-9); while (reach > 1.25);
    const isBlue = random() < 0.1;
    return [reach, 0.10 + 1.1 * Math.pow(random(), 9), isBlue ? 0.1 : 0.45 + 0.55 * random()];
});

/** Stars that were born together and drift apart: a few are very bright, most of them blue */
export const scatterSisters = count => scatter(count, 5077, random => [
    Math.min(1.15, 0.50 * Math.abs(random() + random() + random() - 1.5) * 1.7 + 0.04 * random()),
    0.14 + 4.5 * Math.pow(random(), 9), random() < 0.85 ? 0.2 * random() : 0.7 + 0.3 * random()
]);

/** Stars in the disk of a galaxy: [distance from the middle, angle to the nearest arm, height, brightness, warmth or 2 for glowing gas] each */
export function scatterDisk(count) {
    const random = createRandom(3141);
    const bell = () => (random() + random() + random() - 1.5) / 1.5;
    const data = new Float32Array(count * 5);
    for (let i = 0; i < count; i++) {
        const reach = Math.min(1.25, 0.05 - Math.log(1 - random() * 0.97) * 0.33);
        data.set([
            reach, bell() * Math.PI / 2, bell() * 0.035,
            (0.016 + 0.60 * Math.pow(random(), 7)) * (0.35 + 0.65 * Math.min(1, reach * 3)), random() < 0.03 ? 2 : Math.min(1, random() * 0.6 + Math.exp(-reach * 4))
        ], i * 5);
    }
    return data;
}

export class DeepSkyRenderer {
    /**
     * @param {SkyRenderer} sky
     * @param {WebGLTexture} clouds - See GalaxyRenderer.createClouds
     */
    constructor(sky, clouds) {
        this.sky = sky;
        this.clouds = clouds;
        this.programs = {
            volume: sky.createProgram(BOX_VERTEX, NEBULA_VOLUME),
            smooth: sky.createProgram(BOX_VERTEX, NEBULA_SMOOTH),
            disk: sky.createProgram(BOX_VERTEX, DISK_VOLUME),
            glow: sky.createProgram(BOX_VERTEX, CLUSTER_GLOW),
            youngStars: sky.createProgram(NEBULA_STARS, STAR_FRAGMENT),
            diskStars: sky.createProgram(DISK_STARS, STAR_FRAGMENT),
            clusterStars: sky.createProgram(CLUSTER_STARS, STAR_FRAGMENT),
            fieldStars: sky.createProgram(FIELD_STARS, STAR_FRAGMENT)
        };
        this.stars = {
            young: this.createStars(scatterYoungStars(240)), old: this.createStars(scatterOldStars(9000)),
            sisters: this.createStars(scatterSisters(SISTERS)), disk: this.createStars(scatterDisk(36000))
        };
        this.target = null;
    }

    createStars(data) {
        const { gl } = this.sky;
        const array = gl.createVertexArray();
        gl.bindVertexArray(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        [[3, 0], [2, 3]].forEach(([size, offset], slot) => {
            gl.enableVertexAttribArray(slot);
            gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 20, offset * 4);
        });
        gl.bindVertexArray(null);
        return array;
    }

    /**
     * Add nebulae, galaxies and clusters to the picture
     * @param {Array} items - [{object, center: in camera axes (AU)}], the farthest first
     * @param {Object} common - Uniforms of the camera (see SpaceRenderer)
     * @param {Object} axes - Camera axes
     * @param {number} ratio - Pixels for each CSS pixel
     */
    draw(items, common, axes, ratio) {
        const { sky, programs } = this;
        const { gl } = sky;
        const { width, height } = sky.scene;
        const visible = items.flatMap((item) => {
            const thing = this.describe(item, common, axes, ratio);
            // What is inside a galaxy covers its fog
            return thing ? [thing, ...this.enter(item, thing).map(part => this.describe(part, common, axes, ratio)).filter(Boolean)] : [];
        });
        if (!visible.length) return;

        const shrink = Math.min(RESOLUTION, Math.sqrt(MOST_PIXELS / (width * height)));
        const size = [width, height].map(value => Math.max(2, Math.round(value * shrink)));
        if (this.target?.width !== size[0] || this.target?.height !== size[1]) {
            sky.deleteTarget(this.target);
            this.target = sky.createTarget(...size);
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        sky.bindTarget(this.target);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_3D, this.clouds);
        for (const { program, values } of visible) {
            sky.drawSprite(programs[program], {
                ...values, u_resolution: size, u_focal: common.u_focal * size[1] / height
            });
        }
        sky.bindTarget(sky.scene);
        sky.bindTexture(1, this.target);
        const edge = (i, choose) => choose(...visible.map(({ values }) => values.u_box[i]));
        sky.drawSprite(programs.smooth, {
            u_image: 1, u_resolution: [width, height], u_box: [edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max)]
        });

        for (const { stars, values, from } of visible) {
            if (from) this.drawField(values, from);
            if (!stars) continue;
            sky.use(programs[stars.program], values);
            gl.bindVertexArray(this.stars[stars.from]);
            gl.drawArrays(gl.POINTS, stars.first ?? 0, stars.count);
        }
    }

    /** Single stars around a camera in the disk of a galaxy. from: the camera in its axes, in its radii */
    drawField(values, from) {
        const { sky } = this;
        const { gl } = sky;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_3D, this.clouds);
        gl.bindVertexArray(sky.emptyArray);
        drawBlocks(sky, this.programs.fieldStars, values, from, FIELD);
    }

    /** Nebulae and clusters around a camera inside a galaxy, the farthest first. Remembers in `thing` where the camera is. */
    enter({ object, center }, thing) {
        const { values } = thing;
        if (thing.program !== 'disk') return [];
        const own = [values.u_axisX, values.u_axisY, values.u_axisZ];
        const from = own.map(axis => -dot(axis, values.u_center));
        if (length(from) > 1.7) return [];
        thing.from = from;
        const depth = Math.exp(-Math.abs(from[2]) / 0.12) * (1 - smoothstep(0.7, 1.4, length(from)));
        values.u_exposure *= 1 - 0.45 * depth;
        const look = lookOf(object);
        const place = at => at.reduce((sum, value, i) => add(sum, scale(own[i], value * object.radius)), center);
        return thingsNear(from, { wind: look.wind, turn: values.u_turn, arms: look.arms, young: look.young })
            .map(({ at, radius, seed, fade, look: shape }) => ({
                object: { seed, fade: fade * (object.fade ?? 1), radius: radius * object.radius, look: shape }, center: place(at)
            })).reverse();
    }

    /** What the programs need to know about one object, or null when it is not in view */
    describe({ object, center }, common, axes, ratio) {
        const fade = object.fade ?? 1;
        const pixels = object.radius / length(center) * common.u_focal;
        if (fade <= 0 || pixels < 0.7 * ratio) return null;
        const box = boxOf(center, object.radius * REACH, common.u_focal);
        // A few pixels wider, because the picture is smoothed
        const onScreen = box?.map((value, i) => Math.min(1, Math.max(-1, (value + (i < 2 ? -6 : 6) * ratio) * 2 / common.u_resolution[i % 2])));
        if (!onScreen || onScreen[0] >= onScreen[2] || onScreen[1] >= onScreen[3]) return null;
        const look = lookOf(object);
        const seed = seedOf(object);
        const [x, y, z] = axesOf(object, look.angle, look.flat).map(axis => intoAxes(axis, axes));
        const steps = most => Math.round(Math.min(most, 14 + pixels / ratio * 0.4));
        const values = {
            ...common, u_clouds: 2, u_box: onScreen, u_fade: fade,
            u_center: scale(center, 1 / object.radius), u_axisX: x, u_axisY: y, u_axisZ: z,
            // Eyes get used to the light inside
            u_exposure: 1 / (1 + (look.form === 'globular' ? 14 : 4) * Math.exp(-length(center) / object.radius / 0.4)),
            u_seed: [seed * 1.37, seed * 0.71 + 3, seed * 2.13]
        };
        const count = pixels < STARS_FROM * ratio ? 0 : look.stars;
        // Each cluster takes other stars from the same list
        const sisters = { program: 'clusterStars', from: 'sisters', count, first: Math.floor(seed * 137) % (SISTERS - look.stars) };
        const [u_inner, u_outer, u_edge] = look.colors ?? [];

        if (look.form === 'disk') {
            Object.assign(values, {
                u_steps: steps(58), u_arms: look.arms, u_wind: look.wind, u_turn: seed, u_bulge: look.bulge, u_ring: look.ring,
                u_dust: look.dust, u_plume: look.plume, u_young: look.young, u_partner: look.partner
            });
            return { program: 'disk', values, stars: count && { program: 'diskStars', from: 'disk', count } };
        }
        if (look.form === 'globular' || look.form === 'open') {
            Object.assign(values, { u_inner, u_outer, u_size: look.size, u_light: look.light, u_split: look.split, u_shine: look.shine });
            return { program: 'glow', values, stars: count && (look.form === 'open' ? sisters : { program: 'clusterStars', from: 'old', count }) };
        }
        Object.assign(values, {
            u_form: GAS_FORMS[look.form], u_steps: steps(look.steps ?? 52), u_stretch: look.stretch, u_hollow: look.hollow, u_dust: look.dust,
            u_core: look.core, u_glow: look.glow, u_inner, u_outer, u_edge, u_split: look.split ?? 0, u_shine: look.shine ?? 1
        });
        return { program: 'volume', values, stars: count && (look.form === 'veiled' ? sisters : { program: 'youngStars', from: 'young', count }) };
    }
}
