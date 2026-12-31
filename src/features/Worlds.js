// Explore independent planetary systems without adding thousands of objects to the sky renderer.
import { el } from '../utils/Dom.js';
import { findSystems, normalizeQuery, unpackSystem, zoneRelation } from './WorldsModel.js';
import { createScene, planetLabel } from './WorldsScene.js';

const archive = 'https://exoplanetarchive.ipac.caltech.edu/';
const format = n => n.toLocaleString('en-US', { maximumSignificantDigits: 3 });
const button = (text, click, label) => el('button', { type: 'button', text, click, 'aria-label': label });
const link = (text, href) => el('a', { text: text + ' ↗', href, target: '_blank', rel: 'noopener noreferrer' });
const distance = s => s.distance ? format(s.distance) + ' ly' : '';
const overlaps = (world, zone) => zone && world.axis && !world.projected && world.far >= zone.inner && world.near <= zone.outer;
const inZone = s => s.planets.some(p => overlaps(p, s.zone));

function describePlanet(panel, system, planet) {
    const { name, method, year, provenance, radius, axis, mass, temp, period, projected, estimated } = planet;
    const fields = el('dl');
    const fact = (label, value) => fields.append(el('dt', { text: label }), el('dd', { text: value }));
    if (axis) fact(projected ? 'Projected separation' : estimated ? 'Estimated orbit size' : 'Semi-major axis', format(axis) + ' AU');
    if (period) fact('Year length', format(period) + ' days');
    if (radius) fact('Radius', format(radius) + ' × Earth');
    if (mass) {
        const label = provenance === 'Msini' ? 'Minimum mass' : provenance === 'M-R relationship' ? 'Estimated mass' : 'Mass';
        fact(label, format(mass) + ' × Earth');
    }
    if (temp) fact('Equilibrium temp.', format(temp) + ' K');

    const { zone } = system;
    const zoneText = zone ? `Reference habitable zone · ${format(zone.inner)}–${format(zone.outer)} AU` :
        'No zone estimate for this host';
    const relation = zoneRelation(planet, zone);
    const caveat = !axis ? 'The available measurements cannot place this planet on an orbit.' :
        projected ? 'The dashed guide shows a projected separation. Its orbit is uncertain.' :
            !period ? 'No measured period is available. The planet stays fixed.' : '';
    panel.replaceChildren(
        el('h3', { text: name }),
        el('div.worlds-meta', { text: [year, method].join(' · ') }),
        fields,
        el('div.worlds-zone', { 'data-zone': zone ? 'shown' : 'none' },
            relation && el('strong', { text: relation }), el('span', { text: zoneText })),
        caveat && el('p', { text: caveat }),
        link('NASA planet data', archive + 'overview/' + encodeURIComponent(name))
    );
}

function modelNotes(snapshot, count, hosts) {
    return el('details.worlds-notes', {}, el('summary', { text: 'About the model and data' }),
        el('p', {}, `The ${count.toLocaleString('en-US')} planets around ${hosts.toLocaleString('en-US')} hosts come from the `,
            link('NASA Exoplanet Archive', archive + 'docs/pscp_about.html'),
            ' snapshot of ' + snapshot + '. The composite table includes calculated values, particularly masses and radii. Equilibrium temperature omits atmospheric heating.'),
        el('p', {}, 'The green band uses ', link('Kopparapu et al. (2014)', 'https://arxiv.org/abs/1404.5292'),
            ' for a rocky planet of one Earth mass around a single star. We estimate it for likely dwarfs with temperatures of 2,600–7,200 K and log g of 4–5.5. An orbit in this band does not establish habitability.'),
        el('p', { text: 'The diagram uses Keplerian paths, with circular orbits when eccentricity is missing. Missing orbit sizes are estimated from stellar mass and period where possible. Positions, orientations, planet appearances and spin are illustrative. Symbols are enlarged. One AU is roughly the distance from Earth to the Sun.' }));
}

