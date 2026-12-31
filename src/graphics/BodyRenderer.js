// Draws the Sun, planets and moons as real spheres, with rings, air, shadows and orbits. Used for close
// views in the sky map and for the flight through space. Shares the WebGL context of SkyRenderer.
import { FULLSCREEN_VERTEX, SPRITE_VERTEX } from './shaders.js';
import * as shaders from './bodyShaders.js';
import { paintEarth } from './earthMap.js';
import { SurfaceMaps } from './SurfaceMaps.js';
import { pointDetail } from './sizes.js';
import { MathUtils } from '../utils/MathUtils.js';
import { dot, length, mix, normalize, scale, subtract } from '../utils/Vector.js';

const KINDS = {
    Sun: 0, Moon: 1, Mercury: 2, Venus: 3, Mars: 4, Jupiter: 5, Saturn: 6, Uranus: 7, Neptune: 8, Earth: 9,
    Io: 10, Europa: 11, Ganymede: 12, Callisto: 13, Titan: 14, Iapetus: 16, Triton: 17, Phobos: 18, Deimos: 18
};
const PLAIN_MOON = 15;
/** Glow around a body: colour, thickness of the air and how far it reaches, in radii */
const AIR = {
    Earth: [[0.20, 0.45, 1.0], 0.014, 1.12], Venus: [[1.0, 0.80, 0.50], 0.012, 1.08], Mars: [[0.85, 0.50, 0.32], 0.008, 1.06],
    Jupiter: [[0.80, 0.62, 0.42], 0.006, 1.04], Saturn: [[0.85, 0.70, 0.45], 0.006, 1.04],
    Uranus: [[0.45, 0.85, 0.95], 0.008, 1.05], Neptune: [[0.25, 0.45, 1.0], 0.008, 1.05],
    Titan: [[0.75, 0.50, 0.55], 0.035, 1.24]
};
const SUN_RADIUS = 0.00465; // AU
const SMALLEST_DISC = 0.8; // px radius below which a body is drawn as a dot

/** Screen colour '#rrggbb' as amounts of light */
export const toLight = color => [1, 3, 5].map(i => Math.pow(parseInt(color.slice(i, i + 2), 16) / 255, 2.2));

export class BodyRenderer {
    /** @param {SkyRenderer} sky - Owner of the WebGL context */
    constructor(sky) {
        this.sky = sky;
        const { gl } = sky;
        const program = (vertex, fragment) => sky.createProgram(vertex, fragment);
        this.programs = {
            sphere: program(shaders.SPHERE_VERTEX, shaders.SPHERE_FRAGMENT),
            halo: program(shaders.SPHERE_VERTEX, shaders.HALO_FRAGMENT),
            ring: program(shaders.RING_VERTEX, shaders.RING_FRAGMENT),
            line: program(shaders.LINE_VERTEX, shaders.LINE_FRAGMENT),
            dot: program(SPRITE_VERTEX, shaders.DOT_FRAGMENT),
            flare: program(FULLSCREEN_VERTEX, shaders.FLARE_FRAGMENT)
        };
        this.maps = new SurfaceMaps(gl, () => sky.onChange());
        this.earthMap = { texture: gl.createTexture() };
        gl.bindTexture(gl.TEXTURE_2D, this.earthMap.texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintEarth());
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

        this.lineArray = gl.createVertexArray();
        this.lineBuffer = gl.createBuffer();
        gl.bindVertexArray(this.lineArray);
        for (const slot of [0, 1]) {
            gl.enableVertexAttribArray(slot);
            gl.vertexAttribDivisor(slot, 1);
        }
        gl.bindVertexArray(null);
    }

    /**
     * Draw bodies and orbits into the current target
     * @param {Object} camera - {u_resolution, u_focal, u_offset}
     * @param {Array} bodies - {name, type, parent, center, radius, flat, axes, color, sun}. Vectors are in
     *   camera axes (right, up, forward). sun: position of the Sun, or null when the body has its own light.
     * @param {Array} lines - {points: [[x, y, z, brightness], ...], color, width}
     * @param {Object} options - {time, ratio, haloSize: reach of the Sun's glow in radii, swarm: see StationRenderer.drawSwarm}
     */
    draw(camera, bodies, lines, { time, ratio, haloSize = 6, swarm = null }) {
        const { gl } = this.sky;
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.clearDepth(1);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        const byDistance = bodies
            .map(body => ({ ...body, distance: length(body.center) }))
            .sort((a, b) => b.distance - a.distance);
        for (const body of byDistance) {
            if (body.type === 'satellite') this.sky.stations.draw(body, camera, ratio);
            else if (!body.isUnderfoot) this.drawBody(body, bodies, camera, { time, ratio, haloSize });
        }

        gl.depthMask(false);
        for (const line of lines) this.drawLine(line, camera, ratio);
        if (swarm) this.sky.stations.drawSwarm(swarm, camera, ratio);
        gl.disable(gl.DEPTH_TEST);
    }

