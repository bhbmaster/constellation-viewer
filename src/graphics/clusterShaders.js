// GLSL programs for other galaxies and for star clusters, as things with depth that the camera can circle and enter.
// Lengths are in radii of the object, in axes that stay with it. The disk of a galaxy lies in x and y.
import { HEADER } from './shaders.js';
import { BALL, SHAPE } from './galaxyShaders.js';
import { DITHER, REACH } from './nebulaShaders.js';

const LINE_OF_SIGHT = `${DITHER}
uniform vec2 u_resolution;
uniform float u_focal, u_fade;
uniform vec3 u_center;                  // middle of the object as the camera sees it
uniform vec3 u_axisX, u_axisY, u_axisZ; // its axes as the camera sees them
const float REACH = ${REACH.toFixed(2)};
struct Sight { vec3 o, d; float camera, half_; }; // the point closest to the middle, direction, place of the camera along it
bool look(out Sight sight) {
    vec3 ray = normalize(vec3((gl_FragCoord.xy - u_resolution * 0.5) / u_focal, 1.0));
    // Measured from the point closest to the middle, which stays exact from thousands of radii away
    float along = dot(u_center, ray);
    vec3 miss = ray * along - u_center;
    float inside = REACH * REACH - dot(miss, miss);
    if (inside <= 0.0) return false;
    sight = Sight(vec3(dot(miss, u_axisX), dot(miss, u_axisY), dot(miss, u_axisZ)),
        vec3(dot(ray, u_axisX), dot(ray, u_axisY), dot(ray, u_axisZ)), -along, sqrt(inside));
    return sight.camera < sight.half_;
}
`;

/** Where the light of a galaxy comes from. Its fog and its single stars follow the same shape, so that one turns into the other. */
const ARMS = `
uniform float u_wind, u_turn; // how tightly the arms are wound, and where they start
float crest(float wave) { return max(0.5 + 0.5 * cos(wave), 0.0); }
float armAt(float r) { return u_wind * log(max(r, 0.04)) - u_turn; }
float waveAt(vec2 p, float r, float big) { return atan(p.y, p.x) * 2.0 - armAt(r) + (big - 0.48) * 6.0; }
float armsAt(float wave) { return pow(crest(wave), 2.6) + 0.30 * pow(crest(wave * 2.0 + 1.2), 3.0); }
float diskAt(float r) { return exp(-r * 2.7) * (1.0 - smoothstep(0.85, 1.3, r)); }
float thickAt(float r) { return 0.022 + 0.034 * exp(-r * 5.0); }
`;

