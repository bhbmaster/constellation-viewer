// Space stations and satellites, built from boxes and tubes in meters.
// Axes: x forward, y to the right, z down to Earth. Parts that follow the Sun are given around their hub:
// x along the wing, y across it, z toward the Sun.
import { add, cross, normalize, scale, subtract } from '../utils/Vector.js';

export const MATERIALS = { white: 0, metal: 1, cells: 2, back: 3, radiator: 4, dark: 5, cloth: 6, gold: 7, window: 8 };
export const VALUES = 13; // numbers per corner: position, normal, texture position (m), material, follows the Sun, hub

class Model {
    constructor() {
        this.data = [];
    }

    corner(place, normal, uv, material, hub) {
        this.data.push(...place, ...normal, ...uv, MATERIALS[material], hub ? 1 : 0, ...(hub ?? [0, 0, 0]));
    }

    /** Four corners in order around the edge. size: width and height in m, for the pattern */
    face(corners, normal, [width, height], material, hub = null) {
        const uvs = [[0, 0], [width, 0], [width, height], [0, height]];
        for (const i of [0, 1, 2, 0, 2, 3]) this.corner(corners[i], normal, uvs[i], material, hub);
        return this;
    }

    /** A box. axes: its own directions, materials: one, or [all, front (+z), back (-z)] */
    box(center, size, material, { hub = null, axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } = {}) {
        const [other, front = other, back = other] = [].concat(material);
        const half = axes.map((axis, i) => scale(axis, size[i] / 2));
        for (const [i, j, k] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
            for (const sign of [1, -1]) {
                const middle = add(center, scale(half[k], sign));
                const [u, v] = [scale(half[i], sign), half[j]];
                this.face([
                    subtract(subtract(middle, u), v), subtract(add(middle, u), v), add(add(middle, u), v), add(subtract(middle, u), v)
                ], scale(axes[k], sign), [size[i], size[j]], k === 2 ? (sign > 0 ? front : back) : other, hub);
            }
        }
        return this;
    }

    /** A straight bar between two points */
    bar(from, to, width, material = 'metal', hub = null) {
        const way = subtract(to, from);
        const z = normalize(way);
        const x = normalize(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z));
        return this.box(scale(add(from, to), 0.5), [width, width, Math.hypot(...way)], material, { hub, axes: [x, cross(z, x), z] });
    }

    /** A tube or cone with closed ends */
    tube(from, to, radius, material = 'white', { end = radius, sides = 24, caps = material } = {}) {
        const way = subtract(to, from);
        const long = Math.hypot(...way);
        const z = scale(way, 1 / long);
        const x = normalize(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z));
        const y = cross(z, x);
        const around = i => add(scale(x, Math.cos(i / sides * 2 * Math.PI)), scale(y, Math.sin(i / sides * 2 * Math.PI)));
        const slope = (radius - end) / long;
        for (let i = 0; i < sides; i++) {
            const [a, b] = [around(i), around(i + 1)];
            const [na, nb] = [a, b].map(side => normalize(add(side, scale(z, slope))));
            const spots = [add(from, scale(a, radius)), add(from, scale(b, radius)), add(to, scale(b, end)), add(to, scale(a, end))];
            const girth = 2 * Math.PI * radius / sides;
            const uvs = [[i * girth, 0], [(i + 1) * girth, 0], [(i + 1) * girth, long], [i * girth, long]];
            for (const j of [0, 1, 2, 0, 2, 3]) this.corner(spots[j], j === 0 || j === 3 ? na : nb, uvs[j], material, null);
            for (const [middle, normal, one, two, size] of [[from, scale(z, -1), b, a, radius], [to, z, a, b, end]]) {
                if (size < 0.01) continue;
                this.corner(middle, normal, [0, 0], caps, null);
                for (const side of [one, two]) this.corner(add(middle, scale(side, size)), normal, [size, 0], caps, null);
            }
        }
        return this;
    }

    /** A row of tubes along one line. stages: [[position, radius, material], ...] */
    stack(start, way, stages) {
        for (let i = 0; i < stages.length - 1; i++) {
            const [[a, radius, material = 'white'], [b, next]] = [stages[i], stages[i + 1]];
            if (material === 'none') continue;
            this.tube(add(start, scale(way, a)), add(start, scale(way, b)), radius, material, { end: Math.abs(next - radius) < 0.9 && b - a < 2.2 ? next : radius });
        }
        return this;
    }

    /** An open framework along y with a square cross-section */
    lattice(from, to, center, width, step) {
        const h = width / 2;
        const corners = [[-h, -h], [h, -h], [h, h], [-h, h]];
        const at = (i, y) => [center[0] + corners[i % 4][0], y, center[2] + corners[i % 4][1]];
        const bays = Math.round((to - from) / step);
        for (let i = 0; i < 4; i++) this.bar(at(i, from), at(i, to), 0.34);
        for (let bay = 0; bay <= bays; bay++) {
            const y = from + (to - from) * bay / bays;
            const next = y + (to - from) / bays;
            for (let i = 0; i < 4; i++) {
                this.bar(at(i, y), at(i + 1, y), 0.22);
                if (bay < bays) this.bar(at(i + bay % 2, y), at(i + 1 - bay % 2, next), 0.18);
            }
        }
        return this;
    }

    /** Two wings of solar cells on a hub, pointing both ways. reach: [from, to] along the wing */
    wings(hub, [from, to], width, { gap = 0, across = 0 } = {}) {
        for (const side of [1, -1]) {
            const middle = side * (from + to) / 2;
            for (const half of gap ? [1, -1] : [0]) {
                const wide = gap ? (width - gap) / 2 : width;
                this.box([middle, across + half * (gap + wide) / 2, 0], [to - from, wide, 0.12], ['metal', 'cells', 'back'], { hub });
            }
            if (gap) this.bar([side * 1, across, -0.35], [side * to, across, -0.35], 0.5, 'metal', hub);
            this.box([side * from, across, 0], [0.7, width, 0.5], 'metal', { hub });
            this.box([side * to, across, 0], [0.4, width, 0.3], 'metal', { hub });
        }
        return this;
    }
}