    drawBody(body, bodies, camera, { time, ratio, haloSize }) {
        const { gl } = this.sky;
        const { name, type, center, radius, distance, axes, flat } = body;
        const pixels = radius / distance * camera.u_focal;
        const tint = type === 'sun' ? sunTint(body.color, body.kelvin) : toLight(body.color);
        const isSun = type === 'sun';
        // A star as far away as the others is only a point. The Sun dazzles from anywhere near it.
        const glare = isSun ? ratio * Math.max(3, Math.min(14, 3 - (body.magnitude ?? -27) * 0.4)) : 1;
        // bare: seen from the ground, where the air and eclipses are drawn separately
        const around = body.bare ? 0 : isSun ? Math.max(haloSize, 9 * glare / pixels) : AIR[name]?.[2] ?? 0;
        // Behind the camera, also with its glow
        if (center[2] < -radius * Math.max(Math.min(around, 40), 2.4)) return;

        // A distant marker covers more pixels than the first resolvable disc.
        // Keep its light until the surface, rings and air fill that footprint.
        const { resolved, point } = isSun ? { resolved: body.resolved ?? 1 } : pointDetail(pixels / ratio, SMALLEST_DISC, 2.5, 4);
        if (point) {
            const light = body.shine ? 0.8 + body.shine : 1.4 * Math.min(1, 0.35 + pixels / ratio);
            this.drawDot({ ...body, sizeInPixels: body.shine ? 1.6 + body.shine : undefined }, camera, ratio,
                scale(tint, light * point));
        }
        if (!resolved) return;

        const toBody = vector => scale(vector, 1 / radius);
        // Without the Sun, the light comes from behind, so that we see the night side
        const light = body.dark ? normalize(center) : body.sun ? normalize(subtract(body.sun, center)) : [0, 0, -1];
        const uniforms = {
            ...camera, u_kind: isSun ? 0 : KINDS[body.look ?? name] ?? PLAIN_MOON, u_center: toBody(center), u_radius: radius,
            u_axisX: axes[0], u_axisY: axes[1], u_axisZ: axes[2], u_flat: flat, u_light: light, u_tint: tint,
            u_time: time, u_pixels: pixels, u_ratio: ratio, u_boost: body.boost ?? 1, u_resolved: resolved,
            // Giant stars boil in a few huge bubbles, and hot ones have no spots
            u_surface: [radius > SUN_RADIUS * 60 ? 2.8 : 9, MathUtils.clamp((8500 - (body.kelvin ?? 5772)) / 1500, 0, 1)],
            u_sunSize: body.sun ? SUN_RADIUS / length(subtract(body.sun, center)) : 0
        };
        const shades = this.findShades(body, bodies).map(other => [
            ...toBody(subtract(other.center, center)), other.radius / radius
        ]);
        while (shades.length < 4) shades.push([0, 0, 0, 0]);

        // At low altitude, features on the near side fill many more pixels than the
        // radius at the center would suggest. Load finer ground and cloud maps there.
        const detail = name === 'Earth' ? camera.u_focal / Math.max(0.1, distance / radius - 1) : pixels;
        Object.assign(uniforms, this.bindMaps(name, isSun && name !== 'Sun' ? 0 : detail));
        this.sky.bindTexture(3, this.earthMap);
        this.sky.drawSprite(this.programs.sphere, { ...uniforms, u_extent: 1, u_earth: 3, 'u_shades[0]': shades.flat() });

        gl.depthMask(false);
        if (name === 'Saturn') this.sky.drawSprite(this.programs.ring, uniforms);
        if (around && !body.dark) {
            gl.blendFunc(gl.ONE, gl.ONE);
            this.sky.drawSprite(this.programs.halo, {
                ...uniforms, u_extent: around, u_thickness: AIR[name]?.[1] ?? 1, u_glare: glare, u_tint: isSun ? tint : AIR[name][0]
            });
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
        gl.depthMask(true);
    }

    /** The global weather field is linear, single-channel data, independent of the photos. */
    setCloudCover(field) {
        const { gl } = this.sky;
        if (!field) {
            if (this.weather) gl.deleteTexture(this.weather.texture);
            this.weather = null;
            return;
        }
        this.weather ??= { texture: gl.createTexture() };
        this.sky.bindTexture(8, this.weather);
        // A row need not be a multiple of four bytes.
        const alignment = gl.getParameter(gl.UNPACK_ALIGNMENT);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        try {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, field.width, field.height, 0, gl.RED, gl.UNSIGNED_BYTE, field.data);
        } finally {
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, alignment);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.generateMipmap(gl.TEXTURE_2D);
    }