/** A disk of stars with spiral arms, dust in its middle layer, and a round bulge */
export const DISK_VOLUME = `${HEADER}${BALL}${LINE_OF_SIGHT}${ARMS}
out vec4 color;
uniform highp sampler3D u_clouds;
uniform float u_steps, u_exposure, u_arms, u_dust, u_plume, u_young;
uniform vec3 u_seed;
uniform vec2 u_bulge;    // size, light
uniform vec2 u_ring;     // radius and strength of a ring of dust
uniform vec4 u_partner;  // place and size of a small galaxy next to it
const float HALF = 0.24, LAYER = 0.030; // half the thickness that is followed, and of its bright middle
const vec3 OLD = vec3(1.0, 0.79, 0.54);

// Light of a round cloud up to a place on the line of sight: (light, stretch, offset) for erfOf
vec3 along(vec3 o, vec3 d, vec3 size) {
    vec3 a = o / size, b = d / size;
    float len = length(b), at = dot(a, b) / len;
    return vec3(exp(-max(dot(a, a) - at * at, 0.0)) * 0.8862 / len, len, at);
}

void main() {
    Sight sight;
    if (!look(sight)) discard;
    vec3 o = sight.o, d = sight.d;
    d.z = abs(d.z) < 1e-5 ? 1e-5 : d.z;
    float start = max(-sight.half_, sight.camera);
    float za = (-HALF - o.z) / d.z, zb = (HALF - o.z) / d.z;
    float from = max(start, min(za, zb)), to = min(sight.half_, max(za, zb));
    vec3 light = vec3(0.0);
    float clear = 1.0, dither = ditherAt(gl_FragCoord.xy);

    vec3 size = vec3(u_bulge.x, u_bulge.x, u_bulge.x * 0.78);
    vec3 wide = along(o, d, size), inner = along(o, d, size * 0.36);
    vec3 wideLight = OLD * u_bulge.y * 1.1 / u_bulge.x * wide.x, innerLight = vec3(1.0, 0.88, 0.68) * u_bulge.y * 1.5 / u_bulge.x * inner.x;
    vec2 passed = vec2(erfOf(wide.y * start + wide.z), erfOf(inner.y * start + inner.z));
    if (to > from) {
        vec2 reached = vec2(erfOf(wide.y * from + wide.z), erfOf(inner.y * from + inner.z));
        light += wideLight * (reached.x - passed.x) + innerLight * (reached.y - passed.y);
        passed = reached;
        int steps = int(u_steps);
        float t = from, slope = abs(d.z);
        for (int i = 0; i < steps && t < to; i++) {
            // Short steps close to the camera and to the thin middle layer, long ones elsewhere
            float gone = t - sight.camera;
            float width = min((abs(o.z + d.z * t) + LAYER) * 0.36 / slope, min(0.010 + 0.085 * gone, 0.055)) * 58.0 / u_steps;
            width = min(max(width, (to - t) / float(steps - i)), to - t);
            float at_ = t + width * dither;
            t += width;
            vec3 p = o + d * at_;
            gone = at_ - sight.camera;
            float r = length(p.xy);
            reached = vec2(erfOf(wide.y * t + wide.z), erfOf(inner.y * t + inner.z));
            vec3 bulge = wideLight * (reached.x - passed.x) + innerLight * (reached.y - passed.y);
            passed = reached;
            // Close to the camera the fog gives way to the single stars it is made of: see FIELD_STARS
            float fog = mix(0.10, 1.0, smoothstep(0.0, 0.16, gone));
            if (r > 1.35) { light += clear * bulge * fog; continue; }
            float blur = max(gone * 1.5 / u_focal, width * 0.30) * 128.0;
            vec3 at = p * vec3(1.0, 1.0, 2.0) + u_seed;
            vec2 big = textureLod(u_clouds, at / 1.9, log2(max(blur / 1.9, 1.0))).rg;
            at.z *= 2.6; // flat clouds. High ones would stand around a camera in the disk like walls
            vec2 fine = textureLod(u_clouds, at.yxz / 0.47 + big.r, log2(max(blur / 0.47, 1.0))).rg;
            vec2 finest = textureLod(u_clouds, at.zxy / 0.13 + fine.r, log2(max(blur / 0.13, 1.0))).rg;
            if (gone < 0.5) finest = mix(textureLod(u_clouds, at.yzx / 0.037 + fine.g, log2(max(blur / 0.037, 1.0))).rg, finest, 0.55 + 0.45 * smoothstep(0.1, 0.5, gone));
            float wave = waveAt(p.xy, r, big.r), arm = armsAt(wave), disk = diskAt(r);
            float height = p.z + (big.r - 0.48) * 0.05, thick = thickAt(r);
            float grain = pow(big.r * 0.7 + fine.r * 0.8 + finest.r * 0.5, 4.6);
            vec3 young = mix(vec3(0.34, 0.56, 1.0), OLD, clamp(exp(-r * 3.2) + 0.08 - u_young * 0.3, 0.0, 1.0));
            // Young stars lie in a thin layer along the arms, old ones are spread evenly and reach farther up
            vec3 stars = (young * mix(0.75, 0.05 + 2.1 * arm, u_arms) * grain * 1.25 * exp(-sq(height / (thick * 1.15)))
                + mix(vec3(0.70, 0.76, 1.0), OLD, exp(-r * 2.2)) * 0.13 * exp(-abs(height) / thick)) * disk / thick * 0.36;
            float knots = smoothstep(0.71, 0.84, fine.g * 0.65 + finest.g * 0.35) * smoothstep(0.30, 1.0, arm) * smoothstep(0.08, 0.25, r);
            stars += vec3(1.0, 0.20, 0.38) * knots * disk * exp(-sq(height / 0.018)) * 45.0 * u_young;
            // Dust lies on the inner side of the arms, in a layer that is thinner still
            float lane = mix(0.35, pow(crest(wave + 1.15), 2.5), u_arms) * exp(-r * 1.4) * smoothstep(0.05, 0.2, r) * (1.0 - smoothstep(0.8, 1.15, r));
            lane += 0.55 * exp(-r * 1.7) * smoothstep(0.03, 0.14, r) * (1.0 - smoothstep(0.75, 1.1, r)) + u_ring.y * exp(-sq((r - u_ring.x) / 0.09));
            float dust = u_dust * lane * smoothstep(0.60, 0.80, big.g * 0.35 + fine.g * 0.40 + finest.g * 0.25) * exp(-sq(height / 0.016)) * 85.0 * smoothstep(0.0, 0.05, gone);
            float pass = exp(-dust * width);
            light += clear * fog * (stars * width + bulge) * mix(vec3(1.0), pow(vec3(pass), vec3(0.8, 1.0, 1.25)), 0.5);
            clear *= pass;
        }
    }
    light += clear * (wideLight * (1.0 - passed.x) + innerLight * (1.0 - passed.y));
    if (u_partner.w > 0.0) light += vec3(1.0, 0.80, 0.60) * ball(o - u_partner.xyz, d, vec3(u_partner.w), start - 1.0, 4.0) * 0.45 / u_partner.w
        + vec3(0.75, 0.78, 1.0) * ball(o - u_partner.xyz, d, vec3(u_partner.w * 2.6), start - 1.0, 4.0) * 0.14 / u_partner.w;
    if (u_plume > 0.0) { // glowing gas that new stars blow out of the disk on both sides
        float width = (sight.half_ - start) / 20.0;
        for (int i = 0; i < 20; i++) {
            vec3 p = o + d * (start + (float(i) + dither) * width);
            float up = abs(p.z), r = length(p.xy) / (0.09 + 0.38 * up);
            if (r > 2.2 || up > 0.9) continue;
            vec2 torn = textureLod(u_clouds, (p * vec3(1.0, 1.0, 0.45) + u_seed) / 0.8, log2(max(width * 40.0, 1.0))).rg;
            float thread = clamp((torn.g - 0.64) / 0.20, 0.0, 1.0);
            light += mix(vec3(1.0, 0.45, 0.40), vec3(1.0, 0.12, 0.16), smoothstep(0.0, 0.4, up)) * u_plume * exp(-r * r * 1.4 - up * 4.5) * (1.0 - smoothstep(0.35, 0.9, up + (torn.r - 0.48) * 0.8)) * smoothstep(0.02, 0.10, up)
                * (0.05 + 3.5 * thread * thread) * width * 6.0;
        }
    }
    light *= u_exposure;
    light = light / (1.0 + 0.55 * max(light.r, max(light.g, light.b)));
    color = vec4(light, 1.0 - clear) * u_fade;
}`;

