// GLSL programs for the wild ones: neutron stars, stars that circle each other closely, stars that lose their gas to
// a black hole, and jets. All of them have depth, so that the camera can circle and enter them.
import { HEADER, NOISE } from './shaders.js';
import { DITHER } from './nebulaShaders.js';

const VIEW = `${DITHER}
out vec4 color;
uniform vec2 u_resolution;
uniform float u_focal, u_fade, u_time, u_seed;
uniform vec3 u_center;                  // middle of the object as the camera sees it
uniform vec3 u_axisX, u_axisY, u_axisZ; // its axes as the camera sees them
vec3 rayHere() { return normalize(vec3((gl_FragCoord.xy - u_resolution * 0.5) / u_focal, 1.0)); }
/** From the middle of the object to the closest point on a line of sight. Exact for something tiny and far away too. */
vec3 missOf(vec3 ray) { return cross(cross(u_center, ray), ray); }
vec3 inAxes(vec3 v) { return vec3(dot(v, u_axisX), dot(v, u_axisY), dot(v, u_axisZ)); }
vec3 turned(vec3 v, float angle) { float c = cos(angle), s = sin(angle); return vec3(c * v.x + s * v.y, c * v.y - s * v.x, v.z); }
vec3 soften(vec3 light) { return light / (1.0 + 0.22 * max(light.r, max(light.g, light.b))); }
`;

/**
 * A neutron star with two beams along its magnetic axis, which sweep around as it turns. Its pulsar wind makes a ring
 * and two jets along the axis of rotation. Lengths are in radii of the star.
 */
