// GLSL programs for the Sun, planets, moons, rings and orbits in three dimensions.
// Camera axes: x right, y up, z forward. Lengths are in radii of the body being drawn unless noted.
import { HEADER, NOISE, WOUNDS } from './shaders.js';

/** Depth from astronomically large to a few metres fits in one buffer when stored as a logarithm */
const DEPTH = `
float logDepth(float au) { return clamp((log2(max(au, 1e-12)) + 40.0) / 96.0, 0.0, 1.0); }
`;

const CAMERA = `
uniform vec2 u_resolution, u_offset; // offset: where the camera points, in pixels from the middle
uniform float u_focal;               // pixels per unit of tangent
vec3 rayAt(vec2 fragment) { return vec3((fragment - u_resolution * 0.5 - u_offset) / u_focal, 1.0); }
vec4 toClip(vec3 p) { return vec4((p.xy * u_focal + u_offset * p.z) * 2.0 / u_resolution, 0.0, p.z); }
`;

/** A square that covers a sphere of u_extent radii, or the whole screen when the camera is close */
export const SPHERE_VERTEX = `${HEADER}${CAMERA}
uniform vec3 u_center;
uniform float u_extent;
void main() {
    vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
    float d = length(u_center);
    if (d < u_extent * 1.4) { gl_Position = vec4(corner, 0.0, 1.0); return; }
    vec3 toward = u_center / d;
    vec3 a = normalize(cross(toward, abs(toward.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
    vec3 b = cross(toward, a);
    float reach = u_extent * d / sqrt(d * d - u_extent * u_extent) * 1.01 + 2.0 * d / u_focal;
    gl_Position = toClip(u_center + (a * corner.x + b * corner.y) * reach);
}`;

const RINGS = `
uniform sampler2D u_rings;   // photo of the rings from the inner to the outer edge
uniform float u_ringMapped;
vec4 ringPhoto(float d, float width) {
    const float FIRST = 1.236, WIDE = 1.091;
    return textureLod(u_rings, vec2((d - FIRST) / WIDE, 0.5), log2(max(width / WIDE * 4096.0, 1.0))) * step(FIRST, d) * step(d, FIRST + WIDE);
}
// How much light Saturn's rings block at a distance from the centre
float ringDensity(float d) {
    if (u_ringMapped >= 1.0) return ringPhoto(d, 0.0008).a;
    float shape = smoothstep(1.235, 1.26, d) * (1.0 - smoothstep(2.262, 2.272, d));
    float grooves = 0.72 + 0.28 * noise(vec3(d * 60.0, 1.0, 1.0)) + 0.20 * (noise(vec3(d * 210.0, 5.0, 2.0)) - 0.5)
        + 0.12 * (noise(vec3(d * 640.0, 9.0, 4.0)) - 0.5);
    float cassini = 1.0 - 0.93 * smoothstep(1.940, 1.955, d) * (1.0 - smoothstep(2.018, 2.030, d));
    float encke = 1.0 - 0.9 * smoothstep(0.0035, 0.0020, abs(d - 2.214));
    float inner = mix(0.16, 1.0, smoothstep(1.50, 1.56, d)); // the thin C ring
    float outer = mix(1.0, 0.72, smoothstep(2.0, 2.03, d));
    return shape * grooves * cassini * encke * inner * outer;
}
`;

