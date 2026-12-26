// GLSL programs for SkyRenderer. Colours are linear light; the final pass maps them to the screen.
// Every program writes premultiplied alpha: light that adds up (glow, stars) has alpha 0.

const HEADER = `#version 300 es
precision highp float;
precision highp int;
float sq(float x) { return x * x; } // pow() is undefined for negative numbers
`;

const NOISE = `
float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
        f.z);
}
float fbm(vec3 p, int octaves) {
    float sum = 0.0, amplitude = 0.5;
    for (int i = 0; i < octaves; i++) {
        sum += amplitude * noise(p);
        p = p * 2.03 + 17.1;
        amplitude *= 0.5;
    }
    return sum;
}
`;

const SKY_LOOKUP = `
uniform sampler2D u_milkyWay;
uniform float u_zoom;
vec3 skyColor(vec3 d) {
    vec2 uv = vec2(atan(d.y, d.x) / 6.2831853, asin(clamp(d.z, -1.0, 1.0)) / 3.1415927 + 0.5);
    vec3 c = textureLod(u_milkyWay, uv, 0.0).rgb;
    // Stored as a square root to keep detail in dark areas. Dimmed close up, so objects stand out.
    return c * c * mix(1.0, 0.13, smoothstep(2.0, 30.0, u_zoom));
}
`;

/** Covers the screen with one triangle */
export const FULLSCREEN_VERTEX = `${HEADER}
out vec2 v_uv;
void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    v_uv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Paints the Milky Way once into a map of the whole sky */
export const MILKY_WAY = `${HEADER}${NOISE}
in vec2 v_uv;
out vec4 color;
const mat3 TO_GALACTIC = mat3(
    -0.0548755604, 0.4941094279, -0.8676661490,
    -0.8734370902, -0.4448296300, -0.1980763734,
    -0.4838350155, 0.7469822445, 0.4559837762);
