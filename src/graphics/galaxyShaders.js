// GLSL programs for our galaxy as a real, thick disk of light and dust that the camera can fly through.
// Lengths are in thousands of light years, in the axes of the galaxy: z points to its north pole.
import { HEADER, NOISE, WOUNDS } from './shaders.js';

export const SHAPE = `
const float REACH = 181.0; // width of the map of the disk
const float FACE_LIGHT = 2.5; // light that the map stores as 1
`;

/** Light of a round, soft cloud of stars along a stretch of the line of sight */
export const BALL = `
float erfOf(float x) { // close enough to the error function
    float s = sign(x);
    x = abs(x);
    float t = 1.0 + x * (0.278393 + x * (0.230389 + x * (0.000972 + x * 0.078108)));
    t *= t;
    return s * (1.0 - 1.0 / (t * t));
}
float ball(vec3 o, vec3 d, vec3 size, float from, float to) {
    vec3 a = o / size, b = d / size;
    float len = length(b), along = dot(a, b) / len;
    return exp(-max(dot(a, a) - along * along, 0.0)) * 0.8862 / len * (erfOf(len * to + along) - erfOf(len * from + along));
}
`;

/** One slice of a block of clouds that repeats in all directions: soft clouds in red, torn sheets in green */
export const CLOUD_BLOCK = `${HEADER}
in vec2 v_uv;
out vec4 color;
uniform float u_slice;
float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
}
float noise(vec3 p, float period) {
    vec3 i = floor(p), f = p - i;
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec3 a = mod(i, period), b = mod(i + 1.0, period);
    a += period * 7.0; b += period * 7.0;
    return mix(mix(mix(hash(a), hash(vec3(b.x, a.yz)), f.x), mix(hash(vec3(a.x, b.y, a.z)), hash(vec3(b.xy, a.z)), f.x), f.y),
               mix(mix(hash(vec3(a.xy, b.z)), hash(vec3(b.x, a.y, b.z)), f.x), mix(hash(vec3(a.x, b.yz)), hash(b), f.x), f.y), f.z);
}
void main() {
    vec3 p = vec3(v_uv, u_slice);
    float soft = 0.0, torn = 0.0, size = 0.5, period = 4.0;
    for (int i = 0; i < 5; i++) {
        soft += size * noise(p * period, period);
        torn += size * (1.0 - abs(2.0 * noise(p * period + 0.37 * period, period) - 1.0));
        size *= 0.5; period *= 2.0;
    }
    color = vec4(soft, torn, 0.0, 1.0);
}`;

/** Paints the disk seen from above, once: light in rgb (as a square root), dust in alpha */
export const GALAXY_FACE = `${HEADER}${NOISE}${SHAPE}
in vec2 v_uv;
out vec4 color;
void main() {
    vec2 q = (v_uv - 0.5) * REACH / 60.5;
    float d = length(q), a = atan(q.y, q.x);
    float warp = fbm(vec3(q * 4.0, 1.0), 6) - 0.5;
    float wind = a * 2.0 - 7.0 * log(max(d, 0.03)) + warp * 2.8;
    float arms = pow(0.5 + 0.5 * cos(wind), 2.0) + 0.45 * pow(0.5 + 0.5 * cos(wind * 2.0 + 1.0), 3.0);
    float disk = exp(-d * 2.9) * (1.0 - smoothstep(0.85, 1.35, d));
    float cloud = fbm(vec3(q * 9.0 + warp, 3.0), 7), fine = fbm(vec3(q * 38.0 + warp * 3.0, 6.0), 5);
    vec3 tint = mix(vec3(0.40, 0.58, 1.0), vec3(1.0, 0.78, 0.54), exp(-d * 2.3));
    vec3 light = tint * disk * (0.16 + 1.15 * arms) * pow(cloud * 1.75, 1.8) * (0.55 + 0.9 * fine);
    float pink = smoothstep(0.58, 0.74, fbm(vec3(q * 19.0, 8.0), 5)) * smoothstep(0.35, 1.0, arms);
    light += vec3(1.0, 0.24, 0.42) * pink * disk * 1.3;
    // Dust follows the inner edge of the arms in torn lanes
    float lane = pow(0.5 + 0.5 * cos(wind + 1.25), 3.0) + 0.35 * pow(0.5 + 0.5 * cos(wind * 2.0 + 2.6), 4.0);
    float torn = 1.0 - abs(2.0 * fbm(vec3(q * 13.0 + warp * 4.0, 12.0), 6) - 1.0);
    float dust = lane * smoothstep(0.45, 0.95, torn + 0.25 * fine) * exp(-d * 1.7) * smoothstep(0.03, 0.12, d) * (1.0 - smoothstep(0.8, 1.2, d));
    color = vec4(sqrt(clamp(light / FACE_LIGHT, 0.0, 1.0)), clamp(dust * 1.2, 0.0, 1.0));
}`;

