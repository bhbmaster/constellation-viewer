// Shaders for space stations close by, their shadows, and swarms of satellites from afar
const HEADER = '#version 300 es\nprecision highp float;\nprecision highp int;\n';

const PLACE = `
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec2 a_uv;
layout(location = 3) in vec2 a_part; // material, 1 when it follows the Sun
layout(location = 4) in vec3 a_hub;
uniform vec3 u_wing, u_across, u_sunward; // axes of the parts that follow the Sun
vec3 follow(vec3 v) { return a_part.y > 0.5 ? u_wing * v.x + u_across * v.y + u_sunward * v.z : v; }
`;

/** Positions and lengths in m. u_axisX, u_axisY and u_axisZ are the axes of the station as the camera sees them. */
export const STATION_VERTEX = `${HEADER}${PLACE}
uniform vec3 u_axisX, u_axisY, u_axisZ, u_center;
uniform vec2 u_resolution, u_offset, u_range; // range: nearest and farthest distance
uniform float u_focal;
out vec3 v_place, v_normal, v_look;
out vec2 v_uv;
flat out int v_material;
void main() {
    v_place = a_hub + follow(a_position);
    v_normal = follow(a_normal);
    v_uv = a_uv;
    v_material = int(a_part.x + 0.5);
    vec3 at = u_center + u_axisX * v_place.x + u_axisY * v_place.y + u_axisZ * v_place.z;
    v_look = -vec3(dot(at, u_axisX), dot(at, u_axisY), dot(at, u_axisZ)); // back to the camera, in axes of the station
    float near = u_range.x, far = u_range.y;
    gl_Position = vec4((at.xy * u_focal + u_offset * at.z) * 2.0 / u_resolution, (at.z * (far + near) - 2.0 * far * near) / (far - near), at.z);
}`;

/** The station as the Sun sees it: only the depth is kept */
export const SHADOW_VERTEX = `${HEADER}${PLACE}
uniform vec3 u_lightX, u_lightY, u_light;
uniform float u_reach;
void main() {
    vec3 p = a_hub + follow(a_position);
    gl_Position = vec4(dot(p, u_lightX) / u_reach, dot(p, u_lightY) / u_reach, -dot(p, u_light) / u_reach, 1.0);
}`;
export const SHADOW_FRAGMENT = `${HEADER}
void main() {}`;

