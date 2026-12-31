// Profiles use catalog measurements at their published epoch. Camera distance is a separate readout.
import { STARS, CONSTELLATIONS, BLACK_HOLES } from '../data/ConstellationData.js';
import { PLACED_DEEP_SKY } from '../data/Distances.js';
import { MOON_ORBITS } from '../data/MoonOrbits.js';
import { TOURS } from '../data/Tours.js';
import { SPINNING_STARS } from '../data/Wonders.js';
import { STATIONS } from '../space/Satellites.js';
import { PROFILE_URLS } from '../graphics/assets.js';
import { KM, PARSEC, LIGHT_YEAR } from '../utils/Units.js';
import { el } from '../utils/Dom.js';
import { MathUtils } from '../utils/MathUtils.js';
import { findMovingStar } from '../data/StarMotion.js';

const tables = new Map();

function validRow(row) {
    if (!Array.isArray(row) || row.length < 8 || !Number.isInteger(row[0]) || typeof row[1] !== 'string') return false;
    const system = row[8];
    return system == null || (Array.isArray(system) && Array.isArray(system[4]) &&
        system[4].every(planet => Array.isArray(planet) && typeof planet[0] === 'string'));
}

// Search and Details share one in-flight request and can retry a failed download.
export function catalog(faint) {
    const url = PROFILE_URLS[Number(faint)];
    if (!tables.has(url)) {
        const loading = fetch(url).then(async response => {
            if (!response.ok) throw new Error('Catalog unavailable');
            const rows = await response.json();
            if (!Array.isArray(rows) || !rows.length || (!faint && rows.length !== STARS.length) || !rows.every(validRow)) {
                throw new Error('Invalid star catalog');
            }
            return rows;
        }).catch(error => {
            tables.delete(url);
            throw error;
        });
        tables.set(url, loading);
    }
    return tables.get(url);
}

const fmt = n => n.toLocaleString('en-US', { maximumSignificantDigits: 3 });
const lightYears = value => `${fmt(value)} ly`;
const nasa = 'https://science.nasa.gov/';
const jpl = 'https://ssd.jpl.nasa.gov/';
const planetPage = name => 'https://exoplanetarchive.ipac.caltech.edu/overview/' + encodeURIComponent(name);
const stops = TOURS.flatMap(t => t.stops);
const masses = { Sun: 1.989e30, Mercury: 3.301e23, Venus: 4.867e24, Earth: 5.972e24, Moon: 7.346e22,
    Mars: 6.417e23, Jupiter: 1.898e27, Saturn: 5.683e26, Uranus: 8.681e25, Neptune: 1.024e26 };
const discoveries = [
    ['Uranus', 'William Herschel · 1781'], ['Neptune', 'Johann Galle · 1846'],
    ['Phobos Deimos', 'Asaph Hall · 1877'], ['Io Europa Ganymede Callisto', 'Galileo Galilei · 1610'],
    ['Titan', 'Christiaan Huygens · 1655'], ['Iapetus', 'Giovanni Cassini · 1671'], ['Rhea', 'Giovanni Cassini · 1672'],
    ['Dione Tethys', 'Giovanni Cassini · 1684'], ['Mimas Enceladus', 'William Herschel · 1789'],
    ['Titania Oberon', 'William Herschel · 1787'], ['Ariel Umbriel', 'William Lassell · 1851'],
    ['Miranda', 'Gerard Kuiper · 1948'], ['Triton', 'William Lassell · 1846']
];
const messierPhotos = new Set([1, 3, 4, 5, 7, 8, 11, 13, 15, 16, 17, 20, 22, 27, 31, 33, 35, 42, 43, 44, 45, 51, 57, 67, 76, 81, 82, 92, 104]);
const orion = nasa + 'universe/stories/quick-reads/discovering-the-universe-through-the-constellation-orion/';

