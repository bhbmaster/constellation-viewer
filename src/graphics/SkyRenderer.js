// Draws the sky with WebGL 2: Milky Way, stars, planets, deep sky objects and black holes, with bloom.
// StarMap draws lines and labels on a transparent canvas above this one. Where WebGL 2 is missing,
// `available` is false and StarMap draws simple symbols itself.
import { STARS } from '../data/ConstellationData.js';
import { objectRadius } from './sizes.js';
import { FAINT_STARS_URL } from './assets.js';
import { DEEP_SKY_KINDS, SHAPES, seedOf, shapeOf } from './deepSkyShapes.js';
import * as shaders from './shaders.js';
import { BOLT_FRAGMENT, BURST_FRAGMENT, LENS_FRAGMENT } from './weaponShaders.js';
import { StationRenderer } from './StationRenderer.js';
import { BodyRenderer, intoAxes } from './BodyRenderer.js';
import { SpaceRenderer } from './SpaceRenderer.js';
import { motionVectors } from '../data/StarMotion.js';
import { direction, length, scale, subtract } from '../utils/Vector.js';

const RAD = Math.PI / 180;
const BLOOM_LEVELS = 6;
const HOLE_TEXTURE_FROM = 90; // px radius above which a black hole is drawn at limited resolution
const HOLE_TEXTURE_SIZE = 900;
const CAMERA_DISTANCE = 1000; // planets on the map are seen from this many radii away
const MOONS_FROM = 9; // px radius of a planet above which its moons show
const BURST_KINDS = { supernova: 0, breaker: 0, genesis: 1, twister: 2, slicer: 3 };
const BOLT_TINTS = {
    skyeater: [0.55, 0.25, 1.0], supernova: [1.0, 0.42, 0.12], twister: [0.15, 0.65, 1.0], genesis: [0.4, 1.0, 0.45],
    slicer: [0.25, 0.75, 1.0], breaker: [0.2, 0.85, 1.0]
};
const NO_DAMAGE = { u_voidCount: 0, u_twistCount: 0, u_eye: [0, 0, 0] };
const STAR_VALUES = 9; // numbers stored for each star

/** Unit vectors toward a position, and toward east and north from there */
function frameAt(ra, dec) {
    const a = ra * 15 * RAD;
    const d = dec * RAD;
    return {
        center: direction(ra, dec),
        east: [-Math.sin(a), Math.cos(a), 0],
        north: [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)]
    };
}

/** Brightness along an orbit whose middle is the body: a trail behind it, faint ahead of it */
export const trail = t => (t <= 0.5 ? Math.pow(t * 2, 3) : 0);