/** Kinds follow KINDS in BodyRenderer */
export const SPHERE_FRAGMENT = `${HEADER}${NOISE}${CAMERA}${DEPTH}${RINGS}
out vec4 color;
uniform int u_kind;
uniform vec3 u_center, u_axisX, u_axisY, u_axisZ, u_light, u_tint;
uniform vec2 u_surface; // of a star: how small its bubbles are, and how many dark spots it has
uniform float u_radius, u_flat, u_time, u_sunSize, u_boost, u_pixels, u_ratio;
uniform float u_resolved;
uniform sampler2D u_earth; // red: land, green: dry land, blue: city lights
uniform sampler2D u_map, u_night, u_clouds; // photos of the ground, of city lights and of clouds
uniform float u_mapped, u_nightMapped, u_cloudMapped; // how far each has faded in, 0 to 1
uniform sampler2D u_weather; // linear cloud cover fraction at each location
uniform int u_hasWeather;
uniform vec4 u_shades[4]; // nearby bodies that may cast a shadow: position and radius

vec3 earthAt(vec3 p) {
    vec2 uv = vec2(atan(p.y, p.x) / 6.2831853 + 0.5, 0.5 - asin(clamp(p.z, -1.0, 1.0)) / 3.1415927);
    return textureLod(u_earth, uv, 0.0).rgb;
}
vec2 mapDx, mapDy; // how fast the place on the map changes from pixel to pixel
vec2 mapPlace(vec3 p) { return vec2(atan(p.y, p.x) / 6.2831853 + 0.5, 0.5 - asin(clamp(p.z, -1.0, 1.0)) / 3.1415927); }
void measureMap(vec3 p) {
    vec2 uv = mapPlace(p);
    // The map edge would show as a line, so take the smaller of two ways to measure the slope there
    float other = fract(uv.x + 0.5);
    mapDx = vec2(abs(dFdx(uv.x)) < abs(dFdx(other)) + 1e-6 ? dFdx(uv.x) : dFdx(other), dFdx(uv.y));
    mapDy = vec2(abs(dFdy(uv.x)) < abs(dFdy(other)) + 1e-6 ? dFdy(uv.x) : dFdy(other), dFdy(uv.y));
}
vec3 mapAt(sampler2D image, vec3 p) {
    vec3 c = textureGrad(image, mapPlace(p), mapDx, mapDy).rgb;
    return c * c * (0.3 * c + 0.7); // close to the exact curve from screen colour to light
}

// Intersect a ray from the ground with a thin cloud layer. Distances are in Earth
// radii. This also gives the long shadows of clouds when the Sun is on the horizon.
vec3 cloudLayer(vec3 p, vec3 direction, float h) {
    float mu = max(dot(p, direction), 0.0);
    return normalize(p + direction * (sqrt(mu * mu + h * (2.0 + h)) - mu));
}

// The photo is a grayscale mask, so use its raw values rather than the gamma
// conversion for light. The forecast, when supplied, stays locked to geography.
float cloudsAt(vec3 p, float drift, float detail, float fallback) {
    vec2 uv = mapPlace(p);
    vec2 photoUV = uv + vec2(drift, 0.0);
    float photo = mix(fallback, textureGrad(u_clouds, photoUV, mapDx, mapDy).r, u_cloudMapped);
    if (u_hasWeather == 1) {
        float forecast = textureGrad(u_weather, uv, mapDx, mapDy).r;
        // Break up uniform forecast cells with just the small-scale structure
        // of the bundled clouds. A clear forecast must stay clear.
        float wide = textureLod(u_clouds, photoUV, 4.0).r;
        float wisps = (photo - wide) * u_cloudMapped + detail;
        return clamp(forecast * (0.58 + 0.87 * wisps), 0.0, 1.0);
    }
    return smoothstep(0.14, 0.91, photo + detail * 0.42);
}

// Sample separate low and high layers along the view, then look toward the Sun
// for the shadow on the surface. The same layers move in front of city lights.
float earthClouds(inout vec3 light, vec3 p, vec3 look, float facing, float sun, float shadow, float footprint) {
    vec3 eye = vec3(dot(look, u_axisX), dot(look, u_axisY), dot(look, u_axisZ));
    vec3 source = vec3(dot(u_light, u_axisX), dot(u_light, u_axisY), dot(u_light, u_axisZ));
    vec3 low = cloudLayer(p, eye, 0.00050); // roughly 3 km above the ground
    vec3 high = cloudLayer(p, eye, 0.00158); // roughly 10 km
    // Winds shear the detail across latitude bands. Keep the displacement
    // bounded so the photo never winds around the poles into long strands.
    float drift = 0.0035 * sin(u_time * 0.012 + 16.0 * p.z) + 0.0008 * sin(u_time * 0.018 - 40.0 * p.z);
    float detail = 0.0;
    if (footprint < 0.006) {
        vec3 moving = low + vec3(-p.y, p.x, 0.0) * drift * 6.28;
        detail = (fbm(moving * 190.0, 4) - 0.47) * (1.0 - smoothstep(0.001, 0.006, footprint));
    }
    // While the photo loads, generate the broad pattern once for all three rays.
    float fallback = 0.0;
    if (u_cloudMapped < 1.0 && u_hasWeather == 0) {
        vec3 q = p * 3.1 + fbm(p * 3.0, 4) * 1.5;
        fallback = smoothstep(0.38, 0.78, fbm(q, 5) + 0.06 * exp(-sq(p.z * 6.0)));
    }
    float base = cloudsAt(low, drift, detail, fallback);
    float top = cloudsAt(high, drift * 1.18, detail, fallback);
    float thickness = mix(base, top, 0.38);
    float cover = min(0.985, thickness * (1.0 + (1.0 - thickness) * sq(1.0 - facing)));
    float above = cloudsAt(cloudLayer(p, source, 0.00105), drift, detail, fallback);
    light *= 1.0 - 0.58 * above;
    // The cloud tops see sunlight a little past sunset. The sides facing away
    // from the Sun are cooler and darker than the illuminated upper surface.
    float relief = clamp(0.84 + 0.46 * (top - above) + 0.32 * detail, 0.48, 1.16);
    vec3 tint = mix(vec3(0.68, 0.79, 0.98), vec3(1.0, 0.99, 0.97), smoothstep(0.17, 0.84, relief));
    float day = smoothstep(-0.13, 0.85, sun) * (0.72 + 0.28 * max(sun, 0.0));
    light = mix(light, tint * day * shadow * relief, cover);
    return cover;
}

float craters(vec3 p) {
    vec3 cell = floor(p), f = fract(p);
    float height = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
        vec3 o = vec3(x, y, z), id = cell + o;
        vec3 at = o + vec3(hash(id), hash(id + 7.7), hash(id + 3.3)) - f;
        float size = 0.16 + 0.34 * hash(id + 1.1), r = length(at) / size;
        if (r > 1.6) continue;
        float bowl = min(0.0, r * r - 1.0) * 0.9;
        float rim = 0.45 * exp(-sq((r - 1.0) * 4.5));
        height += (bowl + rim) * size * hash(id + 5.5);
    }
    return height;
}
// Height of the ground, for light and shadow on hills and craters
float relief(vec3 p) {
    if (u_kind == 4) return 0.5 * fbm(p * 5.0, 7) + 0.12 * craters(p * 7.0);
    if (u_kind == 10) return 0.25 * fbm(p * 8.0, 6);
    if (u_kind == 11) return -0.10 * pow(1.0 - abs(2.0 * fbm(p * 5.0 + 3.0, 6) - 1.0), 12.0);
    if (u_kind == 17) return 0.12 * fbm(p * 14.0, 6);
    float h = 0.45 * craters(p * 3.1) + 0.30 * craters(p * 7.3 + 4.0) + 0.16 * craters(p * 17.0) + 0.10 * fbm(p * 20.0, 5);
    if (u_pixels > 500.0) h += 0.07 * craters(p * 43.0);
    return u_kind == 18 ? h * 1.7 : h;
}
vec3 albedo(vec3 p) {
    float ground = fbm(p * 3.0 + u_tint * 7.0, 6);
    if (u_kind == 1) { // Moon
        float seas = smoothstep(0.47, 0.56, fbm(p * 1.7 + vec3(-0.4, 2.1, 1.3), 6) + 0.13 * p.x - 0.03);
        return vec3(0.50, 0.485, 0.46) * mix(1.0, 0.34, seas) * (0.55 + 0.9 * ground) * (1.0 + 0.8 * smoothstep(0.62, 0.78, fbm(p * 11.0 + 3.0, 5)));
    }
    if (u_kind == 2) return vec3(0.44, 0.38, 0.33) * (0.6 + 0.8 * ground);
    if (u_kind == 3) { // Venus: thick swirling cloud
        vec3 q = vec3(p.xy, p.z * 3.0);
        float swirl = fbm(q * 1.6 + fbm(p * 2.5, 4) * 1.4, 6);
        return mix(vec3(0.78, 0.50, 0.22), vec3(1.0, 0.88, 0.62), smoothstep(0.28, 0.72, swirl));
    }
    if (u_kind == 4) { // Mars
        float land = fbm(p * 2.4 + 1.7, 7);
        vec3 c = mix(vec3(0.26, 0.10, 0.055), vec3(0.80, 0.34, 0.14), smoothstep(0.36, 0.60, land));
        float edge = 0.07 * (fbm(p * 9.0, 5) - 0.5);
        float ice = max(smoothstep(0.945, 0.965, p.z + edge), smoothstep(0.965, 0.98, -p.z + edge));
        return mix(c, vec3(0.93, 0.92, 0.92), ice);
    }
    if (u_kind == 5) { // Jupiter: bands dragged into curls
        float z = p.z;
        vec3 w = vec3(p.xy * 2.6, z * 9.0);
        float curl = fbm(w + fbm(w * 2.3 + u_time * 0.004, 5) * 1.7, 6) - 0.5;
        float y = z + curl * 0.13 + 0.012 * (fbm(w * 5.0 + curl * 3.0, 4) - 0.5);
        float bands = 0.5 + 0.5 * sin(y * 23.0 + 0.9 * sin(y * 10.0) + 0.7);
        vec3 c = mix(vec3(0.42, 0.20, 0.10), vec3(0.93, 0.80, 0.62), smoothstep(0.12, 0.80, bands + 1.1 * curl));
        c *= 0.80 + 0.45 * fbm(w * vec3(2.0, 2.0, 5.0) + curl * 4.0, 5);
        c = mix(c, vec3(0.62, 0.38, 0.22), 0.5 * smoothstep(0.55, 0.85, fbm(vec3(p.xy * 5.0, y * 40.0), 5)));
        c = mix(c, vec3(0.44, 0.40, 0.40), smoothstep(0.62, 0.95, abs(z)));
        vec2 spot = vec2(atan(p.y, p.x) / 0.22, (z + 0.36) / 0.105);
        float r = dot(spot, spot);
        float arms = 0.5 + 0.5 * sin(r * 5.0 - atan(spot.y, spot.x) * 2.0);
        c = mix(c, vec3(0.92, 0.82, 0.70), 0.7 * exp(-sq(r - 1.6)));
        return mix(c, mix(vec3(0.62, 0.17, 0.07), vec3(0.80, 0.34, 0.17), arms), exp(-pow(r, 2.2)));
    }
    if (u_kind == 6) { // Saturn
        float y = p.z + (fbm(vec3(p.xy * 2.0, p.z * 12.0), 5) - 0.5) * 0.035;
        float bands = 0.5 + 0.28 * sin(y * 19.0) + 0.22 * sin(y * 47.0 + 1.0);
        vec3 c = mix(vec3(0.62, 0.43, 0.22), vec3(0.96, 0.80, 0.52), bands);
        float angle = atan(p.y, p.x); // the six-sided storm around the north pole
        float side = acos(clamp(p.z, -1.0, 1.0)) * cos(mod(angle, 1.0471976) - 0.5235988);
        return mix(c, vec3(0.45, 0.42, 0.33), 0.8 * smoothstep(0.215, 0.195, side));
    }
    if (u_kind == 7) return mix(vec3(0.36, 0.72, 0.80), vec3(0.66, 0.90, 0.93), smoothstep(0.0, 0.95, p.z)) * (0.97 + 0.06 * fbm(vec3(p.xy, p.z * 8.0), 4));
    if (u_kind == 8) { // Neptune
        float cloud = fbm(vec3(p.xy * 2.0, p.z * 9.0) + fbm(p * 3.0, 4), 6);
        vec3 c = mix(vec3(0.06, 0.16, 0.58), vec3(0.24, 0.46, 0.95), smoothstep(0.3, 0.7, cloud));
        vec2 spot = vec2((atan(p.y, p.x) - 0.6) / 0.24, (p.z + 0.36) / 0.10);
        c *= 1.0 - 0.55 * exp(-dot(spot, spot));
        return c + smoothstep(0.66, 0.80, fbm(vec3(p.xy * 3.0, p.z * 26.0), 5)) * 0.55;
    }
    if (u_kind == 9) { // Earth
        // The outlines are rough, so bend them a little to get natural coasts
        vec3 bend = vec3(fbm(p * 14.0, 6), fbm(p * 14.0 + 5.0, 6), fbm(p * 14.0 + 9.0, 6)) - 0.5;
        vec3 map = earthAt(normalize(p + bend * 0.05));
        float land = smoothstep(0.35, 0.65, map.r + 0.25 * (fbm(p * 60.0, 5) - 0.5));
        float height = fbm(p * 9.0 + 2.0, 7), polar = abs(p.z) + 0.06 * (height - 0.5);
        vec3 green = mix(vec3(0.022, 0.085, 0.018), vec3(0.085, 0.135, 0.035), smoothstep(0.35, 0.65, height));
        green = mix(green, vec3(0.13, 0.12, 0.075), smoothstep(0.72, 0.90, polar)); // tundra
        vec3 sand = mix(vec3(0.40, 0.27, 0.13), vec3(0.62, 0.47, 0.27), height);
        vec3 ground_ = mix(green, sand, smoothstep(0.2, 0.75, map.g + 0.5 * (height - 0.5)));
        ground_ = mix(ground_, vec3(0.20, 0.15, 0.10), 0.6 * smoothstep(0.58, 0.72, height));
        // Ice on Greenland, Antarctica and the far north
        float greenland = smoothstep(0.42, 0.30, length(vec2(atan(p.y, p.x) + 0.72, (p.z - 0.955) * 3.2)));
        ground_ = mix(ground_, vec3(0.80, 0.86, 0.92), max(smoothstep(0.95, 0.975, polar), max(greenland, smoothstep(0.86, 0.90, -p.z))));
        float shallow = smoothstep(0.02, 0.45, map.r);
        vec3 sea = mix(vec3(0.004, 0.020, 0.075), vec3(0.012, 0.085, 0.15), shallow);
        sea = mix(sea, vec3(0.72, 0.80, 0.88), smoothstep(0.965, 0.985, p.z + 0.03 * (height - 0.5))); // sea ice
        return mix(sea, ground_, land);
    }
    if (u_kind == 10) { // Io: sulphur plains and volcanoes
        vec3 c = mix(vec3(0.74, 0.48, 0.14), vec3(0.88, 0.76, 0.46), smoothstep(0.35, 0.65, ground));
        c = mix(c, vec3(0.58, 0.24, 0.07), smoothstep(0.55, 0.75, fbm(p * 5.0 + 9.0, 6)));
        vec3 cell = floor(p * 5.0);
        float vent = length(fract(p * 5.0) - 0.25 - 0.5 * vec3(hash(cell), hash(cell + 2.0), hash(cell + 4.0)));
        float erupting = step(0.55, hash(cell + 8.0));
        c = mix(c, vec3(0.75, 0.20, 0.05), 0.7 * erupting * exp(-sq((vent - 0.24) * 16.0)));
        return mix(c, vec3(0.06, 0.04, 0.03), erupting * smoothstep(0.15, 0.09, vent));
    }
    if (u_kind == 11) { // Europa: ice crossed by rust-coloured cracks
        float cracks = 0.0;
        for (int i = 0; i < 4; i++) {
            vec3 q = p * (2.0 + float(i) * 1.7) + float(i) * 5.0;
            cracks += pow(max(0.0, 1.0 - abs(2.0 * fbm(q + 0.4 * fbm(q * 2.0, 4), 5) - 1.0)), 22.0) * (1.0 - 0.18 * float(i));
        }
        vec3 ice = mix(vec3(0.72, 0.66, 0.56), vec3(0.90, 0.88, 0.83), smoothstep(0.35, 0.6, ground));
        return mix(ice, vec3(0.42, 0.20, 0.10), min(0.85, cracks * 0.8));
    }
    if (u_kind == 12) return mix(vec3(0.24, 0.20, 0.16), vec3(0.60, 0.56, 0.50), smoothstep(0.42, 0.56, fbm(p * 2.2 + 2.0, 6))) * (0.75 + 0.5 * ground);
    if (u_kind == 13) { // Callisto: dark with bright young craters
        float bright = smoothstep(0.62, 0.80, fbm(p * 13.0, 5));
        return mix(vec3(0.20, 0.165, 0.13) * (0.7 + 0.6 * ground), vec3(0.62, 0.60, 0.56), bright);
    }
    if (u_kind == 14) return vec3(0.86, 0.56, 0.18) * (0.93 + 0.12 * fbm(vec3(p.xy, p.z * 5.0) * 1.5, 4)); // Titan
    if (u_kind == 16) { // Iapetus: one dark half
        float dark = smoothstep(-0.10, 0.28, -p.y + 0.45 * (ground - 0.5) - 0.7 * smoothstep(0.55, 0.9, abs(p.z)));
        return mix(vec3(0.74, 0.71, 0.66), vec3(0.075, 0.050, 0.035), dark);
    }
    if (u_kind == 17) return mix(vec3(0.60, 0.52, 0.48), vec3(0.86, 0.76, 0.72), smoothstep(0.3, 0.6, ground + 0.3 * -p.z)); // Triton
    return u_tint * (0.72 + 0.56 * ground);
}

// Colour of the ground: from the photo as soon as it is there
vec3 groundAt(vec3 p) {
    vec3 c = u_mapped < 1.0 ? albedo(p) : vec3(0.0);
    if (u_mapped <= 0.0) return c;
    vec3 q = p;
    if (u_kind == 5 || u_kind == 6 || u_kind == 8) { // let the clouds of the gas planets flow
        float flow = fbm(vec3(p.xy * 3.0, p.z * 14.0) + u_time * 0.01, 4) - 0.5;
        q = normalize(p + vec3(-p.y, p.x, 0.0) * flow * 0.012);
    }
    vec3 photo = mapAt(u_map, q);
    if (u_pixels > 500.0 && u_kind != 3) { // detail finer than the photo
        float close = smoothstep(500.0, 2500.0, u_pixels);
        photo *= 1.0 + close * 0.7 * (fbm(p * 240.0, 5) - 0.5);
    }
    if (u_kind == 14) photo = mix(photo, vec3(0.80, 0.46, 0.13), 0.55); // seen through the haze of Titan
    return mix(c, photo, u_mapped);
}

void main() {
    vec3 ray = rayAt(gl_FragCoord.xy);
    // Squeeze space along the axis so that a flattened planet becomes a sphere
    float stretch = 1.0 / (1.0 - u_flat) - 1.0;
    vec3 r = ray + u_axisZ * dot(ray, u_axisZ) * stretch;
    vec3 c = u_center + u_axisZ * dot(u_center, u_axisZ) * stretch;
    float a = dot(r, r), along = dot(r, c) / a;
    vec3 miss = c - r * along;
    float outside = length(miss);
    float pixel = max(along, 0.0) * length(ray) / u_focal;
    float edge = 1.0 - smoothstep(1.0 - pixel, 1.0 + pixel * 0.5, outside);
    float inside = sqrt(max(0.0, 1.0 - outside * outside) / a);
    float t = along - inside;
    if (edge <= 0.0 || t <= 0.0) discard;
    gl_FragDepth = logDepth(t * u_radius);

    vec3 n = normalize(r * t - c);
    vec3 normal = normalize(n + u_axisZ * dot(n, u_axisZ) * stretch);
    vec3 p = vec3(dot(n, u_axisX), dot(n, u_axisY), dot(n, u_axisZ)); // turns with the body
    measureMap(p);
    vec3 look = -normalize(ray);
    float facing = max(dot(normal, look), 0.0);

    if (u_kind == 0) { // Sun
        float grain = fbm(p * u_surface.x + u_time * 0.03, 6) * (0.5 + fbm(p * 45.0 - u_time * 0.06, 3));
        float spots = smoothstep(0.66, 0.74, fbm(p * 3.4 + 8.0, 5)) * smoothstep(0.75, 0.4, abs(p.z)) * u_surface.y;
        float fire = pow(max(0.0, 1.0 - abs(2.0 * fbm(p * 5.0 + u_time * 0.02, 6) - 1.0)), 6.0);
        vec3 light = mix(vec3(1.0, 0.20, 0.02), vec3(1.0, 0.58, 0.14), smoothstep(0.12, 0.55, grain)) * (0.7 + 1.2 * grain);
        light = light * (1.0 - 0.85 * spots) + vec3(1.0, 0.45, 0.10) * fire * 0.5;
        if (u_mapped > 0.0) light = mix(light, mapAt(u_map, normalize(p + 0.004 * (grain - 0.3))) * vec3(1.9, 1.7, 1.4) * (0.55 + 0.9 * grain) + vec3(1.0, 0.45, 0.10) * fire * 0.25, 0.75 * u_mapped);
        light = light * u_tint * (0.40 + 0.75 * facing) + u_tint * vec3(1.0, 0.35, 0.08) * pow(1.0 - facing, 4.0) * 0.8;
        light *= 1.0 + u_flat * (4.0 * p.z * p.z - 1.6); // a star that spins fast is hotter at its poles
        color = vec4(light * mix(2.6, 0.62, smoothstep(6.0, 80.0, u_pixels / u_ratio)), 1.0) * (edge * u_resolved);
        return;
    }

    bool airy = u_kind == 3 || (u_kind >= 5 && u_kind <= 9) || u_kind == 14;
    bool rough = !airy;
    vec3 surface = groundAt(p);

    if (rough && u_pixels > 12.0) { // tilt the ground by its slope
        float strength = smoothstep(12.0, 60.0, u_pixels);
        float e = max(1.5 * pixel, 0.0006);
        vec3 h = vec3(0.0);
        if (u_mapped < 1.0) {
            float base = relief(p);
            h = (vec3(relief(p + vec3(e, 0, 0)), relief(p + vec3(0, e, 0)), relief(p + vec3(0, 0, e))) - base) / e * 0.35;
            h -= p * dot(h, p);
        }
        if (u_mapped > 0.0) {
            // Sunlit slopes show in the photo as light and shade, so take its brightness as height
            vec3 east = normalize(vec3(-p.y, p.x, 1e-5)), north = cross(p, east);
            float size = max(e, 0.0011), base = dot(mapAt(u_map, p), vec3(0.33));
            vec3 g = (east * (dot(mapAt(u_map, normalize(p + east * size)), vec3(0.33)) - base)
                    + north * (dot(mapAt(u_map, normalize(p + north * size)), vec3(0.33)) - base)) / size * (u_kind == 4 ? 0.010 : 0.016);
            if (u_pixels > 600.0 && u_kind != 11 && u_kind != 10) { // small craters that the photo cannot show
                float near = u_kind == 4 ? 0.3 : 1.0, low = craters(p * 60.0) + 0.4 * craters(p * 170.0);
                vec3 s = vec3(craters((p + vec3(e, 0, 0)) * 60.0) + 0.4 * craters((p + vec3(e, 0, 0)) * 170.0),
                              craters((p + vec3(0, e, 0)) * 60.0) + 0.4 * craters((p + vec3(0, e, 0)) * 170.0),
                              craters((p + vec3(0, 0, e)) * 60.0) + 0.4 * craters((p + vec3(0, 0, e)) * 170.0)) - low;
                s = s / e * 0.012 * near * smoothstep(600.0, 1800.0, u_pixels);
                g += s - p * dot(s, p);
            }
            h = mix(h, g, u_mapped);
        }
        h *= 0.65 * min(1.0, 1.1 / max(length(h), 1e-4));
        normal = normalize(normal - (u_axisX * h.x + u_axisY * h.y + u_axisZ * h.z) * strength);
    }

    float day = dot(normal, u_light), sun = dot(n, u_light);
    float lit = airy ? smoothstep(-0.10, 1.0, day) : max(day, 0.0) / (0.35 + max(day, 0.0)) * 1.35;
    if (rough) lit *= smoothstep(-0.05, 0.05, sun);

    // Shadows of moons, planets and rings
    float shadow = 1.0;
    for (int i = 0; i < 4; i++) {
        if (u_shades[i].w <= 0.0) continue;
        vec3 s = u_shades[i].xyz - n;
        float ahead = dot(s, u_light);
        if (ahead <= 0.0) continue;
        if (u_kind == 1 && i == 0) continue; // the shadow of Earth on the Moon follows below
        float soft = ahead * u_sunSize + (u_kind == 9 ? 0.0004 : 0.004);
        float depth = min(1.0, sq(u_shades[i].w / soft));
        shadow *= 1.0 - depth * (1.0 - smoothstep(u_shades[i].w - soft, u_shades[i].w + soft, length(s - u_light * ahead)));
    }
    if (u_kind == 6) {
        float reach = -dot(n, u_axisZ) / dot(u_light, u_axisZ);
        if (reach > 0.0) shadow *= 1.0 - 0.80 * ringDensity(length(n + u_light * reach));
    }
    vec3 sunlight = vec3(shadow);
    if (u_kind == 1) {
        vec3 s = u_shades[0].xyz - n;
        float ahead = dot(s, u_light);
        if (ahead > 0.0) {
            float wide = u_shades[0].w * 1.01, across = length(s - u_light * ahead);
            float core = wide - ahead * u_sunSize * 0.991, outer = wide + ahead * u_sunSize * 1.009;
            // Sunlight bent through Earth's air turns the shadow red, and bluish at its edge where the ozone is
            float t = clamp(across / core, 0.0, 1.0);
            vec3 bent = mix(vec3(0.020, 0.0035, 0.0015), vec3(0.120, 0.034, 0.013), t * t * t) + vec3(0.004, 0.020, 0.030) * smoothstep(0.86, 1.0, t);
            // Brighter near the edge than in reality, as in pictures that show the lit part well
            sunlight = max(bent, vec3(pow(smoothstep(core, outer, across), 0.55)));
        }
    }

    vec3 light = surface * sunlight * lit;
    if (u_kind == 9) { // Earth: sea glint, clouds and city lights
        float water = mix(smoothstep(0.5, 0.2, earthAt(p).r), smoothstep(0.008, 0.03, surface.b - surface.r) * smoothstep(0.30, 0.12, surface.r), u_mapped);
        vec3 halfway = normalize(u_light + look);
        light += vec3(1.0, 0.86, 0.62) * water * (0.10 * pow(max(dot(normal, halfway), 0.0), 70.0) + 0.16 * pow(max(dot(normal, halfway), 0.0), 600.0)) * sunlight * step(0.0, sun);
        float cover = earthClouds(light, p, look, facing, sun, shadow, t * length(ray) / u_focal);
        vec3 lamps = vec3(1.0, 0.58, 0.22) * earthAt(p).b * (0.10 + 1.6 * smoothstep(0.42, 0.72, fbm(p * 220.0, 4)) * (0.4 + 1.4 * smoothstep(0.4, 0.7, fbm(p * 1500.0, 4)))) * 1.3;
        if (u_nightMapped > 0.0) {
            vec3 photo = mapAt(u_night, p);
            photo *= vec3(3.4, 2.6, 1.7) * (1.0 + smoothstep(600.0, 2500.0, u_pixels) * (1.6 * smoothstep(0.35, 0.75, fbm(p * 900.0, 4)) - 0.6));
            lamps = mix(lamps, photo, u_nightMapped);
        }
        light += lamps * smoothstep(0.10, -0.12, sun) * (1.0 - 0.8 * cover);
        // Starlight and moonlight, stronger than in reality, keep the night side visible
        light += mix(min(surface, vec3(0.35)), vec3(0.4), cover * 0.7) * vec3(0.10, 0.15, 0.28) * 0.5 * smoothstep(0.25, -0.15, sun);
        light *= mix(vec3(1.0), vec3(1.0, 0.52, 0.28), 0.8 * exp(-sq((sun - 0.02) * 9.0))); // sunset
    }
    float limb = pow(1.0 - facing, u_kind == 9 ? 2.6 : 3.2);
    if (airy) {
        vec3 air = u_kind == 9 ? vec3(0.22, 0.48, 1.0) : u_kind == 14 ? vec3(0.95, 0.55, 0.28) : mix(u_tint, surface, 0.5);
        light = mix(light, light * 0.55, u_kind == 9 ? 0.0 : limb * 0.8); // gas planets darken toward the edge
        light += air * limb * (smoothstep(-0.15, 0.6, sun) * shadow + (u_kind == 9 ? 0.12 : 0.0)) * (u_kind == 9 ? 0.75 : u_kind == 14 ? 0.35 : 0.10);
    } else if (u_kind == 4) {
        light += vec3(0.75, 0.42, 0.28) * limb * smoothstep(-0.1, 0.6, sun) * 0.22;
    }
    light = light * (u_kind == 9 ? 1.15 : 0.72) * u_boost + surface * 0.004;
    color = vec4(light, 1.0) * (edge * u_resolved);
}`;