// Keep a small result list even on phones. The arrows can browse the full catalog by distance.
function searchControls(systems, count, choose) {
    const results = el('div.worlds-results', { id: 'worlds-results', role: 'listbox', hidden: true, 'aria-label': 'Matching systems' });
    const search = el('input', {
        type: 'search', role: 'combobox', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search planets, stars or HIP numbers',
        'aria-controls': results.id, 'aria-expanded': 'false', 'aria-autocomplete': 'list', placeholder: 'Find a planet…',
        title: `Search ${count.toLocaleString('en-US')} planets by name, star or HIP number`
    });
    const filter = el('select', { 'aria-label': 'Filter systems' },
        el('option', { value: 'all', text: 'All systems' }),
        el('option', { value: 'multiple', text: 'Multiple planets' }),
        el('option', { value: 'zone', text: 'Zone orbits' }),
        el('option', { value: 'map', text: 'On sky map' }));
    let pool = systems, matches = [], index = 0;
    function hide() {
        results.hidden = true;
        search.setAttribute('aria-expanded', 'false');
        search.removeAttribute('aria-activedescendant');
    }
    function select(system) {
        if (!system) return;
        const planet = system.planets.find(p => normalizeQuery(p.name) === normalizeQuery(search.value));
        search.value = '';
        search.blur();
        hide();
        choose(system, planet);
    }
    function highlight(next) {
        index = next;
        [...results.children].forEach((element, i) => element.setAttribute('aria-selected', String(i === index)));
        const active = results.children[index];
        if (active) search.setAttribute('aria-activedescendant', active.id);
    }
    function show() {
        matches = findSystems(pool, search.value).slice(0, 12);
        const items = matches.map((s, i) => el('div', { id: 'worlds-option-' + i, role: 'option', click: () => select(s) },
            el('strong', { text: s.title }), el('small', { text: distance(s) })));
        results.replaceChildren(...items);
        results.hidden = false;
        search.setAttribute('aria-expanded', 'true');
        if (matches.length) highlight(0);
        else {
            search.removeAttribute('aria-activedescendant');
            results.append(el('p', { text: 'No matches. Try another name or filter.' }));
        }
        results.scrollTop = 0;
    }
    results.onmousedown = event => event.preventDefault();
    search.oninput = search.onfocus = show;
    search.onblur = hide;
    search.onkeydown = event => {
        if (event.isComposing || results.hidden) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            hide();
        } else if (event.key === 'Enter') {
            event.preventDefault();
            select(matches[index]);
        } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && matches.length) {
            event.preventDefault();
            highlight((index + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
            results.children[index].scrollIntoView?.({ block: 'nearest' });
        }
    };
    filter.onchange = () => {
        pool = systems.filter(s => filter.value === 'zone' ? inZone(s) :
            filter.value === 'multiple' ? s.planets.length > 1 : filter.value === 'map' ? s.index : true);
        search.value = '';
        choose(pool[0]);
    };
    const featured = ['Kepler-62', 'TRAPPIST-1', 'Proxima Cen', '55 Cnc'].map(name => button(name, () => {
        filter.value = 'all';
        pool = systems;
        search.value = '';
        choose(systems.find(s => s.name === name));
    }));
    return {
        controls: el('div.worlds-tools', {}, el('div.worlds-search', {}, search, results), filter, el('div.worlds-featured', {}, ...featured)),
        step(from, increment) { choose(pool[(pool.indexOf(from) + increment + pool.length) % pool.length]); }
    };
}