/** Follows each line of sight through the disk */
export const GALAXY_VOLUME = `${HEADER}${WOUNDS}${SHAPE}${BALL}
in vec2 v_uv;
out vec4 color;
uniform sampler2D u_face;
uniform highp sampler3D u_clouds;
uniform vec2 u_resolution;
uniform float u_focal, u_strength, u_exposure;
uniform vec3 u_from;              // the camera
uniform vec3 u_galaxyX, u_galaxyY, u_galaxyZ; // axes of the galaxy as the camera sees them
uniform vec3 u_right, u_up, u_forward;
const float HALF = 2.4; // half the thickness that is followed
const int STEPS = 56;

vec3 bulge(vec3 o, vec3 d, float from, float to) {
    const mat2 BAR = mat2(0.88, 0.47, -0.47, 0.88);
    vec3 p = vec3(BAR * o.xy, o.z), v = vec3(BAR * d.xy, d.z);
    return vec3(1.0, 0.78, 0.52) * (0.040 * ball(p, v, vec3(8.5, 4.2, 3.0), from, to) + 0.075 * ball(p, v, vec3(2.6, 2.2, 1.8), from, to));
}
void main() {
    vec2 pixel = gl_FragCoord.xy - u_resolution * 0.5;
    vec3 ray = normalize(vec3(pixel / u_focal, 1.0));
    vec3 d = vec3(dot(ray, u_galaxyX), dot(ray, u_galaxyY), dot(ray, u_galaxyZ)), o = u_from;
    d.z = abs(d.z) < 1e-5 ? 1e-5 : d.z;

    // Where the line of sight enters and leaves the disk
    float za = (-HALF - o.z) / d.z, zb = (HALF - o.z) / d.z;
    float from = max(0.0, min(za, zb)), to = max(za, zb);
    float qa = dot(d.xy, d.xy), qb = dot(o.xy, d.xy), qc = dot(o.xy, o.xy) - 78.0 * 78.0, root = qb * qb - qa * qc;
    if (root <= 0.0) to = 0.0;
    else { from = max(from, (-qb - sqrt(root)) / qa); to = min(to, (-qb + sqrt(root)) / qa); }

    vec3 light = vec3(0.0);
    float clear = 1.0; // share of the light that is not swallowed by dust so far
    if (to > from) {
        light += bulge(o, d, 0.0, from);
        // Take most samples where the line of sight crosses the thin middle layer
        const float LAYER = 0.35;
        float a = atan((o.z + d.z * from) / LAYER), b = atan((o.z + d.z * to) / LAYER);
        bool isSteep = abs(b - a) > 0.05;
        float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float before = from;
        for (int i = 0; i < STEPS; i++) {
            float s = (float(i) + dither) / float(STEPS), next = (float(i) + 1.0) / float(STEPS);
            float t = isSteep ? (tan(mix(a, b, s)) * LAYER - o.z) / d.z : mix(from, to, s);
            float far = isSteep ? (tan(mix(a, b, next)) * LAYER - o.z) / d.z : mix(from, to, next);
            float width = far - before;
            before = far;
            vec3 p = o + d * t;
            float lod = log2(max(t * 2.0 / u_focal, width * length(d.xy) * 0.25) * float(textureSize(u_face, 0).x) / REACH);
            vec4 face = textureLod(u_face, p.xy / REACH + 0.5, max(lod, 0.0));
            float blur = log2(max(t * 2.0 / u_focal, width * 0.12) * 128.0);
            vec2 big = textureLod(u_clouds, p / 9.0, blur - 3.17).rg, small = textureLod(u_clouds, p / 2.3 + 0.4, blur - 1.2).rg;
            float soft = big.r * 0.62 + small.r * 0.38, torn = big.g * 0.55 + small.g * 0.45;
            float height = p.z + (big.r - 0.48) * 0.7, r = length(p.xy);
            float thin = exp(-abs(height) / (0.42 + 0.25 * face.g)), thick = exp(-abs(p.z) / 0.95);
            float reach = 1.0 - smoothstep(60.0, 78.0, r);
            // Close to the camera the fog gives way to single stars
            float fog = mix(0.25, 1.0, smoothstep(0.0, 6.0, t));
            vec3 stars = face.rgb * face.rgb * FACE_LIGHT * thin * 0.50 * (0.12 + 7.0 * soft * soft * soft) + mix(vec3(0.62, 0.66, 0.80), vec3(1.0, 0.78, 0.54), exp(-r / 22.0)) * exp(-r / 15.0) * thick * 0.026;
            float dust = (face.a + 0.10 * exp(-r / 25.0)) * smoothstep(0.46, 0.66, torn) * exp(-sq(height / 0.26)) * 4.2;
            float pass = exp(-dust * width * reach);
            vec3 passing = pow(vec3(pass), vec3(0.8, 1.0, 1.25)); // dust reddens
            light += clear * passing * stars * reach * width * fog;
            clear *= pass;
        }
        light += bulge(o, d, from, to) * sqrt(clear) + bulge(o, d, to, 1e4) * clear;
    } else light = bulge(o, d, 0.0, 1e4);

    // Compress the brightest parts so that arms stay visible in front of the middle
    light *= u_exposure;
    light = light / (1.0 + 0.75 * max(light.r, max(light.g, light.b)));
    light = max(mix(vec3(dot(light, vec3(0.3, 0.5, 0.2))), light, 1.55), 0.0);
    float rim, past = lightPast(normalize(u_right * ray.x + u_up * ray.y + u_forward * ray.z), 1e12, rim);
    color = vec4(light * past, 1.0 - clear) * u_strength;
}`;