/** Glowing air around a planet, or the corona of the Sun (u_kind 0). Adds light only. */
export const HALO_FRAGMENT = `${HEADER}${NOISE}${CAMERA}${DEPTH}
out vec4 color;
uniform int u_kind;
uniform vec3 u_center, u_axisZ, u_light, u_tint;
uniform float u_flat, u_radius, u_time, u_extent, u_thickness, u_pixels, u_ratio;
uniform float u_resolved;
uniform float u_glare; // px: a tiny Sun still dazzles over at least this size
void main() {
    vec3 ray = normalize(rayAt(gl_FragCoord.xy));
    vec3 center = u_center;
    // Follow the flattened shape of the body, as the sphere does
    float stretch = 1.0 / (1.0 - u_flat) - 1.0;
    ray = normalize(ray + u_axisZ * dot(ray, u_axisZ) * stretch);
    center += u_axisZ * dot(center, u_axisZ) * stretch;
    float along = dot(ray, center);
    if (along <= 0.0 && length(center) > u_extent) discard;
    along = max(along, 1e-4); // inside the air, looking up
    vec3 miss = ray * along - center;
    float r = length(miss), height = r - 1.0;
    float fade = 1.0 - smoothstep(u_extent * 0.75, u_extent, r);
    // Slightly nearer than the edge of the body, so that the glow starts right at it
    gl_FragDepth = logDepth(max(along - 1.0, along * 0.5) * u_radius);
    if (u_kind == 0) {
        height = max(height, 0.0) * min(1.0, u_pixels / u_glare);
        vec3 side = miss / max(r, 1e-4);
        float close = smoothstep(4.0, 30.0, u_pixels / u_ratio);
        float streams = mix(1.0, 0.30 + 1.5 * fbm(side * 3.2 + vec3(0, 0, r * 0.35 - u_time * 0.03), 6), close);
        float rays = mix(1.0, 0.55 + 0.9 * noise(side * 16.0 + u_time * 0.02), close * 0.6);
        float glow = exp(-height * 2.6) * 0.95 * streams + 0.16 / (1.0 + height * height * 3.0) * streams * rays;
        // Four soft spikes, as from a camera, when the Sun is far away
        vec2 q = abs(gl_FragCoord.xy - u_resolution * 0.5 - u_offset - u_center.xy / u_center.z * u_focal) / max(u_pixels, 3.0 * u_ratio);
        glow += (exp(-q.y * 2.2 - q.x * 0.28) + exp(-q.x * 2.2 - q.y * 0.28)) * 0.7 * (1.0 - close);
        vec3 tint = mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.30, 0.07), clamp(height * 0.7, 0.0, 1.0));
        color = vec4(tint * u_tint * glow * fade * (r < 1.0 ? 0.10 : 1.0) * mix(1.5, 0.24, close) * u_resolved, 0.0);
        return;
    }
    if (height < 0.0) discard;
    float lit = smoothstep(-0.35, 0.45, dot(miss / r, u_light) + 0.18 * dot(ray, u_light));
    if (u_kind == 9) lit = max(lit, 0.13); // the air of Earth glows a little at night
    float back = pow(max(dot(ray, u_light), 0.0), 8.0) * exp(-sq(dot(miss / r, u_light)) * 1.5); // lit from behind
    float air = exp(-height / u_thickness) + 0.12 * exp(-height / (u_thickness * 4.0));
    vec3 tint = mix(u_tint, vec3(1.0, 0.5, 0.25), 0.55 * exp(-sq((lit - 0.35) * 3.5)));
    color = vec4(tint * air * (lit + back * 1.8) * fade * 0.85 * u_resolved, 0.0);
}`;