export const PULSAR = `${HEADER}${NOISE}${VIEW}
uniform float u_spin, u_tilt;  // how far it has turned, and the angle between the magnetic and the turning axis
uniform float u_ring, u_beam;  // strength of the ring with its jets, and of the beams
uniform float u_flare;         // a burst that runs over the surface, from 0 to 1
uniform vec3 u_tint, u_glow;   // of the star and of what it throws out
const float REACH = 62.0;
void main() {
    vec3 ray = rayHere();
    float along = dot(u_center, ray);
    vec3 miss = missOf(ray);
    float inside = REACH * REACH - dot(miss, miss);
    if (inside <= 0.0) discard;
    float half_ = sqrt(inside), start = max(-half_, -along);
    if (start >= half_) discard;
    vec3 o = turned(inAxes(miss), u_spin), d = turned(inAxes(ray), u_spin); // turns with the star
    vec3 m = vec3(sin(u_tilt), 0.0, cos(u_tilt));
    float gap = length(o), solid = half_, pixel = max(along, 0.0) / u_focal;
    vec3 light = vec3(0.0);
    float cover = 1.0 - smoothstep(1.0 - pixel, 1.0 + pixel, gap);
    if (cover > 0.0 && -sqrt(max(1.0 - gap * gap, 0.0)) > start) {
        solid = -sqrt(max(1.0 - gap * gap, 0.0));
        vec3 n = normalize(o + d * solid);
        float facing = max(-dot(n, d), 0.0), pole = abs(dot(n, m));
        float crust = fbm(n * 5.0 + u_seed, 5), cracks = pow(1.0 - abs(2.0 * fbm(n * 9.0 + u_seed, 5) - 1.0), 9.0);
        light = u_tint * (0.10 + 0.50 * facing) * (0.15 + 1.3 * crust * crust * 1.6);
        light += u_glow * cracks * (0.35 + 3.0 * u_flare);
        light += mix(u_tint, vec3(1.0), 0.6) * (smoothstep(0.92, 1.0, pole) * 2.4 + exp(-sq((pole - 0.93) / 0.025)) * 1.2); // hot caps under the beams
        light += u_glow * pow(1.0 - facing, 3.0) * 1.1;
        light *= cover;
    }
    // Most samples near the star, where the beams are thin
    float width = 3.0, from = asinh(start / width), to = asinh(max(solid, start) / width), dither = ditherAt(gl_FragCoord.xy), before = start;
    vec3 glow = vec3(0.0);
    for (int i = 0; i < 46; i++) {
        float t = width * sinh(mix(from, to, (float(i) + dither) / 46.0)), next = width * sinh(mix(from, to, (float(i) + 1.0) / 46.0));
        float step_ = next - before;
        before = next;
        vec3 p = o + d * t;
        float r = length(p);
        if (r < 1.0) continue;
        float fade = (1.0 - smoothstep(0.62, 1.0, r / REACH)) * smoothstep(0.0, 3.0, t + along);
        vec3 b = turned(p, -r * 0.011); // light needs time, so the beams trail behind like water from a turning hose
        float up = dot(b, m), side = length(b - m * up), wide = 0.32 + 0.105 * abs(up);
        float reach = side / wide;
        float streaks = reach > 2.4 ? 0.0 : 0.45 + 1.1 * noise(normalize(b - m * up + 1e-5) * 2.2 + abs(up) * 0.35 - u_time * 5.0);
        float beam = exp(-sq(side / wide)) * (0.35 + exp(-sq(side / wide) * 6.0) * 1.2) / wide * exp(-abs(up) / 34.0) * smoothstep(0.7, 1.4, abs(up));
        glow += mix(u_glow, vec3(1.0), 0.35 * exp(-abs(up) * 0.10)) * beam * streaks * u_beam * 0.30 * fade * step_;
        glow += u_glow * (exp(-(r - 1.0) * 1.5) * 0.12 + 0.010 / (r * r)) * fade * step_ * (1.0 + 4.0 * u_flare);
        if (u_ring > 0.0) {
            vec3 q = turned(p, -u_spin); // stands still while the star turns
            float flat_ = length(q.xy), a = atan(q.y, q.x);
            float ring = exp(-sq((flat_ - 21.0) / 2.2) - sq(q.z / 1.3)) * 1.1 + exp(-sq((flat_ - 40.0) / 7.0) - sq(q.z / 4.5)) * 0.42
                + 0.05 * exp(-sq(q.z / 2.0)) * smoothstep(4.0, 18.0, flat_) * (1.0 - smoothstep(38.0, 56.0, flat_));
            float wisps = ring < 0.004 ? 0.0 : noise(vec3(cos(a) * 3.0, sin(a) * 3.0, flat_ * 0.30 - u_time * 0.8)) * 0.8 + noise(vec3(cos(a) * 8.0, sin(a) * 8.0, flat_ * 0.9 - u_time * 1.6)) * 0.5;
            float high = abs(q.z), bend = 1.6 * sin(high * 0.13 - u_time * 0.5) * smoothstep(8.0, 45.0, high) * sign(q.z);
            float aside = length(q.xy - vec2(bend, 0.6 * bend)) / (0.7 + 0.055 * high);
            float jet = aside > 2.4 ? 0.0 : exp(-aside * aside) * exp(-high / 26.0) * smoothstep(2.0, 6.0, high) * (0.5 + 0.9 * noise(vec3(q.xy, high * 0.5 - u_time * 4.0)));
            glow += (mix(u_glow, vec3(0.75, 0.55, 1.0), 0.5) * ring * wisps * wisps * 0.16 + u_glow * jet * 0.24) * u_ring * fade * step_;
        }
    }
    light += glow;
    light += mix(u_glow, vec3(1.0), 0.5) * exp(-max(gap - 1.0, 0.0) * 2.6) * 0.35 * (1.0 - cover) * step(start, 0.0);
    color = vec4(soften(light), cover * step(solid, half_ - 1e-3)) * u_fade;
}`;

/**
 * Two stars that circle each other, seen from a place that turns with them: one in the middle, the other at x = 1.
 * Gravity and the turning give them their shape. Gas can stream from the second to a disk around the first.
 */
