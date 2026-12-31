// Draws space from a camera that can be anywhere: stars at their real distances, the Milky Way from
// inside and outside, galaxies, nebulae, black holes, and the solar system.
import { FULLSCREEN_VERTEX, SPACE_STAR_VERTEX, STAR_FRAGMENT } from './shaders.js';
import { AIR_FRAGMENT, DIM_FRAGMENT, ECLIPSE_FRAGMENT } from './airShaders.js';
import { SPACE_BACKGROUND, SPACE_HOLE, WARP_VERTEX, WARP_FRAGMENT } from './bodyShaders.js';
import { intoAxes } from './BodyRenderer.js';
import { GALAXY_CENTER, GALAXY_POLE, GalaxyRenderer, inGalaxy, insideGalaxy } from './GalaxyRenderer.js';
import { DeepSkyRenderer, axesOf } from './DeepSkyRenderer.js';
import { WonderRenderer } from './WonderRenderer.js';
import { LIGHT_YEAR, PARSEC } from '../utils/Units.js';
import { dot, length, scale, smoothstep, subtract } from '../utils/Vector.js';

const HOLE_PIXELS = 1000; // height at which the light around a black hole is traced
const HOLE_FROM = 0.35; // px radius of the horizon below which a black hole is only a point

export const GALAXY_RADIUS = 60000 * LIGHT_YEAR;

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
            hole: program(SPACE_HOLE),
            warp: sky.createProgram(WARP_VERTEX, WARP_FRAGMENT),
            dim: program(DIM_FRAGMENT),
            air: program(AIR_FRAGMENT),
            eclipse: program(ECLIPSE_FRAGMENT)
        };
        this.galaxy = new GalaxyRenderer(sky);
        this.deepSky = new DeepSkyRenderer(sky, this.galaxy.clouds);
        this.wonders = new WonderRenderer(sky);
        this.holeTarget = null;
        this.warpOffset = [0, 0, 0];
    }

    /**
     * Draw one picture
     * @param {Object} view - {size, ratio, focal (CSS px), position (AU), rest: see SpaceCamera, axes {right, up, forward},
     *   years, bodies, orbits [{points, origin, color, strength, width}], figures [[a, b], ...] in AU,
     *   deepSky, holes [{center, radius, axes}], warp, warpDirection (unit vector in space), swarm: see StationRenderer.drawSwarm}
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
        const toCamera = point => intoAxes(subtract(subtract(point, position), view.rest), axes);
        const outside = outsideGalaxy(position);
        const fromSun = length(position) / LIGHT_YEAR;
        // Inside the disk the sky is the band we know from home, turned so that its bright middle faces
        // the centre of the galaxy. On the way out of the disk the galaxy itself takes over.
        const [x, y] = inGalaxy(position);
        const band = Math.pow(insideGalaxy(position), 1.5) * smoothstep(3, 9, Math.hypot(x, y));
        const far = smoothstep(150, 3500, fromSun);
        const away = Math.max(1 - band, 0);

        gl.disable(gl.BLEND);
        sky.bindTexture(0, sky.milkyWay);
        sky.drawFullscreen(sky.scene, programs.background, {
            ...common, u_glow: band, u_far: far * (1 - 0.6 * outside), u_pole: GALAXY_POLE, u_turn: Math.atan2(x, y)
        });

        gl.enable(gl.BLEND);
        this.galaxy.draw(common, position, axes, away);
        if (view.deepSky.length) this.galaxy.drawField(common, position, axes);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const things = view.deepSky.length ? this.galaxy.findThings(position) : []; // none when deep sky objects are switched off
        const clouds = view.deepSky.filter(({ look }) => !look);
        const deepSky = [...clouds.map(object => ({ object, position: object.position })), ...things]
            .map(({ object, position: at }) => ({ object, center: toCamera(at) })).sort((a, b) => b.center[2] - a.center[2]);
        this.deepSky.draw(deepSky, common, axes, ratio);

        for (const stars of [sky.faintBuffer, sky.brightStars]) {
            if (!stars || fromSun > 60000) continue;
            sky.use(programs.stars, {
                ...common, u_years: view.years, u_camera: scale(position, 1 / PARSEC), u_zoom: 3, u_twinkle: 0
            });
            gl.bindVertexArray(stars.array);
            gl.drawArrays(gl.POINTS, 0, stars.count);
        }

        const { ground } = view; // set when looking up from the surface of Earth
        if (ground) {
            gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
            sky.drawFullscreen(sky.scene, programs.dim, { u_pass: ground.stars });
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }

        const sun = toCamera([0, 0, 0]);
        const bodies = view.bodies.map(body => ({
            ...body, center: toCamera(body.position), axes: body.axes.map(axis => intoAxes(axis, axes)),
            sun: body.type === 'sun' ? null : sun, dark: view.isDark && body.type !== 'sun'
        }));
        const lines = view.orbits.map(({ points, origin, color, strength, width }) => {
            const offset = subtract(origin, position);
            return {
                color: scale(color, strength), width,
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
        // The nearest last. Stars around a black hole come first, because it bends their light.
        const byDistance = list => list.map(object => ({ object, center: toCamera(object.position) })).sort((a, b) => length(b.center) - length(a.center));
        const holes = byDistance(view.holes);
        const wonders = byDistance(view.deepSky.filter(({ look }) => look));
        const sources = [...holes, ...byDistance(clouds.filter(({ jets }) => jets))];
        const drawPairs = shows => this.wonders.draw([
            ...wonders.filter(shows).flatMap(item => this.wonders.describe(item, common, axes, ratio)),
            ...holes.filter(shows).flatMap(({ object, center }) => (object.star ? this.wonders.companion(object, center, common, axes) : []))
        ], common, ratio);
        const drawJets = shows => this.wonders.draw(
            sources.filter(shows).flatMap(({ object, center }) => this.describeJets(object, center, common, axes)), common, ratio);
        // Far away they are behind the planets, and next to one of them the solar system is what is far away
        const nearest = Math.min(...bodies.map(({ center }) => length(center)));
        const isBehind = ({ center }) => length(center) > nearest;
        const isInFront = item => !isBehind(item);
        drawPairs(isBehind);
        drawJets(isBehind);
        sky.bodies.draw(camera, bodies, lines, { time, ratio, swarm: view.swarm });

        gl.enable(gl.BLEND);
        drawPairs(isInFront);
        for (const { object, center } of holes) this.drawHole(object, center, common, ratio);
        drawJets(isInFront);
        if (ground) this.drawGround(view, common, axes, time);

        sky.bindTarget(sky.scene);
        const ownSun = bodies.find(body => body.name === 'Sun');
        gl.enable(gl.BLEND);
        if (view.warp > 0.01) this.drawWarp(view, common, time);
        if (ownSun && view.sunVisible) {
            sky.bodies.drawFlare(ownSun.center, camera, 
                // Weaker from far away, and gone when the Sun itself fills the view
                Math.min(1, 40 / length(sun)) * Math.max(0, 1 - ownSun.radius / length(sun) * 12));
        }
        sky.drawEffects(view.effects, common, ratio);
        sky.finish(common);
    }

    /** Keep a small repeating field of light in world axes, so turning and strafing agree with the sky. */
    drawWarp({ warp, warpDirection, axes }, common, time) {
        const { sky } = this;
        const { gl } = sky;
        // Compress the range of flight speeds into a few box lengths per second.
        const velocity = scale(warpDirection ?? axes.forward, 0.30 + 1.1 * warp);
        const dt = Math.min(0.1, Math.max(0, time - (this.warpTime ?? time)));
        this.warpTime = time;
        this.warpOffset = this.warpOffset.map((x, i) => (x + dt * velocity[i]) % 1);
        gl.blendFunc(gl.ONE, gl.ONE);
        sky.use(this.programs.warp, {
            ...common, u_strength: warp, u_drift: this.warpOffset, u_shutter: scale(intoAxes(velocity, axes), 0.06)
        });
        gl.bindVertexArray(sky.emptyArray);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 4096);
    }

    /**
     * The air above us, the horizon, and the surroundings of the Sun during an eclipse
     * @param {Object} view.ground - {up, east, sun (unit vectors), light (0 to 1), stars (share of their light that shows),
     *   visible (part of the Sun), filter (share of the daylight that shows), activity (of the Sun, 0 to 1), front: {position, radius} of what covers the Sun, or null}
     */
    drawGround({ ground, position, bodies }, common, axes, time) {
        const { sky, programs } = this;
        const { gl } = sky;
        gl.enable(gl.BLEND);
        if (ground.front) {
            const measure = (body) => {
                const center = intoAxes(subtract(body.position, position), axes);
                const distance = length(center);
                return {
                    at: [0, 1].map(i => center[i] / center[2] * common.u_focal), isFront: center[2] > 0,
                    size: common.u_focal * Math.tan(Math.asin(body.radius / distance)), axes: body.axes
                };
            };
            const sun = measure(bodies.find(({ name }) => name === 'Sun'));
            const front = measure(ground.front);
            const pole = intoAxes(sun.axes[2], axes);
            const tilt = Math.hypot(pole[0], pole[1]) || 1;
            gl.blendFunc(gl.ONE, gl.ONE);
            if (sun.isFront) {
                sky.drawFullscreen(sky.scene, programs.eclipse, {
                    ...common, u_time: time, u_sunAt: sun.at, u_sunSize: sun.size, u_frontAt: front.at, u_frontSize: front.size,
                    u_visible: ground.visible, u_activity: ground.activity, u_seed: ground.seed, u_pole: [pole[0] / tilt, pole[1] / tilt]
                });
            }
        }
        gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
        sky.drawFullscreen(sky.scene, programs.air, {
            ...common, u_zenith: intoAxes(ground.up, axes), u_eastward: intoAxes(ground.east, axes),
            u_sun: intoAxes(ground.sun, axes), u_light: ground.light, u_visible: ground.visible, u_filter: ground.filter,
            u_sheer: ground.sheer ?? 0
        });
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    /** Jets of a black hole, or from the middle of a galaxy or nebula */
    describeJets(object, center, common, axes) {
        const { jets, radius, seed } = object;
        if (!jets) return [];
        if (object.type === 'blackhole') return this.wonders.jets(jets, { center, radius, seed, axis: intoAxes(object.axes[2], axes) }, common);
        const { inclination, turned } = jets;
        const [, , axis] = axesOf(object, turned * Math.PI / 180, Math.cos(inclination * Math.PI / 180));
        return this.wonders.jets(jets, { center, radius, seed: object.ra, axis: intoAxes(axis, axes) }, common);
    }

    drawHole({ radius, axes, seed, feast }, center, common, ratio) {
        const { sky } = this;
        const { gl } = sky;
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
            u_seed: seed, u_feast: feast ? 1 : 0, u_axisX: axisX, u_axisY: axisY, u_axisZ: axisZ
        });
        gl.enable(gl.BLEND);
        sky.bindTarget(sky.scene);
        sky.bindTexture(1, this.holeTarget);
        sky.drawSprite(sky.programs.texturedSprite, {
            u_resolution: [2, 2], u_position: [0, 0], u_radius: 1, u_extent: 1, u_image: 1
        });
    }
}
