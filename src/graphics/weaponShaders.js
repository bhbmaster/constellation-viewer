// GLSL programs for the weapons in space/Arsenal.js. Positions are in pixels from the middle.
import { HEADER, NOISE } from './shaders.js';

/** A black hole that opens and collapses: bends the picture behind it, with a hot rim falling in */
export const LENS_FRAGMENT = `${HEADER}${NOISE}
out vec4 color;
uniform sampler2D u_image;
uniform vec2 u_resolution, u_position;
uniform float u_radius, u_core, u_power, u_flash, u_ring, u_time, u_seed;
void main() {
    vec2 p = (gl_FragCoord.xy - u_resolution * 0.5 - u_position) / u_radius;
    float r = length(p), a = atan(p.y, p.x);
    vec2 way = p / max(r, 1e-4);
    float window = 1.0 - smoothstep(2.4, 3.6, r);
    float core = u_core * (0.92 + 0.16 * noise(vec3(way * 1.7, u_time * 0.8 + u_seed)));

    // Light from behind bends around the hole and is dragged along by its spin
    float source = r - window * (core * core * 1.15 / max(r, 0.05) * exp(-r * 0.35) - 0.25 * (u_power - u_core) * exp(-r * 1.5));
    float swirl = window * u_power * 2.4 * exp(-r * 1.5);
    vec2 turned = mat2(cos(swirl), sin(swirl), -sin(swirl), cos(swirl)) * way;
    vec2 at = (turned * source * u_radius + u_position) / u_resolution + 0.5;
    vec2 split = turned * 0.012 * u_power * window * u_radius / u_resolution;
    vec3 c = vec3(textureLod(u_image, at + split, 0.0).r, textureLod(u_image, at, 0.0).g, textureLod(u_image, at - split, 0.0).b);

    if (u_power > 0.0) {
        float x = r / max(core, 0.03);
        c *= smoothstep(0.96, 1.04, x);
        // Matter spirals in: noise stretched along the direction of flow
        float flow = a + 2.2 * log(max(x, 0.1)) - u_time * 2.4;
        float streaks = fbm(vec3(cos(flow) * 2.6, sin(flow) * 2.6, log(max(x, 0.1)) * 1.6 + u_time * 0.9 + u_seed), 5);
        float threads = fbm(vec3(cos(flow) * 9.0, sin(flow) * 9.0, log(max(x, 0.1)) * 2.0 + u_time * 1.4), 4);
        float disk = smoothstep(0.98, 1.06, x) * exp(-max(x - 1.0, 0.0) * 1.7) * pow(streaks * 1.5, 2.5) * (0.5 + 1.3 * threads);
        vec3 hot = mix(vec3(1.0, 0.80, 0.52), vec3(1.0, 0.32, 0.10), smoothstep(1.0, 1.5, x));
        hot = mix(hot, vec3(0.42, 0.16, 0.95), smoothstep(1.35, 2.3, x));
        c += hot * disk * 3.2 * u_power * window;
        c += vec3(1.0, 0.86, 0.66) * exp(-sq((x - 1.03) / 0.022)) * 1.6 * u_power * step(0.05, core); // ring of trapped light
    }
    float spikes = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 1.5) + exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 2.4);
    c += (exp(-r * r * 9.0) * 3.0 + exp(-r * r * 1.6) * 0.5 + spikes * 1.2) * u_flash * vec3(0.72, 0.80, 1.0) * window;
    if (u_ring > 0.0) c += vec3(0.35, 0.55, 1.0) * exp(-sq((r - u_ring) / (0.03 + 0.05 * u_ring))) * 0.9 * exp(-u_ring * 0.9) * window;
    color = vec4(c, 1.0);
}`;