const X = [1, 0, 0];
const Y = [0, 1, 0];

function buildISS() {
    const model = new Model();
    const roof = -5.2; // height of the truss above the modules

    // The long line of modules, from the Russian end to the American one
    model.stack([0, 0, 0], X, [
        [-41.5, 0.9, 'cloth'], [-40.5, 1.35, 'cloth'], [-37.5, 1.35, 'cloth'], [-36.7, 1.1, 'cloth'], [-34.2, 1.1, 'dark'], // cargo ship
        [-33.8, 1.75, 'cloth'], [-32.6, 2.08, 'cloth'], [-26.6, 2.08, 'cloth'], [-25.2, 1.48, 'cloth'], [-21.8, 1.2, 'dark'], // Zvezda
        [-21.2, 1.5, 'cloth'], [-20, 2.05, 'cloth'], [-10.6, 2.05, 'cloth'], [-9.4, 1.2, 'dark'], // Zarya
        [-8.2, 1.6], [-7.4, 2.25], [-3.4, 2.25], [-2.6, 1.7], // Unity
        [-2.2, 2.15], [5.8, 2.15], [6.6, 1.7], // Destiny
        [7, 1.7], [7.6, 2.25], [13, 2.25], [13.7, 1.6], [14.2, 0.95, 'dark'], [15.6, 0.95] // Harmony
    ]);
    // A visiting crew ship at the front
    model.tube([15.6, 0, 0], [16.6, 0, 0], 1.0, 'white', { end: 1.9 }).tube([16.6, 0, 0], [19.4, 0, 0], 1.9, 'white', { end: 2 })
        .tube([19.4, 0, 0], [23, 0, 0], 2, 'dark');

    // Laboratories to both sides of Harmony
    model.stack([10.3, 0, 0], Y, [[2, 1.6], [3, 2.25], [9, 2.25], [9.7, 1.2]]); // Columbus
    model.stack([10.3, 0, 0], [0, -1, 0], [[2, 1.6], [3, 2.2], [14, 2.2], [14.6, 1.6]]); // Kibo
    model.tube([10.3, -9.5, -2], [10.3, -9.5, -6.2], 2.2).box([10.3, -18, 0.5], [5, 5.6, 3.6], ['white', 'gold', 'white']);
    for (const [x, y] of [[8.6, -21.4], [12, -21.4], [10.3, -21.6]]) model.box([x, y, 0], [1.3, 1.6, 1.4], 'gold');
    model.bar([12, -14.6, -1.6], [13.6, -18.6, -4.4], 0.4, 'white').bar([13.6, -18.6, -4.4], [12.6, -23, -2.6], 0.4, 'white');
    // Around Unity: airlock, Tranquility with its cupola, and the inflatable room
    model.stack([-5.4, 0, 0], Y, [[2, 1.6], [2.8, 2], [5.6, 2], [6, 1.1], [9, 1.1]]);
    model.stack([-5.4, 0, 0], [0, -1, 0], [[2, 1.6], [2.8, 2.25], [9, 2.25], [9.8, 1.4]]);
    model.tube([-5.4, -6, 2.2], [-5.4, -6, 3], 1.5, 'white').tube([-5.4, -6, 3], [-5.4, -6, 3.9], 1.45, 'window', { end: 0.8, sides: 6 });
    model.tube([-7.6, -7.4, 0], [-11.6, -7.4, 0], 1.6, 'cloth').tube([-5.4, 0, 2.2], [-5.4, 0, 8.6], 2.2);
    // Russian rooms above and below, with a capsule
    model.tube([-23.5, 0, 1.4], [-23.5, 0, 13.6], 2.1, 'cloth').tube([-23.5, 0, 13.6], [-23.5, 0, 16.4], 1.5, 'cloth')
        .tube([-23.5, 0, -1.4], [-23.5, 0, -5.6], 1.25, 'cloth').tube([-12, 0, 2], [-12, 0, 8], 1.2, 'cloth')
        .tube([-12, 0, 8], [-12, 0, 10.4], 1.1, 'cloth').tube([-12, 0, 10.4], [-12, 0, 12.6], 1.05, 'dark', { end: 1.35 });
    for (const side of [1, -1]) {
        model.box([-29.5, side * 9.4, 0], [3.4, 13.6, 0.12], ['metal', 'back', 'cells']); // wings of Zvezda
        model.box([-12, side * 5.4, 9], [2.2, 8, 0.1], ['metal', 'back', 'cells']);
        model.box([-23.5, side * 8.6, 9.6], [3, 12.6, 0.1], ['metal', 'back', 'cells']);
        model.bar([-29.5, side * 2, 0], [-29.5, side * 3, 0], 0.3);
    }

    // The truss, 94 m from end to end
    model.lattice(-51, 51, [1.5, 0, roof], 4, 4.25);
    for (const y of [-39, -20, 0, 20, 39]) model.box([1.5, y, roof], [2.6, y ? 8 : 12, 2.4], 'metal');
    for (const y of [-13, 13, -28.5, 28.5]) model.box([1.5, y, roof], [3.2, 3.4, 3.2], 'white');
    for (const y of [-26.4, 26.4]) model.tube([1.5, y - 0.6, roof], [1.5, y + 0.6, roof], 2.5, 'metal', { sides: 28 });
    for (const [x, y] of [[-1, 3], [3.4, 3], [-1, -3], [3.4, -3]]) model.bar([x, y / 2, -1.6], [x, y, roof + 2], 0.3);
    // Boxes with experiments and spare parts
    for (const [y, x, z] of [[17, 3.8, -8], [-17, 3.8, -8], [23, -0.4, -8], [-22, -0.6, -8.2], [8, 3.4, -8.2]]) model.box([x, y, z], [2.4, 2.8, 1.4], 'gold');

    // White radiators carry the heat away
    for (const side of [1, -1]) {
        for (const i of [0, 1, 2]) {
            model.box([-14, side * (9 + i * 3.8), roof + 1.6], [23, 3.4, 0.2], ['metal', 'radiator', 'radiator']);
            model.bar([-1, side * (9 + i * 3.8), roof], [-2.8, side * (9 + i * 3.8), roof + 1.6], 0.4);
        }
        for (const y of [30, 44]) model.box([1.5, side * y, roof + 8.4], [3.4, 0.2, 12.6], ['radiator', 'metal', 'metal']);
        // Eight wings that follow the Sun, with newer and darker panels in front of some
        for (const y of [35.4, 49.8]) {
            model.wings([1.5, side * y, roof], [3.4, 36.6], 11.4, { gap: 1.2 });
            for (const wing of [1, -1]) {
                if (y > 40 && wing * side > 0) continue;
                model.box([wing * 13.4, 0, 1.5], [18.2, 6, 0.1], ['metal', 'cells', 'dark'], { hub: [1.5, side * y, roof] });
            }
        }
    }
    // The robot arm
    const arm = [[6, 2.6, roof + 2], [7.4, 3.4, -8], [12.6, 6.4, -12.6], [17.4, 2.6, -8.4], [17.8, 2, -6.6]];
    arm.slice(1).forEach((spot, i) => model.bar(arm[i], spot, 0.42, 'white'));
    for (const spot of arm) model.box(spot, [0.9, 0.9, 0.9], 'white');
    // Lit windows
    for (const [x, z] of [[2, 2.1], [-14, 1.95], [-29, 1.98], [10.3, 2.16]]) model.tube([x, 0.7, z], [x, 0.7, z + 0.16], 0.32, 'window', { sides: 12 });
    return model.data;
}

