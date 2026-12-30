// The menu that jumps straight to interesting places
import { BLACK_HOLES, DEEP_SKY_OBJECTS, STARS } from '../data/ConstellationData.js';
import { BODIES, MOONS } from './SolarSystem.js';
import { STATIONS } from '../space/Satellites.js';
import { MILKY_WAY } from '../space/SpaceView.js';
import { foldOptions } from '../utils/Dom.js';

/** A star, nebula or galaxy by its name, or by its catalog number alone */
export const named = name => [...DEEP_SKY_OBJECTS, ...STARS.map(star => ({ ...star, type: 'star' }))]
    .find(object => object.name === name || object.name.startsWith(`${name} `));
const body = name => ({ name, type: (BODIES[name] ?? MOONS[name])?.type ?? 'planet' });

/** Groups of places for the menu */
export const PLACES = {
    'Black holes': BLACK_HOLES,
    'Neutron stars': DEEP_SKY_OBJECTS.filter(({ type }) => type === 'pulsar'),
    'Racing and spinning stars': DEEP_SKY_OBJECTS.filter(({ type }) => type === 'binary' || type === 'spinner'),
    'Explosions and jets': ['Homunculus', 'SN 1987A', 'Cassiopeia A', 'WR 104', 'HH 212', 'Centaurus A'].map(named),
    'Sun and planets': ['Sun', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'].map(body),
    Moons: ['Moon', 'Phobos', 'Io', 'Europa', 'Ganymede', 'Callisto', 'Enceladus', 'Titan', 'Iapetus', 'Miranda', 'Triton'].map(body),
    'Close to Earth': STATIONS.map(({ name, type, note }) => ({ name, type, note })),
    Nebulae: ['M42', 'M16', 'M8', 'M20', 'M57', 'M27', 'M1', 'NGC 7293', 'NGC 6543', 'NGC 2237'].map(named),
    Galaxies: [MILKY_WAY, ...['M31', 'M51', 'M104', 'M81', 'M33'].map(named)],
    'Star clusters': ['M45', 'M13', 'Double', 'M11'].map(named),
    Stars: ['Sirius', 'Rigil Kentaurus', 'Betelgeuse', 'Rigel', 'Antares', 'Polaris', 'Vega'].map(named)
};

/**
 * Fill the menu and connect it to the map
 * @param {StarMap} starMap - Map that visits the chosen place
 */
export function setupPlaces(starMap) {
    const menu = document.getElementById('placesSelect');
    if (!menu) return;
    const all = [];
    for (const [title, places] of Object.entries(PLACES)) {
        const group = document.createElement('optgroup');
        group.label = title;
        for (const place of places) {
            const option = document.createElement('option');
            option.value = String(all.push(place) - 1);
            option.textContent = place.name;
            group.append(option);
        }
        menu.append(group);
    }
    menu.addEventListener('change', () => {
        if (!menu.value) return;
        const place = all[Number(menu.value)];
        menu.value = '';
        menu.blur();
        foldOptions();
        starMap.visit(place);
    });
}