export class SkyRenderer {
    /**
     * @param {HTMLCanvasElement} canvas - Canvas used only by this renderer
     * @param {Function} onChange - Called when the picture should be drawn again, for example
     *   when the faint stars finish loading or the graphics driver restarts
     */
    constructor(canvas, onChange = () => {}) {
        this.canvas = canvas;
        this.onChange = onChange;
        this.available = false;
        this.quality = 1;
        this.faintStars = null;
        this.cloudCover = null; // keep the latest field across a WebGL context loss
        this.moonMarks = []; // where moons were drawn last, for labels: {name, x, y} in CSS pixels

        this.gl = canvas?.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
        if (!this.gl) {
            if (canvas) canvas.hidden = true;
            return;
        }

        canvas.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            this.available = false;
            this.onChange();
        });
        canvas.addEventListener('webglcontextrestored', () => {
            this.start();
            this.onChange();
        });
        this.start();
        this.faintReady = this.loadFaintStars();
    }

    start() {
        try {
            this.createResources();
            this.available = true;
        } catch (error) {
            console.warn('Advanced graphics are off:', error);
            this.available = false;
        }
        this.canvas.hidden = !this.available;
    }

    /**
     * Latest global cloud fractions, from clear (0) to overcast (255), or null for the
     * bundled cloud map. Rows run north to south, columns from 180° W to 180° E.
     * Treat a field as immutable so repeating the same request costs no texture uploads.
     */
    setCloudCover(field) {
        if (!this.gl) return false;
        if (field === this.cloudCover) return true;
        if (field !== null) {
            const { width, height, data } = field ?? {};
            if (!(data instanceof Uint8Array) || !Number.isInteger(width) || !Number.isInteger(height) ||
                width < 1 || height < 1 || width > this.cloudLimit || height > this.cloudLimit ||
                data.length !== width * height) return false;
        }
        this.cloudCover = field;
        if (this.available && !this.isLost) this.bodies.setCloudCover(field);
        this.onChange();
        return true;
    }

    // ---------------------------------------------------------------- Setup

    createProgram(vertex, fragment) {
        const { gl } = this;
        const program = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const logs = gl.getAttachedShaders(program).map(shader => gl.getShaderInfoLog(shader));
            throw new Error([gl.getProgramInfoLog(program), ...logs].join('\n'));
        }
        const uniforms = {};
        const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < count; i++) {
            const { name, type } = gl.getActiveUniform(program, i);
            uniforms[name] = { location: gl.getUniformLocation(program, name), type };
        }
        return { program, uniforms };
    }

    /** Select a program and set its uniforms. Names a program does not use are ignored. */
    use({ program, uniforms }, values) {
        const { gl } = this;
        gl.useProgram(program);
        for (const [name, value] of Object.entries(values)) {
            const uniform = uniforms[name];
            if (!uniform) continue;
            const { location, type } = uniform;
            if (type === gl.FLOAT) gl.uniform1f(location, value);
            else if ([gl.INT, gl.SAMPLER_2D, gl.SAMPLER_3D].includes(type)) gl.uniform1i(location, value);
            else if (type === gl.FLOAT_VEC2) gl.uniform2fv(location, value);
            else if (type === gl.FLOAT_VEC3) gl.uniform3fv(location, value);
            else gl.uniform4fv(location, value); // also takes a list of vectors
        }
    }

    createTarget(width, height, precise = true) {
        const { gl } = this;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        if (precise && this.canUseFloat) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
        } else {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const framebuffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        return { texture, framebuffer, width, height };
    }

    deleteTarget(target) {
        if (!target) return;
        this.gl.deleteTexture(target.texture);
        this.gl.deleteFramebuffer(target.framebuffer);
    }

    createResources() {
        const { gl } = this;
        this.canUseFloat = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));

        const program = (vertex, fragment) => this.createProgram(vertex, fragment);
        this.programs = {
            milkyWay: program(shaders.FULLSCREEN_VERTEX, shaders.MILKY_WAY),
            background: program(shaders.FULLSCREEN_VERTEX, shaders.BACKGROUND),
            stars: program(shaders.STAR_VERTEX, shaders.STAR_FRAGMENT),
            deepSky: program(shaders.SPRITE_VERTEX, shaders.DEEP_SKY),
            blackHole: program(shaders.SPRITE_VERTEX, shaders.BLACK_HOLE),
            texturedSprite: program(shaders.SPRITE_VERTEX, shaders.TEXTURED_SPRITE),
            downsample: program(shaders.FULLSCREEN_VERTEX, shaders.DOWNSAMPLE),
            upsample: program(shaders.FULLSCREEN_VERTEX, shaders.UPSAMPLE),
            composite: program(shaders.FULLSCREEN_VERTEX, shaders.COMPOSITE),
            lens: program(shaders.FULLSCREEN_VERTEX, LENS_FRAGMENT),
            burst: program(shaders.SPRITE_VERTEX, BURST_FRAGMENT),
            bolt: program(shaders.FULLSCREEN_VERTEX, BOLT_FRAGMENT)
        };
        this.emptyArray = gl.createVertexArray();
        this.bodies = new BodyRenderer(this);
        this.cloudLimit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        if (this.cloudCover) this.bodies.setCloudCover(this.cloudCover);
        this.stations = new StationRenderer(this);
        this.space = null; // made on the first flight
        this.scene = null;
        this.depth = null; // belongs to the same WebGL context as the scene
        this.copy = null;
        this.bloom = [];
        this.holeTarget = null;

        this.brightStars = this.createStarBuffer(STARS.length, i => STARS[i]);
        this.faintBuffer = this.faintStars && this.createStarBuffer(this.faintStars.length, i => this.faintStars[i]);

        // The Milky Way never changes, so paint it once and only look it up afterwards
        const width = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), window.innerWidth < 800 ? 2048 : 4096);
        this.milkyWay = this.createTarget(width, width / 2, false);
        gl.bindTexture(gl.TEXTURE_2D, this.milkyWay.texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.disable(gl.BLEND);
        this.drawFullscreen(this.milkyWay, this.programs.milkyWay, {});
    }

    createStarBuffer(count, get) {
        const { gl } = this;
        const data = new Float32Array(count * STAR_VALUES);
        for (let i = 0; i < count; i++) {
            const star = get(i);
            const { start, change, closeness } = motionVectors(star);
            data.set([...start, star.mag, star.bv, ...change, closeness], i * STAR_VALUES);
        }
        const array = gl.createVertexArray();
        gl.bindVertexArray(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        [[3, 0], [2, 3], [4, 5]].forEach(([size, offset], slot) => {
            gl.enableVertexAttribArray(slot);
            gl.vertexAttribPointer(slot, size, gl.FLOAT, false, STAR_VALUES * 4, offset * 4);
        });
        gl.bindVertexArray(null);
        return { array, count, data };
    }

    /** Test the same moving positions used by the shader, projecting only nearby stars. */
    *faintNear(toward, limit, years, magnitudeLimit = this.pollution?.limit ?? Infinity) {
        const { data, count } = this.faintBuffer;
        for (let index = 0; index < count; index++) {
            const i = index * STAR_VALUES;
            if (data[i + 3] > magnitudeLimit) continue;
            const x = data[i] + years * data[i + 5];
            const y = data[i + 1] + years * data[i + 6];
            const z = data[i + 2] + years * data[i + 7];
            const dot = toward[0] * x + toward[1] * y + toward[2] * z;
            if (dot > 0 && dot * dot >= limit * limit * (x * x + y * y + z * z)) {
                yield { index, position: [x, y, z] };
            }
        }
    }

    /** Fetch the stars that are too faint to name. The map works without them. */
    async loadFaintStars() {
        try {
            const response = await fetch(FAINT_STARS_URL);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const view = new DataView(await response.arrayBuffer());
            this.faintStars = Array.from({ length: view.byteLength / 12 }, (_, i) => ({
                ra: view.getUint16(i * 12, true) / 65535 * 24,
                dec: view.getUint16(i * 12 + 2, true) / 65535 * 180 - 90,
                mag: view.getUint8(i * 12 + 4) / 60 + 5,
                bv: view.getUint8(i * 12 + 5) / 100 - 0.5,
                motionRa: view.getInt16(i * 12 + 6, true),
                motionDec: view.getInt16(i * 12 + 8, true),
                parallax: view.getUint16(i * 12 + 10, true) / 50
            }));
            if (this.available) {
                this.faintBuffer = this.createStarBuffer(this.faintStars.length, i => this.faintStars[i]);
                this.onChange();
            }
        } catch (error) {
            console.warn('Faint stars could not be loaded:', error);
        }
    }

    // ---------------------------------------------------------------- Drawing

    /** Match the canvas and off-screen images to the window */
    resize(size, ratio) {
        const { gl } = this;
        // Pictures get every pixel that was asked for, the screen only as many as it can show and the hardware can fill
        const pixelRatio = this.isExact ? ratio : Math.min(ratio, 2) * this.quality;
        const width = Math.max(1, Math.round(size.width * pixelRatio));
        const height = Math.max(1, Math.round(size.height * pixelRatio));
        if (this.scene?.width === width && this.scene.height === height) return pixelRatio;

        this.canvas.width = width;
        this.canvas.height = height;
        [this.scene, this.copy, ...this.bloom].forEach(target => this.deleteTarget(target));
        this.copy = null; // made when a weapon needs it
        gl.deleteRenderbuffer(this.depth);
        this.scene = this.createTarget(width, height);
        this.depth = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
        this.bloom = Array.from({ length: BLOOM_LEVELS }, (_, i) => this.createTarget(
            Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1))
        ));
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return pixelRatio;
    }

    bindTarget(target) {
        const { gl } = this;
        gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null);
        gl.viewport(0, 0, target?.width ?? this.canvas.width, target?.height ?? this.canvas.height);
    }

    bindTexture(unit, { texture }) {
        this.gl.activeTexture(this.gl.TEXTURE0 + unit);
        this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
    }

    drawFullscreen(target, program, values) {
        this.bindTarget(target);
        this.use(program, values);
        this.gl.bindVertexArray(this.emptyArray);
        this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
    }

    drawSprite(program, values) {
        this.use(program, values);
        this.gl.bindVertexArray(this.emptyArray);
        this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);
    }

    /**
     * Draw one picture
     * @param {Object} view - {viewCenter, zoom, size, scale (CSS px), project, bodies, deepSky,
     *   blackHoles, ratio, twinkle, meteor, years (since 2000), system (from SolarSystem.getSystem), orbitOf}
     * @param {number} time - Animation time in seconds
     */
    draw(view, time) {
        if (!this.available || this.isLost) return;
        const { gl, programs } = this;
        const ratio = this.resize(view.size, view.ratio);
        const frame = frameAt(view.viewCenter.ra, view.viewCenter.dec);
        const common = {
            u_skyglow: this.pollution?.level ?? 0, u_limit: this.pollution?.limit ?? 99,
            u_resolution: [this.scene.width, this.scene.height],
            u_scale: view.scale * ratio, u_ratio: ratio, u_time: time, u_zoom: view.zoom,
            u_center: frame.center, u_east: frame.east, u_north: frame.north,
            u_twinkle: view.twinkle ? 1 : 0, u_milkyWay: 0, u_image: 1,
            u_years: view.years, u_camera: [0, 0, 0], ...(view.damage ?? NO_DAMAGE)
        };
        const sprite = object => this.placeSprite(object, view, ratio);
        const holes = view.blackHoles.map(sprite).filter(Boolean);
        const largeHole = this.prepareBlackHole(holes, common);

        gl.disable(gl.BLEND);
        this.bindTexture(0, this.milkyWay);
        const { meteor } = view;
        this.drawFullscreen(this.scene, programs.background, {
            ...common,
            u_meteor: meteor ? meteor.path.map(value => value * ratio) : [0, 0, 1, 1],
            u_meteorAge: meteor ? meteor.age : -1
        });

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        for (const item of view.deepSky.map(sprite).filter(Boolean)) {
            const { object } = item;
            const shape = shapeOf(SHAPES, object);
            this.drawSprite(programs.deepSky, {
                ...common, ...item.uniforms, u_extent: 1.9, u_fade: (object.fade ?? 1) * (1 - 0.94 * common.u_skyglow),
                u_kind: DEEP_SKY_KINDS[object.kind ?? shape.kind ?? object.type],
                u_seed: seedOf(object),
                u_flat: shape.flat ?? 0.6,
                u_angle: (shape.angle ?? 0) + item.angle
            });
        }

        for (const stars of [this.faintBuffer, this.brightStars]) {
            if (!stars) continue;
            this.use(programs.stars, common);
            gl.bindVertexArray(stars.array);
            gl.drawArrays(gl.POINTS, 0, stars.count);
        }

        for (const item of holes) {
            if (item === largeHole) {
                this.bindTexture(1, this.holeTarget);
                this.drawSprite(programs.texturedSprite, { ...common, ...item.uniforms, u_extent: 1 });
            } else {
                this.drawBlackHole(item, common, Math.min(170, 70 + item.radius));
            }
        }

        this.moonMarks = [];
        for (const item of view.bodies.map(sprite).filter(Boolean)) this.drawBody(item, view, ratio, time);

        this.drawEffects(view.effects, common, ratio);
        this.finish(common);
    }

    /** Draw shots, explosions and bent light. effects: from Arsenal.effects(), in CSS pixels */
    drawEffects(effects = [], common, ratio) {
        const { gl, programs } = this;
        const place = ({ x, y }) => [x * ratio, y * ratio];
        for (const effect of effects) {
            const { type, weapon, power, flash, seed } = effect;
            if (type === 'lens') {
                this.copy ??= this.createTarget(this.scene.width, this.scene.height);
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.scene.framebuffer);
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.copy.framebuffer);
                const { width, height } = this.scene;
                gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
                gl.disable(gl.BLEND);
                this.bindTexture(1, this.copy);
                this.drawFullscreen(this.scene, programs.lens, {
                    ...common, u_position: place(effect), u_radius: effect.radius * ratio, u_core: effect.core,
                    u_power: power, u_flash: flash, u_ring: effect.ring, u_seed: seed
                });
                continue;
            }
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            this.bindTarget(this.scene);
            if (type === 'burst') {
                this.drawSprite(programs.burst, {
                    ...common, u_position: place(effect), u_radius: effect.radius * ratio, u_extent: 3.2,
                    u_kind: BURST_KINDS[weapon], u_power: power, u_flash: flash, u_shell: effect.shell, u_seed: seed
                });
            } else {
                this.drawFullscreen(this.scene, programs.bolt, {
                    ...common, u_from: place(effect.from), u_to: place(effect.to), u_width: effect.width * ratio,
                    u_power: power, u_beam: weapon === 'slicer' ? 1 : 0, u_tint: BOLT_TINTS[weapon]
                });
            }
        }
    }

    /** Draw a body of the solar system from far away, together with its moons when it is large enough */
    drawBody({ object, radius, right, up, center, uniforms }, view, ratio, time) {
        const { gl } = this;
        const planet = view.system.find(body => body.name === object.name);
        const axes = { right, up, forward: center };
        // Everything is measured in radii of the planet, seen from a fixed distance
        const place = position => intoAxes(scale(subtract(position, planet.position), 1 / planet.radius), axes)
            .map((value, i) => (i === 2 ? value + CAMERA_DISTANCE : value));
        const family = view.system.filter(body => body === planet ||
            (planet.type !== 'sun' && body.parent === planet.name && radius > MOONS_FROM * ratio));
        const sun = place([0, 0, 0]);
        const bodies = family.map(body => ({
            ...body, center: place(body.position), radius: body.radius / planet.radius,
            axes: body.axes.map(axis => intoAxes(axis, axes)), sun: body.type === 'sun' ? null : sun, dark: view.isDark
        }));
        const camera = {
            u_resolution: [this.scene.width, this.scene.height], u_focal: radius * CAMERA_DISTANCE,
            u_offset: uniforms.u_position
        };
        const lines = view.orbitOf ? family.filter(body => body !== planet).map(moon => ({
            color: [0.35, 0.6, 1],
            points: view.orbitOf(moon.name).map((point, i, all) => [
                ...place([0, 1, 2].map(k => point[k] + planet.position[k])), 0.10 + 0.55 * trail(i / (all.length - 1))
            ])
        })) : [];
        this.bodies.draw(camera, bodies, lines, { time, ratio });
        gl.enable(gl.BLEND);

        const onScreen = value => value / ratio;
        for (const moon of bodies) {
            if (moon.name === planet.name) continue;
            const [x, y, z] = moon.center;
            const hidden = z > CAMERA_DISTANCE && length([x, y, 0]) < 1;
            if (hidden) continue;
            this.moonMarks.push({
                name: moon.name, size: moon.radius * onScreen(radius),
                x: view.size.width / 2 + onScreen(uniforms.u_position[0] + x / z * camera.u_focal),
                y: view.size.height / 2 - onScreen(uniforms.u_position[1] + y / z * camera.u_focal)
            });
        }
    }

    /** Draw the flight through space. See SpaceRenderer. */
    drawSpace(view, time) {
        // A pending frame may run before the webglcontextlost event arrives.
        if (!this.available || this.isLost) return;
        this.space ??= new SpaceRenderer(this);
        this.space.draw(view, time);
    }

    /** Where and how large an object is, and how its part of the sky is turned on screen */
    placeSprite(object, view, ratio) {
        const position = view.project(object.ra, object.dec);
        if (!position) return null;
        const radius = objectRadius(object, view.zoom);
        const margin = radius * 6;
        if (position.x < -margin || position.y < -margin ||
            position.x > view.size.width + margin || position.y > view.size.height + margin) return null;

        // Direction of north on screen, from a point slightly closer to the celestial equator
        const step = object.dec > 0 ? -0.01 : 0.01;
        const near = view.project(object.ra, object.dec + step) ?? position;
        let nx = (near.x - position.x) * Math.sign(step);
        let ny = -(near.y - position.y) * Math.sign(step);
        const length = Math.hypot(nx, ny) || 1;
        nx /= length;
        ny = length === 1 && nx === 0 ? 1 : ny / length;

        const { center, east, north } = frameAt(object.ra, object.dec);
        const combine = (a, b) => north.map((value, i) => value * a + east[i] * b);
        return {
            object, radius: radius * ratio, angle: Math.atan2(nx, ny),
            right: combine(nx, -ny), up: combine(ny, nx), toward: center.map(value => -value), center,
            uniforms: {
                u_position: [
                    (position.x - view.size.width / 2) * ratio, (view.size.height / 2 - position.y) * ratio
                ],
                u_radius: radius * ratio
            }
        };
    }

    drawBlackHole(item, common, steps) {
        const seed = item.object.ra * 3.1;
        this.drawSprite(this.programs.blackHole, {
            ...common, ...item.uniforms, u_extent: 1, u_steps: steps,
            u_tilt: 0.13 + 0.05 * Math.sin(seed * 2.3), u_roll: 0.12 * Math.sin(seed * 5.1), u_seed: seed,
            u_right: item.right, u_up: item.up, u_forward: item.center
        });
    }

    /**
     * Tracing light around a black hole that fills the screen is slow, so the largest one is
     * drawn into a smaller image first
     */
    prepareBlackHole(holes, common) {
        const largest = holes.reduce((a, b) => (a && a.radius >= b.radius ? a : b), null);
        if (!largest || largest.radius < HOLE_TEXTURE_FROM) return null;
        const { gl } = this;
        const size = Math.round(Math.min(largest.radius * 2, HOLE_TEXTURE_SIZE * this.quality) / 32) * 32;
        if (this.holeTarget?.width !== size) {
            this.deleteTarget(this.holeTarget);
            this.holeTarget = this.createTarget(size, size);
        }
        gl.disable(gl.BLEND);
        this.bindTexture(0, this.milkyWay);
        this.bindTarget(this.holeTarget);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const centered = { ...largest, uniforms: { u_position: [0, 0], u_radius: size / 2 } };
        this.drawBlackHole(centered, { ...common, u_resolution: [size, size] }, 190);
        return largest;
    }

    /** Add bloom and send the picture to the screen */
    finish(common) {
        const { gl, programs } = this;
        gl.disable(gl.BLEND);
        let source = this.scene;
        this.bloom.forEach((target, i) => {
            this.bindTexture(1, source);
            this.drawFullscreen(target, programs.downsample, {
                ...common, u_texel: [1 / source.width, 1 / source.height], u_threshold: i === 0 ? 0.9 : 0
            });
            source = target;
        });
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = this.bloom.length - 1; i > 0; i--) {
            this.bindTexture(1, this.bloom[i]);
            this.drawFullscreen(this.bloom[i - 1], programs.upsample, {
                ...common, u_texel: [1 / this.bloom[i].width, 1 / this.bloom[i].height]
            });
        }
        gl.disable(gl.BLEND);
        this.bindTexture(1, this.scene);
        this.bindTexture(2, this.bloom[0]);
        this.drawFullscreen(null, programs.composite, { u_scene: 1, u_bloom: 2 });
        gl.bindVertexArray(null);
    }

    /** Whether the graphics hardware has reset itself */
    get isLost() {
        return this.gl.isContextLost();
    }

    /** Longest side of a picture that the graphics hardware can draw */
    largestPicture() {
        if (!this.available) return 4096;
        const { gl } = this;
        return Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    }

    /** Wait until all maps of planets have arrived, but not longer than `patience` ms */
    async whenLoaded(patience) {
        const end = performance.now() + patience;
        while (this.bodies?.maps.isLoading && performance.now() < end) await new Promise(resolve => setTimeout(resolve, 50));
        await new Promise(resolve => setTimeout(resolve, this.bodies ? 650 : 0)); // new maps fade in
    }

    /** Lower the resolution on slow graphics hardware. Returns false at the lowest setting. */
    reduceQuality() {
        if (this.quality <= 0.5) return false;
        this.quality = Math.max(0.5, this.quality * 0.8);
        return true;
    }
}