/** Saturn's rings: a flat disc around the planet */
export const RING_VERTEX = `${HEADER}${CAMERA}
uniform vec3 u_center, u_axisX, u_axisY;
out vec2 v_plane;
out vec3 v_position;
void main() {
    v_plane = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * 2.3;
    v_position = u_center + u_axisX * v_plane.x + u_axisY * v_plane.y;
    gl_Position = toClip(v_position);
}`;
export const RING_FRAGMENT = `${HEADER}${NOISE}${DEPTH}${RINGS}
in vec2 v_plane;
in vec3 v_position;
out vec4 color;
uniform vec3 u_axisX, u_axisY, u_axisZ, u_light;
uniform float u_radius, u_boost, u_sunSize;
uniform float u_resolved;
void main() {
    float d = length(v_plane);
    if (d < 1.2 || d > 2.29 || v_position.z <= 0.0) discard;
    float width = fwidth(d);
    float density = ringDensity(d);
    if (width > 0.004) { // average the fine grooves away when they are too small to see
        density = 0.0;
        for (int i = -2; i <= 2; i++) density += ringDensity(d + float(i) * width * 0.35) * 0.2;
    }
    if (u_ringMapped > 0.0) density = mix(density, ringPhoto(d, width).a, u_ringMapped);
    if (width < 0.0006) density *= 0.8 + 0.4 * noise(vec3(v_plane * 900.0, 3.0)); // single clumps of ice up close
    gl_FragDepth = logDepth(v_position.z * u_radius);

    vec3 p = u_axisX * v_plane.x + u_axisY * v_plane.y;
    float ahead = dot(p, u_light);
    float across = length(p - u_light * ahead);
    float soft = -ahead * u_sunSize + 0.012;
    float shadow = ahead < 0.0 ? smoothstep(0.965 - soft, 0.965 + soft, across) : 1.0;

    vec3 look = -normalize(v_position);
    bool sunny = dot(look, u_axisZ) * dot(u_light, u_axisZ) > 0.0;
    // From the dark side only light that leaks through the thinner parts is seen
    float light = sunny ? 0.55 + 0.75 * density : 0.55 * density * (1.15 - density);
    float forward = pow(max(dot(-look, u_light), 0.0), 6.0) * (1.0 - density) * 1.2;
    vec3 tint = mix(vec3(0.70, 0.54, 0.38), vec3(0.96, 0.82, 0.62), smoothstep(1.3, 1.75, d) - 0.25 * smoothstep(2.0, 2.05, d));
    float alpha = density * 0.95 * u_resolved;
    color = vec4(tint * (light + forward) * (0.02 + 0.98 * shadow) * u_boost * alpha, alpha);
}`;