export const PAIR = `${HEADER}${NOISE}${VIEW}
uniform float u_angle;            // where the second star stands on its orbit
uniform float u_share;            // its part of the mass of both
uniform vec2 u_edge;              // value of the potential at the surface, and place of the balance point between them
uniform int u_first, u_second;    // what they are: 0 too small to see, 1 a star shaped by gravity, 2 a ball
uniform vec2 u_sizes;             // radii of the balls
uniform vec3 u_tintA, u_tintB, u_gasTint;
uniform float u_disk, u_stream;   // radius of the disk, strength of the stream
uniform float u_gas;              // how much of the gas shows: less when the camera is right inside it
uniform float u_waves, u_tail, u_heat; // ripples in space, gas blown off the second star, and light that falls on it
uniform vec2 u_beams;             // strength of the beams of each
uniform vec4 u_poles;             // directions of these beams: tilt and turn for each
const float REACH = 2.6;

float pull(vec3 p) {
    return (1.0 - u_share) / length(p) + u_share / length(p - vec3(1, 0, 0)) + 0.5 * (sq(p.x - u_share) + p.y * p.y);
}
vec3 slope(vec3 p) {
    vec3 q = p - vec3(1, 0, 0);
    float a = length(p), b = length(q);
    return -(1.0 - u_share) * p / (a * a * a) - u_share * q / (b * b * b) + vec3(p.x - u_share, p.y, 0.0);
}
/** Glowing surface. n: outward, p: place that keeps its pattern */
vec3 surface(vec3 p, vec3 n, vec3 d, vec3 tint, float weight, float toOther) {
    float facing = max(-dot(n, d), 0.0);
    float cells = fbm(p * 16.0 + vec3(0.0, 0.0, u_time * 0.12), 5) * (0.55 + fbm(p * 60.0 - u_time * 0.1, 3));
    float fire = pow(max(1.0 - abs(2.0 * fbm(p * 7.0 + vec3(u_time * 0.05), 5) - 1.0), 0.0), 7.0);
    float spots = smoothstep(0.62, 0.72, fbm(p * 5.0 + u_seed, 4)) * step(tint.b, tint.r);
    vec3 deep = tint * tint * vec3(0.95, 0.85, 0.95); // darker places show more colour
    vec3 light = mix(deep * 0.42, tint * 1.05, smoothstep(0.08, 0.62, cells)) * (0.24 + 0.72 * facing) * weight;
    light *= 1.0 - 0.65 * spots;
    light += mix(deep, tint, 0.4) * (fire * 0.55 + pow(1.0 - facing, 3.0) * 0.35) * weight;
    return light + vec3(0.55, 0.75, 1.0) * u_heat * toOther * (0.5 + 0.8 * cells); // the side that faces a hot disk
}
vec3 poleOf(vec2 way) { return vec3(sin(way.x) * cos(way.y), sin(way.x) * sin(way.y), cos(way.x)); }

/** Gas at a place: colour and light, and how much light it swallows. near: distance to the closest gas */
vec4 gasAt(vec3 p, out float near) {
    vec4 gas = vec4(0.0);
    near = 1.0;
    float r = length(p.xy), a = atan(p.y, p.x);
    if (u_disk > 0.0) {
        float thick = 0.010 + 0.065 * r, t = r / u_disk;
        near = min(near, max(abs(p.z) - thick * 1.5, r - u_disk * 1.1));
        if (t < 1.15 && abs(p.z) < thick * 3.0) {
            float turn = u_time * 0.10 / pow(max(r, 0.02), 1.5), wind = 0.0;
            for (int i = 0; i < 2; i++) { // two copies fade into each other, so that the pattern never winds up
                float phase = fract(u_time / 9.0 + float(i) * 0.5), b = a - 0.55 / pow(max(r, 0.03), 1.5) * (phase - 0.5) * 0.9 + float(i) * 2.1;
                wind += (0.65 * fbm(vec3(cos(b) * 2.2, sin(b) * 2.2, log(max(r, 0.01)) * 5.0 + u_seed), 4) + 0.35 * noise(vec3(cos(b), sin(b), r * 60.0) * vec3(1.5, 1.5, 1.0))) * (1.0 - abs(2.0 * phase - 1.0));
            }
            float arms = 0.65 + 0.35 * cos(2.0 * a - 7.0 * log(max(r, 0.02)));
            float body = exp(-sq(p.z / thick)) / thick * (1.0 - smoothstep(0.82, 1.08, t + 0.25 * (wind - 0.5))) * smoothstep(0.012, 0.05, r);
            vec3 heat = mix(mix(vec3(0.70, 0.84, 1.0), u_gasTint * 1.1, smoothstep(0.05, 0.45, t)), u_gasTint * vec3(0.95, 0.55, 0.35), smoothstep(0.45, 1.0, t));
            gas += vec4(heat * (0.10 + 0.20 / (0.10 + t * t * 3.0)) * smoothstep(0.18, 0.75, wind) * arms * 0.60, 0.75 * smoothstep(0.15, 0.6, wind)) * body;
        }
    }
    if (u_stream > 0.0) {
        float gone = clamp(1.0 - r / u_edge.y, 0.0, 1.0), way = 1.15 * pow(gone, 1.35), wide = 0.020 + 0.030 * sqrt(1.0 - gone * 0.8);
        float off = length(vec2((a - way) * r * mix(1.0, 0.75, gone), p.z)), limit = max(r - u_edge.y - 0.05, u_disk * 0.72 - r);
        near = min(near, max(max(off - wide * 1.6, 0.0), limit));
        if (limit < 0.0) {
            float lumps = 0.35 + 1.3 * fbm(vec3(p.xy * 16.0 + vec2(u_time * 0.9, 0.0) * mat2(cos(a), -sin(a), sin(a), cos(a)), p.z * 20.0), 4);
            float body = exp(-sq(off / wide)) * smoothstep(0.0, 0.06, -limit) / wide;
            gas += vec4(mix(u_tintB, u_gasTint, 0.35 + 0.4 * gone) * 0.34 * lumps, 0.45 * lumps) * body * u_stream;
        }
        // Where it hits the edge of the disk it lights up
        float rim = max(u_disk, u_sizes.x), hit = 1.15 * pow(1.0 - rim / u_edge.y, 1.35);
        vec3 spot = p - vec3(cos(hit), sin(hit), 0.0) * rim * 0.96;
        gas.rgb += vec3(1.0, 0.92, 0.82) * exp(-dot(spot, spot) / 0.0022) * 5.0 * u_stream;
        near = min(near, max(length(spot) - 0.06, 0.0));
    }
    if (u_tail > 0.0) { // a hot wind strips the second star, and its gas trails behind
        vec3 q = p - vec3(1, 0, 0);
        float back = q.x, bend = 0.55 * back * back, wide = u_sizes.y * 1.2 + 0.30 * max(back, 0.0);
        float off = length(vec2(q.y + bend, q.z)) / wide;
        near = min(near, max(max(off - 1.8, 0.0) * wide, max(-back - u_sizes.y * 1.6, back - 1.5)));
        if (back > -u_sizes.y * 1.5 && back < 1.5) {
            float torn = fbm(vec3(back * 5.0 - u_time * 0.9, q.yz * 9.0), 5);
            float body = exp(-off * off * 1.4) * (1.0 - smoothstep(0.5, 1.5, back)) * smoothstep(-u_sizes.y * 1.5, 0.0, back) / wide;
            gas += vec4(mix(vec3(1.0, 0.45, 0.35), vec3(0.45, 0.60, 1.0), smoothstep(0.0, 1.1, back)) * smoothstep(0.30, 0.75, torn) * 0.55, 0.12) * body * u_tail;
        }
    }
    return gas;
}

void main() {
    vec3 ray = rayHere();
    float along = dot(u_center, ray);
    vec3 miss = missOf(ray);
    float inside = REACH * REACH - dot(miss, miss);
    if (inside <= 0.0) discard;
    float half_ = sqrt(inside), start = max(-half_, -along), end = half_;
    if (start >= end) discard;
    vec3 o = turned(inAxes(miss), u_angle), d = turned(inAxes(ray), u_angle);
    float pixel = 1.2 / u_focal, cover = 0.0;
    vec3 halo = vec3(0.0); // glow around the stars
    vec3 star = vec3(0.0);

    // Stars that gravity has shaped: walk to where the potential reaches the value of their surface
    if (u_first == 1 || u_second == 1) {
        bool both = u_first == 1 && u_second == 1;
        vec3 middle = both ? vec3(0.5, 0.0, 0.0) : u_second == 1 ? vec3(1, 0, 0) : vec3(0.0);
        float size = both ? 1.12 : u_second == 1 ? (1.0 - u_edge.y) * 0.997 : u_edge.y * 1.03; // not beyond the point of balance
        float at = dot(middle - o, d), room = size * size - dot(o + d * at - middle, o + d * at - middle);
        if (room > 0.0) {
            float t = max(at - sqrt(room), start), last = at + sqrt(room), closest = 1e9, beside = 1e9;
            for (int i = 0; i < 70 && t < last; i++) {
                vec3 p = o + d * t, g = slope(p);
                float gap = (u_edge.x - pull(p)) / max(length(g), 0.2);
                float share = gap / max((t + along) * pixel, 1e-6);
                closest = min(closest, share);
                beside = min(beside, gap);
                if (share < 0.35) {
                    vec3 n = -normalize(g);
                    bool isSecond = u_second == 1 && (!both || p.x > u_edge.y);
                    vec3 other = normalize((isSecond ? vec3(0.0) : vec3(1, 0, 0)) - p);
                    float weight = clamp(0.62 + 0.42 * pow(length(g) / 3.2, 0.5), 0.55, 1.35); // where gravity is weak, a star is cooler
                    star = surface(p - (isSecond ? vec3(1, 0, 0) : vec3(0.0)), n, d, isSecond ? u_tintB : u_tintA, weight, isSecond ? smoothstep(0.0, 1.0, dot(n, other)) : 0.0);
                    cover = 1.0;
                    end = t;
                    break;
                }
                t += max(gap * 0.75, 0.0015);
            }
            if (cover == 0.0) halo += (both ? mix(u_tintA, u_tintB, 0.5) : u_second == 1 ? u_tintB : u_tintA) * (exp(-beside * 34.0) * 0.40 + exp(-beside * 9.0) * 0.10) * smoothstep(0.0, 0.12, size - sqrt(size * size - room));
            if (cover == 0.0 && closest < 1.35) { cover = (1.35 - closest); star = mix(u_tintB, u_tintA, float(!both && u_first == 1)) * 0.55 * cover; }
        }
    }
    for (int i = 0; i < 2; i++) { // balls
        if ((i == 0 ? u_first : u_second) != 2) continue;
        vec3 middle = vec3(float(i), 0.0, 0.0);
        float size = i == 0 ? u_sizes.x : u_sizes.y, at = dot(middle - o, d), gap = length(o + d * at - middle), edge = max(at + along, 0.0) * pixel;
        halo += (i == 0 ? u_tintA : u_tintB) * exp(-max(gap - size, 0.0) / size * 3.0) * 0.30 * step(size, gap) * step(start, at);
        float hit = 1.0 - smoothstep(size - edge, size + edge, gap), t = at - sqrt(max(size * size - gap * gap, 0.0));
        if (hit <= 0.0 || t > end || t < start) continue;
        vec3 n = normalize(o + d * t - middle), q = turned(n, u_time * (i == 0 ? 2.4 : 0.6)); // they turn on their own
        vec3 tint = i == 0 ? u_tintA : u_tintB;
        star = surface(q * 0.6, n, d, tint, 1.0, i == 1 ? smoothstep(-0.1, 1.0, -n.x) : 0.0) * hit;
        cover = hit;
        end = hit > 0.5 ? t : end;
    }

    vec3 light = vec3(0.0);
    float clear = 1.0;
    if (u_gas > 0.0 && (u_disk > 0.0 || u_stream > 0.0 || u_tail > 0.0)) {
        float t = start, dither = ditherAt(gl_FragCoord.xy), near;
        for (int i = 0; i < 84 && t < end; i++) {
            vec3 p = o + d * t;
            vec4 here = gasAt(p, near);
            float width = clamp(max(near * 0.8, 0.0) + (0.008 + 0.028 * length(p)), 0.008, 0.4) * (i == 0 ? dither : 1.0);
            width = min(width, end - t);
            float pass = exp(-here.a * width * u_gas);
            light += clear * here.rgb * width * u_gas * smoothstep(0.0, 0.12, t + along);
            clear *= pass;
            t += width;
            if (clear < 0.02) break;
        }
    }
    // Beams of pulsars, and the glow of what is too small to see
    for (int i = 0; i < 2; i++) {
        vec3 middle = vec3(float(i), 0.0, 0.0), q = o - middle;
        float at = -dot(q, d), gap = length(q + d * at);
        float shown = step(start, at) * step(at, end + 0.02);
        vec3 tint = i == 0 ? u_tintA : u_tintB;
        if ((i == 0 ? u_first : u_second) == 0) light += clear * shown * (tint * 0.0005 / (gap * gap + 0.00012) + vec3(1.0) * exp(-sq(gap / 0.012)) * 3.0) * (i == 0 ? mix(1.0, u_gas, step(0.001, u_disk)) : 1.0);
        float strength = i == 0 ? u_beams.x : u_beams.y;
        if (strength <= 0.0) continue;
        vec3 m = poleOf(i == 0 ? u_poles.xy : u_poles.zw);
        // The point of the beam that is closest to the line of sight
        float b = dot(d, m), below = max(1.0 - b * b, 1e-3), up = (dot(q, m) - dot(q, d) * b) / below, t = up * b - dot(q, d);
        if (t < start || t > end) continue;
        float side = length(q + d * t - m * up), wide = 0.010 + 0.085 * abs(up);
        light += clear * tint * strength * exp(-sq(side / wide) * 1.6) * exp(-abs(up) * 2.6) / sqrt(below) * (0.55 + 0.6 * noise(vec3(abs(up) * 14.0 - u_time * 7.0, side / wide * 2.0, u_seed))) * 0.85;
    }
    if (u_waves > 0.0) { // ripples in space and time, which no eye can see: only their pattern is real
        float t = -o.z / (abs(d.z) < 1e-4 ? 1e-4 : d.z);
        if (t > start && t < end) {
            vec3 p = o + d * t;
            float r = length(p.xy - vec2(u_share, 0.0)), wave = cos(2.0 * atan(p.y, p.x - u_share) + r * 13.0);
            light += clear * vec3(0.22, 0.42, 1.0) * u_waves * pow(max(0.5 + 0.5 * wave, 0.0), 5.0) * smoothstep(0.45, 0.95, r) * (1.0 - smoothstep(1.2, 2.5, r)) * 0.22 * min(abs(d.z) * 3.0, 1.0);
        }
    }
    light += clear * (star + halo * (1.0 - min(cover, 1.0)));
    color = vec4(soften(light), 1.0 - clear * (1.0 - min(cover, 1.0))) * u_fade;
}`;

