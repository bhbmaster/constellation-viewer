// Which picture each deep sky object gets
export const DEEP_SKY_KINDS = { galaxy: 0, nebula: 1, shell: 2, globular: 3, open: 4, dark: 5 };

// Shape of objects that differ from the default: flat is height/width, angle in radians
export const SHAPES = {
    M31: { flat: 0.32, angle: -0.9 }, M33: { flat: 0.7, angle: 0.4 }, M81: { flat: 0.55, angle: 1.0 },
    M82: { flat: 0.2, angle: -0.4 }, M51: { flat: 0.9, angle: 0.3 }, M104: { flat: 0.17, angle: 0.05 },
    M57: { kind: 'shell' }, M27: { kind: 'shell', angle: 0.5 }, M97: { kind: 'shell' },
    M76: { kind: 'shell', angle: 0.9 }, 'NGC 7293': { kind: 'shell' }
};

/** Entry of an object in one of these tables, by its catalog number */
export const shapeOf = (table, { name }) => table[name.match(/^(M\d+|NGC \d+)/)?.[0]] ?? {};

/** A number that gives each object its own pattern. What a weapon left behind brings its own. */
export const seedOf = ({ seed, ra, dec }) => seed ?? (ra * 7.3 + dec * 1.7 + 200) % 50;

const RED = [1.0, 0.16, 0.24];
const VIOLET = [0.52, 0.28, 1.0];
const TEAL = [0.24, 0.66, 1.0];
const ORANGE = [1.0, 0.34, 0.14];

/**
 * How nebulae look in space, by form. stretch: size along their axes (see axesOfNebula), hollow: radius of an empty middle,
 * core: light in the very middle, dust: how much light they swallow, colors: from the middle outward, stars: how many of their own stars show
 */
const FORMS = {
    gas: { stretch: [1, 1, 1], hollow: 0, core: 1, dust: 3.0, colors: [TEAL, VIOLET, RED] },
    shell: { stretch: [1, 1, 1.35], hollow: 0, dust: 0.5, colors: [[0.12, 0.60, 0.82], [0.55, 0.85, 0.75], ORANGE] },
    remnant: { stretch: [1, 0.92, 1], hollow: 0, core: 0.25, dust: 0.4, colors: [[0.22, 0.42, 1.0], [0.25, 0.80, 0.85], ORANGE] },
    dark: { stretch: [1, 1, 1], hollow: 0, dust: 7, colors: [[0.03, 0.02, 0.02], [0.045, 0.026, 0.020], [0.03, 0.02, 0.02]] }
};
const NEBULAE = {
    M1: { form: 'remnant', core: 1.0, stretch: [1.1, 0.8, 0.9], stars: 1 },
    M42: { stretch: [1.15, 1.05, 0.95], core: 2.5, colors: [[0.62, 0.42, 1.0], [0.72, 0.28, 0.95], RED] },
    'NGC 6960': { form: 'remnant', core: 0 },
    'NGC 2237': { hollow: 0.42, core: 0, stretch: [1.05, 1.05, 0.8], colors: [[0.55, 0.45, 0.95], [1.0, 0.24, 0.40], RED] }
};

/** Everything NebulaRenderer needs to know about the look of one nebula */
export function nebulaLook(object) {
    const { kind, angle = 0 } = shapeOf(SHAPES, object);
    const own = shapeOf(NEBULAE, object);
    const form = own.form ?? (object.type === 'dark' ? 'dark' : object.seed !== undefined ? 'remnant' : kind === 'shell' ? 'shell' : 'gas');
    return { form, angle, ...FORMS[form], ...own };
}
