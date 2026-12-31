// Draws space stations and satellites. Close by they are models with shadows, from afar points.
import * as shaders from './stationShaders.js';
import { SPRITE_VERTEX } from './shaders.js';
import { MODELS, VALUES } from './StationModels.js';
import { pointDetail } from './sizes.js';
import { KM } from '../utils/Units.js';
import { cross, dot, length, normalize, scale } from '../utils/Vector.js';

const SHADOW_SIZE = 2048;
const SMALLEST = 1.3; // px radius below which a station is only a dot
const LAYOUT = [3, 3, 2, 2, 3]; // position, normal, texture position, part, hub

export class StationRenderer {
    /** @param {SkyRenderer} sky - Owner of the WebGL context */
    constructor(sky) {
        this.sky = sky;
        const program = (vertex, fragment) => sky.createProgram(vertex, fragment);
        this.programs = {
            station: program(shaders.STATION_VERTEX, shaders.STATION_FRAGMENT),
            shadow: program(shaders.SHADOW_VERTEX, shaders.SHADOW_FRAGMENT),
            stamp: program(SPRITE_VERTEX, shaders.STAMP_FRAGMENT),
            swarm: program(shaders.SWARM_VERTEX, shaders.SWARM_FRAGMENT)
        };
        this.meshes = new Map();
        this.smooth = null; // picture with several samples per pixel
        const { gl } = sky;
        this.swarmArray = gl.createVertexArray();
        this.swarmBuffer = gl.createBuffer();
        gl.bindVertexArray(this.swarmArray);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.swarmBuffer);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);
    }

    mesh(model) {
        if (this.meshes.has(model)) return this.meshes.get(model);
        const { gl } = this.sky;
        const data = new Float32Array(MODELS[model]());
        const array = gl.createVertexArray();
        gl.bindVertexArray(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        let offset = 0;
        LAYOUT.forEach((size, slot) => {
            gl.enableVertexAttribArray(slot);
            gl.vertexAttribPointer(slot, size, gl.FLOAT, false, VALUES * 4, offset * 4);
            offset += size;
        });
        gl.bindVertexArray(null);
        const mesh = { array, count: data.length / VALUES };
        this.meshes.set(model, mesh);
        return mesh;
    }

    createShadow() {
        const { gl } = this.sky;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
        for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
        const framebuffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
        gl.drawBuffers([gl.NONE]);
        return { texture, framebuffer, width: SHADOW_SIZE, height: SHADOW_SIZE };
    }

    /** A picture as large as the scene in which edges come out smooth */
    prepareSmooth() {
        const { sky } = this;
        const { gl, scene } = sky;
        if (this.smooth?.width === scene.width && this.smooth.height === scene.height) return this.smooth;
        if (this.smooth) {
            gl.deleteRenderbuffer(this.smooth.color);
            gl.deleteRenderbuffer(this.smooth.depth);
            gl.deleteFramebuffer(this.smooth.framebuffer);
            sky.deleteTarget(this.smooth.result);
        }
        const { width, height } = scene;
        const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
        const framebuffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        const attach = (format, slot) => {
            const buffer = gl.createRenderbuffer();
            gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, buffer);
            return buffer;
        };
        const color = attach(sky.canUseFloat ? gl.RGBA16F : gl.RGBA8, gl.COLOR_ATTACHMENT0);
        const depth = attach(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
        this.smooth = { framebuffer, color, depth, width, height, result: sky.createTarget(width, height) };
        return this.smooth;
    }

    /**
     * Draw one station into the scene
     * @param {Object} body - {model, center, radius (AU), axes, sun, lit, day, shine: brightness as seen from the ground}. Vectors in camera axes.
     * @param {Object} camera - {u_resolution, u_focal, u_offset}
     */
    draw(body, camera, ratio) {
        const { sky, programs } = this;
        const { gl } = sky;
        const { center, radius, axes, lit, day } = body;
        const distance = length(center);
        const pixels = radius / distance * camera.u_focal;
        // A narrow wing or truss can miss every sample in a tiny model.
        const { resolved, point } = pointDetail(pixels / ratio, SMALLEST, 3, 6);
        if (point) {
            const light = body.shine === undefined ? 0.35 + 0.85 * lit : (0.5 + body.shine) * lit;
            const sizeInPixels = body.shine === undefined ? 2.3 : 1.6 + body.shine * 1.1;
            if (light > 0.02) sky.bodies.drawDot({ center, sizeInPixels }, camera, ratio, scale([0.9, 0.96, 1], light * 1.2 * point));
            if (!resolved) return;
        }
        const meters = 1000 / KM;
        const far = scale(center, meters);
        const size = radius * meters;
        if (far[2] < -size) return;

        // Everything about the light in axes of the station
        const toSun = normalize([0, 1, 2].map(i => dot([0, 1, 2].map(j => body.sun[j] - center[j]), axes[i])));
        const wing = normalize(Math.abs(toSun[1]) > 0.999 ? [1, 0, 0] : cross([0, 1, 0], toSun));
        const across = cross(toSun, wing);
        const lightX = wing;
        const turning = { u_wing: wing, u_across: across, u_sunward: toSun };
        const light = { u_lightX: lightX, u_lightY: across, u_light: toSun, u_reach: size * 1.25 };
        const { array, count } = this.mesh(body.model);

        gl.bindVertexArray(array);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        this.shadow ??= this.createShadow();
        sky.bindTarget(this.shadow);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        if (lit > 0) {
            sky.use(programs.shadow, { ...turning, ...light });
            gl.drawArrays(gl.TRIANGLES, 0, count);
        }

        const smooth = this.prepareSmooth();
        sky.bindTarget(smooth);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        sky.bindTexture(1, this.shadow);
        sky.use(programs.station, {
            ...camera, ...turning, ...light, u_axisX: axes[0], u_axisY: axes[1], u_axisZ: axes[2], u_center: far,
            u_range: [Math.max(0.4, (distance * meters - size) * 0.8), distance * meters + size * 1.5],
            u_lit: lit, u_day: day, u_shade: 1, u_texel: 1 / SHADOW_SIZE
        });
        gl.drawArrays(gl.TRIANGLES, 0, count);

        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, smooth.framebuffer);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, smooth.result.framebuffer);
        gl.blitFramebuffer(0, 0, smooth.width, smooth.height, 0, 0, smooth.width, smooth.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        sky.bindTarget(sky.scene);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        sky.bindTexture(1, smooth.result);
        sky.drawSprite(programs.stamp, {
            u_resolution: [2, 2], u_position: [0, 0], u_radius: 1, u_extent: 1, u_image: 1, u_distance: distance, u_resolved: resolved
        });
    }

    /**
     * Draw many satellites as points
     * @param {Object} swarm - {data: Float32Array of [x, y, z (camera axes, AU), sunlight], count, color, size (px)}
     */
    drawSwarm({ data, count, color, size }, camera, ratio) {
        if (!count) return;
        const { gl } = this.sky;
        gl.bindVertexArray(this.swarmArray);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.swarmBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 4), gl.DYNAMIC_DRAW);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.blendFunc(gl.ONE, gl.ONE);
        this.sky.use(this.programs.swarm, { ...camera, u_size: size * ratio, u_tint: color });
        gl.drawArrays(gl.POINTS, 0, count);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(true);
    }
}