const references = {
    'Gaia BH27': ['Discovery paper', 'https://arxiv.org/abs/2612.05617'],
    'M87*': ['Event Horizon Telescope image', 'https://www.eso.org/public/news/eso1907/'],
    'Sagittarius A*': ['Event Horizon Telescope image', 'https://eso.org/public/images/eso2208-eht-mwa/'],
    '3C 273': ['Hubble image of the jet', nasa + 'asset/hubble/hst-snaps-optical-jet-of-quasar-3c-273/'],
    AT2019qiz: ['ESO observations', 'https://www.eso.org/public/news/eso2018/'],
    'Centaurus A': ['Webb image', nasa + 'asset/webb/centaurus-a-miri-image/'],
    Homunculus: ['Hubble image', nasa + 'image-detail/etacarinae-hubbleschmidt-1764/'],
    'WR 104': ['NASA Astronomy Picture of the Day', nasa + 'image-article/apod-2014-june-3-wr-104-a-pinwheel-star-system/'],
    'Cassiopeia A': ['Webb image', nasa + 'asset/webb/cassiopeia-a-miri-image/'],
    'SN 1987A': ['Webb image', nasa + 'asset/webb/supernova-1987a-nircam-image/'],
    'NGC 6543': ['Hubble image', nasa + 'image-detail/c6-1/'],
    'HH 212': ['Very Large Telescope image', nasa + 'asset/webb/herbig-haro-212-vlt/'],
    'Crab Pulsar': ['Hubble image', nasa + 'image-detail/moving-heart-of-the-crab-nebula-2/'],
    'Vela Pulsar': ['Chandra X-ray image', nasa + 'image-article/apod-2003-july-3-the-vela-pulsars-dynamic-jet/'],
    'PSR B1919+21': ['Discovery paper', 'https://www.nature.com/articles/217709a0'],
    'PSR J1748-2446ad': ['Discovery paper', 'https://arxiv.org/abs/astro-ph/0601337'],
    'SGR 1806-20': ['Giant flare observations', 'https://arxiv.org/abs/astro-ph/0502577'],
    'VFTS 352': ['ESO observations', 'https://eso.org/public/news/eso1540/'],
    'VFTS 102': ['ESO image', 'https://www.eso.org/public/images/eso1147c/'],
    'HM Cancri': ['VLT spectroscopy', 'https://arxiv.org/abs/1003.1986'],
    'PSR J0737-3039': ['Pulsar timing study', 'https://arxiv.org/abs/2112.06795'],
    'Black Widow Pulsar': ['Companion study', 'https://arxiv.org/abs/1009.5427'],
    '4U 1820-30': ['Orbital period study', 'https://arxiv.org/abs/1409.4767']
};

/** Published values and estimates shared by Details and the measurement tool. Radii are in solar units. */
export function stellarParameters([hip, spectral, , , bv, catalogLum, age, , system]) {
    // Sirius A parameters and binary age estimate from Bond et al. (2017), section 9.
    const sirius = hip === 32349;
    const lum = sirius ? 24.74 : catalogLum;
    const [temperature, publishedRadius, mass, hostAge] = sirius ? [9845, 1.7144, 2.063, 0.227] : system ?? [];
    const radius = hip === 27989 ? 764 : publishedRadius;
    // A broad color calibration is unreliable for very hot, very red or composite spectra.
    const single = !spectral.includes('+');
    const color = bv !== null && bv >= -0.05 && bv <= 1.6 && single;
    const temp = temperature > 0 ? temperature : (color && 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)));
    const size = radius > 0 ? radius : (single && temp && lum > 0 && Math.sqrt(lum) * (5772 / temp) ** 2);
    return { sirius, lum, temperature, temp, radius, size, mass, years: hostAge || age };
}