export const STATION_FRAGMENT = `${HEADER}
in vec3 v_place, v_normal, v_look;
in vec2 v_uv;
flat in int v_material;
out vec4 color;
uniform sampler2D u_shade;
uniform vec3 u_lightX, u_lightY, u_light;
uniform float u_reach, u_lit, u_day, u_texel;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }

/** Dark lines every few meters. Fades where they would be thinner than a pixel. */
float seams(vec2 p, vec2 every, float width) {
    vec2 q = abs(fract(p / every + 0.5) - 0.5) * every;
    vec2 blur = fwidth(p) + 1e-4;
    vec2 line = 1.0 - smoothstep(vec2(width), vec2(width) + blur, q);
    vec2 fade = clamp(width * 3.0 / blur, 0.0, 1.0);
    return max(line.x * fade.x, line.y * fade.y);
}

float sunReaches(vec3 normal) {
    vec3 p = v_place + normal * 0.12;
    vec2 at = vec2(dot(p, u_lightX), dot(p, u_lightY)) / u_reach * 0.5 + 0.5;
    float depth = -dot(p, u_light) / u_reach * 0.5 + 0.5 - 0.0004;
    float sum = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
        sum += depth < texture(u_shade, at + vec2(x, y) * u_texel).r ? 1.0 : 0.0;
    }
    return sum / 9.0;
}

void main() {
    vec3 look = normalize(v_look);
    vec3 n = normalize(v_normal);
    if (dot(n, look) < 0.0) n = -n;
    float facing = dot(n, look);
    vec3 base = vec3(0.7);
    float shine = 0.15, sharp = 24.0;
    vec3 glint = vec3(1.0), own = vec3(0.0);
    if (v_material == 0) {
        float tile = hash(floor(v_uv / vec2(1.4, 1.6)));
        base = mix(vec3(0.62, 0.62, 0.60), vec3(0.80, 0.80, 0.78), tile) * (1.0 - 0.55 * seams(v_uv, vec2(1.4, 1.6), 0.035));
    } else if (v_material == 1) {
        base = vec3(0.42, 0.43, 0.45); shine = 0.7;
    } else if (v_material == 2) {
        // Blue-black cells between copper wires, which light up at a flat angle
        float cell = hash(floor(v_uv / vec2(0.55, 1.1)));
        base = mix(vec3(0.030, 0.034, 0.085), vec3(0.055, 0.048, 0.10), cell);
        base = mix(base, vec3(0.26, 0.105, 0.035), 0.7 * pow(1.0 - facing, 1.5) + 0.12);
        base = mix(base, vec3(0.30, 0.17, 0.08), 0.7 * seams(v_uv, vec2(1.1), 0.02));
        base *= 1.0 - 0.5 * seams(v_uv, vec2(4.4, 9.0), 0.05);
        shine = 0.34; sharp = 90.0; glint = vec3(1.0, 0.62, 0.32);
    } else if (v_material == 3) {
        base = vec3(0.40, 0.23, 0.09) * (1.0 - 0.45 * seams(v_uv, vec2(1.1), 0.035)); shine = 0.3;
        own = vec3(0.30, 0.15, 0.05) * max(-dot(n, u_light), 0.0) * u_lit; // light that comes through
    } else if (v_material == 4) {
        base = vec3(0.86, 0.88, 0.92) * (1.0 - 0.35 * seams(v_uv, vec2(2.6, 1.7), 0.04)); shine = 0.35;
    } else if (v_material == 5) {
        base = vec3(0.05, 0.05, 0.06); shine = 0.5;
    } else if (v_material == 6) {
        float tile = hash(floor(v_uv / vec2(1.1, 2.2)) + 7.0);
        base = mix(vec3(0.40, 0.41, 0.36), vec3(0.60, 0.59, 0.52), tile) * (1.0 - 0.5 * seams(v_uv, vec2(1.1, 2.2), 0.04));
    } else if (v_material == 7) {
        float fold = hash(floor(v_uv * 3.0));
        base = mix(vec3(0.55, 0.34, 0.10), vec3(0.85, 0.60, 0.25), fold); shine = 1.0; glint = vec3(1.0, 0.8, 0.45);
    } else {
        base = vec3(0.1); own = vec3(1.0, 0.72, 0.40) * 1.6; shine = 1.0;
    }
    float front = max(dot(n, u_light), 0.0);
    float sun = front > 0.0 ? sunReaches(n) * u_lit : 0.0;
    // Low Sun through the air of Earth is red
    vec3 sunlight = mix(vec3(1.0, 0.42, 0.18), vec3(1.0, 0.97, 0.92), smoothstep(0.1, 0.95, u_lit)) * 1.9;
    vec3 middle = normalize(u_light + look);
    float gloss = pow(max(dot(n, middle), 0.0), sharp) * shine * sun;
    vec3 earth = mix(vec3(0.050, 0.060, 0.095), vec3(0.30, 0.42, 0.58), u_day) * (0.35 + 0.65 * smoothstep(-0.7, 0.9, n.z));
    vec3 light = base * (sunlight * front * sun + earth) + glint * gloss * sunlight * 0.8 + own;
    // The bright ground below shows in smooth surfaces
    light += glint * shine * 0.10 * earth * pow(1.0 - facing, 3.0);
    color = vec4(light, 1.0);
}`;

/** Puts the finished picture of a station into the scene, with its depth, so that lines pass behind it */
export const STAMP_FRAGMENT = `${HEADER}
in vec2 v_local;
out vec4 color;
uniform sampler2D u_image;
uniform float u_distance; // AU
uniform float u_resolved;
void main() {
    color = textureLod(u_image, v_local * 0.5 + 0.5, 0.0) * u_resolved;
    if (color.a < 0.004) discard;
    gl_FragDepth = clamp((log2(max(u_distance, 1e-12)) + 40.0) / 96.0, 0.0, 1.0); // as in bodyShaders.js
}`;

/** Many satellites as points. Positions in camera axes, in AU */
export const SWARM_VERTEX = `${HEADER}
layout(location = 0) in vec4 a_place; // w: sunlight
uniform vec2 u_resolution;
uniform float u_focal, u_size;
out float v_light, v_z;
void main() {
    v_light = a_place.w;
    v_z = a_place.z;
    if (a_place.z <= 0.0) { gl_Position = vec4(2, 2, 2, 1); gl_PointSize = 1.0; return; }
    gl_Position = vec4(a_place.xy * u_focal * 2.0 / u_resolution / a_place.z, 0.0, 1.0);
    gl_PointSize = u_size * clamp(pow(8e-5 / length(a_place.xyz), 0.35), 0.75, 2.2) * 2.0;
}`;
export const SWARM_FRAGMENT = `${HEADER}
in float v_light, v_z;
out vec4 color;
uniform vec3 u_tint;
void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragDepth = clamp((log2(max(v_z, 1e-12)) + 40.0) / 96.0, 0.0, 1.0); // as in bodyShaders.js
    color = vec4(u_tint * (exp(-d * d * 7.0) * 1.7 * (0.10 + 0.90 * v_light)) * (1.0 - smoothstep(0.8, 1.0, d)), 0.0);
}`;
