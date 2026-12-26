// GLSL programs for looking up from the ground: the air by day and night, and what surrounds the Sun during an eclipse.
// Camera axes: x right, y up, z forward.
import { HEADER, NOISE } from './shaders.js';

/** Takes away the light of stars that the bright air outshines. Blended so that only alpha counts. */
export const DIM_FRAGMENT = `${HEADER}
out vec4 color;
uniform float u_pass; // share of light that stays
void main() { color = vec4(0.0, 0.0, 0.0, u_pass); }`;

/** Light of the air itself, which lies in front of everything, and the dark ground below the horizon */
export const AIR_FRAGMENT = `${HEADER}${NOISE}
out vec4 color;
uniform vec2 u_resolution;
uniform float u_focal;
uniform vec3 u_zenith, u_eastward, u_sun; // directions in camera axes
uniform float u_light;    // brightness of the air as the eye sees it: 0 at night, 1 by day
uniform float u_visible;  // part of the Sun that is not covered
uniform float u_sheer;    // how much shines through the ground
uniform float u_filter;   // share of the daylight that shows, less in a telescope with a solar filter
void main() {
    vec3 ray = normalize(vec3((gl_FragCoord.xy - u_resolution * 0.5) / u_focal, 1.0));
    float height = dot(ray, u_zenith), low = dot(u_sun, u_zenith), toSun = dot(ray, u_sun);
    vec3 north = cross(u_zenith, u_eastward);
    vec2 around = normalize(vec2(dot(ray, u_eastward), dot(ray, north)) + 1e-6);

    vec3 air = mix(vec3(0.36, 0.52, 0.78), vec3(0.055, 0.17, 0.52), pow(clamp(height, 0.0, 1.0), 0.45));
    float dusk = 1.0 - smoothstep(-0.02, 0.22, low);
    float facing = pow(max(toSun * 0.5 + 0.5, 0.0), 3.0);
    air = mix(air, vec3(1.0, 0.42, 0.14), dusk * facing * exp(-max(height, 0.0) * 5.0) * 0.85);
    // In the shadow of the Moon there is daylight all around the horizon
    float shadow = 1.0 - smoothstep(0.0, 0.03, u_visible);
    air = mix(air, vec3(0.05, 0.09, 0.26), shadow * 0.6 * smoothstep(0.0, 0.3, height));
    air = mix(air, vec3(1.0, 0.50, 0.22) * 2.2, shadow * exp(-max(height, 0.0) * 9.0) * 0.8);
    vec3 light = air * u_light * u_light * u_light * 0.36 * u_filter;
    // Afterglow above the place where the Sun has set
    light += mix(vec3(1.0, 0.36, 0.10), vec3(0.35, 0.22, 0.55), clamp(height * 3.5, 0.0, 1.0)) * facing * exp(-max(height, 0.0) * 6.5)
        * smoothstep(-0.30, -0.06, low) * (1.0 - smoothstep(-0.02, 0.10, low)) * 0.42;
    float away = acos(clamp(toSun, -1.0, 1.0));
    light += vec3(1.0, 0.93, 0.80) * exp(-away * 7.0) * 0.16 * u_filter * u_filter * u_visible * smoothstep(-0.05, 0.1, low);

    // Hills and trees as a dark outline
    float hills = 0.012 * fbm(vec3(around * 3.0, 2.0), 5) + 0.006 * fbm(vec3(around * 40.0, 7.0), 4) - 0.004;
    float soft = 1.5 / u_focal;
    float ground = 1.0 - smoothstep(hills - soft, hills + soft, height);
    vec3 soil = vec3(0.010, 0.016, 0.014) * (0.25 + 2.0 * u_light * u_light);
    color = vec4(mix(light, soil, ground), 1.0 - ground * (1.0 - u_sheer));
}`;

/**
 * Corona, prominences, Baily's beads and the diamond ring. Adds light around the edge of whatever covers the Sun.
 * Positions are in pixels from the middle.
 */