function build(api, root, context, data) {
    const systems = data.systems.map(unpackSystem)
        .sort((a, b) => (a.distance || Infinity) - (b.distance || Infinity));
    const count = systems.reduce((total, s) => total + s.planets.length, 0);
    let system, planet, visit = false, compressed = true;
    let playing = api.map.animated !== false;
    const search = searchControls(systems, count, choose);
    const title = el('h2');
    const subtitle = el('div.worlds-meta');
    const details = el('section.worlds-info', { 'aria-live': 'polite' });
    const chips = el('div.worlds-planets', { role: 'group', 'aria-label': 'Select planet' });
    const canvas = el('canvas', { role: 'img' });
    const scene = createScene(canvas, pick);
    const mode = button('Visit planet', () => {
        visit = !visit;
        render();
        if (visit) api.achieve?.('exoplanet', 'Visit a world beyond the Sun');
    });
    mode.className = 'main-button';
    const play = button('', () => {
        playing = !playing;
        render();
    });
    const scale = button('', () => {
        compressed = !compressed;
        render();
    });
    const hint = el('div.worlds-hint');
    const go = button('Find host on map', async () => {
        const host = system;
        const faint = host.index < 0;
        if (faint) await api.map.sky.faintReady;
        if (system !== host || !root.isConnected) return;
        const star = api.map.findObject({ type: 'star', [faint ? 'faintIndex' : 'id']: Math.abs(host.index) - 1 });
        if (!star || (faint && !api.map.sky.available)) {
            api.notify('The faint-star layer is unavailable.');
            return;
        }
        api.close();
        api.map.space.leave();
        api.map.followObject({ ...star, name: faint ? 'HIP ' + host.hip : star.name || host.name });
    });
    root.replaceChildren(search.controls,
        el('div.worlds-title', {},
            el('div', {}, title, subtitle),
            el('div.worlds-nav', {}, button('‹', () => search.step(system, -1), 'Previous system'),
                button('›', () => search.step(system, 1), 'Next system'))),
        el('div.worlds-layout', {},
            el('div.worlds-viewport', {},
                el('div.worlds-scene', {}, canvas),
                el('div.worlds-actions', {}, mode, scale, play),
                hint),
            el('div.worlds-data', {}, chips, details, go)),
        modelNotes(data.snapshot, count, systems.length));

    function render() {
        mode.textContent = visit ? 'Back to orbits' : 'Visit planet';
        play.textContent = playing ? 'Pause' : 'Play';
        scale.hidden = visit;
        scale.textContent = compressed ? 'Linear scale' : 'Compress';
        scale.title = 'Switch between linear and compressed orbital distances';
        hint.textContent = visit ? 'Drag to turn the planet. Its terrain and clouds are imagined.' :
            'Drag to tilt and rotate. Tap a planet to select it.';
        canvas.setAttribute('aria-label', visit ? 'Artist’s model of ' + planet.name :
            `Orbits around ${system.name}. Selected planet ${planet.name}.`);
        scene.update({ system, planet, visit, playing, compressed });
    }
    function pick(next) {
        planet = next;
        [...chips.children].forEach((chip, i) => chip.setAttribute('aria-pressed', String(system.planets[i] === planet)));
        describePlanet(details, system, planet);
        render();
    }
    function choose(next, target) {
        system = next;
        title.textContent = next.title;
        subtitle.textContent = [
            distance(next), next.temperature && format(next.temperature) + ' K',
            next.hip && 'HIP ' + next.hip, next.planets.length === 1 ? '1 planet' : next.planets.length + ' planets'
        ].filter(Boolean).join(' · ');
        chips.replaceChildren(...next.planets.map(p => button(planetLabel(p), () => pick(p), p.name)));
        go.hidden = !next.index;
        pick(target ?? next.planets.find(p => zoneRelation(p, next.zone) === 'Orbit within the zone') ??
            next.planets.find(p => overlaps(p, next.zone)) ?? next.planets[0]);
    }
    const selected = context.object ?? api.map.selectedObject;
    const index = selected?.type === 'star' && (selected.faintIndex != null ? -selected.faintIndex - 1 : selected.id + 1);
    const initial = (context.planet && systems.find(s => s.planets.some(p => p.name === context.planet))) ||
        (index && systems.find(s => s.index === index)) ||
        (selected?.type === 'star' && selected.name && systems.find(s => s.terms.includes(normalizeQuery(selected.name)))) ||
        systems.find(s => s.name === 'Kepler-62') || systems[0];
    choose(initial, initial.planets.find(p => p.name === context.planet));
    return () => scene.close();
}

export function setupWorlds(api) {
    api.register({
        id: 'worlds', title: 'Exoplanets', group: 'Explore',
        description: 'Visit distant worlds and trace their orbits through habitable zones.',
        open(body, context = {}) {
            const root = el('div.worlds', { text: 'Opening the planetary atlas…' });
            body.append(root);
            let closed = false, dispose;
            import('../data/WorldsData.js').then(data => {
                if (!closed) dispose = build(api, root, context, data);
            }, () => {
                if (!closed) root.replaceChildren('Could not load planet data. ', button('Retry', () => api.open('worlds', context)));
            });
            return () => {
                closed = true;
                dispose?.();
            };
        }
    });
}