/** Light added on top. u_kind: 0 supernova, 1 star birth, 2 whirl, 3 glowing cut */
export const BURST_FRAGMENT = `${HEADER}${NOISE}
in vec2 v_local;
out vec4 color;
uniform int u_kind;
uniform float u_power, u_shell, u_flash, u_time, u_seed;
void main() {
    vec2 p = v_local;
    float r = length(p), a = atan(p.y, p.x);
    vec2 way = p / max(r, 1e-4);
    float window = 1.0 - smoothstep(2.2, 3.2, r);
    vec3 c = vec3(0.0);
    vec3 glow = vec3(1.0, 0.90, 0.78);
    if (u_kind == 0) {
        float knots = fbm(vec3(way * 2.4, u_seed + r * 0.6), 5);
        float fine = fbm(vec3(p * 5.0 / max(u_shell, 0.2), u_seed + 4.0 - u_time * 0.15), 5);
        float shell = u_shell * (0.70 + 0.55 * knots);
        float wall = exp(-sq((r - shell) / (0.05 + 0.10 * u_shell)));
        float inner = smoothstep(shell, shell * 0.2, r);
        vec3 tint = mix(vec3(1.0, 0.36, 0.12), vec3(0.25, 0.60, 1.0), smoothstep(0.35, 0.65, fine));
        c += (wall * 1.5 * tint + inner * 0.40 * vec3(1.0, 0.30, 0.38)) * pow(fine * 1.7, 2.2) * u_power;
        c += exp(-sq((r - u_shell * 1.35) / 0.03)) * vec3(0.4, 0.7, 1.0) * 0.35 * u_power * u_power; // shock front
    } else if (u_kind == 1) {
        float ray = pow(noise(vec3(way * 7.0, u_seed + u_time * 0.3)), 3.0);
        c += vec3(0.55, 1.0, 0.70) * exp(-sq((r - u_shell) / 0.10)) * (0.25 + ray * 1.6) * u_power * step(0.01, u_shell);
        c += vec3(1.0, 0.80, 0.42) * ray * exp(-r * 2.0) * 1.8 * u_power;
        glow = vec3(1.0, 0.95, 0.70);
    } else if (u_kind == 2) {
        float turn = a * 2.0 + log(max(r, 0.02)) * 4.5 - u_time * 4.0;
        float arms = pow(0.5 + 0.5 * sin(turn), 3.0) * (0.35 + fbm(vec3(p * 4.0, u_time * 0.5), 4));
        c += mix(vec3(0.70, 0.30, 1.0), vec3(0.15, 0.75, 1.0), smoothstep(0.1, 1.0, r)) * arms * exp(-r * r * 1.1) * 0.75 * u_power;
        c += vec3(0.8, 0.9, 1.0) * exp(-r * r * 60.0) * u_power;
    } else {
        c += mix(vec3(1.0, 0.25, 0.10), vec3(0.65, 0.95, 1.0), u_power * u_power) * exp(-r * r * 2.6) * u_power * 1.1;
    }
    float spikes = exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 1.4) + exp(-abs(p.x) * 22.0) * exp(-abs(p.y) * 1.9);
    c += glow * u_flash * (exp(-r * r * 7.0) * 2.6 + exp(-r * r * 1.1) * 0.55 + spikes * 0.8) * window;
    color = vec4(c * window, 0.0);
}`;

/** A shot or beam from u_from to u_to, which narrows toward the distance */
export const BOLT_FRAGMENT = `${HEADER}${NOISE}
out vec4 color;
uniform vec2 u_resolution, u_from, u_to;
uniform float u_width, u_power, u_time;
uniform int u_beam;
uniform vec3 u_tint;
void main() {
    vec2 p = gl_FragCoord.xy - u_resolution * 0.5;
    vec2 path = u_to - u_from;
    float along = clamp(dot(p - u_from, path) / max(dot(path, path), 1.0), 0.0, 1.0);
    float away = length(p - u_from - path * along);
    float width = u_beam == 1 ? mix(u_width, u_width * 0.12 + 0.8, along) : u_width * mix(0.15, 1.0, along);
    float flicker = u_beam == 1 ? 0.75 + 0.5 * noise(vec3(along * 9.0 - u_time * 22.0, u_time * 13.0, 0.0)) : along * along;
    float x = away / width;
    vec3 c = (vec3(1.0) * exp(-x * x * 5.0) * 2.4 + u_tint * exp(-x * 1.5) * 1.3) * flicker;
    float head = length(p - u_to) / width;
    c += (vec3(1.0) * exp(-head * head * 2.0) * 3.0 + u_tint * exp(-head * 0.9) * 1.1);
    color = vec4(c * u_power, 0.0);
}`;
