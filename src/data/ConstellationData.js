// Stars and constellations in the shape the app uses, plus deep sky objects.
// The raw star rows and constellation figures are generated: see SkyCatalog.js.
import { CONSTELLATIONS, STAR_ROWS } from './SkyCatalog.js';
import { WONDERS } from './Wonders.js';

export { CONSTELLATIONS };

const GREEK = {
    'α': 'Alpha', 'β': 'Beta', 'γ': 'Gamma', 'δ': 'Delta', 'ε': 'Epsilon', 'ζ': 'Zeta',
    'η': 'Eta', 'θ': 'Theta', 'ι': 'Iota', 'κ': 'Kappa', 'λ': 'Lambda', 'μ': 'Mu',
    'ν': 'Nu', 'ξ': 'Xi', 'ο': 'Omicron', 'π': 'Pi', 'ρ': 'Rho', 'σ': 'Sigma',
    'τ': 'Tau', 'υ': 'Upsilon', 'φ': 'Phi', 'χ': 'Chi', 'ψ': 'Psi', 'ω': 'Omega'
};

const constellationsByAbbr = new Map(CONSTELLATIONS.map(c => [c.abbr, c]));

/** Spell out a Bayer designation: ('α1', Centaurus) becomes 'Alpha Centauri' */
function spellOutBayer(bayer, constellation) {
    const greek = GREEK[bayer.charAt(0)];
    return greek && constellation ? `${greek} ${constellation.genitive}` : '';
}

/** Every star down to magnitude 5, brightest first. id: its place in this list, which copies of a star keep. */
export const STARS = STAR_ROWS.map(([ra, dec, mag, bv, name, bayer, abbr, motionRa, motionDec, parallax], id) => {
    const constellation = constellationsByAbbr.get(abbr);
    const designation = spellOutBayer(bayer, constellation);
    return {
        id,
        name: name || designation,
        designation,
        constellation: constellation?.name ?? '',
        ra, dec, mag, bv, motionRa, motionDec, parallax
    };
});

