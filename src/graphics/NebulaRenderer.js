// Nebulae as clouds with real depth: from every side they look different, and the camera can fly through them.
// The block of clouds that shapes them is the one of GalaxyRenderer.
import { STAR_FRAGMENT } from './shaders.js';
import { BOX_VERTEX, NEBULA_SMOOTH, NEBULA_STARS, NEBULA_VOLUME, REACH } from './nebulaShaders.js';
import { intoAxes } from './BodyRenderer.js';
import { nebulaLook, seedOf } from './deepSkyShapes.js';
import { cross, direction, length, normalize, scale } from '../utils/Vector.js';

const FORMS = { gas: 0, shell: 1, remnant: 2, dark: 3 };
const RESOLUTION = 0.5; // soft gas needs fewer pixels than the rest
const MOST_PIXELS = 900000; // in the picture of the gas, for large windows
const STAR_COUNT = 240;
const STARS_FROM = 14; // px radius of a nebula above which its own stars show

/** Axes that stay with a nebula: seen from the Sun, x points to the right, y up and z away */
export function axesOfNebula(object, angle = 0) {
    // What a weapon left behind may ride along with a planet, so its place in our sky changes
    const away = object.seed === undefined ? direction(object.ra, object.dec) : normalize([Math.sin(object.seed), Math.cos(object.seed), 0.6]);
    const right = normalize(cross(away, [0, 0, 1]));
    const up = cross(right, away);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return [
        right.map((value, i) => value * c + up[i] * s),
        right.map((value, i) => up[i] * c - value * s),
        away
    ];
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

/** Young stars, close together in the middle: [x, y, z, brightness, warmth] each, in radii of the nebula */
export function scatterYoungStars(count) {
    let seed = 90210;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const data = new Float32Array(count * 5);
    for (let i = 0; i < count; i++) {
        const height = random() * 2 - 1;
        const turn = random() * 2 * Math.PI;
        const flat = Math.sqrt(1 - height * height);
        const isCentral = i < 9;
        const reach = i === 0 ? 0 : isCentral ? 0.03 + 0.10 * random() : 0.08 + 1.05 * Math.pow(random(), 0.8);
        data.set([
            reach * flat * Math.cos(turn), reach * flat * Math.sin(turn), reach * height,
            i === 0 ? 2.6 : isCentral ? 1.2 + 2 * random() : 0.10 + 1.7 * Math.pow(random(), 6),
            isCentral ? 0 : Math.pow(random(), 2)
        ], i * 5);
    }
    return data;
}

export class NebulaRenderer {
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
            stars: sky.createProgram(NEBULA_STARS, STAR_FRAGMENT)
        };
        const { gl } = sky;
        this.stars = gl.createVertexArray();
        gl.bindVertexArray(this.stars);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, scatterYoungStars(STAR_COUNT), gl.STATIC_DRAW);
        [[3, 0], [2, 3]].forEach(([size, offset], slot) => {
            gl.enableVertexAttribArray(slot);
            gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 20, offset * 4);
        });
        gl.bindVertexArray(null);
        this.target = null;
    }

    /**
     * Add nebulae to the picture
     * @param {Array} items - [{object, center: in camera axes (AU)}], the farthest first
     * @param {Object} common - Uniforms of the camera (see SpaceRenderer)
     * @param {Object} axes - Camera axes
     * @param {number} ratio - Pixels for each CSS pixel
     */
    draw(items, common, axes, ratio) {
        const { sky, programs } = this;
        const { gl } = sky;
        const { width, height } = sky.scene;
        const visible = items.map(item => this.describe(item, common, axes, ratio)).filter(Boolean);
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
        for (const { values } of visible) {
            sky.drawSprite(programs.volume, {
                ...values, u_resolution: size, u_focal: common.u_focal * size[1] / height
            });
        }
        sky.bindTarget(sky.scene);
        sky.bindTexture(1, this.target);
        const edge = (i, choose) => choose(...visible.map(({ values }) => values.u_box[i]));
        sky.drawSprite(programs.smooth, {
            u_image: 1, u_resolution: [width, height], u_box: [edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max)]
        });

        for (const { values, starCount } of visible) {
            if (!starCount) continue;
            sky.use(programs.stars, values);
            gl.bindVertexArray(this.stars);
            gl.drawArrays(gl.POINTS, 0, starCount);
        }
    }

    /** What the programs need to know about one nebula, or null when it is not in view */
    describe({ object, center }, common, axes, ratio) {
        const fade = object.fade ?? 1;
        const pixels = object.radius / length(center) * common.u_focal;
        if (fade <= 0 || pixels < 0.7 * ratio) return null;
        const box = boxOf(center, object.radius * REACH, common.u_focal);
        // A few pixels wider, because the picture is smoothed
        const onScreen = box?.map((value, i) => Math.min(1, Math.max(-1, (value + (i < 2 ? -6 : 6) * ratio) * 2 / common.u_resolution[i % 2])));
        if (!onScreen || onScreen[0] >= onScreen[2] || onScreen[1] >= onScreen[3]) return null;
        const look = nebulaLook(object);
        const seed = seedOf(object);
        const [x, y, z] = axesOfNebula(object, look.angle).map(axis => intoAxes(axis, axes));
        return {
            starCount: pixels < STARS_FROM * ratio ? 0 : look.stars ?? { gas: STAR_COUNT, shell: 1 }[look.form] ?? 0,
            values: {
                ...common, u_clouds: 2, u_box: onScreen, u_fade: fade, u_form: FORMS[look.form],
                u_center: scale(center, 1 / object.radius), u_axisX: x, u_axisY: y, u_axisZ: z,
                u_seed: [seed * 1.37, seed * 0.71 + 3, seed * 2.13],
                u_steps: Math.round(Math.min(52, 14 + pixels / ratio * 0.4)),
                u_stretch: look.stretch, u_hollow: look.hollow, u_dust: look.dust, u_core: look.core ?? 0,
                u_inner: look.colors[0], u_outer: look.colors[1], u_edge: look.colors[2]
            }
        };
    }
}