export const ECLIPSE_FRAGMENT = `${HEADER}${NOISE}
out vec4 color;
uniform vec2 u_resolution, u_sunAt, u_frontAt, u_pole; // pole: direction of the Sun's north on the screen
uniform float u_sunSize, u_frontSize, u_visible, u_time;
uniform float u_activity; // 0 to 1 over the 11 years of the Sun's cycle: many streamers when active
uniform float u_seed;
void main() {
    vec2 pixel = gl_FragCoord.xy - u_resolution * 0.5;
    vec2 p = (pixel - u_sunAt) / u_sunSize;
    float r = length(p);
    vec2 side = p / max(r, 1e-4);
    vec2 q = vec2(dot(side, vec2(u_pole.y, -u_pole.x)), dot(side, u_pole)); // x: along the equator, y: to the pole
    float edge = length(pixel - u_frontAt) - u_frontSize; // px outside what covers the Sun
    float open = smoothstep(-0.7, 0.7, edge);
    vec3 light = vec3(0.0);

    // Corona: visible once the disc of the Sun is almost gone
    float dark = 1.0 - smoothstep(0.0, 0.012, u_visible);
    float height = max(r - 1.0, 0.0);
    if (dark > 0.0) {
        float belt = mix(pow(abs(q.x), 1.6), 1.0, 0.25 + 0.65 * u_activity);
        float broad = noise(vec3(q * mix(1.7, 3.0, u_activity), u_seed));
        float reach = belt * (0.35 + 1.3 * smoothstep(0.25, 0.85, broad));
        // Fine threads that fan out: straight at the poles, bent inside the great streamers
        vec2 bent = normalize(q + vec2(0.0, 0.06 * sin(height * 1.6 + broad * 5.0)) * belt);
        float threads = fbm(vec3(bent * 11.0, u_seed + height * 0.35), 5);
        float fine = fbm(vec3(bent * 34.0, u_seed * 2.0 + height * 0.5), 4);
        float plumes = 0.45 + 0.75 * threads + 0.45 * (fine - 0.5);
        float inner = 1.3 * exp(-height * 10.0) + 0.38 * exp(-height * 3.8);
        float outer = 0.27 * reach * exp(-height * mix(2.2, 0.75, clamp(reach, 0.0, 1.0)));
        float glow = inner * (0.7 + 0.5 * plumes) + outer * plumes * plumes * 1.5;
        glow += 0.018 / (1.0 + height * height * 0.8);
        light += mix(vec3(1.0, 0.97, 0.93), vec3(0.72, 0.84, 1.0), clamp(height * 0.9, 0.0, 1.0)) * glow * dark;
    }
    // The red layer above the surface and flames that rise from it
    float early = 1.0 - smoothstep(0.0, 0.03, u_visible);
    float flames = smoothstep(0.60, 0.86, noise(vec3(side * 4.3, u_seed * 3.0))) * (0.4 + 0.8 * fbm(vec3(p * 26.0, u_time * 0.02), 4));
    float tall = 0.012 + 0.085 * flames;
    float red = smoothstep(tall, tall * 0.35, height) * step(0.985, r) * (0.55 + 2.4 * flames);
    light += vec3(1.0, 0.20, 0.26) * red * 1.6 * early;
    light *= open;

    // Sunlight through valleys at the edge of the Moon
    vec2 rim = normalize(pixel - u_frontAt);
    float valley = max(0.0, noise(vec3(rim * 38.0, 4.0)) * 0.7 + noise(vec3(rim * 110.0, 9.0)) * 0.5 - 0.42) * 0.010 * u_frontSize;
    float bead = smoothstep(-valley - 0.6, -valley + 0.6, edge) * (1.0 - open) * (1.0 - smoothstep(0.995, 1.0, r));
    light += vec3(1.0, 0.95, 0.85) * bead * 5.0 * early;

    // The last bit of the Sun outshines everything: the diamond ring
    float spark = pow(clamp(u_visible, 0.0, 1.0), 0.16) * (1.0 - smoothstep(0.004, 0.07, u_visible));
    if (spark > 0.0) {
        vec2 toward = normalize(u_sunAt - u_frontAt + 1e-5);
        vec2 s = p - toward;
        float d = length(s);
        float spikes = exp(-abs(s.x) * 26.0 - abs(s.y) * 2.6) + exp(-abs(s.y) * 26.0 - abs(s.x) * 2.6);
        light += vec3(1.0, 0.95, 0.86) * spark * (7.0 * exp(-d * d * 120.0) + 1.5 * exp(-d * 6.0) + 0.16 / (1.0 + d * d * 6.0) + 1.3 * spikes);
    }
    color = vec4(light, 0.0);
}`;
