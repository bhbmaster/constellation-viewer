// The wild ones: neutron stars, stars that circle each other closely, stars that spin so fast that they nearly fly
// apart, black holes that eat a star, and jets. Places, distances, masses and orbits are measured. How the gas looks up
// close is not: nobody has seen it from nearby, so that part is drawn after what models of these objects say.
//
// look, by form. Lengths are in units of the object: the radius of a neutron star, or the distance between two stars.
//   pulsar: tilt: angle between the beams and the axis of rotation, pace: how fast it turns here (radians per second,
//     slowed down so that it can be seen without flicker), beam, ring, flare: strength of each, tint, glow: colours
//   pair: stars: what each of the two is (POINT, SHAPED by gravity, or BALL), share: part of the mass in the second one,
//     fill: how far their gas reaches, where 1 is the point of balance between them, sizes: radii of balls, tints, pace,
//     disk: radius, stream, waves, tail, heat, beams: strength of each, poles: tilt and turn of the beams of each
// inclination: angle between its axis and our line of sight, turned: from north toward east, both in degrees
// share: how far away a visitor stops, near: how close one can get
const POINT = 0;
const SHAPED = 1;
const BALL = 2;

const KM_IN_LIGHT_YEAR = 9.4607e12;
const SUN = 695700; // radius in km
const BLUE = [0.52, 0.70, 1.0];
const WHITE = [0.86, 0.92, 1.0];
const YELLOW = [1.0, 0.82, 0.52];
const ORANGE = [1.0, 0.62, 0.32];
const NEUTRON = 12; // radius in km

const pulsar = look => ({ form: 'pulsar', tilt: 0.9, pace: 2.4, beam: 1, ring: 0, flare: 0, tint: [0.62, 0.76, 1.0], glow: [0.34, 0.56, 1.0], share: 34, near: 1.4, ...look });
const pair = look => ({
    form: 'pair', stars: [SHAPED, SHAPED], share: 2.5, near: 0.5, mass: 0.5, fill: 1, sizes: [0, 0], tints: [BLUE, BLUE], gas: ORANGE, pace: 0.4,
    disk: 0, stream: 0, waves: 0, tail: 0, heat: 0, beams: [0, 0], poles: [0, 0, 0, 0], ...look
});

