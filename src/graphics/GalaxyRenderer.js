// Our galaxy as seen from any place: a disk with thickness, dust and single stars
import { FULLSCREEN_VERTEX } from './shaders.js';
import { CLOUD_BLOCK, GALAXY_FACE, GALAXY_STARS, GALAXY_STAR_FRAGMENT, GALAXY_VOLUME } from './galaxyShaders.js';
import { intoAxes } from './BodyRenderer.js';
import { LIGHT_YEAR } from '../utils/Units.js';
import { cross, direction, dot, length, normalize, scale, smoothstep, subtract } from '../utils/Vector.js';

const THOUSAND = 1000 * LIGHT_YEAR;
const STAR_COUNT = 45000;
const FACE_SIZE = 3072;
const BLOCK_SIZE = 128;
const RESOLUTION = 0.5; // the soft light needs fewer pixels than the rest

/** Centre and axes of the galaxy. The Sun lies 26,700 light years from the centre. */
export const GALAXY_CENTER = scale(direction(17.7611, -29.0078), 26700 * LIGHT_YEAR);
export const GALAXY_POLE = direction(12.857, 27.13);
const AXIS = normalize(cross(GALAXY_POLE, GALAXY_CENTER));
const AXES = [AXIS, cross(GALAXY_POLE, AXIS), GALAXY_POLE];

/** Place in the axes of the galaxy, in thousands of light years from its centre */
export function inGalaxy(position) {
    const offset = scale(subtract(position, GALAXY_CENTER), 1 / THOUSAND);
    return AXES.map(axis => dot(offset, axis));
}

/** 1 inside the bright disk, 0 outside it */
export function insideGalaxy(position) {
    const [x, y, z] = inGalaxy(position);
    return (1 - smoothstep(0.12, 1.6, Math.abs(z))) * (1 - smoothstep(48, 72, Math.hypot(x, y)));
}

/** Random numbers that are the same on every visit */
function createRandom(seed) {
    return () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
}

/** Stars spread like the light of the disk: [x, y, z, brightness, warmth] each, in thousands of light years */
export function scatterStars(count) {
    const random = createRandom(4711);
    const bell = () => (random() + random() + random() + random() - 2) * 1.7;
    const data = new Float32Array(count * 5);
    for (let i = 0; i < count; i++) {
        const isCentral = random() < 0.12;
        let x;
        let y;
        let z;
        let warmth;
        if (isCentral) {
            [x, y, z] = [bell() * 4, bell() * 2.6, bell() * 1.7];
            warmth = 0.6 + 0.4 * random();
        } else {
            let radius;
            let angle;
            let arms;
            do {
                radius = -Math.log(1 - random() * 0.97) * 21;
                angle = random() * 2 * Math.PI;
                const wind = angle * 2 - 7 * Math.log(Math.max(radius / 60.5, 0.03));
                arms = Math.pow(0.5 + 0.5 * Math.cos(wind), 2);
            } while (radius > 74 || random() > 0.25 + 0.75 * arms);
            x = radius * Math.cos(angle);
            y = radius * Math.sin(angle);
            z = bell() * (0.35 + 0.35 * random());
            warmth = random() * (0.35 + 0.6 * Math.exp(-radius / 18)) + 0.15 * (1 - arms);
        }
        data.set([x, y, z, 0.12 + 1.6 * Math.pow(random(), 9), warmth], i * 5);
    }
    return data;
}

export class GalaxyRenderer {
    /** @param {SkyRenderer} sky */
    constructor(sky) {
        this.sky = sky;
        const { gl } = sky;
        this.programs = {
            volume: sky.createProgram(FULLSCREEN_VERTEX, GALAXY_VOLUME),
            stars: sky.createProgram(GALAXY_STARS, GALAXY_STAR_FRAGMENT)
        };
        this.face = sky.createTarget(FACE_SIZE, FACE_SIZE, false);
        gl.disable(gl.BLEND);
        sky.drawFullscreen(this.face, sky.createProgram(FULLSCREEN_VERTEX, GALAXY_FACE), {});
        gl.bindTexture(gl.TEXTURE_2D, this.face.texture);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);

        this.clouds = this.createClouds();

        this.stars = gl.createVertexArray();
        gl.bindVertexArray(this.stars);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, scatterStars(STAR_COUNT), gl.STATIC_DRAW);
        [[3, 0], [2, 3]].forEach(([size, offset], slot) => {
            gl.enableVertexAttribArray(slot);
            gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 20, offset * 4);
        });
        gl.bindVertexArray(null);
        this.target = null;
    }

    /** A block of clouds that fits to itself on all sides */
    createClouds() {
        const { sky } = this;
        const { gl } = sky;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_3D, texture);
        gl.texStorage3D(gl.TEXTURE_3D, Math.log2(BLOCK_SIZE) + 1, gl.RG8, BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        const program = sky.createProgram(FULLSCREEN_VERTEX, CLOUD_BLOCK);
        const target = { framebuffer: gl.createFramebuffer(), width: BLOCK_SIZE, height: BLOCK_SIZE };
        for (let slice = 0; slice < BLOCK_SIZE; slice++) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
            gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, slice);
            sky.drawFullscreen(target, program, { u_slice: (slice + 0.5) / BLOCK_SIZE });
        }
        gl.deleteFramebuffer(target.framebuffer);
        gl.generateMipmap(gl.TEXTURE_3D);
        return texture;
    }

    /**
     * Add the galaxy to the picture
     * @param {Object} common - Uniforms of the camera (see SpaceRenderer)
     * @param {Array} position - Camera in AU
     * @param {Object} axes - Camera axes
     * @param {number} strength - 0 to 1
     */
    draw(common, position, axes, strength) {
        if (strength <= 0) return;
        const { sky } = this;
        const { gl } = sky;
        const [x, y, z] = AXES.map(axis => intoAxes(axis, axes));
        const values = {
            ...common, u_from: inGalaxy(position), u_galaxyX: x, u_galaxyY: y, u_galaxyZ: z, u_strength: strength,
            // Eyes get used to the light inside the disk
            u_exposure: (1.25 - 0.75 * insideGalaxy(position)) / (1 + 4 * Math.exp(-length(inGalaxy(position)) / 3.5))
        };
        const size = [sky.scene.width, sky.scene.height].map(value => Math.max(2, Math.round(value * RESOLUTION)));
        if (this.target?.width !== size[0] || this.target?.height !== size[1]) {
            sky.deleteTarget(this.target);
            this.target = sky.createTarget(...size);
        }
        gl.disable(gl.BLEND);
        sky.bindTexture(1, this.face);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_3D, this.clouds);
        sky.drawFullscreen(this.target, this.programs.volume, {
            ...values, u_resolution: size, u_focal: common.u_focal * size[1] / sky.scene.height, u_face: 1, u_clouds: 2
        });
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        sky.bindTarget(sky.scene);
        sky.bindTexture(1, this.target);
        sky.drawSprite(sky.programs.texturedSprite, {
            u_resolution: [2, 2], u_position: [0, 0], u_radius: 1, u_extent: 1, u_image: 1
        });

        gl.blendFunc(gl.ONE, gl.ONE);
        sky.use(this.programs.stars, values);
        gl.bindVertexArray(this.stars);
        gl.drawArrays(gl.POINTS, 0, STAR_COUNT);
    }
}
