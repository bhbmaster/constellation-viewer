// Which picture each deep sky object gets
export const DEEP_SKY_KINDS = { galaxy: 0, nebula: 1, shell: 2, globular: 3, open: 4, dark: 5, pulsar: 6, binary: 7, spinner: 7 };

// Shape of objects that differ from the default: flat is height/width, angle in radians
export const SHAPES = {
    M31: { flat: 0.32, angle: -0.9 }, M33: { flat: 0.7, angle: 0.4 }, M81: { flat: 0.55, angle: 1.0 },
    M82: { flat: 0.2, angle: -0.4 }, M51: { flat: 0.9, angle: 0.3 }, M104: { flat: 0.17, angle: 0.05 },
    M57: { kind: 'shell' }, M27: { kind: 'shell', angle: 0.5 }, M97: { kind: 'shell' },
    M76: { kind: 'shell', angle: 0.9 }, 'NGC 7293': { kind: 'shell' }, 'NGC 6543': { kind: 'shell', angle: 0.4 },
    'Cassiopeia A': { kind: 'shell' }, 'SN 1987A': { kind: 'shell' }, 'Centaurus A': { flat: 0.12, angle: 0.56 }
};

/** Entry of an object in one of these tables, by its catalog number or the start of its name */
export const shapeOf = (table, { name }) => table[name.match(/^(M\d+|NGC \d+|Double Cluster|Hyades|Centaurus A|Cassiopeia A|SN 1987A|WR 104|HH 212|Homunculus)/)?.[0]] ?? {};

/** A number that gives each object its own pattern. What a weapon left behind brings its own. */
export const seedOf = ({ seed, ra, dec }) => seed ?? (ra * 7.3 + dec * 1.7 + 200) % 50;

const RED = [1.0, 0.16, 0.24];
const VIOLET = [0.52, 0.28, 1.0];
const TEAL = [0.24, 0.66, 1.0];
const ORANGE = [1.0, 0.34, 0.14];
const BLUE = [0.30, 0.50, 1.0];

/**
 * How deep sky objects look in space, by form.
 * Nebulae: stretch: size along their axes (see axesOf), hollow: radius of an empty middle, core: light in the very middle,
 *   dust: how much light they swallow, glow: how bright they are, colors: from the middle outward.
 *   steps: how many places to look at along each line of sight, more for thin things. flat and angle tilt their axis.
 * Galaxies: arms: how clear their arms are, wind: how tightly these are wound, bulge: size and light of the middle,
 *   ring: radius and strength of a ring of dust, plume: gas blown out of the disk, young: share of young stars,
 *   partner: place and size of a small galaxy next to it, flat: how flat the disk looks from the Sun.
 * Clusters: colors, size and light of the glow in the middle and around it, split: half the distance between two halves.
 * stars: how many of their own stars show, shine: how bright these are
 */
