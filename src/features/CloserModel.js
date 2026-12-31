// All radii and distances are in AU. The map's symbol sizes are intentionally exaggerated.
import { STARS } from '../data/ConstellationData.js';
import { PLACED_DEEP_SKY } from '../data/Distances.js';
import { KM, LIGHT_YEAR, PARSEC } from '../utils/Units.js';
import { length, subtract } from '../utils/Vector.js';
import { measureBodies } from './ScaleModels.js';

const DEG = Math.PI / 180;
const groups = [
    ['Planets', ['Saturn', 'Jupiter', 'Mars', 'Venus', 'Mercury', 'Neptune', 'Uranus']],
    ['Moons', ['Moon', 'Europa', 'Io', 'Ganymede', 'Callisto', 'Titan', 'Enceladus', 'Triton']],
    ['Stars', ['Sun', 'Sirius A', 'Betelgeuse']],
    ['Deep sky', ['M31', 'M42', 'M45']]
];

export const skyChoices = groups.flatMap(([group, ids]) => ids.map(id => {
    const deep = PLACED_DEEP_SKY.find(item => item.name.startsWith(id + ' '));
    return { group, id, name: deep?.name ?? id, deep };
}));

/** Snapshot the geometry on entry. Editing the experiment never moves a body on the map. */
export function closerCatalog(system) {
    const earth = system.find(item => item.name === 'Earth');
    const sizes = measureBodies(system);
    return skyChoices.map(choice => {
        const { id, deep } = choice;
        if (deep) return { ...choice, radius: deep.span * LIGHT_YEAR, actual: deep.lightYears * LIGHT_YEAR };
        const item = sizes.find(entry => entry.name === id);
        const star = item.kind === 'star' && STARS.find(s => s.name === (id === 'Sirius A' ? 'Sirius' : id));
        const actual = star ? 1000 * PARSEC / star.parallax :
            length(subtract(system.find(b => b.name === id).position, earth.position));
        const texture = star ? 'sun' : id.toLowerCase();
        return { ...choice, kind: item.kind, texture, radius: item.diameter / 2 * KM, actual };
    });
}

// The visible limb of a sphere lies on the tangent ray. Diffuse objects use a
// flat extent at the catalog distance, as though viewed face-on.
export const angularWidth = (item, distance) =>
    2 * (item.deep ? Math.atan : Math.asin)(item.radius / distance) / DEG;
export const distanceForWidth = (item, degrees) =>
    item.radius / (item.deep ? Math.tan : Math.sin)(degrees * DEG / 2);

// Keep the viewpoint outside Saturn's rings even at the closest setting.
export const nearLimit = item => distanceForWidth(item, item.id === 'Saturn' ? 40 : 60);

// Reserve most of the slider for the visible disk. Otherwise a distant star
// would stay a dot until the very last part of a phone's slider.
const knee = item => Math.min(distanceForWidth(item, 1), item.actual / 2);
export function distanceAt(item, fraction) {
    const mid = knee(item);
    return fraction <= 0.25 ? item.actual * (mid / item.actual) ** (4 * fraction) :
        mid * (nearLimit(item) / mid) ** ((fraction - 0.25) / 0.75);
}
export function fractionAt(item, distance) {
    const mid = knee(item);
    return distance >= mid ? 0.25 * Math.log(item.actual / distance) / Math.log(item.actual / mid) :
        0.25 + 0.75 * Math.log(mid / distance) / Math.log(mid / nearLimit(item));
}