/** Lines with soft edges. Each instance is one piece between two points in camera axes (AU). */
export const LINE_VERTEX = `${HEADER}${CAMERA}
layout(location = 0) in vec4 a_from; // w: brightness
layout(location = 1) in vec4 a_to;
uniform float u_width;
out float v_side, v_light, v_z;
void main() {
    vec3 a = a_from.xyz, b = a_to.xyz;
    float near = 1e-5 * max(length(a), length(b)) + 1e-12;
    if (a.z < near && b.z < near) { gl_Position = vec4(2, 2, 2, 1); return; }
    if (a.z < near) a = mix(a, b, (near - a.z) / (b.z - a.z));
    if (b.z < near) b = mix(b, a, (near - b.z) / (a.z - b.z));
    vec2 pa = a.xy / a.z * u_focal + u_offset, pb = b.xy / b.z * u_focal + u_offset;
    vec2 along = pb - pa;
    along = length(along) > 1e-4 ? normalize(along) : vec2(1, 0);
    float end = float(gl_VertexID & 1), side = float(gl_VertexID >> 1) * 2.0 - 1.0;
    vec3 p = end < 0.5 ? a : b;
    vec2 at = (end < 0.5 ? pa : pb) + vec2(-along.y, along.x) * side * (u_width + 1.0);
    v_side = side * (u_width + 1.0);
    v_light = end < 0.5 ? a_from.w : a_to.w;
    v_z = 1.0 / p.z;
    gl_Position = vec4(at * 2.0 / u_resolution, 0.0, 1.0);
}`;
export const LINE_FRAGMENT = `${HEADER}${DEPTH}
in float v_side, v_light, v_z;
out vec4 color;
uniform vec3 u_tint;
uniform float u_width;
void main() {
    float core = 1.0 - smoothstep(u_width - 0.5, u_width + 0.8, abs(v_side));
    gl_FragDepth = logDepth(1.0 / v_z);
    color = vec4(u_tint * core * v_light, 0.0);
}`;