const FORMS = {
    gas: { stretch: [1, 1, 1], hollow: 0, core: 1, dust: 3.0, glow: 1, colors: [TEAL, VIOLET, RED], stars: 240 },
    shell: { stretch: [1, 1, 1.35], hollow: 0, core: 0, dust: 0.5, glow: 1, colors: [[0.12, 0.60, 0.82], [0.55, 0.85, 0.75], ORANGE], stars: 1 },
    lobes: { stretch: [1, 1, 1], hollow: 0, core: 1, dust: 9, glow: 1, colors: [[1.0, 0.80, 0.66], [0.95, 0.42, 0.24], [0.80, 0.30, 0.42]], stars: 1, steps: 96 },
    pinwheel: { stretch: [1, 1, 1], hollow: 0, core: 1, dust: 2, glow: 1, colors: [[1.0, 0.72, 0.42], [1.0, 0.44, 0.20], [0.80, 0.20, 0.16]], stars: 0, steps: 96 },
    rings: { stretch: [1, 1, 1], hollow: 0, core: 0, dust: 0, glow: 1, colors: [[0.62, 0.50, 1.0], [1.0, 0.58, 0.40], [1.0, 0.30, 0.34]], stars: 0, steps: 110 },
    cradle: { stretch: [1, 1, 1], hollow: 0, core: 0, dust: 26, glow: 1, colors: [[1.0, 0.72, 0.44], [0.70, 0.26, 0.12], [0.90, 0.36, 0.26]], stars: 0, steps: 84 },
    remnant: { stretch: [1, 0.92, 1], hollow: 0, core: 0.25, dust: 0.4, glow: 1, colors: [[0.22, 0.42, 1.0], [0.25, 0.80, 0.85], ORANGE], stars: 0 },
    dark: { stretch: [1, 1, 1], hollow: 0, core: 0, dust: 7, glow: 1, colors: [[0.03, 0.02, 0.02], [0.045, 0.026, 0.020], [0.03, 0.02, 0.02]], stars: 0 },
    disk: { flat: 0.6, arms: 1, wind: 11, bulge: [0.14, 0.5], ring: [0, 0], dust: 1, plume: 0, young: 0.5, partner: [0, 0, 0, 0], stars: 36000 },
    globular: { colors: [[1.0, 0.84, 0.60], [1.0, 0.80, 0.54]], size: [0.17, 0.42], light: [0.55, 0.16], split: 0, stars: 9000, shine: 1 },
    open: { colors: [BLUE, BLUE], size: [0.30, 0.62], light: [0.02, 0.065], split: 0, stars: 260, shine: 1.8 },
    // Young stars that still light up gas around them
    veiled: { stretch: [1, 1, 1], hollow: 0, core: 0, dust: 0.6, glow: 0.22, colors: [[0.40, 0.60, 1.0], BLUE, [0.24, 0.34, 0.95]], split: 0, stars: 260, shine: 2 }
};
const LOOKS = {
    M1: { form: 'remnant', stretch: [1.1, 0.8, 0.9], core: 1.0, stars: 1 },
    M42: { stretch: [1.15, 1.05, 0.95], core: 2.5, colors: [[0.62, 0.42, 1.0], [0.72, 0.28, 0.95], RED] },
    'NGC 6960': { form: 'remnant', core: 0 },
    'NGC 2237': { hollow: 0.42, core: 0, stretch: [1.05, 1.05, 0.8], colors: [[0.55, 0.45, 0.95], [1.0, 0.24, 0.40], RED] },
    M31: { wind: 15, bulge: [0.17, 0.6], dust: 1.3, young: 0.35 },
    M33: { arms: 0.7, wind: 8, bulge: [0.06, 0.18], dust: 0.6, young: 1 },
    M81: { wind: 11, bulge: [0.16, 0.6], young: 0.45 },
    M82: { arms: 0, bulge: [0.16, 0.28], dust: 1.5, plume: 1, young: 0.7 },
    M51: { wind: 9, bulge: [0.11, 0.5], dust: 1.3, young: 0.9, partner: [0.30, 1.02, 0.10, 0.075] },
    M104: { arms: 0.1, bulge: [0.36, 0.85], ring: [0.80, 1.7], dust: 1, young: 0.05 },
    M45: { form: 'veiled', stars: 160 },
    M11: { stars: 1100, light: [0.05, 0.06], shine: 1.2 },
    M67: { colors: [[1.0, 0.85, 0.65], [1.0, 0.85, 0.65]], light: [0.02, 0.04], stars: 420 },
    'Double Cluster': { split: 0.42, stars: 560 },
    Hyades: { light: [0, 0.05], stars: 180 },
    M15: { size: [0.09, 0.40], light: [0.8, 0.14] },
    M4: { light: [0.25, 0.13], stars: 5000 },
    'Centaurus A': { arms: 0, bulge: [0.60, 1.5], ring: [0.45, 5.0], dust: 2.4, young: 0.2, stars: 9000 },
    Homunculus: { form: 'lobes', flat: 0.75, angle: 2.3 },
    'WR 104': { form: 'pinwheel', flat: 0.96 },
    'SN 1987A': { form: 'rings', flat: 0.72, angle: 0.1 },
    'Cassiopeia A': { form: 'remnant', core: 0.4, colors: [[0.30, 0.50, 1.0], [0.40, 0.90, 0.55], [1.0, 0.40, 0.22]] },
    'NGC 6543': { form: 'shell', stretch: [0.8, 0.8, 1.35], colors: [[0.20, 0.80, 0.75], [0.35, 0.70, 0.95], [1.0, 0.36, 0.22]] },
    'HH 212': { form: 'cradle', flat: 0.07, angle: 0.40 }
};
const FORM_OF = { galaxy: 'disk', globular: 'globular', open: 'open', dark: 'dark', nebula: 'gas' };

/** Everything DeepSkyRenderer needs to know about the look of one object */
export function lookOf(object) {
    if (object.look) return { angle: 0, ...FORMS[object.look.form], ...object.look }; // brings its own, see galaxyThings.js
    const { kind, angle = 0, flat } = shapeOf(SHAPES, object);
    const own = shapeOf(LOOKS, object);
    const isMade = object.seed !== undefined; // left behind by a weapon
    const made = object.type === 'open' ? 'veiled' : 'remnant';
    const form = own.form ?? (isMade ? made : kind ?? FORM_OF[object.type]);
    return { form, angle, ...FORMS[form], ...(flat && { flat }), ...own };
}
