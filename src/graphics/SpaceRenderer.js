// Draws space from a camera that can be anywhere: stars at their real distances, the Milky Way from
// inside and outside, galaxies, nebulae, black holes, and the solar system.
import { FULLSCREEN_VERTEX, SPACE_STAR_VERTEX, STAR_FRAGMENT } from './shaders.js';
import {
    GALAXY_FRAGMENT, RING_VERTEX, SPACE_BACKGROUND, SPACE_HOLE, WARP_FRAGMENT
} from './bodyShaders.js';
import { intoAxes } from './BodyRenderer.js';
import { DEEP_SKY_KINDS, SHAPES } from './deepSkyShapes.js';
import { LIGHT_YEAR, PARSEC } from '../utils/Units.js';
import { cross, direction, dot, length, normalize, scale, subtract } from '../utils/Vector.js';

const HOLE_PIXELS = 1000; // height at which the light around a black hole is traced
const HOLE_FROM = 0.35; // px radius of the horizon below which a black hole is only a point

// The Milky Way: centre, direction of its north pole and size
const GALAXY_CENTER = scale(direction(17.7611, -29.0078), 26700 * LIGHT_YEAR);
const GALAXY_POLE = direction(12.857, 27.13);
const GALAXY_AXIS = normalize(cross(GALAXY_POLE, GALAXY_CENTER));
const GALAXY_AXES = [GALAXY_AXIS, cross(GALAXY_POLE, GALAXY_AXIS), GALAXY_POLE];
export const GALAXY_RADIUS = 60000 * LIGHT_YEAR;

const smoothstep = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/** How far outside our galaxy a position is: 0 inside, 1 well outside */
export function outsideGalaxy(position) {
    const offset = subtract(position, GALAXY_CENTER);
    const height = Math.abs(dot(offset, GALAXY_POLE)) / LIGHT_YEAR;
    return Math.max(smoothstep(1500, 14000, height), smoothstep(50000, 80000, length(offset) / LIGHT_YEAR));
}

export class SpaceRenderer {
    /** @param {SkyRenderer} sky - Owner of the WebGL context, star buffers and bloom */
    constructor(sky) {
        this.sky = sky;
        const program = fragment => sky.createProgram(FULLSCREEN_VERTEX, fragment);
        this.programs = {
            background: program(SPACE_BACKGROUND),
            stars: sky.createProgram(SPACE_STAR_VERTEX, STAR_FRAGMENT),
            galaxy: sky.createProgram(RING_VERTEX, GALAXY_FRAGMENT),
            hole: program(SPACE_HOLE),
            warp: program(WARP_FRAGMENT)
        };
        this.holeTarget = null;
    }

    /**
     * Draw one picture
     * @param {Object} view - {size, ratio, focal (CSS px), position (AU), axes {right, up, forward},
     *   years, bodies, orbits [{points, origin, color, strength}], figures [[a, b], ...] in AU,
     *   deepSky, holes [{center, radius, axes}], warp, warpFocus}
     * @param {number} time - Animation time in seconds
     */
    draw(view, time) {
        const { sky, programs } = this;
        const { gl } = sky;
        const { position, axes } = view;
        const ratio = sky.resize(view.size, view.ratio);
        const camera = {
            u_resolution: [sky.scene.width, sky.scene.height], u_focal: view.focal * ratio, u_offset: [0, 0]
        };
        const common = {
            ...camera, u_time: time, u_ratio: ratio, u_milkyWay: 0, u_image: 1,
            u_right: axes.right, u_up: axes.up, u_forward: axes.forward, ...view.damage
        };
        const toCamera = point => intoAxes(subtract(point, position), axes);
        const outside = outsideGalaxy(position);
        const fromSun = length(position) / LIGHT_YEAR;

        gl.disable(gl.BLEND);
        sky.bindTexture(0, sky.milkyWay);
        sky.drawFullscreen(sky.scene, programs.background, {
            ...common, u_glow: 1 - outside, u_far: smoothstep(150, 2500, fromSun) * (1 - 0.75 * outside)
        });

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        if (outside > 0) {
            // Measured in units in which the galaxy has the size of the square that carries it
            const unit = GALAXY_RADIUS / 1.6;
            sky.drawSprite(programs.galaxy, {
                ...common, u_center: scale(toCamera(GALAXY_CENTER), 1 / unit),
                u_axisX: intoAxes(GALAXY_AXES[0], axes), u_axisY: intoAxes(GALAXY_AXES[1], axes), u_boost: outside
            });
        }
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this.drawDeepSky(view, common, toCamera, ratio);

        for (const stars of [sky.faintBuffer, sky.brightStars]) {
            if (!stars || outside >= 1) continue;
            sky.use(programs.stars, {
                ...common, u_years: view.years, u_camera: scale(position, 1 / PARSEC), u_zoom: 3, u_twinkle: 0
            });
            gl.bindVertexArray(stars.array);
            gl.drawArrays(gl.POINTS, 0, stars.count);
        }

        const sun = toCamera([0, 0, 0]);
        const bodies = view.bodies.map(body => ({
            ...body, center: toCamera(body.position), axes: body.axes.map(axis => intoAxes(axis, axes)),
            sun: body.type === 'sun' ? null : sun, dark: view.isDark && body.type !== 'sun'
        }));
        const lines = view.orbits.map(({ points, origin, color, strength }) => {
            const offset = subtract(origin, position);
            return {
                color: scale(color, strength),
                points: points.map(({ at, light }) => [...intoAxes([
                    at[0] + offset[0], at[1] + offset[1], at[2] + offset[2]
                ], axes), light])
            };
        });
        if (view.figures.length) {
            lines.push({
                color: [0.30, 0.52, 1.0], pairs: true, width: 0.8,
                points: view.figures.flatMap(({ from, to, light }) => [[...toCamera(from), light], [...toCamera(to), light]])
            });
        }
        sky.bodies.draw(camera, bodies, lines, { time, ratio });

        gl.enable(gl.BLEND);
        for (const hole of view.holes) this.drawHole(hole, toCamera, common, ratio);

        if (view.warp > 0.01) {
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            sky.drawFullscreen(sky.scene, programs.warp, {
                ...common, u_strength: view.warp, u_travel: time * 1.6, u_focus: view.warpFocus.map(v => v * ratio)
            });
        }
        sky.bindTarget(sky.scene);
        const ownSun = bodies.find(body => body.name === 'Sun');
        gl.enable(gl.BLEND);
        if (ownSun && view.sunVisible) {
            sky.bodies.drawFlare(ownSun.center, camera, 
                // Weaker from far away, and gone when the Sun itself fills the view
                Math.min(1, 40 / length(sun)) * Math.max(0, 1 - ownSun.radius / length(sun) * 12));
        }
        sky.drawEffects(view.effects, common, ratio);
        sky.finish(common);
    }