/** A soft dot for a body too small to show as a disc */
export const DOT_FRAGMENT = `${HEADER}
in vec2 v_local;
out vec4 color;
uniform vec3 u_tint;
void main() {
    float r = length(v_local);
    color = vec4(u_tint * (exp(-r * r * 5.0) + 0.10 * exp(-r * 2.5)) * (1.0 - smoothstep(0.7, 1.0, r / 2.0)), 0.0);
}`;

/** Milky Way behind the 3D view */
export const SPACE_BACKGROUND = `${HEADER}${CAMERA}${WOUNDS}
out vec4 color;
uniform sampler2D u_milkyWay;
uniform vec3 u_right, u_up, u_forward;
uniform float u_glow, u_far, u_turn; // turn: how far the centre of the galaxy has moved around us
uniform vec3 u_pole;
float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
}
void main() {
    vec3 ray = rayAt(gl_FragCoord.xy);
    vec3 seen = normalize(u_right * ray.x + u_up * ray.y + u_forward * ray.z), d = untwisted(seen);
    vec3 e = d * cos(u_turn) + cross(u_pole, d) * sin(u_turn) + u_pole * dot(u_pole, d) * (1.0 - cos(u_turn));
    vec2 uv = vec2(atan(e.y, e.x) / 6.2831853, asin(clamp(e.z, -1.0, 1.0)) / 3.1415927 + 0.5);
    vec3 c = textureLod(u_milkyWay, uv, 0.0).rgb;
    c *= c * u_glow;
    if (u_far > 0.0) { // beyond the catalogue, made-up stars fill the sky
        for (int layer = 0; layer < 2; layer++) {
            vec3 grid = d * (90.0 + 110.0 * float(layer)), id = floor(grid);
            vec3 at = id + 0.2 + 0.6 * vec3(hash(id), hash(id + 3.7), hash(id + 8.1));
            float size = grid.x == 0.0 ? 1.0 : 1.2 * (90.0 + 110.0 * float(layer)) / u_focal;
            float seed = hash(id + 1.9);
            float light = step(0.90, seed) * exp(-dot(grid - at, grid - at) / (size * size)) * (0.07 + 1.6 * pow(hash(id + 5.0), 9.0));
            c += light * mix(vec3(0.6, 0.75, 1.0), vec3(1.0, 0.78, 0.55), hash(id + 6.6)) * u_far;
        }
    }
    float rim, light = lightPast(seen, 1e12, rim);
    color = vec4(c * light + rim * vec3(0.05, 0.022, 0.12), 1.0);
}`;