function stellarFacts(row, card) {
    const [hip, spectral, pc, error, , , , hd, system] = row;
    const { sirius, lum, temperature, temp, radius, size, mass, years } = stellarParameters(row);
    const planets = system?.[4];
    const { fact, link } = card;
    card.subtitle = (card.title ? `Star · HIP ${hip}` : 'Star') + (hd ? ` · HD ${hd}` : '');
    card.title ||= `HIP ${hip}`;
    if (spectral) fact('Spectral type', spectral);
    if (pc > 0) fact('Distance', lightYears(pc * PARSEC / LIGHT_YEAR) + (error ? ` ± ${error}%` : ''));
    if (temp) fact(temperature > 0 ? 'Effective temperature' : 'Temperature (color estimate)', `≈ ${fmt(temp)} K`);
    if (lum > 0) fact('Luminosity', `${fmt(lum)} L☉`);
    if (mass > 0) fact('Mass', `${fmt(mass)} M☉`);
    if (hip === 27989) {
        fact('Model radius', `${size} (+116, −62) R☉`);
        link('Joyce et al. (2020)', 'https://arxiv.org/abs/2006.09837');
    } else if (size) fact(radius > 0 ? 'Radius' : 'Derived radius', `≈ ${fmt(size)} R☉`);
    if (years > 0 && years <= 13.8) fact('Estimated age', years < 1 ? `${fmt(years * 1000)} million yr` : `${fmt(years)} billion yr`);
    if (lum || mass || size) card.notes.push('☉ marks units relative to the Sun.');
    if (temp && !(temperature > 0)) {
        card.notes.push('Temperature is estimated from B−V color. Dust and unresolved companions can affect the result.');
        link('Color method', 'https://arxiv.org/abs/1201.1809');
    }
    if (size && !(radius > 0)) card.notes.push('Radius is calculated from temperature and luminosity.');
    if (planets?.length) {
        card.planets = planets;
        card.notes.push('Planets are matched by Hipparcos ID. In multiple systems the host may be a companion.');
    }
    if (sirius) {
        link('Bond et al. (2017)', 'https://arxiv.org/abs/1703.10625');
        card.story = 'These measurements describe Sirius A, the Dog Star. In the Hubble image, look just below and left of the brilliant star for Sirius B, its tiny white dwarf companion.';
        link('Hubble photograph', nasa + 'asset/hubble/the-dog-star-sirius-and-its-tiny-companion/');
    }
    link('SIMBAD', 'https://simbad.cds.unistra.fr/simbad/sim-id?Ident=HIP+' + hip);
    link('XHIP catalog', 'https://cdsarc.cds.unistra.fr/viz-bin/cat/V/137D');
}

function deepSkyFacts(target, card, tour) {
    const { name, type, lightYears: distance, suns, note, mag, span } = target;
    const { fact, link } = card;
    const key = name.split(' (')[0];
    card.subtitle = {
        globular: 'Globular cluster', open: 'Open cluster', dark: 'Dark nebula', blackhole: 'Black hole',
        binary: 'Binary system', spinner: 'Rapidly rotating star', pulsar: 'Neutron star'
    }[type] ?? type;
    card.story = note ?? tour?.caption;
    fact('Distance', lightYears(distance));
    if (suns) fact('Mass', fmt(suns) + ' M☉');
    // For compact objects, span is a unit of the rendering model, not a measured diameter.
    if (type === 'binary') fact('Model separation', `${fmt(span * LIGHT_YEAR / KM)} km`);
    else if (span && !target.look) fact('Diameter', lightYears(span * 2));
    if (mag != null) fact('Apparent magnitude', mag);

    const id = Number(/^M(\d+)$/.exec(key)?.[1]);
    if (messierPhotos.has(id)) link('Hubble images & history', nasa + 'mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-' + id + '/');
    if (id === 45) {
        card.story = 'The Pleiades take their nickname from seven sisters in Greek mythology. A telescope reveals hundreds of stars in the cluster.';
        link('Seven Sisters', nasa + 'asset/hubble/ghostly-reflections-in-the-pleiades/');
    }
    if (references[key]) link(...references[key]);
    const identifier = { 'M87*': 'M87', 'Black Widow Pulsar': 'PSR B1957+20', Homunculus: 'Eta Carinae' }[key] ?? key;
    link('SIMBAD', 'https://simbad.cds.unistra.fr/simbad/sim-id?Ident=' + encodeURIComponent(identifier));
}

