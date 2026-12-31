// Parameters from scripts/Worlds.py. Radii and masses in Earth units, orbits in AU and days.
import { STARS } from '../data/ConstellationData.js';
import { LIGHT_YEAR, PARSEC } from '../utils/Units.js';

export const TURN = 2 * Math.PI;

// Kopparapu et al. 2014, Table 1. Reference rocky planet of one Earth mass.
// Use surface gravity as a coarse dwarf filter to exclude giants and white dwarfs.
export function habitableZone(temperature, luminosity, gravity) {
    if (!(temperature >= 2600 && temperature <= 7200 && luminosity > 0 && gravity >= 4 && gravity <= 5.5)) return null;
    const t = temperature - 5780;
    const edge = (sun, a, b, c, d) => Math.sqrt(luminosity / (sun + t * (a + t * (b + t * (c + t * d)))));
    return {
        inner: edge(1.107, 1.332e-4, 1.58e-8, -8.308e-12, -1.931e-15),
        outer: edge(0.356, 6.171e-5, 1.698e-9, -3.198e-12, -5.575e-16)
    };
}

export function zoneRelation(planet, zone) {
    if (!planet.axis || !zone || planet.projected) return '';
    if (planet.far < zone.inner) return 'Interior to the zone';
    if (planet.near > zone.outer) return 'Beyond the zone';
    if (planet.near >= zone.inner && planet.far <= zone.outer) return 'Orbit within the zone';
    return 'Crosses the zone';
}

// Kepler's third law, neglecting the planet mass. A projected separation cannot fix a period.
function world([name, year, method, a, period, e, radius, mass, temp, provenance], stellarMass) {
    const projected = Boolean(a && (method === 'Microlensing' || method === 'Imaging'));
    const axis = a || (period && stellarMass ? Math.cbrt(stellarMass * (period / 365.25) ** 2) : null);
    const eccentricity = projected || !e ? 0 : e;
    return {
        name, year, method, radius, mass, temp, provenance, axis, projected, estimated: !a && Boolean(axis),
        period, eccentricity, near: axis && axis * (1 - eccentricity), far: axis && axis * (1 + eccentricity)
    };
}

export const normalizeQuery = s => s.toLowerCase().replace(/[\s’'-]+/g, '');

export function unpackSystem([name, hip, index, pc, temperature, logLum, gravity, mass, rows]) {
    const alias = index > 0 && STARS[index - 1]?.name;
    const title = alias && alias !== name ? `${alias} · ${name}` : name;
    const luminosity = logLum == null ? null : 10 ** logLum;
    const zone = habitableZone(temperature, luminosity, gravity);
    const planets = rows.map(row => world(row, mass)).sort((p, q) => (p.axis ?? Infinity) - (q.axis ?? Infinity));
    const terms = [name, alias, hip && 'HIP' + hip, ...planets.map(p => p.name)].filter(Boolean).map(normalizeQuery);
    if (name === 'Proxima Cen') terms.push('proximacentauri');
    if (name === '55 Cnc') terms.push('55cancri');
    return { name, title, hip, index, terms, planets, zone, temperature, luminosity, distance: pc && pc * PARSEC / LIGHT_YEAR };
}

export function findSystems(systems, query) {
    const key = normalizeQuery(query);
    if (!key) return systems;
    const exact = [], prefixes = [], partial = [];
    for (const system of systems) {
        if (system.terms.includes(key)) exact.push(system);
        else if (system.terms.some(t => t.startsWith(key))) prefixes.push(system);
        else if (system.terms.some(t => t.includes(key))) partial.push(system);
    }
    return exact.concat(prefixes, partial);
}

// The reference phase is illustrative. The relative passage of time comes from each measured period.
export function orbitAt(planet, days, phase) {
    const e = planet.eccentricity;
    const mean = phase + (planet.period && !planet.projected ? TURN * (days % planet.period) / planet.period : 0);
    let anomaly = e < 0.8 ? mean : Math.floor(mean / TURN) * TURN + Math.PI;
    for (let i = 0; i < 12; i++) {
        const delta = (anomaly - e * Math.sin(anomaly) - mean) / (1 - e * Math.cos(anomaly));
        anomaly -= delta;
        if (Math.abs(delta) < 1e-8) break;
    }
    return anomaly;
}