function buildTiangong() {
    const model = new Model();
    model.stack([0, 0, 0], X, [[-15, 1.2, 'cloth'], [-14, 1.65], [-5.2, 1.65], [-4.4, 2.1], [2.6, 2.1], [3.6, 1.4], [6.4, 1.4, 'dark'], [6.8, 1.4]]);
    model.tube([-15, 0, 0], [-15.6, 0, 0], 1, 'dark').tube([-15.6, 0, 0], [-25, 0, 0], 1.67).tube([5, 0, 1.4], [5, 0, 2], 1, 'dark')
        .tube([5, 0, 2], [5, 0, 10], 1.35, 'cloth').tube([6.8, 0, 0], [7.4, 0, 0], 1, 'dark').tube([7.4, 0, 0], [15, 0, 0], 1.4, 'cloth');
    for (const side of [1, -1]) {
        model.stack([5, 0, 0], [0, side, 0], [[1.4, 1.2], [2.4, 2.1], [11, 2.1], [12, 1.6], [16.6, 1.6], [17.4, 0.9], [18.6, 0.9]]);
        model.bar([5, side * 18.4, 0], [5, side * 21.4, 0], 0.8).wings([5, side * 20.4, 0], [2.6, 27.4], 5.4);
        model.box([-10, side * 5.6, 0], [2.6, 7.4, 0.1], ['metal', 'back', 'cells']);
        model.box([-20, side * 6, 0], [2.4, 8.4, 0.1], ['metal', 'back', 'cells']);
        model.box([11, side * 5.4, 0], [2, 7.4, 0.1], ['metal', 'back', 'cells']).box([5, side * 9, -2.4], [3.2, 6, 0.3], ['radiator', 'radiator', 'radiator']);
    }
    model.bar([1, 0, -2.1], [2.4, 1.4, -6], 0.35, 'white').bar([2.4, 1.4, -6], [7, 3.4, -4], 0.35, 'white');
    for (const x of [-3, -1]) model.tube([x, 0.6, 2], [x, 0.6, 2.2], 0.3, 'window', { sides: 12 });
    return model.data;
}

