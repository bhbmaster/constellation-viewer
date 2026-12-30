// GLSL programs for nebulae as real clouds that the camera can circle and fly through.
// Lengths are in radii of the nebula, in axes that stay with it: seen from the Sun, x points to the right, y up and z away.
import { HEADER } from './shaders.js';

export const REACH = 1.6; // how far from its middle a nebula is followed

/** Shifts the samples of neighbouring pixels against each other. NEBULA_SMOOTH takes the average of 3 by 3 pixels, which cover all depths evenly */
export const DITHER = `
float ditherAt(vec2 pixel) { return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))); }
`;

const GAS = `
uniform highp sampler3D u_clouds; // soft clouds in red, torn sheets in green, repeats in all directions
uniform int u_form;       // follows FORMS in NebulaRenderer
uniform vec3 u_seed;      // where in the block of clouds this nebula lies
uniform vec3 u_stretch;   // size along its axes
uniform float u_hollow;   // radius of the empty middle
uniform float u_core;     // light in the very middle
uniform float u_dust;     // how much light the gas swallows
uniform float u_time;
const mat3 TURN = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);

vec2 cloud(vec3 p, float size, float blur) { // blur: size of what is too small to see
    return textureLod(u_clouds, p / size, log2(max(blur * 128.0 / size, 1.0))).rg;
}
float threadsOf(float torn) { float t = clamp((torn - 0.66) / 0.20, 0.0, 1.0); return t * t * t; }
struct Gas {
    float amount, threads, broad, distance; // distance from the middle, with a ragged edge
    float thin; vec3 from; // to look up the amount of gas close by
};

// Broad shapes first. They push the finer ones around, which is what makes billows out of plain noise.
Gas gasAt(vec3 p, float blur) {
    vec3 at = p + u_seed;
    vec2 a = cloud(at, 5.2, blur), b = cloud(at.zxy + 2.3, 4.1, blur);
    vec3 push = vec3(a.r, b.r, a.g + b.g - 0.62) - 0.48;
    Gas gas = Gas(0.0, 0.0, 0.0, 0.0, 0.0, vec3(0.0));
    gas.broad = 0.5 * (a.r + b.r);
    gas.distance = length(p / u_stretch);
    if (u_form == 0 || u_form == 3) {
        float edge = gas.distance + (gas.broad - 0.48) * 2.4;
        if (edge > 1.45) return gas; // nothing out here
        vec3 q = at + push * 1.9 + vec3(0.0, 0.0, u_time * 0.0015);
        vec2 middle = cloud(TURN * q, 2.3, blur), fine = cloud(q.yzx, 0.83, blur);
        gas.from = q;
        gas.thin = 0.28 * gas.broad + 0.15 * (0.82 - edge); // how easily noise turns into gas here
        float n = 0.46 * middle.r + 0.26 * fine.r;
        // The middle is swept clean along a tunnel that points toward us
        float room = smoothstep(u_hollow * 0.6, u_hollow * 1.15 + 0.001, length(p * vec3(1.0, 1.0, 0.3)) + (middle.r - 0.48) * 0.9);
        gas.amount = smoothstep(0.47, 0.62, n + gas.thin) * (1.0 - smoothstep(0.75, 1.45, edge)) * mix(1.0, room, step(0.01, u_hollow));
        gas.threads = threadsOf(0.62 * middle.g + 0.38 * fine.g);
    } else {
        vec3 d = normalize(p + 1e-5);
        vec2 middle = cloud(TURN * (at + push * 0.9), 1.5, blur), fine = cloud((at + push * 0.7).yzx, 0.55, blur);
        gas.distance *= 1.0 + 0.55 * (gas.broad - 0.48) + 0.16 * (middle.r - 0.48);
        gas.threads = threadsOf(0.60 * middle.g + 0.40 * fine.g);
        gas.amount = middle.r * 0.6 + fine.r * 0.4;
    }
    return gas;
}
`;

/** A rectangle on the screen */
export const BOX_VERTEX = `${HEADER}
uniform vec4 u_box; // left, bottom, right, top, from -1 to 1
void main() {
    gl_Position = vec4(mix(u_box.xy, u_box.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1)), 0.0, 1.0);
}`;