vec3 direction(float raHours, float dec) {
    float a = raHours * 0.2617993878, d = radians(dec);
    return vec3(cos(d) * cos(a), cos(d) * sin(a), sin(d));
}
void main() {
    float ra = v_uv.x * 6.2831853, dec = (v_uv.y - 0.5) * 3.1415927;
    vec3 d = vec3(cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec));
    vec3 g = TO_GALACTIC * d;
    float b = asin(clamp(g.z, -1.0, 1.0));
    float center = 0.5 + 0.5 * g.x; // 1 toward the center of the galaxy

    vec3 warp = vec3(fbm(g * 3.0, 4), fbm(g * 3.0 + 9.2, 4), fbm(g * 3.0 + 4.7, 4)) - 0.5;
    float clouds = fbm(g * 7.0 + warp * 2.5, 6);
    float fine = fbm(g * 26.0 + warp * 5.0, 5);

    float width = mix(0.10, 0.19, center * center) * (0.75 + 0.7 * clouds);
    float bend = b + (clouds - 0.5) * 0.06;
    float band = exp(-pow(abs(bend) / width, 1.5));
    float bulge = exp(-dot(vec2(acos(clamp(g.x, -1.0, 1.0)) * 0.9, b * 1.7), vec2(acos(clamp(g.x, -1.0, 1.0)) * 0.9, b * 1.7)) * 9.0);

    float brightness = band * mix(0.20, 0.75, pow(center, 1.5)) * (0.35 + 1.3 * clouds) * (0.7 + 0.6 * fine);
    brightness += bulge * 0.75 * (0.6 + 0.6 * fine);

    // Dust lanes, strongest close to the plane and toward the center
    float ridge = 1.0 - abs(2.0 * fbm(g * 5.0 + warp * 3.5 + 21.0, 6) - 1.0);
    float lane = smoothstep(0.60, 0.95, ridge + 0.22 * fine);
    float nearPlane = exp(-sq(abs(b + 0.02 - warp.x * 0.12) / 0.085));
    float dust = clamp(lane * nearPlane * (0.6 + center) * 1.25, 0.0, 0.94);

    vec3 cool = vec3(0.42, 0.55, 1.0), warm = vec3(1.0, 0.74, 0.46);
    vec3 tint = mix(cool, warm, clamp(center * 0.85 + bulge * 0.5 - 0.1, 0.0, 1.0));
    vec3 light = brightness * tint;
    light *= mix(vec3(1.0), vec3(0.32, 0.16, 0.10), dust);

    // Pink hydrogen clouds along the plane
    float hydrogen = smoothstep(0.62, 0.82, fbm(g * 11.0 + 40.0, 4)) * exp(-sq(b / 0.06));
    light += hydrogen * vec3(0.55, 0.10, 0.22) * 0.45;

    // Magellanic clouds
    float lmc = acos(clamp(dot(d, direction(5.39, -69.75)), -1.0, 1.0));
    float smc = acos(clamp(dot(d, direction(0.877, -72.8)), -1.0, 1.0));
    float mottled = 0.4 + 1.1 * fbm(d * 30.0, 5);
    light += (exp(-sq(lmc / 0.065)) * 0.35 + exp(-sq(smc / 0.035)) * 0.25) * mottled * vec3(0.7, 0.8, 1.0);

    // Faint colour in the empty sky
    float haze = fbm(d * 2.2 + 3.0, 5);
    light += vec3(0.010, 0.013, 0.040) * (0.5 + haze) + vec3(0.030, 0.006, 0.040) * pow(haze, 4.0);

    color = vec4(sqrt(clamp(light * 0.42, 0.0, 1.0)), 1.0);
}`;

/** The sky behind everything: Milky Way inside the visible hemisphere, glowing rim around it */
export const BACKGROUND = `${HEADER}${SKY_LOOKUP}${NOISE}
in vec2 v_uv;
out vec4 color;
uniform vec2 u_resolution;
uniform float u_scale, u_time;
uniform vec3 u_center, u_east, u_north;
uniform vec4 u_meteor; // start and end in pixels from the middle
uniform float u_meteorAge;
void main() {
    vec2 pixel = (v_uv - 0.5) * u_resolution;
    vec2 q = pixel / u_scale;
    float r2 = dot(q, q), r = sqrt(r2);
    float z = (1.0 - r2) / (1.0 + r2);
    vec3 d = normalize(u_center * z - u_east * q.x * (1.0 + z) + u_north * q.y * (1.0 + z));
    float edge = 1.5 / u_scale;
    float inside = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, r);

    vec3 sky = skyColor(d);
    // Finer structure than the map holds, visible once zoomed in
    float detail = smoothstep(2000.0, 8000.0, u_scale);
    if (detail > 0.0) sky *= mix(1.0, 0.55 + 0.9 * fbm(d * 160.0, 4), detail);
    // Glass sphere shading
    float rim = smoothstep(0.72, 1.0, r) * inside;
    sky *= 1.0 - 0.45 * rim;
    sky += vec3(0.02, 0.06, 0.17) * pow(rim, 4.0);

    float outsideDistance = max(0.0, r - 1.0);
    vec3 halo = vec3(0.05, 0.16, 0.50) * exp(-outsideDistance * 26.0) * 0.45
              + vec3(0.03, 0.05, 0.16) * exp(-outsideDistance * 4.5) * 0.35;
    float line = exp(-sq((r - 1.0) / (2.2 / u_scale)));
    vec3 result = mix(vec3(0.0010, 0.0013, 0.0035) + halo, sky, inside) + line * vec3(0.10, 0.28, 0.75) * 0.45;

    if (u_meteorAge >= 0.0) {
        vec2 path = u_meteor.zw - u_meteor.xy;
        float along = dot(pixel - u_meteor.xy, path) / dot(path, path);
        float across = length(pixel - u_meteor.xy - path * along);
        float head = u_meteorAge * 1.3;
        float tail = smoothstep(head - 0.35, head, along) * step(along, head) * step(0.0, along) * step(along, 1.0);
        result += vec3(0.8, 0.95, 1.0) * tail * tail * exp(-across * across * 0.25) * 2.5 * inside * (1.0 - u_meteorAge);
    }
    color = vec4(result, 1.0);
}`;

/** Projects a sky direction the same way as CoordinateUtils.createProjector */
const PROJECT = `
uniform vec2 u_resolution;
uniform float u_scale;
uniform vec3 u_center, u_east, u_north;
vec3 project(vec3 d) { // xy: pixels from the middle, z: positive when in front
    float z = dot(d, u_center);
    return vec3(vec2(-dot(d, u_east), dot(d, u_north)) * u_scale / (1.0 + max(z, -0.9)), z);
}
`;

export const STAR_VERTEX = `${HEADER}${PROJECT}
layout(location = 0) in vec3 a_direction;
layout(location = 1) in vec2 a_light; // magnitude, B-V colour
uniform float u_time, u_ratio, u_zoom, u_twinkle;
out vec3 v_color;
out float v_radius, v_core, v_spikes;
vec3 temperature(float bv) {
    vec3 blue = vec3(0.45, 0.62, 1.0), white = vec3(1.0, 0.96, 0.92);
    vec3 yellow = vec3(1.0, 0.80, 0.50), red = vec3(1.0, 0.46, 0.20);
    if (bv < 0.35) return mix(blue, white, smoothstep(-0.25, 0.35, bv));
    if (bv < 0.95) return mix(white, yellow, smoothstep(0.35, 0.95, bv));
    return mix(yellow, red, smoothstep(0.95, 1.8, bv));
}
void main() {
    vec3 p = project(a_direction);
    // A small map, as on a phone, would be crowded with faint stars
    float mag = a_light.x + 0.8 * max(0.0, log2(400.0 * u_ratio * u_zoom / u_scale));
    float seed = fract(sin(float(gl_VertexID) * 12.9898) * 43758.5453);
    // Zooming in collects more light, like a larger telescope
    float reach = 1.35 * log2(max(u_zoom, 0.5));
    float flux = pow(10.0, -0.4 * (mag - 2.6 - min(reach, 5.0) * 0.62));
    float edge = smoothstep(0.0, 0.10, p.z);
    float strength = 0.05 + 0.22 * (1.0 - smoothstep(0.0, 0.8, p.z)); // more air near the edge
    float wave = sin(u_time * (2.0 + 5.0 * seed) + seed * 50.0) * sin(u_time * (1.3 + 3.0 * seed) + seed * 90.0);
    flux *= 1.0 + u_twinkle * strength * 2.2 * wave;

    float bright = clamp(flux, 0.0, 14.0);
    v_core = (0.75 + 0.42 * pow(bright, 0.42)) * u_ratio;
    v_radius = v_core * (3.0 + 5.0 * smoothstep(0.8, 6.0, bright));
    v_spikes = smoothstep(2.0, 9.0, bright);
    v_radius *= 1.0 + 1.3 * v_spikes;
    v_color = temperature(a_light.y) * min(flux, 1.0 + 0.55 * pow(max(flux - 1.0, 0.0), 0.6) + step(flux, 1.0) * flux) * edge * 1.6;
    gl_PointSize = v_radius * 2.0 + 2.0;
    gl_Position = p.z > 0.0 ? vec4(p.xy * 2.0 / u_resolution, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const STAR_FRAGMENT = `${HEADER}
in vec3 v_color;
in float v_radius, v_core, v_spikes;
out vec4 color;
void main() {
    vec2 p = (gl_PointCoord - 0.5) * (v_radius * 2.0 + 2.0);
    float r = length(p) / v_core;
    float fade = 1.0 - smoothstep(0.6, 1.0, length(p) / (v_radius + 1.0));
    float light = exp(-r * r * 1.1) + 0.05 * v_spikes / (0.35 + r * r * 0.35);
    vec2 a = abs(p) / v_core;
    light += v_spikes * 0.30 * (exp(-a.y * 2.6 - a.x * 0.42) + exp(-a.x * 2.6 - a.y * 0.42));
    vec3 c = mix(v_color, vec3(dot(v_color, vec3(0.4))), exp(-r * r * 2.5) * 0.55 * smoothstep(0.7, 2.0, v_color.r + v_color.b));
    color = vec4(c * light * fade, 0.0);
}`;

/** A square around one object; v_local is measured in object radii */
export const SPRITE_VERTEX = `${HEADER}
uniform vec2 u_resolution, u_position;
uniform float u_radius, u_extent;
out vec2 v_local;
void main() {
    vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
    v_local = corner * u_extent;
    gl_Position = vec4((u_position + v_local * u_radius) * 2.0 / u_resolution, 0.0, 1.0);
}`;

/** Sun, Moon and planets as lit spheres. u_kind follows BODY_KINDS in SkyRenderer. */
export const BODY = `${HEADER}${NOISE}
in vec2 v_local;
out vec4 color;
uniform int u_kind;
uniform vec3 u_light, u_tint; // light direction: x right, y up, z toward the viewer
uniform float u_time, u_radius;

vec3 turn(vec3 n, float tilt, float spin) {
    n.xy = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * n.xy;
    n.xz = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * n.xz;
    return n;
}
float craters(vec3 p) {
    vec3 cell = floor(p), f = fract(p);
    float shade = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
        vec3 o = vec3(x, y, z), id = cell + o;
        vec3 at = o + vec3(hash(id), hash(id + 7.7), hash(id + 3.3)) - f;
        float size = 0.18 + 0.30 * hash(id + 1.1), r = length(at) / size;
        shade += (smoothstep(1.25, 1.0, r) - 1.5 * smoothstep(1.0, 0.7, r)) * hash(id + 5.5);
    }
    return shade;
}
vec3 surface(vec3 n) {
    float spin = u_time * 0.05;
    if (u_kind == 1) { // Moon always shows the same side
        float seas = smoothstep(0.46, 0.62, fbm(n * 1.9 + 4.2, 5));
        float rays = fbm(n * 14.0, 4);
        return vec3(0.62, 0.60, 0.57) * (mix(1.0, 0.42, seas) + 0.10 * craters(n * 5.0) + 0.07 * craters(n * 11.0) + 0.25 * (rays - 0.5));
    }
    if (u_kind == 2) { // Mercury
        n = turn(n, 0.0, spin);
        return vec3(0.52, 0.45, 0.38) * (0.75 + 0.5 * fbm(n * 5.0, 5) + 0.12 * craters(n * 6.0) + 0.08 * craters(n * 13.0));
    }
    if (u_kind == 3) { // Venus: thick swirling cloud
        n = turn(n, 0.05, spin);
        float swirl = fbm(vec3(n.x, n.y * 3.2, n.z) * 1.8 + fbm(n * 2.5, 4) * 1.3, 5);
        return mix(vec3(0.86, 0.56, 0.24), vec3(1.0, 0.90, 0.66), smoothstep(0.3, 0.7, swirl));
    }
    if (u_kind == 4) { // Mars
        n = turn(n, 0.44, spin);
        float land = fbm(n * 2.4 + 1.7, 6);
        vec3 c = mix(vec3(0.36, 0.13, 0.06), vec3(0.88, 0.37, 0.15), smoothstep(0.38, 0.60, land));
        float ice = smoothstep(0.87, 0.92, abs(n.y) + 0.05 * (land - 0.5));
        return mix(c, vec3(0.95, 0.93, 0.92), ice);
    }
    if (u_kind == 5) { // Jupiter
        n = turn(n, 0.05, spin * 2.0);
        float flow = fbm(vec3(n.x * 3.0, n.y * 11.0, n.z * 3.0), 5) - 0.5;
        float y = n.y + flow * 0.10;
        float bands = 0.5 + 0.5 * sin(y * 21.0 + 0.6 * sin(y * 9.0));
        vec3 c = mix(vec3(0.46, 0.21, 0.09), vec3(0.93, 0.76, 0.54), smoothstep(0.15, 0.75, bands));
        c = mix(c, vec3(0.56, 0.50, 0.47), smoothstep(0.65, 0.95, abs(n.y)));
        vec2 spot = vec2(n.x / 0.24, (n.y + 0.36) / 0.12);
        float red = exp(-pow(dot(spot, spot), 1.6)) * step(0.0, n.z);
        return mix(c, vec3(0.80, 0.26, 0.12), red * 0.9);
    }
    if (u_kind == 6) { // Saturn
        // Same axis as the rings below: leaning sideways and toward us
        n = turn(n, -0.35, 0.0);
        n.yz = vec2(n.y * 0.9075 + n.z * 0.42, n.z * 0.9075 - n.y * 0.42);
        n = turn(n, 0.0, spin * 2.0);
        float y = n.y + (fbm(vec3(n.x * 2.0, n.y * 8.0, n.z * 2.0), 4) - 0.5) * 0.05;
        return mix(vec3(0.60, 0.40, 0.19), vec3(0.98, 0.78, 0.48), 0.5 + 0.5 * sin(y * 24.0));
    }
    if (u_kind == 7) return mix(vec3(0.42, 0.80, 0.86), vec3(0.72, 0.95, 0.96), smoothstep(0.1, 0.9, n.x * 0.9 + 0.3)); // Uranus
    n = turn(n, 0.45, spin); // Neptune
    float cloud = fbm(vec3(n.x * 2.0, n.y * 9.0, n.z * 2.0) + 3.0, 5);
    return mix(vec3(0.07, 0.17, 0.62), vec3(0.30, 0.50, 1.0), smoothstep(0.3, 0.7, cloud)) + smoothstep(0.66, 0.78, cloud) * 0.5;
}

void main() {
    vec2 p = v_local;
    float r = length(p);
    float pixel = 1.0 / u_radius;

    if (u_kind == 0) { // Sun
        float disc = 1.0 - smoothstep(1.0 - pixel, 1.0 + pixel, r);
        vec3 light = vec3(0.0);
        if (r < 1.0 + pixel) {
            vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
            vec3 m = turn(n, 0.12, u_time * 0.03);
            float grain = fbm(m * 7.0 + u_time * 0.06, 5), cells = fbm(m * 24.0 - u_time * 0.10, 3);
            float spots = smoothstep(0.70, 0.78, fbm(m * 3.4 + 8.0, 4));
            light = mix(vec3(1.0, 0.22, 0.02), vec3(1.0, 0.50, 0.11), 0.35 + 0.65 * n.z) * (1.3 + 1.6 * grain * cells * 2.0);
            light *= (0.45 + 0.75 * n.z) * (1.0 - 0.75 * spots) * mix(1.5, 0.36, smoothstep(8.0, 60.0, u_radius));
        }
        float a = atan(p.y, p.x);
        vec3 ring = vec3(cos(a), sin(a), 0.0);
        float rays = 0.55 + 0.9 * fbm(ring * 3.0 + vec3(0, 0, r * 0.7 - u_time * 0.10), 5);
        float outside = max(r - 1.0, 0.0);
        float corona = (exp(-outside * 3.4) * 0.85 + 0.10 / (1.0 + outside * outside * 7.0)) * rays;
        corona *= 1.0 - smoothstep(3.0, 6.0, r);
        vec3 glow = mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.32, 0.08), clamp(outside, 0.0, 1.0)) * corona;
        color = vec4(light * disc + glow * (1.0 - disc), disc);
        return;
    }

    vec3 L = normalize(u_light);
    float disc = 1.0 - smoothstep(1.0 - pixel, 1.0 + pixel, r);
    vec3 n = vec3(p / max(r, 1.0), sqrt(max(0.0, 1.0 - r * r)));
    float day = dot(n, L);
    bool airless = u_kind <= 2;
    float lit = airless ? pow(max(day, 0.0), 0.7) : smoothstep(-0.12, 1.0, day);
    vec3 albedo = surface(n);
    // Tiny discs lose their detail; keep them bright so planets stand out from the stars
    float boost = mix(1.7, 0.48, smoothstep(5.0, 40.0, u_radius));
    vec3 light = albedo * (lit * boost + 0.012);
    if (!airless) {
        vec3 air = u_kind == 4 ? vec3(0.95, 0.55, 0.38) : u_tint;
        light += air * pow(max(0.0, 1.0 - n.z), 3.0) * lit * 0.55;
    }
    float alpha = disc;

    if (u_kind == 6) { // Saturn's rings, tilted toward us
        const float TILT = 0.42; // sine of the opening angle
        vec2 q = turn(vec3(p, 0.0), -0.35, 0.0).xy;
        vec2 plane = vec2(q.x, q.y / TILT);
        float d = length(plane);
        float shape = smoothstep(1.24, 1.28, d) * (1.0 - smoothstep(2.26, 2.30, d));
        float grooves = 0.62 + 0.38 * noise(vec3(d * 42.0, 1.0, 1.0)) + 0.18 * (noise(vec3(d * 130.0, 5.0, 2.0)) - 0.5);
        float cassini = 1.0 - 0.92 * smoothstep(0.035, 0.02, abs(d - 1.98));
        float inner = mix(0.35, 1.0, smoothstep(1.30, 1.56, d));
        float density = shape * grooves * cassini * inner;
        // The planet's shadow falls on the rings opposite the Sun
        vec3 at = vec3(p, -q.y / TILT * sqrt(1.0 - TILT * TILT));
        float behind = dot(at, L);
        float shadow = behind < 0.0 ? smoothstep(0.92, 1.05, length(at - L * behind)) : 1.0;
        vec3 ring = vec3(0.95, 0.74, 0.50) * density * (0.10 + 0.90 * shadow) * mix(1.1, 0.55, smoothstep(5.0, 40.0, u_radius));
        bool front = q.y < 0.0;
        // Rings also shade a band on the globe
        light *= 1.0 - 0.45 * smoothstep(0.10, 0.02, abs(q.y - 0.17 * sqrt(max(0.0, 1.0 - q.x * q.x)))) * disc;
        if (front) {
            light = mix(light * disc, ring / max(density, 0.001), density * 0.92);
            alpha = max(disc, density * 0.92);
            if (disc < 0.01) light = ring;
        } else {
            light = light * disc + ring * (1.0 - disc);
            alpha = max(disc, density * 0.92 * (1.0 - disc));
        }
    } else {
        light *= disc;
    }
    // Soft shine around the disc
    float shine = exp(-max(r - 1.0, 0.0) * 3.5) * (1.0 - disc) * (1.0 - smoothstep(1.8, 2.5, r));
    vec3 aura = u_tint * shine * mix(0.32, 0.05, smoothstep(6.0, 40.0, u_radius));
    color = vec4(light + aura * (1.0 - alpha), alpha);
}`;

/** Galaxies, nebulae and star clusters. u_kind follows DEEP_SKY_KINDS in SkyRenderer. */
export const DEEP_SKY = `${HEADER}${NOISE}
in vec2 v_local;
out vec4 color;
uniform int u_kind;
uniform float u_seed, u_time, u_radius, u_flat, u_angle;

float starLayer(vec2 p, float cells, float density, float spread) {
    vec2 grid = p * cells, id = floor(grid);
    float light = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
        vec2 c = id + vec2(x, y);
        vec3 k = vec3(c, u_seed);
        vec2 at = c + vec2(hash(k), hash(k + 3.1));
        float keep = density * exp(-dot(at / cells, at / cells) * spread);
        if (hash(k + 6.2) > keep) continue;
        float size = max(0.05, 1.3 * cells / u_radius);
        vec2 off = (grid - at) / size;
        light += exp(-dot(off, off)) * (0.35 + 1.4 * pow(hash(k + 9.3), 4.0)) * min(1.0, 0.3 * u_radius / cells * 0.11);
    }
    return light;
}

void main() {
    vec2 p = v_local;
    float r = length(p);
    float fade = 1.0 - smoothstep(1.1, 1.9, r);
    if (fade <= 0.0) discard;
    float detail = smoothstep(4.0, 22.0, u_radius);
    vec3 seed = vec3(u_seed * 13.7, u_seed * 5.1, u_seed);
    vec3 light = vec3(0.0);
    float alpha = 0.0;

    if (u_kind == 0) { // Galaxy
        float c = cos(u_angle), s = sin(u_angle);
        vec2 q = mat2(c, -s, s, c) * p;
        q.y /= u_flat;
        float d = length(q), a = atan(q.y, q.x);
        float edgeOn = 1.0 - smoothstep(0.15, 0.4, u_flat);
        float wind = a * 2.0 - 5.5 * log(max(d, 0.04)) + u_seed + (fbm(vec3(q * 3.0, u_seed), 4) - 0.5) * 2.4;
        float arms = pow(max(0.0, 0.5 + 0.5 * cos(wind)), 2.2);
        arms = mix(0.45, arms, detail * (1.0 - edgeOn));
        float disk = exp(-d * 2.7);
        float mottled = 0.35 + 1.3 * fbm(vec3(q * 7.0, u_seed + 2.0), 5);
        vec3 armColor = mix(vec3(0.42, 0.60, 1.0), vec3(1.0, 0.80, 0.58), exp(-d * 3.2));
        light = armColor * disk * (0.25 + 1.25 * arms) * mottled * 1.7;
        float knots = smoothstep(0.60, 0.75, fbm(vec3(q * 11.0, u_seed + 7.0), 4)) * arms * disk;
        light += vec3(1.0, 0.25, 0.42) * knots * 1.6 * detail;
        float lane = smoothstep(0.55, 0.9, 0.5 + 0.5 * cos(wind + 1.1)) * smoothstep(0.08, 0.3, d) * detail;
        light *= 1.0 - 0.6 * lane * (1.0 - edgeOn);
        vec2 bulge = q * vec2(1.0, mix(1.0, u_flat * 1.8, edgeOn));
        light += vec3(1.0, 0.82, 0.58) * exp(-dot(bulge, bulge) * 26.0) * 1.9;
        light *= 1.0 - 0.8 * edgeOn * detail * exp(-sq((q.y + 0.12) * 5.0)) * smoothstep(1.2, 0.5, d);
    } else if (u_kind == 1) { // Glowing gas cloud
        vec3 q = vec3(p * 1.5, u_time * 0.012) + seed;
        vec3 w = vec3(fbm(q, 5), fbm(q + 5.2, 5), fbm(q + 9.1, 5));
        float gas = fbm(q + w * 2.6, 6);
        float shape = exp(-r * r * 2.1) * smoothstep(0.28, 0.72, gas + 0.22 * (1.0 - r));
        float filaments = pow(max(0.0, 1.0 - abs(2.0 * fbm(q * 1.7 + w * 3.0, 5) - 1.0)), 5.0);
        vec3 red = vec3(1.0, 0.16, 0.26), teal = vec3(0.16, 0.72, 0.82), violet = vec3(0.45, 0.26, 1.0);
        vec3 tint = mix(mix(red, violet, smoothstep(0.42, 0.66, w.y)), teal, exp(-r * r * 6.0) * 0.85 * smoothstep(0.35, 0.6, w.x));
        light = tint * shape * (0.35 + 1.9 * filaments) * 1.15;
        light += vec3(1.0, 0.85, 0.80) * exp(-r * r * 30.0) * 0.30;
        light *= 1.0 - 0.75 * smoothstep(0.52, 0.68, fbm(q * 1.3 + 31.0, 5)) * detail;
        light += vec3(0.8, 0.9, 1.0) * starLayer(p, 9.0, 0.35, 2.5) * detail;
    } else if (u_kind == 2) { // Shell thrown off by a dying star
        float bump = 0.16 * (fbm(vec3(p * 3.0, u_seed), 4) - 0.5);
        float d = r * (1.0 + bump) * (1.0 + 0.12 * cos(2.0 * (atan(p.y, p.x) - u_angle)));
        float shell = exp(-sq((d - 0.62) * 5.5));
        float strands = 0.55 + 0.9 * fbm(vec3(p * 9.0, u_seed + 1.0), 5);
        light = mix(vec3(0.15, 0.62, 0.85), vec3(1.0, 0.30, 0.16), smoothstep(0.45, 0.85, d)) * shell * strands * 1.7;
        light += vec3(0.12, 0.45, 0.55) * exp(-d * d * 4.0) * 0.7;
        light += vec3(0.8, 0.9, 1.0) * exp(-sq(r * u_radius / 1.6)) * 2.0 * detail;
    } else if (u_kind == 3) { // Globular cluster
        light = vec3(1.0, 0.82, 0.55) * (exp(-r * r * 9.0) * 0.9 + 0.10 * exp(-r * 3.0));
        light += mix(vec3(1.0, 0.72, 0.42), vec3(0.85, 0.92, 1.0), noise(vec3(p * 20.0, u_seed)))
            * (starLayer(p, 14.0, 0.95, 3.5) + starLayer(p, 26.0, 0.95, 6.0)) * detail * 1.5;
    } else if (u_kind == 4) { // Open cluster
        light = vec3(0.35, 0.50, 1.0) * exp(-r * r * 2.6) * 0.16 * (0.5 + fbm(vec3(p * 3.0, u_seed), 4));
        light += mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.80, 0.55), step(0.82, hash(vec3(floor(p * 4.0), u_seed))))
            * (starLayer(p, 4.0, 0.95, 1.6) * 1.9 + starLayer(p, 9.0, 0.55, 2.2));
    } else { // Dark nebula hides what is behind it
        float dust = fbm(vec3(p * 1.8, u_seed) + fbm(vec3(p * 2.4, u_seed + 3.0), 4), 6);
        alpha = exp(-r * r * 1.7) * smoothstep(0.30, 0.62, dust + 0.15) * 0.92 * fade;
        light = vec3(0.020, 0.012, 0.010) * alpha;
    }
    color = vec4(light * fade * 0.85, alpha);
}`;

/**
 * A black hole with a glowing disk, seen from slightly above the disk. Light paths are traced
 * through curved space (Schwarzschild metric), which is what lifts the far side of the disk into
 * an arch over the shadow, as in the film Interstellar. Lengths are in Schwarzschild radii.
 */
export const BLACK_HOLE = `${HEADER}${NOISE}${SKY_LOOKUP}
in vec2 v_local;
out vec4 color;
uniform float u_time, u_tilt, u_roll, u_seed, u_steps;
uniform vec3 u_right, u_up, u_forward; // sky directions of the screen axes at the black hole

const float INNER = 2.6, OUTER = 9.5, DISTANCE = 26.0;

vec4 disk(vec3 p, vec3 ray) {
    float r = length(p.xz);
    if (r < INNER || r > OUTER) return vec4(0.0);
    float t = (r - INNER) / (OUTER - INNER);
    // Inner gas orbits faster. Two copies fade into each other so the pattern never winds up.
    float speed = 3.4 / pow(r, 1.5), cycle = 24.0;
    float a = atan(p.z, p.x), texture_ = 0.0;
    for (int i = 0; i < 2; i++) {
        float phase = fract(u_time / cycle + float(i) * 0.5);
        float angle = a + speed * (phase - 0.5) * cycle + float(i) * 2.4;
        vec3 q = vec3(cos(angle) * 2.0, sin(angle) * 2.0, r * 2.6 + u_seed);
        float streaks = fbm(q * vec3(1.0, 1.0, 2.6), 5) * 0.65 + 0.35 * noise(vec3(cos(angle), sin(angle), r * 13.0) * vec3(1.6, 1.6, 1.0));
        texture_ += streaks * (1.0 - abs(2.0 * phase - 1.0));
    }
    float density = smoothstep(0.0, 0.06, t) * pow(1.0 - t, 0.85) * smoothstep(0.24, 0.66, texture_ + 0.10 * (1.0 - t));
    vec3 hot = vec3(1.0, 0.93, 0.80), mid = vec3(1.0, 0.60, 0.24), cool = vec3(0.80, 0.22, 0.05);
    vec3 heat = t < 0.35 ? mix(hot, mid, t / 0.35) : mix(mid, cool, (t - 0.35) / 0.65);
    // The side turning toward us is brighter. The film toned this down for looks, and so do we.
    float toward = dot(normalize(vec3(p.z, 0.0, -p.x)), -ray) * sqrt(0.5 / r);
    float beaming = pow(1.0 / (1.0 - 0.45 * toward), 3.0);
    float glow = (1.35 * pow(1.0 - t, 2.4) + 0.30) * (0.45 + 1.1 * texture_) * beaming * sqrt(1.0 - 1.0 / r);
    return vec4(heat * glow, clamp(density * 1.35, 0.0, 0.97));
}

void main() {
    float edge = length(v_local);
    if (edge > 1.0) discard;
    // The camera sits above the disk plane (y = 0) and looks at the hole
    float cr = cos(u_roll), sr = sin(u_roll);
    vec2 screen = mat2(cr, -sr, sr, cr) * v_local * 11.5;
    float ct = cos(u_tilt), st = sin(u_tilt);
    vec3 right = vec3(1, 0, 0), up = vec3(0, ct, -st), back = vec3(0, st, ct);
    vec3 position = back * DISTANCE;
    vec3 ray = normalize(right * screen.x + up * screen.y - back * DISTANCE);

    // Skip the empty space before the hole
    float skip = max(0.0, dot(-position, ray) - 13.0);
    position += ray * skip;
    vec3 momentum = cross(position, ray);
    float h2 = dot(momentum, momentum);
    vec3 light = vec3(0.0), velocity = ray;
    float through = 1.0, closest = 100.0;
    bool captured = false;
    int steps = int(u_steps);
    for (int i = 0; i < steps; i++) {
        float r = length(position);
        if (r < 1.01) { captured = true; break; }
        if (r > 14.0 && dot(position, velocity) > 0.0) break;
        closest = min(closest, r);
        float dt = clamp(r * 0.085, 0.03, 0.8);
        // Smaller steps close to the thin disk give it a clean edge
        velocity += -1.5 * h2 * position / pow(r, 5.0) * dt;
        vec3 next = position + velocity * dt;
        if (position.y * next.y < 0.0) {
            vec3 hit = mix(position, next, position.y / (position.y - next.y));
            vec4 gas = disk(hit, normalize(velocity));
            light += through * gas.rgb * gas.a;
            through *= 1.0 - gas.a;
            if (through < 0.02) break;
        }
        position = next;
    }

    // Sky behind the hole, bent by its gravity
    vec3 out_ = normalize(velocity);
    vec3 view = vec3(dot(out_, right), dot(out_, up), -dot(out_, back));
    view.xy = mat2(cr, sr, -sr, cr) * view.xy;
    float window = 1.0 - smoothstep(0.62, 1.0, edge);
    if (!captured && through > 0.02) {
        vec3 d = normalize(u_right * view.x + u_up * view.y + u_forward * view.z);
        vec3 grid = d * 90.0, id = floor(grid);
        vec3 star = vec3(hash(id), hash(id + 3.7), hash(id + 8.1));
        float twinkle = step(0.90, hash(id + 1.9)) * exp(-dot(grid - id - star, grid - id - star) * 90.0) * 1.6;
        light += through * window * (skyColor(d) + twinkle * mix(vec3(0.6, 0.75, 1.0), vec3(1.0, 0.8, 0.6), star.x));
        // Photon ring: light that circled the hole before reaching us
        light += through * vec3(1.0, 0.80, 0.55) * 0.75 * smoothstep(1.50, 1.66, closest) * exp(-sq(max(closest - 1.62, 0.0) * 6.0));
    }
    float solid = max(window, 1.0 - through) * (1.0 - smoothstep(0.93, 1.0, edge));
    color = vec4(light * (1.0 - smoothstep(0.90, 1.0, edge)), solid);
}`;

/** Copies a texture into a sprite */
export const TEXTURED_SPRITE = `${HEADER}
in vec2 v_local;
out vec4 color;
uniform sampler2D u_image;
void main() { color = textureLod(u_image, v_local * 0.5 + 0.5, 0.0); }`;

/** Bloom: keep bright parts and shrink */
export const DOWNSAMPLE = `${HEADER}
in vec2 v_uv;
out vec4 color;
uniform sampler2D u_image;
uniform vec2 u_texel;
uniform float u_threshold;
vec3 tap(vec2 o) { return min(texture(u_image, v_uv + o * u_texel).rgb, vec3(24.0)); }
void main() {
    vec3 c = tap(vec2(0)) * 0.25 + (tap(vec2(1.5, 1.5)) + tap(vec2(-1.5, 1.5)) + tap(vec2(1.5, -1.5)) + tap(vec2(-1.5, -1.5))) * 0.1875;
    float peak = max(c.r, max(c.g, c.b));
    color = vec4(c * (u_threshold > 0.0 ? smoothstep(u_threshold * 0.4, u_threshold * 1.6, peak) : 1.0), 1.0);
}`;

/** Bloom: blur and enlarge */
export const UPSAMPLE = `${HEADER}
in vec2 v_uv;
out vec4 color;
uniform sampler2D u_image;
uniform vec2 u_texel;
void main() {
    vec3 c = texture(u_image, v_uv).rgb * 4.0;
    for (int x = -1; x <= 1; x += 2) for (int y = -1; y <= 1; y += 2) c += texture(u_image, v_uv + vec2(x, y) * u_texel).rgb;
    for (int i = -1; i <= 1; i += 2) c += (texture(u_image, v_uv + vec2(i, 0) * u_texel).rgb + texture(u_image, v_uv + vec2(0, i) * u_texel).rgb) * 2.0;
    color = vec4(c / 16.0 * 0.7, 0.0); // wide glow is fainter than tight glow
}`;

/** Adds bloom and turns linear light into screen colours */
export const COMPOSITE = `${HEADER}
in vec2 v_uv;
out vec4 color;
uniform sampler2D u_scene, u_bloom;
void main() {
    vec3 c = texture(u_scene, v_uv).rgb + texture(u_bloom, v_uv).rgb * 0.13;
    vec2 q = v_uv - 0.5;
    c *= 1.0 - 0.45 * dot(q, q);
    c *= 1.15;
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); // filmic curve
    c = pow(c, vec3(1.0 / 2.2));
    // A trace of noise hides colour steps in the dark gradients
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    color = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;