/** The light of all the stars in a cluster that are too faint to be seen one by one */
export const CLUSTER_GLOW = `${HEADER}${BALL}${LINE_OF_SIGHT}
out vec4 color;
uniform vec3 u_inner, u_outer;
uniform vec2 u_size, u_light; // of the middle and of the wide glow around it
uniform float u_exposure;
uniform float u_split;        // half the distance between the two halves of a double cluster
void main() {
    Sight sight;
    if (!look(sight)) discard;
    vec3 light = vec3(0.0);
    float start = max(-4.0, sight.camera);
    for (int i = 0; i < 2; i++) {
        vec3 o = sight.o + vec3(u_split * (float(i) * 2.0 - 1.0), 0.0, 0.0);
        light += u_inner * u_light.x * ball(o, sight.d, vec3(u_size.x), start, 4.0) / u_size.x
            + u_outer * u_light.y * ball(o, sight.d, vec3(u_size.y), start, 4.0) / u_size.y;
        if (u_split == 0.0) break;
    }
    // Ends softly at the edge of what is followed
    color = vec4(light * smoothstep(0.0, 0.8, sight.half_) * u_exposure * u_fade, 0.0);
}`;

/** Stars as points. place: GLSL that puts one at `at` and gives it its light */
export const pointStars = (declare, place) => `${HEADER}${declare}
uniform vec2 u_resolution;
uniform float u_focal, u_ratio, u_fade;
uniform vec3 u_center, u_axisX, u_axisY, u_axisZ;
out vec3 v_color;
out float v_radius, v_core, v_spikes;
void main() {
    float shine = 1.0, warmth = 0.0, nearest = 14.0; // nearest: how much brighter a star gets when we come close
    vec2 vanish = vec2(0.002, 0.03); // distances between which a star goes out of our way
    vec3 at = vec3(0.0);
    ${place}
    vec3 p = u_center + u_axisX * at.x + u_axisY * at.y + u_axisZ * at.z;
    float distance = length(p);
    float flux = shine * min(sq(2.6 / distance), nearest) * smoothstep(vanish.x, vanish.y, distance);
    float bright = clamp(flux, 0.0, 14.0);
    v_core = (0.75 + 0.42 * pow(bright, 0.42)) * u_ratio;
    v_spikes = smoothstep(2.5, 9.0, bright);
    if (warmth > 1.0) v_core *= 1.8; // a cloud of glowing gas, too far away to be more than a point
    v_radius = v_core * (3.0 + 5.0 * smoothstep(0.8, 6.0, bright)) * (1.0 + 1.3 * v_spikes);
    v_color = (warmth > 1.0 ? vec3(1.0, 0.22, 0.42) : mix(vec3(0.52, 0.70, 1.0), vec3(1.0, 0.70, 0.40), warmth)) * min(flux, 1.8) * u_fade * 1.4;
    gl_PointSize = v_radius * 2.0 + 2.0;
    gl_Position = p.z > 0.0 && flux > 0.004 ? vec4(p.xy * u_focal / p.z * 2.0 / u_resolution, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

/** The stars of a cluster. Drawn with STAR_FRAGMENT. */
export const CLUSTER_STARS = pointStars(`
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec2 a_light; // brightness, warmth
uniform float u_split, u_shine;`, `
    at = a_position;
    if (u_split > 0.0) at = at * 0.55 + vec3((gl_VertexID & 1) == 0 ? u_split : -u_split, 0.0, 0.0);
    shine = a_light.x * u_shine * smoothstep(14.0, 60.0, u_focal / length(u_center) / u_ratio);
    warmth = a_light.y;`);

/** Bright stars and star clouds in the disk of a galaxy, along its arms. Drawn with STAR_FRAGMENT. */
export const DISK_STARS = pointStars(`${ARMS}
layout(location = 0) in vec3 a_position; // distance from the middle, angle to the nearest arm, height
layout(location = 1) in vec2 a_light;    // brightness, warmth
uniform float u_arms, u_dust;`, `
    nearest = 3.0;
    float spread = a_position.y * mix(1.0, 0.60, u_arms);
    float angle = 0.5 * armAt(a_position.x) + spread + ((gl_VertexID & 1) == 0 ? 0.0 : 3.14159265);
    at = vec3(a_position.x * cos(angle), a_position.x * sin(angle), a_position.z);
    shine = a_light.x * smoothstep(50.0, 220.0, u_focal / length(u_center) / u_ratio);
    // Dust in the middle layer of the disk dims what lies behind it
    vec3 from = -vec3(dot(u_center, u_axisX), dot(u_center, u_axisY), dot(u_center, u_axisZ)), way = at - from;
    float dust = 0.0;
    for (int i = 0; i < 6; i++) {
        vec3 p = from + way * (float(i) + 0.5) / 6.0;
        dust += exp(-sq(p.z / 0.02) - length(p) * 1.7);
    }
    shine *= exp(-dust / 6.0 * length(way) * u_dust * 9.0);
    warmth = a_light.y;`);

/**
 * Stars without end around the camera: a block of cells that moves along with it. A cell always holds the same stars,
 * because they come from its number. Smaller blocks inside hold fainter stars, so there are always new ones ahead.
 * The amount of stars has to follow from a function: float crowd(vec3 at, out float warmth, float chance), from 0 to 1.
 */
export const fieldStars = declare => pointStars(`${declare}
uniform vec3 u_cell, u_part, u_block; // cell of the camera, place in it, and cells along each side
uniform float u_size, u_level;        // of a cell
uniform int u_each;                   // stars in each cell
uvec3 scramble(uvec3 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return v;
}
vec3 chances(uvec3 v) { return vec3(v >> 8u) / 16777216.0; }`, `
    ivec3 block = ivec3(u_block);
    int cell = gl_VertexID / u_each;
    ivec3 place = ivec3(cell % block.x, (cell / block.x) % block.y, cell / (block.x * block.y)) - block / 2;
    uvec3 seed = scramble(uvec3(place + ivec3(u_cell) + 4096) + uvec3(gl_VertexID % u_each, uint(u_level), 7u) * 7919u);
    vec3 offset = (vec3(place) + chances(seed) - u_part) * u_size;
    float away = length(offset), edge = (u_block.x * 0.5 - 1.0) * u_size;
    if (away > edge) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
    vec3 dice = chances(scramble(seed));
    at = (u_cell + u_part) * u_size + offset;
    float stars = crowd(at, warmth, dice.z);
    nearest = 1e9;
    vanish = vec2(0.02, 0.14) * u_size;
    // Few are bright. Each block is as bright as the next, because its stars are closer
    shine = dice.x > stars ? 0.0 : 0.34 * sq(u_size) * (0.35 + 0.65 * pow(dice.y + 0.001, -0.62)) * (1.0 - smoothstep(0.5 * edge, edge, away));`);

/** Single stars around the camera in the disk of another galaxy. Drawn with STAR_FRAGMENT. */
export const FIELD_STARS = fieldStars(`${ARMS}
uniform highp sampler3D u_clouds;
uniform vec3 u_seed;
uniform vec2 u_bulge;
uniform float u_arms;
float crowd(vec3 at, out float warmth, float chance) {
    float r = length(at.xy);
    vec2 big = textureLod(u_clouds, (at * vec3(1.0, 1.0, 2.0) + u_seed) / 1.9, 0.0).rg;
    vec2 fine = textureLod(u_clouds, (at * vec3(1.0, 1.0, 2.0) + u_seed).yxz / 0.47 + big.r, 0.0).rg;
    float disk = mix(0.75, 0.10 + 1.5 * armsAt(waveAt(at.xy, r, big.r)), u_arms) * exp(-r * 1.1) * (1.0 - smoothstep(0.95, 1.3, r))
        * exp(-abs(at.z + (big.r - 0.48) * 0.05) / thickAt(r)) * smoothstep(0.30, 0.62, fine.r);
    float bulge = u_bulge.y * 1.6 * exp(-dot(at, at * vec3(1.0, 1.0, 1.6)) / sq(u_bulge.x));
    warmth = chance < 0.12 ? 1.0 : clamp(mix(chance * 0.45, 0.35 + 0.5 * chance, bulge / (bulge + disk + 1e-4)), 0.0, 1.0);
    return min(disk + bulge, 1.0);
}`);

/** The same in our own galaxy, in thousands of light years. Its light comes from the map that GALAXY_FACE paints. */
export const GALAXY_FIELD = fieldStars(`${SHAPE}
uniform sampler2D u_face;
float crowd(vec3 at, out float warmth, float chance) {
    vec4 face = textureLod(u_face, at.xy / REACH + 0.5, 2.0);
    float r = length(at.xy), disk = min(dot(face.rgb, face.rgb) * 2.2, 1.0) * exp(-abs(at.z) / 0.55) * (1.0 - smoothstep(60.0, 78.0, r));
    disk += 0.35 * exp(-r / 15.0 - abs(at.z) / 0.95);
    float bulge = 1.2 * exp(-dot(at, at * vec3(1.0, 1.0, 2.2)) / 26.0);
    warmth = chance < 0.12 ? 1.0 : clamp(mix(chance * 0.6, 0.35 + 0.5 * chance, max(bulge, exp(-r / 18.0))), 0.0, 1.0);
    return min(disk + bulge, 1.0);
}`);