/** Follows each line of sight through the gas */
export const NEBULA_VOLUME = `${HEADER}${DITHER}${GAS}
out vec4 color;
uniform vec2 u_resolution;
uniform float u_focal, u_fade, u_steps, u_glow;
uniform vec3 u_center;                  // middle of the nebula as the camera sees it
uniform vec3 u_axisX, u_axisY, u_axisZ; // its axes as the camera sees them
uniform vec3 u_inner, u_outer, u_edge;  // colours of the gas from the middle outward
const float REACH = ${REACH.toFixed(2)};

vec3 colorAt(float r) {
    return mix(mix(u_inner, u_outer, smoothstep(0.12, 0.60, r)), u_edge, smoothstep(0.55, 1.05, r));
}
void main() {
    vec3 ray = normalize(vec3((gl_FragCoord.xy - u_resolution * 0.5) / u_focal, 1.0));
    // Measured from the point closest to the middle, which stays exact from thousands of radii away
    float along = dot(u_center, ray);
    vec3 miss = ray * along - u_center;
    float inside = REACH * REACH - dot(miss, miss);
    if (inside <= 0.0) discard;
    float half_ = sqrt(inside), from = max(-half_, -along), to = half_;
    if (to <= from) discard;
    vec3 o = vec3(dot(miss, u_axisX), dot(miss, u_axisY), dot(miss, u_axisZ));
    vec3 d = vec3(dot(ray, u_axisX), dot(ray, u_axisY), dot(ray, u_axisZ));

    float dither = ditherAt(gl_FragCoord.xy);

    vec3 light = vec3(0.0), clear = vec3(1.0);
    int steps = int(u_steps);
    float width = (to - from) / u_steps;
    for (int i = 0; i < steps; i++) {
        float s = from + (float(i) + dither) * width;
        vec3 p = o + d * s;
        float blur = max((s + along) * 1.5 / u_focal, width * 0.22);
        Gas gas = gasAt(p, blur);
        float r = gas.distance;
        vec3 glow = vec3(0.0);
        float dust = 0.0;
        if (u_form == 0) { // gas lit by young stars in its middle
            if (gas.amount < 0.004) continue;
            // The side of a billow that faces the stars is bright, the other one lies in its shadow
            float toStars = 0.16 / max(length(p), 0.2);
            float shade = smoothstep(0.47, 0.62, 0.72 * cloud(TURN * (gas.from - p * toStars), 2.3, blur * 2.0).r + gas.thin);
            float lit = 1.0 / (0.16 + 2.0 * r * r) * exp(-2.2 * shade);
            glow = colorAt(r + (gas.broad - 0.48) * 2.6) * gas.amount * lit * (1.1 + 16.0 * gas.threads)
                + vec3(1.0, 0.80, 0.78) * u_core * exp(-r * r * 12.0) * gas.amount * (0.25 + 5.0 * gas.threads);
            dust = u_dust * gas.amount * gas.amount * (0.35 + 1.6 * smoothstep(0.50, 0.40, gas.broad));
        } else if (u_form == 1) { // shell thrown off by a dying star, open at both ends
            float up = p.z / u_stretch.z / max(length(p / u_stretch), 0.05);
            float wall = exp(-sq((r - 0.62) * mix(8.0, 9.0, step(r, 0.62)))) * (1.0 - 0.92 * smoothstep(0.25, 0.85, abs(up)));
            float veil = exp(-sq((r - 0.95) * 7.0)) * 0.03;
            glow = colorAt(r * 1.22) * (wall * (0.30 + 7.0 * gas.threads) + veil * (0.5 + 9.0 * gas.threads)) * 0.55
                + u_inner * exp(-r * r * 5.0) * gas.amount * 0.24;
            dust = u_dust * wall * gas.threads;
        } else if (u_form == 2) { // what is left of an exploded star: threads on a thin, torn shell
            float wall = exp(-sq((r - 0.74) * 6.5)), inner = 1.0 - smoothstep(0.45, 0.85, r);
            float threads = gas.threads * 9.0;
            glow = colorAt(r * 1.05) * wall * (0.02 + threads) * 0.55
                + mix(u_outer, u_edge, 0.5) * inner * threads * 0.35 + u_inner * inner * gas.amount * gas.amount * u_core;
            dust = u_dust * wall * gas.threads;
        } else if (u_form == 4) { // two bubbles and a torn skirt between them
            vec3 q = vec3(p.xy, abs(p.z) - 0.46);
            float ball = length(q) * (1.0 + 0.30 * (gas.broad - 0.48) + 0.30 * (gas.amount - 0.5)), flat_ = length(p.xy);
            float wall = exp(-sq((ball - 0.42) * 15.0)), lumps = smoothstep(0.38, 0.62, gas.amount);
            float rays = pow(max(0.5 + 0.5 * sin(atan(p.y, p.x) * 11.0 + gas.broad * 14.0), 0.0), 2.0);
            float skirt = exp(-sq(p.z * 17.0)) * smoothstep(0.10, 0.22, flat_) * (1.0 - smoothstep(0.55, 1.05, flat_)) * rays;
            glow = mix(u_outer, u_inner, lumps) * wall * (0.35 + 1.9 * lumps + 10.0 * gas.threads) * 1.5 + u_edge * skirt * (0.6 + 9.0 * gas.threads) * 1.1
                + vec3(1.0, 0.90, 0.85) * u_core * exp(-dot(p, p) * 260.0) * 9.0;
            dust = u_dust * wall * (1.2 - lumps);
        } else if (u_form == 5) { // dust of two stars, wound up like water from a turning sprinkler
            float flat_ = length(p.xy), lane = fract(flat_ / 0.34 - atan(p.y, p.x) / 6.2831853 - u_time * 0.035) - 0.5;
            float arm = exp(-sq((lane + 0.25 * (gas.broad - 0.48)) * (6.5 - 2.0 * flat_))) * exp(-sq(p.z / (0.025 + 0.10 * flat_)));
            glow = colorAt(flat_ * 0.9) * arm * smoothstep(0.02, 0.10, flat_) * exp(-flat_ * 1.9) * (1.0 - smoothstep(0.95, 1.35, flat_)) * (0.5 + 1.2 * smoothstep(0.35, 0.65, gas.amount) + 7.0 * gas.threads) * 5.0
                + vec3(0.75, 0.86, 1.0) * u_core * exp(-dot(p, p) * 900.0) * 30.0;
            dust = u_dust * arm * exp(-flat_ * 1.2);
        } else if (u_form == 6) { // three rings that a star threw off before it exploded, and what is left of it
            float flat_ = length(p.xy), a = atan(p.y, p.x), ragged = 0.05 * (gas.broad - 0.48);
            float inner = exp(-(sq(flat_ - 0.36 + ragged) + sq(p.z)) * 900.0), pearls = 0.5 + 1.9 * pow(max(0.5 + 0.5 * sin(a * 26.0 + 5.0 * sin(a * 3.0)), 0.0), 4.0);
            float outer = exp(-(sq(flat_ - 0.82 + ragged) + sq(abs(p.z) - 0.66)) * 1300.0);
            float bubble = exp(-sq((flat_ - (0.36 + 0.50 * smoothstep(0.0, 0.66, abs(p.z)))) * 13.0)) * (1.0 - smoothstep(0.6, 0.72, abs(p.z)));
            float rest = exp(-dot(p * vec3(1.0, 1.4, 0.8), p * vec3(1.0, 1.4, 0.8)) * 90.0);
            glow = u_outer * inner * pearls * 11.0 + u_edge * outer * (0.7 + 6.0 * gas.threads) * 7.0 + u_edge * bubble * (0.08 + 0.8 * gas.threads) + u_inner * rest * (0.6 + 12.0 * gas.threads) * 2.6;
        } else if (u_form == 7) { // the cradle of a star: a thick dark disk, lit from within
            float flat_ = length(p.xy), high = p.z / (0.05 + 0.24 * flat_), edge = 1.0 - smoothstep(0.62, 0.95, flat_ * (1.0 + 0.4 * (gas.broad - 0.48)));
            float disk = exp(-high * high * 1.3) * edge, cone = exp(-sq((abs(high) - 1.9) * 1.6)) * (1.0 - smoothstep(0.5, 1.2, r));
            glow = u_inner * cone * (0.25 + 5.0 * gas.threads + gas.amount) / (0.12 + 3.0 * r * r) * 0.35 + u_outer * disk * (1.0 - smoothstep(0.2, 0.7, flat_)) * 0.10
                + u_edge * exp(-r * r * 2.6) * (0.03 + 0.7 * gas.threads) + u_inner * exp(-r * r * 160.0) * 5.0;
            dust = u_dust * disk * (0.5 + gas.amount);
        } else { // dust that hides what is behind it
            dust = u_dust * gas.amount;
            glow = u_outer * gas.amount * (0.35 + 7.0 * gas.threads) * smoothstep(0.0, 1.2, r);
        }
        vec3 pass = exp(-dust * width * vec3(0.75, 1.0, 1.25)); // dust reddens
        // Gas right in front of the camera would only be fog
        light += clear * u_glow * glow * width * smoothstep(0.0, 0.7, s + along);
        clear *= pass;
        if (clear.g < 0.01) break;
    }
    light = light / (1.0 + 0.35 * max(light.r, max(light.g, light.b)));
    color = vec4(light, 1.0 - clear.g) * u_fade;
}`;