    drawDeepSky(view, common, toCamera, ratio) {
        const items = view.deepSky
            .map(object => ({ object, center: toCamera(object.position) }))
            .filter(({ center }) => center[2] > 0)
            .sort((a, b) => b.center[2] - a.center[2]);
        for (const { object, center } of items) {
            const distance = length(center);
            const radius = object.radius / distance * common.u_focal;
            const at = [0, 1].map(i => center[i] / center[2] * common.u_focal);
            const reach = radius * 1.9;
            if (radius < 0.7 * ratio || at.some((v, i) => Math.abs(v) - reach > common.u_resolution[i] / 2)) continue;
            // The picture is flat, so let it dissolve before we pass through it
            const fade = smoothstep(0.25, 0.9, distance / object.radius) * (object.fade ?? 1);
            if (fade <= 0) continue;
            const shape = SHAPES[object.name.match(/^(M\d+|NGC \d+)/)?.[0]] ?? {};
            const north = intoAxes([0, 0, 1], view.axes);
            this.sky.drawSprite(this.sky.programs.deepSky, {
                ...common, u_position: at, u_radius: radius, u_extent: 1.9, u_fade: fade,
                u_kind: DEEP_SKY_KINDS[object.kind ?? shape.kind ?? object.type],
                u_seed: (object.ra * 7.3 + object.dec * 1.7 + 200) % 50,
                u_flat: shape.flat ?? 0.6, u_angle: (shape.angle ?? 0) + Math.atan2(north[0], north[1])
            });
        }
    }

    drawHole({ position, radius, axes, seed }, toCamera, common, ratio) {
        const { sky } = this;
        const { gl } = sky;
        const center = toCamera(position);
        const distance = length(center);
        const pixels = radius / distance * common.u_focal;
        if (center[2] < -radius * 60) return;
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (pixels < HOLE_FROM * ratio) {
            sky.bodies.drawDot({ center, sizeInPixels: 2.4 }, common, ratio, [0.9, 0.5, 0.2]);
            gl.disable(gl.DEPTH_TEST);
            return;
        }

        // Trace the light in a smaller picture, which reads the scene behind the hole
        const shrink = Math.min(1, HOLE_PIXELS * sky.quality / sky.scene.height);
        const size = [sky.scene.width, sky.scene.height].map(value => Math.max(2, Math.round(value * shrink)));
        if (this.holeTarget?.width !== size[0] || this.holeTarget?.height !== size[1]) {
            sky.deleteTarget(this.holeTarget);
            this.holeTarget = sky.createTarget(...size);
        }
        gl.disable(gl.BLEND);
        sky.bindTexture(1, sky.scene);
        sky.bindTarget(this.holeTarget);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const camera = { right: common.u_right, up: common.u_up, forward: common.u_forward };
        const [axisX, axisY, axisZ] = axes.map(axis => intoAxes(axis, camera));
        sky.drawFullscreen(this.holeTarget, this.programs.hole, {
            ...common, u_resolution: size, u_focal: common.u_focal * shrink, u_center: scale(center, 1 / radius),
            u_seed: seed, u_axisX: axisX, u_axisY: axisY, u_axisZ: axisZ
        });
        gl.enable(gl.BLEND);
        sky.bindTarget(sky.scene);
        sky.bindTexture(1, this.holeTarget);
        sky.drawSprite(sky.programs.texturedSprite, {
            u_resolution: [2, 2], u_position: [0, 0], u_radius: 1, u_extent: 1, u_image: 1
        });
    }
}