/** Reflections inside the camera lens when it points near the Sun */
export const FLARE_FRAGMENT = `${HEADER}
in vec2 v_uv;
out vec4 color;
uniform vec2 u_resolution, u_sun; // Sun in pixels from the middle
uniform float u_strength;
float disc(vec2 p, vec2 at, float size, float soft) { return 1.0 - smoothstep(size * soft, size, length(p - at)); }
void main() {
    vec2 p = (v_uv - 0.5) * u_resolution / u_resolution.y, s = u_sun / u_resolution.y;
    vec3 c = vec3(0.0);
    c += vec3(0.20, 0.45, 1.0) * disc(p, -s * 0.35, 0.045, 0.80) * 0.050;
    c += vec3(0.30, 1.0, 0.55) * disc(p, -s * 0.62, 0.080, 0.90) * 0.022;
    c += vec3(1.0, 0.45, 0.20) * disc(p, -s * 1.05, 0.130, 0.93) * 0.022;
    c += vec3(0.7, 0.4, 1.0) * disc(p, s * 0.45, 0.028, 0.70) * 0.050;
    float ring = length(p + s * 0.9);
    c += vec3(smoothstep(0.03, 0.0, abs(ring - 0.42)), smoothstep(0.03, 0.0, abs(ring - 0.41)), smoothstep(0.03, 0.0, abs(ring - 0.40))) * 0.018;
    vec2 q = p - s;
    c += vec3(0.25, 0.45, 1.0) * exp(-abs(q.y) * 260.0) * exp(-abs(q.x) * 2.6) * 0.30; // wide streak
    color = vec4(c * u_strength, 0.0);
}`;

/** A black hole in space, seen from wherever the camera is. Lengths are in radii of the horizon. */
export const SPACE_HOLE = `${HEADER}${NOISE}${CAMERA}
out vec4 color;
uniform sampler2D u_image; // the picture behind the hole
uniform vec3 u_center, u_axisX, u_axisY, u_axisZ; // axisZ: axis of the disk
uniform float u_time, u_seed;
uniform float u_feast; // 1 when a star is being torn apart next to the hole
uniform float u_resolved;
const float INNER = 2.6, OUTER = 10.5, REACH = 60.0, STAR = 17.0;

vec4 disk(vec3 p, vec3 ray) {
    float r = length(p.xy);
    if (r < INNER || r > OUTER) return vec4(0.0);
    float t = (r - INNER) / (OUTER - INNER);
    float speed = 3.4 / pow(r, 1.5), cycle = 24.0, a = atan(p.y, p.x), pattern = 0.0;
    for (int i = 0; i < 2; i++) { // two copies fade into each other so the pattern never winds up
        float phase = fract(u_time / cycle + float(i) * 0.5);
        float angle = a - speed * (phase - 0.5) * cycle + float(i) * 2.4;
        vec3 q = vec3(cos(angle) * 2.0, sin(angle) * 2.0, r * 2.6 + u_seed);
        float streaks = fbm(q * vec3(1.0, 1.0, 2.6), 6) * 0.65 + 0.35 * noise(vec3(cos(angle), sin(angle), r * 13.0) * vec3(1.6, 1.6, 1.0));
        pattern += streaks * (1.0 - abs(2.0 * phase - 1.0));
    }
    float density = smoothstep(0.0, 0.06, t) * pow(1.0 - t, 0.85) * smoothstep(0.24, 0.66, pattern + 0.10 * (1.0 - t));
    vec3 hot = vec3(1.0, 0.93, 0.80), mid = vec3(1.0, 0.60, 0.24), cool = vec3(0.80, 0.22, 0.05);
    vec3 heat = t < 0.35 ? mix(hot, mid, t / 0.35) : mix(mid, cool, (t - 0.35) / 0.65);
    float toward = dot(normalize(vec3(-p.y, p.x, 0.0)), -ray) * sqrt(0.5 / r);
    float beaming = pow(1.0 / (1.0 - 0.45 * toward), 3.0); // the side turning toward us is brighter
    float glow = (1.35 * pow(1.0 - t, 2.4) + 0.30) * (0.45 + 1.1 * pattern) * beaming * sqrt(1.0 - 1.0 / r);
    return vec4(heat * glow, clamp(density * 1.35, 0.0, 0.97));
}

vec3 withStar(vec3 p) { float a = u_time * 0.10, c = cos(a), s = sin(a); return vec3(c * p.x + s * p.y, c * p.y - s * p.x, p.z); }
float erfOf(float x) { x = clamp(x, -4.0, 4.0); return tanh(x * (1.128 + 0.10 * x * x)); }
/** Gas between two places on the way of the light: one arm falls in, the other one flies off. Turns with the star. */
vec4 streams(vec3 from, vec3 to, float dither) {
    float dz = to.z - from.z, steep = clamp(abs(dz) * 2.0, 0.0, 1.0);
    vec3 p = mix(from, to, mix(dither, clamp(-from.z / (abs(dz) < 1e-4 ? 1e-4 : dz), 0.0, 1.0), steep));
    float r = length(p.xy), a = atan(p.y, p.x), t = r / STAR;
    bool isInner = t < 1.0;
    float way = isInner ? 2.5 * pow(1.0 - t, 1.25) : -1.55 * pow(t - 1.0, 0.72), turn = isInner ? 0.0 : 6.2831853;
    float off = abs(a - way), off2 = abs(a - way - turn), wide = isInner ? 0.45 + 0.5 * (1.0 - t) : 0.50 + 1.5 * (t - 1.0);
    off = min(off, off2) * r * (isInner ? 0.62 : 0.80);
    if (off > wide * 3.0) return vec4(0.0);
    float high = wide * 0.6, body = abs(dz) < 0.02 ? exp(-sq(p.z / high)) : 0.886 * high * abs(erfOf(to.z / high) - erfOf(from.z / high)) / abs(dz);
    float threads = 0.25 + 1.5 * pow(fbm(vec3(off / wide * 3.0 * sign(a - way), r * (isInner ? 0.9 : 0.5) + u_time * (isInner ? 1.1 : -0.7), u_seed), 5), 1.6) * 1.8;
    body *= exp(-sq(off / wide) * 1.4) * threads * length(to - from) * (isInner ? smoothstep(6.0, 9.5, r) : 1.0 - smoothstep(1.5, 2.45, t));
    vec3 tint = isInner ? mix(vec3(1.0, 0.88, 0.70), vec3(1.0, 0.62, 0.28), smoothstep(0.55, 1.0, t)) : mix(vec3(1.0, 0.56, 0.24), vec3(0.75, 0.16, 0.10), smoothstep(1.0, 2.1, t));
    return vec4(tint * body * (isInner ? 0.62 : 0.34), min(body * 0.40, 0.95));
}
/** The star, pulled long by the hole and spinning fast. rgb: light, a: share of the way between the places, or -1 */
vec4 torn(vec3 from, vec3 to) {
    const vec3 SIZE = vec3(2.15, 1.45, 1.10);
    vec3 o = (from - vec3(STAR, 0.0, 0.0)) / SIZE, d = (to - from) / SIZE;
    float a = dot(d, d), b = dot(o, d), under = b * b - a * (dot(o, o) - 1.0);
    if (under < 0.0) return vec4(-1.0);
    float t = (-b - sqrt(under)) / a;
    if (t < 0.0 || t > 1.0) return vec4(-1.0);
    vec3 n = o + d * t, ray = normalize(to - from);
    float c = cos(u_time * 2.1), s = sin(u_time * 2.1), facing = max(-dot(normalize(n / SIZE), ray), 0.0);
    vec3 q = vec3(c * n.x + s * n.y, c * n.y - s * n.x, n.z * 2.4); // bands, because it spins so fast
    float boil = fbm(q * 4.0 + u_seed, 6), fire = pow(max(1.0 - abs(2.0 * fbm(q * 2.6 + 7.0, 5) - 1.0), 0.0), 5.0);
    vec3 tint = mix(vec3(1.0, 0.60, 0.24), vec3(1.0, 0.86, 0.62), smoothstep(-0.2, 1.0, -n.x)); // hottest where the gas leaves
    return vec4(tint * mix(tint, vec3(1.0), boil) * ((0.08 + 1.5 * boil * boil) * (0.30 + 0.8 * facing) + fire * 0.55 + pow(1.0 - facing, 3.0) * 0.35), t);
}

void main() {
    vec3 ray = normalize(rayAt(gl_FragCoord.xy));
    float limit = u_feast > 0.0 ? 43.0 : 16.0;
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    mat3 axes = mat3(u_axisX, u_axisY, u_axisZ);
    vec3 position = -u_center * axes, velocity = ray * axes;
    float along = -dot(position, velocity), nearest = length(position + velocity * max(along, 0.0));
    if (nearest > REACH || (along < 0.0 && length(position) > REACH)) discard;
    if (length(position) > limit) position += velocity * max(0.0, along - sqrt(max(0.0, limit * limit - min(nearest * nearest, limit * limit))));

    vec3 momentum = cross(position, velocity);
    float h2 = dot(momentum, momentum), through = 1.0, closest = 100.0;
    vec3 light = vec3(0.0);
    bool captured = false;
    for (int i = 0; i < 220; i++) {
        float r = length(position);
        if (r < 1.01) { captured = true; break; }
        if (r > limit + 0.5 && dot(position, velocity) > 0.0) break;
        closest = min(closest, r);
        float dt = clamp(r * 0.075, 0.03, 1.2);
        velocity += -1.5 * h2 * position / pow(r, 5.0) * dt;
        vec3 next = position + velocity * dt;
        if (u_feast > 0.0) {
            vec3 a = withStar(position), b = withStar(next);
            vec4 star = torn(a, b);
            vec3 end = star.a >= 0.0 ? mix(a, b, star.a) : b;
            // Along the plane of the gas a single look at it would leave a pattern
            int parts = min(abs(a.z), abs(end.z)) < 1.6 && abs(end.z - a.z) < 0.6 ? 3 : 1;
            for (int k = 0; k < parts; k++) {
                vec4 gas = streams(mix(a, end, float(k) / float(parts)), mix(a, end, float(k + 1) / float(parts)), dither);
                light += through * gas.rgb;
                through *= 1.0 - gas.a;
            }
            if (star.a >= 0.0) { light += through * star.rgb; through = 0.0; break; }
        }
        if (position.z * next.z < 0.0) {
            vec3 hit = mix(position, next, position.z / (position.z - next.z));
            vec4 gas = disk(hit, normalize(velocity));
            light += through * gas.rgb * gas.a;
            through *= 1.0 - gas.a;
            if (through < 0.02) break;
        }
        position = next;
    }
    if (!captured && through > 0.02) {
        // Look up what is behind the hole in the bent direction, as far as it is on the screen
        vec3 bent = normalize(axes * velocity);
        float weight = 1.0 - smoothstep(REACH * 0.35, REACH, nearest);
        bent = normalize(mix(ray, bent, weight));
        vec2 at = gl_FragCoord.xy / u_resolution;
        if (bent.z > 0.05) at = (bent.xy / bent.z * u_focal + u_offset) / u_resolution + 0.5;
        else at = bent.xy * 0.4 + 0.5;
        at = abs(mod(at + 1.0, 2.0) - 1.0); // fold back at the edges of the picture
        light += through * textureLod(u_image, at, 0.0).rgb;
        light += through * vec3(1.0, 0.80, 0.55) * 0.75 * smoothstep(1.50, 1.66, closest) * exp(-sq(max(closest - 1.62, 0.0) * 6.0));
    }
    float cover = (1.0 - smoothstep(REACH * 0.5, REACH, nearest)) * u_resolved;
    color = vec4(light * cover, cover);
}`;