// Deep sky objects - Messier catalog and other notable objects
export const DEEP_SKY_OBJECTS = [
    // Galaxies
    { name: 'M31 (Andromeda Galaxy)', ra: 0.7125, dec: 41.2689, type: 'galaxy', mag: 3.4, size: 8 },
    { name: 'M33 (Triangulum Galaxy)', ra: 1.5642, dec: 30.6600, type: 'galaxy', mag: 5.7, size: 4 },
    { name: 'M81 (Bode Galaxy)', ra: 9.9256, dec: 69.0651, type: 'galaxy', mag: 6.9, size: 3 },
    { name: 'M82 (Cigar Galaxy)', ra: 9.9256, dec: 69.6781, type: 'galaxy', mag: 8.4, size: 3 },
    { name: 'M51 (Whirlpool Galaxy)', ra: 13.4980, dec: 47.1951, type: 'galaxy', mag: 8.4, size: 3 },
    { name: 'M104 (Sombrero Galaxy)', ra: 12.6652, dec: -11.6237, type: 'galaxy', mag: 8.0, size: 3 },
    { name: 'Centaurus A', ra: 13.4243, dec: -43.0191, type: 'galaxy', mag: 6.8, size: 4, note: 'Swallowed another galaxy. The black hole in its middle shoots out two jets.' },

    // Nebulae
    { name: 'M1 (Crab Nebula)', ra: 5.5756, dec: 22.0145, type: 'nebula', mag: 8.4, size: 4 },
    { name: 'M42 (Orion Nebula)', ra: 5.5889, dec: -5.3911, type: 'nebula', mag: 4.0, size: 6 },
    { name: 'M43 (De Mairan Nebula)', ra: 5.5917, dec: -5.2722, type: 'nebula', mag: 9.0, size: 3 },
    { name: 'M57 (Ring Nebula)', ra: 18.8858, dec: 33.0289, type: 'nebula', mag: 8.8, size: 3 },
    { name: 'M27 (Dumbbell Nebula)', ra: 19.9959, dec: 22.7214, type: 'nebula', mag: 7.5, size: 4 },
    { name: 'M97 (Owl Nebula)', ra: 11.2447, dec: 55.0178, type: 'nebula', mag: 9.9, size: 3 },
    { name: 'M76 (Little Dumbbell)', ra: 1.7041, dec: 51.5756, type: 'nebula', mag: 10.1, size: 2 },
    { name: 'M8 (Lagoon Nebula)', ra: 18.0635, dec: -24.3803, type: 'nebula', mag: 6.0, size: 5 },
    { name: 'M20 (Trifid Nebula)', ra: 18.0317, dec: -23.0319, type: 'nebula', mag: 6.3, size: 4 },
    { name: 'M16 (Eagle Nebula)', ra: 18.3119, dec: -13.8269, type: 'nebula', mag: 6.4, size: 4 },
    { name: 'M17 (Omega Nebula)', ra: 18.3411, dec: -16.1767, type: 'nebula', mag: 6.0, size: 4 },

    // Star Clusters - Globular
    { name: 'M13 (Hercules Cluster)', ra: 16.6950, dec: 36.4603, type: 'globular', mag: 5.8, size: 5 },
    { name: 'M22 (Sagittarius Cluster)', ra: 18.6089, dec: -23.9042, type: 'globular', mag: 5.1, size: 5 },
    { name: 'M4 (Cat Eye Cluster)', ra: 16.3958, dec: -26.5275, type: 'globular', mag: 5.6, size: 4 },
    { name: 'M5 (Rose Cluster)', ra: 15.3089, dec: 2.0808, type: 'globular', mag: 5.6, size: 4 },
    { name: 'M15 (Pegasus Cluster)', ra: 21.5014, dec: 12.1675, type: 'globular', mag: 6.2, size: 4 },
    { name: 'M92 (Hercules Cluster)', ra: 17.2850, dec: 43.1356, type: 'globular', mag: 6.4, size: 3 },
    { name: 'M3 (Canes Venatici)', ra: 13.7042, dec: 28.3769, type: 'globular', mag: 6.2, size: 4 },

    // Star Clusters - Open
    { name: 'M45 (Pleiades)', ra: 3.7904, dec: 24.1052, type: 'open', mag: 1.6, size: 7 },
    { name: 'M44 (Beehive Cluster)', ra: 8.6667, dec: 19.9833, type: 'open', mag: 3.7, size: 6 },
    { name: 'M67 (King Cobra Cluster)', ra: 8.8506, dec: 11.8167, type: 'open', mag: 6.1, size: 4 },
    { name: 'M35 (Gemini Cluster)', ra: 6.1436, dec: 24.3333, type: 'open', mag: 5.3, size: 5 },
    { name: 'M37 (Auriga Cluster)', ra: 5.8667, dec: 32.5500, type: 'open', mag: 6.2, size: 4 },
    { name: 'M36 (Pinwheel Cluster)', ra: 5.6050, dec: 34.1333, type: 'open', mag: 6.3, size: 3 },
    { name: 'M38 (Starfish Cluster)', ra: 5.4811, dec: 35.8333, type: 'open', mag: 7.4, size: 3 },
    { name: 'M6 (Butterfly Cluster)', ra: 17.6694, dec: -32.2167, type: 'open', mag: 5.3, size: 4 },
    { name: 'M7 (Ptolemy Cluster)', ra: 17.8875, dec: -34.8167, type: 'open', mag: 4.1, size: 5 },
    { name: 'M11 (Wild Duck Cluster)', ra: 18.8547, dec: -6.2667, type: 'open', mag: 6.3, size: 3 },
    { name: 'M50 (Heart-shaped)', ra: 7.0528, dec: -8.3333, type: 'open', mag: 6.3, size: 3 },
    { name: 'M52 (Cassiopeia Salt)', ra: 23.4067, dec: 61.5833, type: 'open', mag: 7.3, size: 3 },

    // Notable non-Messier objects
    { name: 'NGC 7000 (North America)', ra: 20.9667, dec: 44.3167, type: 'nebula', mag: 4.0, size: 5 },
    { name: 'NGC 6960 (Veil Nebula)', ra: 20.7589, dec: 30.7167, type: 'nebula', mag: 7.0, size: 4 },
    { name: 'NGC 7293 (Helix Nebula)', ra: 22.4967, dec: -20.8378, type: 'nebula', mag: 7.6, size: 4 },
    { name: 'NGC 2237 (Rosette Nebula)', ra: 6.5492, dec: 5.0333, type: 'nebula', mag: 6.0, size: 4 },
    { name: 'NGC 281 (Pacman Nebula)', ra: 0.8767, dec: 56.6333, type: 'nebula', mag: 7.4, size: 3 },
    { name: 'Double Cluster (h & χ Persei)', ra: 2.3333, dec: 57.1333, type: 'open', mag: 4.3, size: 5 },
    { name: 'Coal Sack Nebula', ra: 12.8333, dec: -63.0000, type: 'dark', mag: 7.0, size: 4 },
    { name: 'Hyades Cluster', ra: 4.4667, dec: 15.8667, type: 'open', mag: 0.5, size: 8 },
    { name: 'Alpha Persei Cluster', ra: 3.4483, dec: 49.1167, type: 'open', mag: 1.2, size: 6 },

    // What dying, exploding and newborn stars throw off
    { name: 'Homunculus (Eta Carinae)', ra: 10.7510, dec: -59.6844, type: 'nebula', mag: 6.2, size: 4, note: 'Thrown out by a giant star in the 1840s, when it was the second brightest star in the sky.' },
    { name: 'WR 104 (Pinwheel)', ra: 18.0345, dec: -23.6284, type: 'nebula', mag: 13.5, size: 3, note: 'Two hot stars wind their dust into a spiral that turns once in 8 months.' },
    { name: 'SN 1987A', ra: 5.5911, dec: -69.2698, type: 'nebula', size: 3, note: 'A star that people saw explode in 1987, inside three rings it had thrown off long before.' },
    { name: 'Cassiopeia A', ra: 23.3906, dec: 58.8113, type: 'nebula', size: 4, note: 'A star that exploded about 350 years ago. Nobody is known for sure to have noticed.' },
    { name: 'NGC 6543 (Cat\'s Eye Nebula)', ra: 17.9760, dec: 66.6330, type: 'nebula', mag: 8.1, size: 3 },
    { name: 'HH 212 (newborn star)', ra: 5.7310, dec: -1.0481, type: 'nebula', size: 3, note: 'A star still in its cradle, a dark disk of dust. Two jets shoot out of it.' },

    ...WONDERS
];

