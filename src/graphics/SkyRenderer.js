// Draws the sky with WebGL 2: Milky Way, stars, planets, deep sky objects and black holes, with bloom.
// StarMap draws lines and labels on a transparent canvas above this one. Where WebGL 2 is missing,
// `available` is false and StarMap draws simple symbols itself.
import { STARS } from '../data/ConstellationData.js';
import { objectRadius } from './sizes.js';
import { FAINT_STARS_URL } from './assets.js';
import * as shaders from './shaders.js';

const RAD = Math.PI / 180;
const BODY_KINDS = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const DEEP_SKY_KINDS = { galaxy: 0, nebula: 1, shell: 2, globular: 3, open: 4, dark: 5 };

// Shape of objects that differ from the default: flat is height/width, angle in radians
const SHAPES = {
    M31: { flat: 0.32, angle: -0.9 }, M33: { flat: 0.7, angle: 0.4 }, M81: { flat: 0.55, angle: 1.0 },
    M82: { flat: 0.2, angle: -0.4 }, M51: { flat: 0.9, angle: 0.3 }, M104: { flat: 0.17, angle: 0.05 },
    M57: { kind: 'shell' }, M27: { kind: 'shell', angle: 0.5 }, M97: { kind: 'shell' },
    M76: { kind: 'shell', angle: 0.9 }, 'NGC 7293': { kind: 'shell' }
};

const BLOOM_LEVELS = 6;
const HOLE_TEXTURE_FROM = 90; // px radius above which a black hole is drawn at limited resolution
const HOLE_TEXTURE_SIZE = 900;

const direction = (ra, dec) => {
    const a = ra * 15 * RAD;
    const d = dec * RAD;
    return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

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
        this.loadFaintStars();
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
            else if (type === gl.INT || type === gl.SAMPLER_2D) gl.uniform1i(location, value);
            else if (type === gl.FLOAT_VEC2) gl.uniform2fv(location, value);
            else if (type === gl.FLOAT_VEC3) gl.uniform3fv(location, value);
            else gl.uniform4fv(location, value);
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
            body: program(shaders.SPRITE_VERTEX, shaders.BODY),
            deepSky: program(shaders.SPRITE_VERTEX, shaders.DEEP_SKY),
            blackHole: program(shaders.SPRITE_VERTEX, shaders.BLACK_HOLE),
            texturedSprite: program(shaders.SPRITE_VERTEX, shaders.TEXTURED_SPRITE),
            downsample: program(shaders.FULLSCREEN_VERTEX, shaders.DOWNSAMPLE),
            upsample: program(shaders.FULLSCREEN_VERTEX, shaders.UPSAMPLE),
            composite: program(shaders.FULLSCREEN_VERTEX, shaders.COMPOSITE)
        };
        this.emptyArray = gl.createVertexArray();
        this.scene = null;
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
        const data = new Float32Array(count * 5);
        for (let i = 0; i < count; i++) {
            const { ra, dec, mag, bv } = get(i);
            data.set([...direction(ra, dec), mag, bv], i * 5);
        }
        const array = gl.createVertexArray();
        gl.bindVertexArray(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
        gl.bindVertexArray(null);
        return { array, count };
    }

    /** Fetch the stars that are too faint to name. The map works without them. */
    async loadFaintStars() {
        try {
            const response = await fetch(FAINT_STARS_URL);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const view = new DataView(await response.arrayBuffer());
            this.faintStars = Array.from({ length: view.byteLength / 6 }, (_, i) => ({
                ra: view.getUint16(i * 6, true) / 65535 * 24,
                dec: view.getUint16(i * 6 + 2, true) / 65535 * 180 - 90,
                mag: view.getUint8(i * 6 + 4) / 60 + 5,
                bv: view.getUint8(i * 6 + 5) / 100 - 0.5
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
        const pixelRatio = Math.min(ratio, 2) * this.quality;
        const width = Math.max(1, Math.round(size.width * pixelRatio));
        const height = Math.max(1, Math.round(size.height * pixelRatio));
        if (this.scene?.width === width && this.scene.height === height) return pixelRatio;

        this.canvas.width = width;
        this.canvas.height = height;
        [this.scene, ...this.bloom].forEach(target => this.deleteTarget(target));
        this.scene = this.createTarget(width, height);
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
     *   blackHoles, ratio, twinkle, meteor}
     * @param {number} time - Animation time in seconds
     */
    draw(view, time) {
        if (!this.available) return;
        const { gl, programs } = this;
        const ratio = this.resize(view.size, view.ratio);
        const frame = frameAt(view.viewCenter.ra, view.viewCenter.dec);
        const common = {
            u_resolution: [this.scene.width, this.scene.height],
            u_scale: view.scale * ratio, u_ratio: ratio, u_time: time, u_zoom: view.zoom,
            u_center: frame.center, u_east: frame.east, u_north: frame.north,
            u_twinkle: view.twinkle ? 1 : 0, u_milkyWay: 0, u_image: 1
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
            const shape = SHAPES[object.name.match(/^(M\d+|NGC \d+)/)?.[0]] ?? {};
            this.drawSprite(programs.deepSky, {
                ...common, ...item.uniforms, u_extent: 1.9,
                u_kind: DEEP_SKY_KINDS[shape.kind ?? object.type],
                u_seed: (object.ra * 7.3 + object.dec * 1.7 + 200) % 50,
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

        for (const item of view.bodies.map(sprite).filter(Boolean)) {
            const { object, right, up, toward } = item;
            const light = object.light ?? [0, 0, 1];
            this.drawSprite(programs.body, {
                ...common, ...item.uniforms, u_extent: object.type === 'sun' ? 6 : 2.5,
                u_kind: BODY_KINDS.indexOf(object.name),
                u_light: [dot(light, right), dot(light, up), dot(light, toward) + 1e-4],
                u_tint: [1, 3, 5].map(i => Math.pow(parseInt(object.color.slice(i, i + 2), 16) / 255, 2.2))
            });
        }

        this.finish(common);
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

    /** Lower the resolution on slow graphics hardware. Returns false at the lowest setting. */
    reduceQuality() {
        if (this.quality <= 0.5) return false;
        this.quality = Math.max(0.5, this.quality * 0.8);
        return true;
    }
}