export function profile(object, map, row) {
    const { type, name = '' } = object;
    const facts = [], links = [];
    const fact = (key, value) => facts.push([key, value]);
    const link = (label, url) => links.push([label, url]);
    const card = { title: name, subtitle: type, facts, links, notes: [], fact, link, story: object.note };
    if (['Gemini', 'Castor', 'Pollux'].includes(name)) {
        card.story = 'In Greek mythology Castor and Pollux were twin brothers. Look for the contrast between blue-white Castor and golden Pollux in the photograph.';
        link('NASA photograph of the twins', nasa + 'image-article/apod-2017-may-16-gemini-stars-pollux-and-castor/');
    }
    const deep = PLACED_DEEP_SKY.find(item => item.name === name);
    const hole = BLACK_HOLES.find(item => item.name === name);
    const station = STATIONS.find(item => item.name === name);
    const constellation = CONSTELLATIONS.find(item => item.name === name);
    const tour = stops.find(({ at }) => at.name === name || name.startsWith(at.name + ' '));
    if (type === 'star') {
        const star = findMovingStar(object)?.star ?? object;
        card.color = MathUtils.getStarColor(star.bv);
        card.title = star.faintIndex == null ? star.name : '';
        card.story ??= SPINNING_STARS[star.name]?.note ?? tour?.caption;
        if (row) stellarFacts(row, card);
        else card.notes.push('Extended star data could not load. Reopen Details to retry.');
        card.title ||= name || 'Unnamed star';
        if (star.constellation) fact('Constellation', star.constellation);
        if (star.mag != null) fact('Apparent magnitude', star.mag.toFixed(2));
        if (star.parallax > 0) fact('Parallax', `${star.parallax} mas`);
    } else if (type === 'constellation' && constellation) {
        fact('Abbreviation', constellation.abbr);
        fact('Genitive', constellation.genitive);
        const members = STARS.filter(s => s.constellation === name);
        fact('Stars in bright catalog', members.length);
        if (members[0]?.name) fact('Brightest in catalog', members[0].name);
        card.story ??= 'A constellation outlines a region of the sky. Its stars can lie at very different distances from Earth.';
        if (name === 'Orion') {
            card.story = 'In Greek mythology Orion was a hunter. Look below the three stars of his belt for the sword, where the Orion Nebula glows.';
            link('NASA on Orion', orion);
        }
        link('IAU constellations', 'https://iau.org/IAU/IAU/Astronomy-FAQs/Constellations.aspx?hkey=bb9dc841-0618-41b5-ac70-149741062141');
    } else if (type === 'satellite') {
        const orbit = map.satellites.tracked.find(item => item.name === name)?.orbit;
        if (station || orbit) fact('NORAD ID', station?.id ?? orbit.id);
        fact('Orbits', 'Earth');
        if (station) fact('Span', station.span + ' m');
        if (orbit) fact('Orbit epoch', new Date(orbit.epoch).toISOString().slice(0, 10));
        card.story = station?.note ?? object.note;
        link('CelesTrak', 'https://celestrak.org/NORAD/elements/');
    } else if (['sun', 'moon', 'planet'].includes(type)) {
        const body = map.system().find(item => item.name === name);
        const moon = MOON_ORBITS[name];
        if (body?.parent) fact('Orbits', body.parent);
        if (body) fact('Radius', `${fmt(body.radius / KM)} km`);
        if (masses[name]) {
            const [value, exponent] = masses[name].toExponential(3).split('e+');
            fact('Mass', `${value} × 10${exponent.replace(/\d/g, digit => '⁰¹²³⁴⁵⁶⁷⁸⁹'[digit])} kg`);
        }
        if (moon) fact('Orbit semi-major axis', `${fmt(moon.a / KM)} km`);
        if (name === 'Sun') {
            fact('Spectral type', 'G2 V');
            fact('Surface temperature', '≈ 5,770 K');
            fact('Age', '≈ 4.6 billion yr');
            fact('Luminosity', '1 L☉');
        }
        const discovered = discoveries.find(([names]) => names.split(' ').includes(name));
        if (discovered) fact('Discovery', discovered[1]);
        card.story = tour?.caption;
        if (!moon) link('NASA overview & images', nasa + name.toLowerCase() + '/');
        if (name !== 'Sun') link('JPL physical data', jpl + (type === 'moon' ? 'sats/phys_par/' : 'planets/phys_par.html'));
        if (discovered) link('JPL discovery records', jpl + (moon ? 'sats/' : 'planets/') + 'discovery.html');
    } else if (hole || deep) {
        deepSkyFacts(hole ?? deep, card, tour);
    } else if (name === 'Milky Way') {
        fact('Distance to center', '26,700 ly');
        fact('Disk diameter', '≈ 100,000 ly');
        card.story = 'The Sun lies inside the disk. From Earth we see its stars as a band across the sky.';
        link('NASA galaxies', nasa + 'universe/galaxies/');
    } else card.notes.push('Created in this simulation.');
    const { title, subtitle, notes, story, planets, color } = card;
    return { title, subtitle, facts, links, notes, story, planets, color };
}