// Black holes with well measured positions. They are far too small and dark to see:
// the map draws them enlarged, the way a nearby camera would see them. suns: mass in Suns.
export const BLACK_HOLES = [
    { name: 'Sagittarius A*', type: 'blackhole', lightYears: 26700, suns: 4.3e6, ra: 17.7611, dec: -29.0078, size: 5, note: 'Center of the Milky Way, 4.3 million Suns' },
    { name: 'M87*', type: 'blackhole', lightYears: 5.3e7, suns: 6.5e9, ra: 12.5137, dec: 12.3911, size: 5, note: 'First black hole photographed, 6.5 billion Suns' },
    { name: 'TON 618', type: 'blackhole', lightYears: 1.82e10, suns: 4.07e10, ra: 12.4736, dec: 31.4771, size: 5, note: 'Quasar, one of the heaviest black holes known' },
    { name: 'Cygnus X-1', type: 'blackhole', lightYears: 7000, suns: 21.2, ra: 19.9727, dec: 35.2016, size: 4, note: 'First widely accepted black hole, 21 Suns' },
    { name: 'V404 Cygni', type: 'blackhole', lightYears: 7800, suns: 9, ra: 20.4011, dec: 33.8672, size: 4, note: 'Pulls gas from a companion star, 9 Suns' },
    { name: 'A0620-00', type: 'blackhole', lightYears: 3300, suns: 6, ra: 6.3790, dec: -0.3456, size: 4, note: 'Nearest known until 2022, 3,300 light years away' },
    { name: 'Gaia BH1', type: 'blackhole', lightYears: 1560, suns: 9.6, ra: 17.4781, dec: -0.5810, size: 4, note: 'Nearest known from 2022 to 2026, 1,560 light years away' },
    { name: 'Gaia BH27', type: 'blackhole', lightYears: 421, suns: 8.9, ra: 17.6190, dec: 24.3398, size: 4, note: 'Nearest known since December 2026, 421 light years away' },
    { name: 'SS 433', type: 'blackhole', lightYears: 17900, suns: 10, ra: 19.1971, dec: 4.9827, size: 4, note: 'Two jets at a quarter of the speed of light swing around once in 162 days. Its mass is not certain.' },
    { name: 'MAXI J1820+070', type: 'blackhole', lightYears: 9650, suns: 8.5, ra: 18.3394, dec: 7.1854, size: 4, note: 'Eats a light orange star that races around it in 16.5 hours' },
    { name: 'AT2019qiz', type: 'blackhole', lightYears: 2.15e8, suns: 1e6, ra: 4.7772, dec: -10.2264, size: 4, note: 'Tore a star apart in 2019. How fast that star turned is not known: here it spins.' },
    { name: '3C 273', type: 'blackhole', lightYears: 2.4e9, suns: 2.6e8, ra: 12.4852, dec: 2.0524, size: 5, note: 'The first quasar ever recognized, with a jet about 200,000 light years long' }
];