/**
 * Two jets that shoot out along an axis. They look alike from any distance, so lengths are in distances of the camera.
 * That keeps them exact next to a black hole as well as millions of times farther away.
 */
export const JET = `${HEADER}${NOISE}${VIEW}
uniform vec3 u_jetTint, u_jetEnd;  // colours near the source and at the end
uniform float u_length;            // of each jet
uniform float u_root;              // where they start, and half as wide as they are there
uniform float u_spread;            // how fast they get wider
uniform float u_pace;              // speed of the gas as a share of the speed of light
uniform float u_scale;             // logarithm of the distance of the camera, to keep the pattern in place
uniform float u_shadow;            // radius of the dark ball in the middle that hides what is behind it
uniform float u_head;              // light where they run into the gas around them
uniform vec2 u_swing;              // for jets that swing around: how far, and how tightly their spiral is wound
uniform float u_power;

/** Part of a line of sight inside a cone, or an empty one */
vec2 crossing(vec3 o, vec3 d, float side, float wide, float root) {
    float k = wide * wide, s = o.z * side + root / wide, dz = d.z * side;
    float a = dot(d.xy, d.xy) - k * dz * dz, b = dot(o.xy, d.xy) - k * s * dz, c = dot(o.xy, o.xy) - k * s * s;
    float under = b * b - a * c;
    if (abs(a) < 1e-6) a = 1e-6;
    if (under <= 0.0) return a < 0.0 && s > 0.0 ? vec2(-1e4, 1e4) : vec2(1.0, 0.0);
    float root_ = sqrt(under), p = (-b - root_) / a, q = (-b + root_) / a;
    vec2 cut = vec2(min(p, q), max(p, q));
    if (a > 0.0) return s + dz * (cut.x + cut.y) * 0.5 > 0.0 ? cut : vec2(1.0, 0.0);
    return dz > 0.0 ? vec2(cut.y, 1e4) : vec2(-1e4, cut.x);
}
void main() {
    // Places on the line of sight are measured from the closest point, where the camera is at -along
    vec3 ray = rayHere(), miss = missOf(ray), o = inAxes(miss), d = inAxes(ray);
    float along = dot(u_center, ray);
    float gap = length(miss), dither = ditherAt(gl_FragCoord.xy), hidden = 1e9;
    if (gap < u_shadow && along > 0.0) hidden = 0.0;
    vec3 light = vec3(0.0);
    for (int j = 0; j < 2; j++) {
        float side = j == 0 ? 1.0 : -1.0, open = u_spread * 2.2 + u_swing.x * 1.15;
        vec2 cut = crossing(o, d, side, open, u_root * 2.2);
        cut.x = max(cut.x, -along);
        // Not farther than the ends of the jet
        float dz = d.z * side, z = o.z * side, limit = u_length * 1.12;
        if (abs(dz) > 1e-5) {
            float a = (u_root - z) / dz, b = (limit - z) / dz;
            cut = vec2(max(cut.x, min(a, b)), min(cut.y, max(a, b)));
        } else if (z < u_root || z > limit) continue;
        cut.y = min(cut.y, hidden);
        if (cut.y <= cut.x) continue;
        // Gas that comes toward us at this speed is much brighter than the other jet
        float toward = -d.z * side, boost = pow(sqrt(1.0 - u_pace * u_pace) / (1.0 - u_pace * toward), 2.6);
        boost = clamp(boost, 0.04, 7.0) / (1.0 + 0.1 * boost);
        bool isLong = cut.y + along > max(cut.x + along, 0.02) * 4.0;
        float low = log(max(cut.x + along, 0.02)), high = log(max(cut.y + along, 0.021)), before = cut.x;
        int steps = u_swing.x > 0.0 ? 44 : 22;
        for (int i = 0; i < steps; i++) {
            float share = (float(i) + dither) / float(steps), next = (float(i) + 1.0) / float(steps);
            float t = isLong ? exp(mix(low, high, share)) - along : mix(cut.x, cut.y, share), edge = isLong ? exp(mix(low, high, next)) - along : mix(cut.x, cut.y, next);
            float width = max(edge - before, 0.0);
            before = edge;
            vec3 p = o + d * t;
            float s = p.z * side;
            if (s <= u_root) continue;
            float wide = u_root * 0.5 + u_spread * s, depth = log(s) + u_scale;
            vec2 off = p.xy;
            float share_ = s / u_length;
            if (u_swing.x > 0.0) { // the source swings around, and every drop flies on straight from there
                float a = share_ * u_swing.y - u_time * 0.35;
                off -= side * vec2(cos(a), sin(a)) * u_swing.x * s;
            } else { // a gentle bend
                float a = depth * 1.7 + float(j) * 2.0;
                off += vec2(cos(a), sin(a)) * wide * 0.35;
            }
            float r = length(off) / wide, a = atan(off.y, off.x);
            if (r > 3.0) continue;
            float flow = u_swing.x > 0.0 ? share_ * 26.0 - u_time * 1.3 : depth * 5.0 - u_time * 1.1;
            float knots = smoothstep(0.35, 0.85, noise(vec3(flow, u_seed, side * 3.0))) * 0.9 + 0.35 * noise(vec3(flow * 3.1, r * 2.0, u_seed));
            knots *= 0.45 + 1.1 * noise(vec3(off / wide * 5.0, flow * 4.0 + u_seed));
            float thread = pow(max(0.5 + 0.5 * cos(a * 2.0 - depth * 9.0 * side + u_time * 1.4), 0.0), 3.0);
            float body = exp(-r * r * 5.0) * (0.25 + 1.9 * knots) + exp(-sq((r - 0.75) * 3.2)) * (0.10 + 0.40 * thread);
            float fade = exp(-share_ * 1.5) * (1.0 - smoothstep(0.80, 1.05, share_)) * smoothstep(u_root, u_root * 2.5, s) * smoothstep(0.0, 0.25, t + along);
            vec3 tint = mix(mix(u_jetTint, vec3(1.0), 0.45 * exp(-r * r * 9.0)), u_jetEnd, smoothstep(0.15, 0.9, share_));
            light += tint * body * fade * width / wide * 0.36 * boost;
            if (u_head > 0.0) { // shock at the end, shaped like the bow of a ship
                float bow = share_ + 0.10 * r * r * (u_spread * 3.0);
                light += u_jetEnd * u_head * exp(-sq((bow - 0.90) / 0.045)) * exp(-r * r * 0.55) * (0.4 + 1.2 * noise(vec3(off / wide * 2.5, s / u_length * 30.0))) * width / wide * 0.9;
            }
        }
    }
    color = vec4(soften(light * u_power) * u_fade, 0.0);
}`;