/** Enlarges the picture of the nebulae and smooths away the pattern of the samples */
export const NEBULA_SMOOTH = `${HEADER}
out vec4 color;
uniform sampler2D u_image;
uniform vec2 u_resolution;
void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution, texel = 1.0 / vec2(textureSize(u_image, 0));
    texel *= 0.6667; // between two pixels, so that four looks take in nine of them
    color = 0.25 * (texture(u_image, uv + texel) + texture(u_image, uv - texel)
        + texture(u_image, uv + texel * vec2(1, -1)) + texture(u_image, uv + texel * vec2(-1, 1)));
}`;

/** The stars born in a nebula, each at its own depth in the gas. Drawn with STAR_FRAGMENT. */
export const NEBULA_STARS = `${HEADER}${GAS}
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec2 a_light; // brightness, warmth
uniform vec2 u_resolution;
uniform float u_focal, u_ratio, u_fade;
uniform vec3 u_center, u_axisX, u_axisY, u_axisZ;
out vec3 v_color;
out float v_radius, v_core, v_spikes;
void main() {
    vec3 p = u_center + u_axisX * a_position.x + u_axisY * a_position.y + u_axisZ * a_position.z;
    float distance = length(p);
    // Gas between the star and the camera dims it
    vec3 way = -vec3(dot(p, u_axisX), dot(p, u_axisY), dot(p, u_axisZ)) / distance;
    float path = min(distance, 1.6), thick = 0.0;
    for (int i = 0; i < 6; i++) thick += gasAt(a_position + way * path * (float(i) + 0.5) / 6.0, 0.06).amount;
    float pass = u_form == 0 ? exp(-thick / 6.0 * path * u_dust * 1.3) : 1.0;
    float flux = a_light.x * min(sq(2.6 / distance), 12.0) * smoothstep(0.004, 0.05, distance) * smoothstep(14.0, 60.0, u_focal / distance / u_ratio);
    float bright = clamp(flux, 0.0, 14.0);
    v_core = (0.75 + 0.42 * pow(bright, 0.42)) * u_ratio;
    v_spikes = smoothstep(2.5, 9.0, bright);
    v_radius = v_core * (3.0 + 5.0 * smoothstep(0.8, 6.0, bright)) * (1.0 + 1.3 * v_spikes);
    v_color = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.74, 0.48), a_light.y) * min(flux, 1.8) * vec3(pow(pass, 0.75), pass, pow(pass, 1.25)) * u_fade * 1.4;
    gl_PointSize = v_radius * 2.0 + 2.0;
    gl_Position = p.z > 0.0 && flux * pass > 0.01 ? vec4(p.xy * u_focal / p.z * 2.0 / u_resolution, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