/** Neutron stars and doubles. km: the unit of length of their look */
export const WONDERS = [
    // Neutron stars
    {
        name: 'Crab Pulsar', type: 'pulsar', ra: 5.575541, dec: 22.014487, lightYears: 6500, km: NEUTRON, mag: 16.5, size: 3, spaceOnly: true,
        note: 'Turns 30 times a second in the heart of the Crab Nebula. Shown slowed down.',
        look: pulsar({ ring: 1, tilt: 1.05, inclination: 62, turned: 124, share: 80 })
    },
    {
        name: 'Vela Pulsar', type: 'pulsar', ra: 8.589071, dec: -45.176432, lightYears: 936, km: NEUTRON, mag: 23.6, size: 4,
        note: 'Turns 11 times a second and blows two jets into space. Shown slowed down.',
        look: pulsar({ ring: 0.8, tilt: 0.75, pace: 1.7, inclination: 63.6, turned: 130.6, share: 84, glow: [0.42, 0.50, 1.0] })
    },
    {
        name: 'PSR B1919+21 (first pulsar)', type: 'pulsar', ra: 19.362449, dec: 21.883958, lightYears: 1000, km: NEUTRON, size: 3,
        note: 'The first pulsar, found in 1967. Its ticks were so regular that it was called LGM-1, for little green men.',
        look: pulsar({ pace: 1.1, tilt: 0.7, inclination: 50, turned: 40, glow: [0.30, 0.70, 0.95] })
    },
    {
        name: 'PSR J1748-2446ad (fastest pulsar)', type: 'pulsar', ra: 17.801361, dec: -24.767778, lightYears: 21600, km: 14, size: 3,
        note: 'Turns 716 times a second. Its equator moves at about a quarter of the speed of light. Shown slowed down.',
        look: pulsar({ pace: 4.6, tilt: 1.2, inclination: 68, turned: 20, glow: [0.55, 0.45, 1.0] })
    },
    {
        name: 'SGR 1806-20 (magnetar)', type: 'pulsar', ra: 18.144257, dec: -20.411140, lightYears: 28400, km: NEUTRON, size: 3,
        note: 'One of the strongest magnets known. Its flare of December 2004 shook the upper air of Earth from across the galaxy.',
        look: pulsar({ pace: 0.6, tilt: 0.5, beam: 0.35, flare: 1, inclination: 60, turned: 75, tint: [1.0, 0.72, 0.66], glow: [1.0, 0.30, 0.55], share: 22 })
    },
    // Stars that circle each other
    {
        name: 'VFTS 352 (kissing stars)', type: 'binary', ra: 5.641238, dec: -69.188647, lightYears: 162000, km: 17.55 * SUN, mag: 14.4, size: 4,
        note: 'Two blue stars, each almost 29 Suns, so close that they touch. Once around in 27 hours.',
        look: pair({ fill: 1.03, pace: 0.42, inclination: 55, turned: 25, tints: [BLUE, BLUE], near: 0.95 })
    },
    {
        name: 'W Ursae Majoris', type: 'binary', ra: 9.729297, dec: 55.952517, lightYears: 169, km: 2.443 * SUN, mag: 7.9, size: 4,
        note: 'A star like the Sun and one half as heavy share one skin. They race around each other every 8 hours.',
        look: pair({ mass: 0.326, fill: 1.02, pace: 0.62, inclination: 60, turned: 70, tints: [YELLOW, YELLOW], near: 0.95 })
    },
    {
        name: 'HM Cancri', type: 'binary', ra: 8.106376, dec: 15.458611, lightYears: 16000, km: 74000, mag: 21, size: 4,
        note: 'Two white dwarfs that need 5.4 minutes for one orbit, at over a million km/h. They get closer all the time.',
        look: pair({ stars: [BALL, SHAPED], mass: 0.33, sizes: [0.12, 0], pace: 1.1, stream: 1, waves: 1, inclination: 42, turned: 10, tints: [WHITE, BLUE], gas: [0.70, 0.80, 1.0], near: 0.55 })
    },
    {
        name: 'PSR J0737-3039 (double pulsar)', type: 'binary', ra: 7.630902, dec: -30.661303, lightYears: 2400, km: 880000, size: 4,
        note: 'Two pulsars that circle each other in 2.5 hours. They send out ripples in space and will collide in 85 million years.',
        look: pair({ stars: [POINT, POINT], mass: 0.483, pace: 0.7, waves: 1, beams: [1, 0.7], poles: [1.2, 0.4, 0.8, 2.6], inclination: 48, turned: 100, tints: [[0.42, 0.62, 1.0], [0.72, 0.52, 1.0]], near: 0.3 })
    },
    {
        name: 'Black Widow Pulsar (B1957+20)', type: 'binary', ra: 19.993546, dec: 20.804137, lightYears: 6500, km: 2.0e6, mag: 20, size: 4,
        note: 'A pulsar that boils away its own companion, which once spun it up to 622 turns a second.',
        look: pair({ stars: [POINT, SHAPED], mass: 0.0194, fill: 1.0, pace: 0.38, tail: 1, heat: 1.3, beams: [1, 0], poles: [1.35, 0.3, 0, 0], inclination: 58, turned: 60, tints: [[0.42, 0.62, 1.0], [1.0, 0.48, 0.30]], near: 0.35 })
    },
    {
        name: '4U 1820-30', type: 'binary', ra: 18.394603, dec: -30.361278, lightYears: 26200, km: 132000, size: 4,
        note: 'A neutron star that eats a white dwarf. One orbit takes 11.4 minutes.',
        look: pair({ stars: [POINT, SHAPED], mass: 0.047, pace: 0.9, disk: 0.55, stream: 1, waves: 0.35, heat: 0.7, inclination: 52, turned: 35, tints: [WHITE, WHITE], gas: [1.0, 0.72, 0.46], near: 0.3 })
    },
    {
        name: 'VFTS 102 (flattened star)', type: 'spinner', ra: 5.627564, dec: -69.164174, lightYears: 162000, km: 8.29 * SUN, mag: 15.8, size: 4, spaceOnly: true,
        note: 'Its surface moves at over 2 million km/h. That makes it one and a half times as wide as it is high, and it throws off a disk of gas.',
        look: pair({ stars: [SHAPED, POINT], mass: 0, fill: 1, pace: 1.0, disk: 2.3, inclination: 66, turned: 30, tints: [BLUE, BLUE], gas: [1.0, 0.45, 0.42], share: 5.2, near: 1.15 })
    }
].map(({ km, ...object }) => ({ ...object, span: km / KM_IN_LIGHT_YEAR }));

