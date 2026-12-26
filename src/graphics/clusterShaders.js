// GLSL programs for other galaxies and for star clusters, as things with depth that the camera can circle and enter.
// Lengths are in radii of the object, in axes that stay with it. The disk of a galaxy lies in x and y.
import { HEADER } from './shaders.js';
import { BALL } from './galaxyShaders.js';
import { REACH } from './nebulaShaders.js';

const LINE_OF_SIGHT = `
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

/** Where the spiral arms of a galaxy run: the angle of an arm, twice, at a distance from the middle */
const ARMS = `
uniform float u_wind, u_turn; // how tightly the arms are wound, and where they start
float crest(float wave) { return max(0.5 + 0.5 * cos(wave), 0.0); }
float armAt(float r) { return u_wind * log(max(r, 0.04)) - u_turn; }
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
const float HALF = 0.20, LAYER = 0.035; // half the thickness that is followed, and of its bright middle
const vec3 OLD = vec3(1.0, 0.79, 0.54);

void main() {
    Sight sight;
    if (!look(sight)) discard;
    vec3 o = sight.o, d = sight.d;
    d.z = abs(d.z) < 1e-5 ? 1e-5 : d.z;
    float start = max(-sight.half_, sight.camera);
    float za = (-HALF - o.z) / d.z, zb = (HALF - o.z) / d.z;
    float from = max(start, min(za, zb)), to = min(sight.half_, max(za, zb));
    vec3 light = vec3(0.0);
    float clear = 1.0;
    ivec2 cell = ivec2(gl_FragCoord.xy) & 1; // see NEBULA_SMOOTH
    float dither = (float(cell.x ^ cell.y) * 2.0 + float(cell.y) + 0.5) / 4.0;
    if (to > from) {
        // Most samples where the line of sight crosses the thin middle layer
        float a = atan((o.z + d.z * from) / LAYER), b = atan((o.z + d.z * to) / LAYER);
        bool isSteep = abs(b - a) > 0.05;
        float before = from;
        int steps = int(u_steps);
        for (int i = 0; i < steps; i++) {
            float s = (float(i) + dither) / u_steps, next = (float(i) + 1.0) / u_steps;
            float t = isSteep ? (tan(mix(a, b, s)) * LAYER - o.z) / d.z : mix(from, to, s);
            float far = isSteep ? (tan(mix(a, b, next)) * LAYER - o.z) / d.z : mix(from, to, next);
            float width = far - before;
            before = far;
            vec3 p = o + d * t;
            float r = length(p.xy);
            if (r > 1.35) continue;
            float blur = max((t - sight.camera) * 1.5 / u_focal, width * 0.2) * 128.0;
            vec3 at = p * vec3(1.0, 1.0, 2.0) + u_seed;
            vec2 big = textureLod(u_clouds, at / 1.9, log2(max(blur / 1.9, 1.0))).rg;
            vec2 fine = textureLod(u_clouds, at.yxz / 0.47 + big.r, log2(max(blur / 0.47, 1.0))).rg;
            vec2 finest = textureLod(u_clouds, at.zxy / 0.13 + fine.r, log2(max(blur / 0.13, 1.0))).rg;
            float wave = atan(p.y, p.x) * 2.0 - armAt(r) + (big.r - 0.48) * 6.0;
            float arm = pow(crest(wave), 2.6) + 0.30 * pow(crest(wave * 2.0 + 1.2), 3.0);
            float disk = exp(-r * 2.7) * (1.0 - smoothstep(0.85, 1.3, r));
            float height = p.z + (big.r - 0.48) * 0.05, thick = 0.030 + 0.030 * exp(-r * 5.0);
            float grain = pow(big.r * 0.7 + fine.r * 0.8 + finest.r * 0.5, 3.6);
            vec3 young = mix(vec3(0.40, 0.60, 1.0), OLD, clamp(exp(-r * 3.2) + 0.12 - u_young * 0.3, 0.0, 1.0));
            vec3 stars = (young * mix(0.75, 0.05 + 1.9 * arm, u_arms) * grain + OLD * 0.05) * disk * exp(-abs(height) / thick) / thick * 0.42;
            float knots = smoothstep(0.71, 0.84, fine.g * 0.65 + finest.g * 0.35) * smoothstep(0.30, 1.0, arm) * smoothstep(0.08, 0.25, r);
            stars += vec3(1.0, 0.20, 0.38) * knots * disk * exp(-sq(height / 0.018)) * 45.0 * u_young;
            // Dust lies on the inner side of the arms, in a layer that is thinner still
            float lane = mix(0.35, pow(crest(wave + 1.15), 2.5), u_arms) * exp(-r * 1.4) * smoothstep(0.05, 0.2, r) * (1.0 - smoothstep(0.8, 1.15, r));
            lane += u_ring.y * exp(-sq((r - u_ring.x) / 0.09));
            float dust = u_dust * lane * smoothstep(0.60, 0.80, big.g * 0.35 + fine.g * 0.40 + finest.g * 0.25) * exp(-sq(height / 0.016)) * 85.0;
            float pass = exp(-dust * width);
            light += clear * stars * width * mix(vec3(1.0), pow(vec3(pass), vec3(0.8, 1.0, 1.25)), 0.5);
            clear *= pass;
        }
    }
    // The dust in the middle layer hides the far half of the bulge and leaves the near one alone
    float middle = clamp(-o.z / d.z, start, max(start, sight.half_));
    vec3 size = vec3(u_bulge.x, u_bulge.x, u_bulge.x * 0.78), inner = size * 0.36;
    light += OLD * u_bulge.y * (ball(o, d, size, start, middle) + clear * ball(o, d, size, middle, 4.0)) * 1.1 / u_bulge.x;
    light += vec3(1.0, 0.88, 0.68) * u_bulge.y * (ball(o, d, inner, start, middle) + clear * ball(o, d, inner, middle, 4.0)) * 1.5 / u_bulge.x;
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

const pointStars = (declare, place) => `${HEADER}${declare}
uniform vec2 u_resolution;
uniform float u_focal, u_ratio, u_fade;
uniform vec3 u_center, u_axisX, u_axisY, u_axisZ;
out vec3 v_color;
out float v_radius, v_core, v_spikes;
void main() {
    float shine = 1.0, warmth = 0.0, nearest = 14.0; // nearest: how much brighter a star gets when we come close
    vec3 at = vec3(0.0);
    ${place}
    vec3 p = u_center + u_axisX * at.x + u_axisY * at.y + u_axisZ * at.z;
    float distance = length(p);
    float flux = shine * min(sq(2.6 / distance), nearest) * smoothstep(0.002, 0.03, distance);
    float bright = clamp(flux, 0.0, 14.0);
    v_core = (0.75 + 0.42 * pow(bright, 0.42)) * u_ratio;
    v_spikes = smoothstep(2.5, 9.0, bright);
    v_radius = v_core * (3.0 + 5.0 * smoothstep(0.8, 6.0, bright)) * (1.0 + 1.3 * v_spikes);
    v_color = mix(vec3(0.60, 0.75, 1.0), vec3(1.0, 0.74, 0.46), warmth) * min(flux, 1.8) * u_fade * 1.4;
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
uniform float u_arms;`, `
    nearest = 3.0;
    float spread = a_position.y * mix(1.0, 0.60, u_arms);
    float angle = 0.5 * armAt(a_position.x) + spread + ((gl_VertexID & 1) == 0 ? 0.0 : 3.14159265);
    at = vec3(a_position.x * cos(angle), a_position.x * sin(angle), a_position.z);
    shine = a_light.x * smoothstep(50.0, 220.0, u_focal / length(u_center) / u_ratio);
    warmth = a_light.y;`);