const reference = (text, href) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', text: text + ' ↗' });

function paint(body, card) {
    const { facts, story, notes, links, planets } = card;
    body.replaceChildren();
    if (story) body.append(el('p', { text: story }));
    if (facts.length) body.append(el('dl', {}, ...facts.flatMap(([key, value]) => [el('dt', { text: key }), el('dd', { text: value })])));
    if (planets) {
        body.append(el('h3', { text: 'Known planets · NASA archive' }), el('ul.planet-list', {},
            ...planets.map(([name, year, method]) => el('li', {}, reference(name, planetPage(name)),
                el('span', { text: [year, method].filter(Boolean).join(' · ') })))));
    }
    for (const text of notes) body.append(el('p.muted', { text }));
    if (links.length) body.append(el('h3', { text: 'Explore further' }), el('div.references', {},
        ...links.map(([text, href]) => reference(text, href))));
}

export function setupProfile(map) {
    const dialog = document.getElementById('profile');
    const body = dialog.querySelector('.profile-body');
    const title = document.getElementById('profileTitle');
    const type = document.getElementById('profileType');
    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
    let generation = 0;
    document.getElementById('detailsButton').addEventListener('click', async () => {
        const object = map.selectedObject;
        if (!object || dialog.open) return;
        const request = ++generation;
        map.stopKeys();
        title.textContent = object.name || 'Star';
        type.textContent = object.type;
        dialog.dataset.kind = object.type;
        dialog.style.removeProperty('--tint');
        body.setAttribute('aria-busy', 'true');
        body.textContent = 'Loading catalog…';
        dialog.showModal();
        let row;
        if (object.type === 'star') {
            const star = findMovingStar(object)?.star ?? object;
            const data = await catalog(star.faintIndex != null).catch(() => null);
            row = data?.[star.faintIndex ?? star.id];
        }
        if (!dialog.open || request !== generation) return;
        const card = profile(object, map, row);
        title.textContent = card.title;
        type.textContent = card.subtitle;
        dialog.style.setProperty('--tint', card.color ?? '#8fd8ff');
        paint(body, card);
        if (map.discover) {
            const action = (id, text) => el('button', { text, click: () => {
                dialog.close();
                map.discover.open(id, { object });
            } });
            const actions = el('div.profile-tools', {},
                card.planets?.length ? action('worlds', 'Explore system') : null,
                object.type === 'constellation' ? action('depth', 'Rotate in 3D') : null,
                action('observatory', 'Save or log'), action('measure', 'Measure'));
            body.prepend(actions);
        }
        body.setAttribute('aria-busy', 'false');
        body.scrollTop = 0;
    });
}