function buildHubble() {
    const model = new Model();
    model.tube([-6.4, 0, 0], [-2.6, 0, 0], 2.1, 'white').tube([-2.6, 0, 0], [-2.2, 0, 0], 2.15, 'metal').tube([-2.2, 0, 0], [6, 0, 0], 1.55, 'white', { caps: 'dark' })
        .tube([5.6, 0, 0], [6.1, 0, 0], 1.6, 'metal', { caps: 'dark' });
    model.box([7.4, 0, -1.7], [3, 3, 0.12], ['metal', 'dark', 'white'], { axes: [normalize([1, 0, -0.5]), Y, normalize([0.5, 0, 1])] });
    for (const side of [1, -1]) {
        model.bar([0, side * 1.5, 0], [0, side * 2.6, 0], 0.18).box([0, 0, 0], [7.1, 2.45, 0.08], ['metal', 'cells', 'back'], { hub: [0, side * 4, 0] });
        model.bar([1.4, 0, side * 1.5], [1.4, 0, side * 4], 0.09).tube([1.4, 0, side * 4], [1.4, 0, side * 4.2], 0.65, 'metal');
    }
    for (const angle of [0.6, 1.7, 3.3, 4.6]) model.bar([-1.5, Math.cos(angle) * 1.65, Math.sin(angle) * 1.65], [5, Math.cos(angle) * 1.65, Math.sin(angle) * 1.65], 0.1, 'gold');
    return model.data;
}

function buildSatellite() {
    const model = new Model();
    model.box([0, 0, 0], [2.4, 1.8, 2.6], ['gold', 'white', 'gold']).box([0, 0, 1.6], [1.9, 1.5, 0.5], 'white');
    for (const x of [-0.6, 0.6]) model.tube([x, 0, 1.8], [x, 0, 2.6], 0.2, 'metal', { end: 0.5, caps: 'dark' });
    for (const side of [1, -1]) {
        model.bar([0, side * 0.9, 0], [0, side * 1.6, 0], 0.14);
        for (const i of [0, 1, 2]) model.box([0, 0, 0], [2.1, 1.95, 0.06], ['metal', 'cells', 'back'], { hub: [0, side * (2.7 + i * 2.05), 0] });
    }
    return model.data;
}

function buildRocket() {
    const model = new Model();
    model.tube([-4, 0, 0], [3.6, 0, 0], 1.6, 'white').tube([3.6, 0, 0], [5, 0, 0], 1.6, 'cloth', { end: 0.9, caps: 'dark' })
        .tube([-4.5, 0, 0], [-4, 0, 0], 1.25, 'metal').tube([-6, 0, 0], [-4.5, 0, 0], 0.85, 'dark', { end: 0.35 })
        .tube([-0.4, 0, 0], [0.4, 0, 0], 1.64, 'dark', { caps: 'white' });
    for (const angle of [0.5, 2.6, 4.7]) model.bar([-4.4, Math.cos(angle) * 1.68, Math.sin(angle) * 1.68], [3.4, Math.cos(angle) * 1.68, Math.sin(angle) * 1.68], 0.16);
    return model.data;
}

/** Builders by the name of the model. Each returns a list of corners, three for each triangle. */
export const MODELS = { iss: buildISS, tiangong: buildTiangong, hubble: buildHubble, satellite: buildSatellite, rocket: buildRocket };