/**
 * What belongs to a black hole. star: a look as above, with the distance to the star in AU.
 * jets: length in light years, pace: share of the speed of light, power, swing: how far they swing around, in turns: how
 * often over their length. feast: a star that is being torn apart right next to it.
 */
export const HOLE_EXTRAS = {
    'M87*': { jets: { length: 5000, pace: 0.6, power: 1, spread: 0.035, tint: [0.50, 0.66, 1.0], end: [0.45, 0.50, 1.0] } },
    '3C 273': { jets: { length: 200000, pace: 0.7, power: 1.3, spread: 0.03, tint: [0.62, 0.74, 1.0], end: [0.80, 0.50, 1.0] } },
    'Cygnus X-1': {
        star: pair({ stars: [POINT, SHAPED], mass: 0.657, fill: 0.985, pace: 0.16, disk: 0.20, stream: 0.7, heat: 0.15, tints: [WHITE, [0.46, 0.66, 1.0]], gas: [0.80, 0.78, 1.0], distance: 0.244 }),
        jets: { length: 5, pace: 0.6, power: 0.35, spread: 0.03, tint: [0.50, 0.70, 1.0], end: [0.60, 0.50, 1.0] }
    },
    'V404 Cygni': { star: pair({ stars: [POINT, SHAPED], mass: 0.072, pace: 0.2, disk: 0.55, stream: 1, heat: 0.12, tints: [WHITE, ORANGE], distance: 0.15 }) },
    'SS 433': {
        star: pair({ stars: [POINT, SHAPED], mass: 0.6, pace: 0.2, disk: 0.30, stream: 1.2, heat: 0.2, tints: [WHITE, WHITE], gas: [1.0, 0.70, 0.42], distance: 0.32 }),
        jets: { length: 0.58, pace: 0.26, power: 1.1, spread: 0.022, swing: 0.34, turns: 5, tint: [1.0, 0.62, 0.48], end: [1.0, 0.30, 0.30] }
    },
    'MAXI J1820+070': { star: pair({ stars: [POINT, SHAPED], mass: 0.055, pace: 0.36, disk: 0.58, stream: 1.1, heat: 0.4, tints: [WHITE, ORANGE], distance: 0.0317 }) },
    'AT2019qiz': { feast: true }
};

/** Jets from the middle of a galaxy or a cloud, with the angles of their axis as above. root and shadow in radii of the object. */
export const CLOUD_JETS = {
    'Centaurus A': { length: 90000, pace: 0.5, power: 0.8, spread: 0.045, head: 0.12, root: 0.02, shadow: 0, inclination: 50, turned: 55, tint: [0.50, 0.62, 1.0], end: [0.62, 0.40, 1.0] },
    'HH 212 (newborn star)': { length: 0.9, pace: 0.001, power: 1.1, spread: 0.02, head: 1.4, root: 0.05, shadow: 0, inclination: 86, turned: 23, tint: [0.55, 0.95, 0.75], end: [1.0, 0.42, 0.30] }
};

/** Bright stars that turn so fast that they are flat. flat: 1 - height / width, pace: radians per second here */
export const SPINNING_STARS = {
    Achernar: { flat: 0.26, inclination: 61, turned: 37, pace: 0.30, note: 'Turns so fast that it is a third wider than it is high.' },
    Regulus: { flat: 0.235, inclination: 86, turned: 258, pace: 0.28, note: 'Turns once in about 16 hours. Our Sun needs almost a month.' },
    Vega: { flat: 0.11, inclination: 6, turned: 9, pace: 0.26, note: 'Turns once in about 16 hours. We look almost straight down on its pole.' },
    Altair: { flat: 0.20, inclination: 57, turned: 298, pace: 0.36, note: 'Turns once in about 8 hours and is flattened by it.' }
};