/** Single stars of the galaxy, most of them made up, so that it sparkles and moves as we fly through */
export const GALAXY_STARS = `${HEADER}
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec2 a_light; // brightness, warmth
uniform vec2 u_resolution;
uniform vec3 u_from, u_galaxyX, u_galaxyY, u_galaxyZ;
uniform float u_focal, u_ratio, u_strength;
out vec3 v_color;
void main() {
    vec3 v = a_position - u_from;
    vec3 p = u_galaxyX * v.x + u_galaxyY * v.y + u_galaxyZ * v.z;
    float distance = length(v);
    float flux = a_light.x * min(sq(9.0 / distance), 60.0) + a_light.x * 0.05;
    float near = smoothstep(0.02, 0.15, distance);
    v_color = mix(vec3(0.55, 0.72, 1.0), vec3(1.0, 0.72, 0.45), a_light.y) * min(flux, 2.2) * u_strength * near;
    gl_PointSize = (1.6 + 1.8 * smoothstep(0.5, 8.0, flux)) * u_ratio * 1.6;
    gl_Position = p.z > 0.0 && flux > 0.004 ? vec4(p.xy * u_focal / p.z * 2.0 / u_resolution, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const GALAXY_STAR_FRAGMENT = `${HEADER}
in vec3 v_color;
out vec4 color;
void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    color = vec4(v_color * exp(-dot(p, p) * 3.2) * smoothstep(1.0, 0.7, length(p)), 0.0);
}`;