    /** Make the photo maps of a body available to the shaders */
    bindMaps(name, pixels) {
        const key = name.toLowerCase();
        const weather = name === 'Earth' && this.weather;
        const uniforms = { u_weather: weather ? 8 : 3, u_hasWeather: weather ? 1 : 0 };
        if (weather) this.sky.bindTexture(8, weather);
        const maps = { u_map: [key, 4], u_night: ['earth-night', 5], u_clouds: ['earth-clouds', 6], u_rings: ['saturn-ring', 7] };
        const strengths = { u_map: 'u_mapped', u_night: 'u_nightMapped', u_clouds: 'u_cloudMapped', u_rings: 'u_ringMapped' };
        for (const [uniform, [map, unit]] of Object.entries(maps)) {
            const isNeeded = map === key || map.startsWith(`${key}-`);
            const found = isNeeded ? this.maps.get(map, pixels) : null;
            uniforms[uniform] = unit;
            uniforms[strengths[uniform]] = found?.strength ?? 0;
            if (!found) continue;
            this.sky.bindTexture(unit, found);
            if (found.strength < 1) this.sky.onChange(); // draw again until it has faded in
        }
        return uniforms;
    }

    /** The bodies most likely to throw a shadow on this one: its planet, its moons and its neighbours */
    findShades(body, bodies) {
        if (!body.sun) return [];
        return bodies
            .filter(other => other !== body && other.type !== 'sun' && other.type !== 'satellite' && (
                other.name === body.parent || other.parent === body.name ||
                (body.type === 'moon' && other.parent === body.parent)))
            .sort((a, b) => b.radius - a.radius)
            .slice(0, 4);
    }

    drawDot({ center, sizeInPixels = 2.2 }, camera, ratio, tint) {
        if (center[2] <= 0) return;
        const { gl } = this.sky;
        gl.disable(gl.DEPTH_TEST);
        this.sky.drawSprite(this.programs.dot, {
            u_resolution: camera.u_resolution, u_extent: 2, u_radius: sizeInPixels * ratio, u_tint: tint,
            u_position: [0, 1].map(i => center[i] / center[2] * camera.u_focal + camera.u_offset[i])
        });
        gl.enable(gl.DEPTH_TEST);
    }

    /** A line through points in camera axes, with a brightness for each point */
    drawLine({ points, color, width = 0.7, pairs = false }, camera, ratio) {
        const { gl } = this.sky;
        const count = pairs ? points.length / 2 : points.length - 1;
        if (count < 1) return;
        gl.bindVertexArray(this.lineArray);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points.flat()), gl.DYNAMIC_DRAW);
        const step = pairs ? 32 : 16;
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, step, 0);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, step, 16);
        gl.blendFunc(gl.ONE, gl.ONE);
        this.sky.use(this.programs.line, { ...camera, u_width: width * ratio, u_tint: color });
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    /** Reflections in the lens. sun: Sun in camera axes */
    drawFlare(sun, camera, strength) {
        if (sun[2] <= 0 || strength <= 0) return;
        const { gl } = this.sky;
        const at = [0, 1].map(i => sun[i] / sun[2] * camera.u_focal);
        const edge = Math.max(Math.abs(at[0]) / camera.u_resolution[0], Math.abs(at[1]) / camera.u_resolution[1]);
        const fade = Math.min(1, Math.max(0, (0.62 - edge) * 6));
        if (!fade) return;
        gl.blendFunc(gl.ONE, gl.ONE);
        this.sky.use(this.programs.flare, { u_resolution: camera.u_resolution, u_sun: at, u_strength: fade * strength });
        gl.bindVertexArray(this.sky.emptyArray);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
}

/** Color of a star. Our Sun is drawn in its familiar warm color, and cooler stars glow orange and red compared with it. */
function sunTint(color, kelvin = 5772) {
    if (color === '#FFFF00') return [1, 1, 1];
    const tint = toLight(color).map((v, i) => v * [1.1, 1.9, 4][i]);
    const warm = mix([1.05, 0.36, 0.07], [1, 1, 1], MathUtils.clamp((kelvin - 3300) / 2300, 0, 1));
    return tint.map((v, i) => v * warm[i]);
}

/** Turn a vector into the axes of a camera */
export const intoAxes = (vector, { right, up, forward }) => [dot(vector, right), dot(vector, up), dot(vector, forward)];