/** One strip per passing light. Only the strips need shading during a fast flight. */
export const WARP_VERTEX = `${HEADER}${NOISE}${CAMERA}
uniform vec3 u_right, u_up, u_forward, u_drift, u_shutter;
uniform float u_strength, u_ratio;
out vec3 v_light;
out vec2 v_local;
out float v_length;
void main() {
    float id = float(gl_InstanceID);
    vec3 seed = vec3(hash(vec3(id, 1, 2)), hash(vec3(id, 3, 4)), hash(vec3(id, 5, 6)));
    vec3 point = fract(seed - u_drift) - 0.5;
    vec3 p = vec3(dot(point, u_right), dot(point, u_up), dot(point, u_forward));
    // Fade out before a point wraps to the opposite side or crosses the eye.
    float fade = smoothstep(0.09, 0.16, p.z) * (1.0 - smoothstep(0.32, 0.5, length(p)));
    if (fade == 0.0) { gl_Position = vec4(2, 2, 2, 1); return; }

    // Project both ends of a short exposure. Nearby lights sweep farther across the view.
    vec3 past = p + u_shutter;
    vec2 head = p.xy / p.z * u_focal;
    vec2 delta = past.xy / max(0.01, past.z) * u_focal - head;
    float span = length(delta);
    vec2 along = delta / max(span, 0.001);
    float bright = sq(sq(hash(vec3(id, 7, 8))));
    float width = max(0.8, u_ratio * (0.65 + 0.60 * bright));
    v_length = min(span, 0.32 * u_focal) / width;
    float end = float(gl_VertexID & 1), side = float(gl_VertexID >> 1) * 2.0 - 1.0;
    v_local = vec2(mix(-2.0, v_length, end), side * 2.0);
    vec2 at = head + (along * v_local.x + vec2(-along.y, along.x) * v_local.y) * width;
    gl_Position = vec4(at * 2.0 / u_resolution, 0.0, 1.0);

    float warm = sq(hash(vec3(id, 9, 10)));
    vec3 tint = mix(vec3(0.38, 0.66, 1.0), vec3(1.0, 0.80, 0.61), warm);
    v_light = tint * (0.13 + 1.6 * bright) * fade * u_strength * smoothstep(0.0, 0.03 * u_focal, span);
}`;

export const WARP_FRAGMENT = `${HEADER}
in vec3 v_light;
in vec2 v_local;
in float v_length;
out vec4 color;
void main() {
    float tail = 1.0 - clamp(v_local.x / max(v_length, 0.01), 0.0, 1.0);
    float core = exp(-1.8 * (sq(v_local.y) + sq(min(v_local.x, 0.0))));
    color = vec4(v_light * core * (0.65 * sq(tail) + 0.70 * exp(-sq(v_local.x * 0.44))), 0.0);
}`;
