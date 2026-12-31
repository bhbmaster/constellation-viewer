// The panel with the space stations, the next times they pass over the home base, and swarms of satellites
import { GROUPS, placeOf } from '../space/Satellites.js';
import { Lookout, nameOfBrightness } from '../space/Passes.js';
import { el } from '../utils/Dom.js';
import { DAY, MINUTE, nameOfWind } from '../utils/Horizon.js';
import { KM, formatSpeed } from '../utils/Units.js';
import { clockFor, clockOf } from './Tonight.js';

const SEARCH = 10 * DAY; // how far to look ahead. Later, the stations have changed their orbits.
const SHOWN = 6;
const RAD = Math.PI / 180;
const FIELD = 84; // degrees, for a pass across the whole sky
const PAGE = 4;

/** The next passes of a station in a dark sky. now: ms */
export function nextPasses(starMap, station, now) {
    const { satellites, solarSystem, homeBase } = starMap;
    const orbit = station.orbit ?? satellites.orbits.get(station.name);
    if (!orbit || orbit.isDeep) return [];
    return new Lookout(solarSystem, orbit, homeBase, station.bright ?? 4).find(now - 10 * MINUTE, now + SEARCH)
        .filter(({ seen }) => seen && seen.to.time > now);
}

/** Such as 'From the west to the east' */
function nameWay(from, to) {
    const [first, last] = [from, to].map(({ azimuth }) => nameOfWind(azimuth));
    return first === last ? `In the ${first}` : `From the ${first} to the ${last}`;
}

/** Where to look during a pass: along with it, but calmly, and with the horizon in view */
function aimAt(lookout, time) {
    let [east, north] = [0, 0];
    // It races through the top of the sky, so turn toward the middle of where it is during two minutes
    for (const ahead of [-60, -30, 0, 30, 60]) {
        const { azimuth, altitude } = lookout.look(time + ahead * 1000);
        east += Math.sin(azimuth * RAD) * Math.cos(altitude * RAD);
        north += Math.cos(azimuth * RAD) * Math.cos(altitude * RAD);
    }
    return { azimuth: (Math.atan2(east, north) / RAD + 360) % 360, altitude: Math.min(52, Math.max(26, lookout.look(time).altitude * 0.55 + 8)) };
}

/** Watch a pass from the home base, with its way drawn across the sky, or follow it with a telescope */
export function watchPass(starMap, player, station, pass, isClose = false) {
    const { space, homeBase, satellites, solarSystem } = starMap;
    const { seen, start, end } = pass;
    const lookout = new Lookout(solarSystem, station.orbit ?? satellites.orbits.get(station.name), homeBase, station.bright ?? 4);
    const clock = clockOf(starMap);
    const [from, to] = [start.time - MINUTE / 2, end.time + MINUTE / 2];
    const object = { name: station.name, type: 'satellite', note: station.note };
    const fades = end.time - seen.to.time > 8000;
    const caption = (time) => {
        if (time < seen.from.time) return `It comes up in the ${nameOfWind(start.azimuth)}${seen.from.time - start.time > 8000 ? ', still in the shadow of Earth' : ''}.`;
        if (time > seen.to.time) return fades ? 'It has flown into the shadow of Earth. Up there, the Sun has just set.' : `It goes down in the ${nameOfWind(end.azimuth)}.`;
        const { altitude, azimuth, distance } = lookout.look(time);
        return `${Math.round(altitude)}° high in the ${nameOfWind(azimuth)}, ${Math.round(distance).toLocaleString('en-US')} km away. It shines because the Sun still reaches it.`;
    };
    player.playEvent({
        title: `${station.name} over ${homeBase.name}`, from, to, start: Math.max(from, seen.from.time - MINUTE / 3), rate: () => (isClose ? 5 : 9), caption, clock: clock.precise,
        marks: [[seen.from.time, 'It appears'], [seen.top.time, 'Highest'], [seen.to.time, fades ? 'Into the shadow' : 'It disappears']].map(([time, label]) => ({ time, label })),
        onClose: () => { space.track = null; },
        onTime: (time) => {
            if (!isClose && space.telescope?.aim) space.telescope.aim = aimAt(lookout, time);
        }
    });
    if (isClose) {
        space.watch(homeBase, object, 0.035);
        return;
    }
    space.watch(homeBase, null, FIELD, aimAt(lookout, player.current.time));
    const steps = 80;
    space.track = {
        points: Array.from({ length: steps + 1 }, (_, i) => lookout.look(start.time + (end.time - start.time) * i / steps))
            .map(({ time, altitude, azimuth, lit }) => ({ time, altitude, azimuth, light: lit > 0.5 ? 0.55 : 0.12 })),
        labels: [seen.from, seen.top, seen.to].map(({ time, altitude, azimuth }) => ({ text: clock.time(time), altitude, azimuth }))
    };
}

// Keep thousands of Starlinks out of the DOM. The filter operates only on
// the current group and never issues a network request for a keystroke.
function catalog(satellites, select, browse, state) {
    const selector = el('select', { 'aria-label': 'Satellite group', change: () => browse(selector.value || null) },
        el('option', { value: '', text: satellites.group ? 'Hide satellite group' : 'Browse satellite groups…' }),
        ...Object.entries(GROUPS).map(([value, { label }]) => el('option', { value, text: label })));
    selector.value = satellites.group || '';
    const box = el('section.sat-catalog', {}, selector);
    if (!satellites.group) return box;
    const info = GROUPS[satellites.group];
    const rows = satellites.swarm;
    if (!rows.length) {
        box.append(el('p.muted', { role: 'status', text: state.failed ? 'No additional orbits available. Choose another group or try later.' : 'Loading orbits…' }));
        return box;
    }
    const summary = el('summary', { text: 'Find a satellite · ' + rows.length.toLocaleString('en-US') });
    const input = el('input', { type: 'search', value: state.query, placeholder: 'Name or NORAD number', autocomplete: 'off',
        'aria-label': 'Find in ' + info.label });
    const list = el('div.sat-results');
    const count = el('span', { role: 'status' });
    const previous = el('button', { text: '‹', 'aria-label': 'Previous satellites', click: () => { state.page--; filter(); } });
    const next = el('button', { text: '›', 'aria-label': 'Next satellites', click: () => { state.page++; filter(); } });
    const normalize = text => text.toLowerCase().replace(/[\s-]/g, '');
    const filter = () => {
        const term = normalize(state.query);
        const matches = term ? rows.filter(({ orbit }) => normalize(orbit.name).includes(term) || String(orbit.id).includes(term)) : rows;
        const exact = term && matches.findIndex(({ orbit }) => String(orbit.id) === term || normalize(orbit.name) === term);
        if (exact > 0) matches.unshift(...matches.splice(exact, 1));
        state.page = Math.max(0, Math.min(state.page, Math.ceil(matches.length / PAGE) - 1));
        const first = state.page * PAGE;
        const last = Math.min(first + PAGE, matches.length);
        previous.disabled = !first;
        next.disabled = last === matches.length;
        count.textContent = last ? `${first + 1}–${last} of ${matches.length.toLocaleString('en-US')}` : 'No matches';
        list.replaceChildren(...matches.slice(first, last).map(item => el('button', {
            click: () => select(item), 'aria-pressed': String(item.orbit.id === satellites.chosen?.id)
        }, el('strong', { text: item.orbit.name }), el('span', { text: '№ ' + item.orbit.id }))));
    };
    input.addEventListener('input', () => {
        state.query = input.value;
        state.page = 0;
        filter();
    });
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            list.firstElementChild?.click();
        }
    });
    filter();
    const details = el('details', { open: state.open, toggle: () => { if (details.isConnected) state.open = details.open; } },
        summary, input, list, el('div.sat-pages', {}, previous, count, next), el('p.muted', { text: info.text }));
    const date = satellites.groupReadAt;
    const old = Date.now() - date > info.hours * 3600000;
    box.append(details, el('small', { text: (old ? 'Older copy · ' : 'Downloaded · ') + clockFor().precise(date) }));
    if (old) box.append(el('button.small', { text: 'Refresh group', click: () => browse(satellites.group) }));
    return box;
}

/**
 * Add the panel to the row of features
 * @param {StarMap} starMap
 * @param {Explore} explore
 * @param {Player} player
 */
export function setupSatellites(starMap, explore, player) {
    const { satellites } = starMap;
    let station;
    let state = 'idle'; // idle, loading, ready or failed
    let view = {}, catalogBox, request = 0, queued;
    let live = null; // line that follows the station

    const describeNow = () => {
        const body = starMap.system().find(({ name }) => name === station.name);
        if (!body) return 'Its orbit is only known for a few weeks around today.';
        const seen = satellites.seenFrom(station.name, starMap.homeBase, starMap.currentDate);
        if (!seen) return 'No current position for this satellite.';
        const place = Math.abs(Math.round(seen.altitude)) + '° ' + (seen.altitude > 0 ? 'above' : 'below');
        const speed = formatSpeed(body.speed * KM, starMap.speedUnits);
        return `${Math.round(body.height).toLocaleString('en-US')} km up · ${speed} · ${body.lit > 0.5 ? 'in sunlight' : 'in shadow'}. ${place} the horizon at ${starMap.homeBase.name}.`;
    };

    const load = async () => {
        state = 'loading';
        state = await satellites.start() ? 'ready' : 'failed';
        if (explore.current === feature) {
            explore.refresh();
            if (queued) show(queued);
        }
        queued = null;
    };

    const show = async (group) => {
        const key = ++request;
        view = { query: '', page: 0, open: true };
        const loading = satellites.show(group);
        drawCatalog();
        const found = await loading;
        if (key !== request || group !== satellites.group) return;
        view.failed = !found;
        if (explore.current !== feature) return;
        drawCatalog();
        if (starMap.sky.available && group && found) {
            if (Math.abs(starMap.currentDate - Date.now()) > 30 * DAY) {
                starMap.stopPlayback();
                starMap.setDate(new Date(), true);
                starMap.showNotice('Returned to today to show recent orbits.');
            }
            starMap.space.visit({ name: 'Earth', type: 'planet' }, { close: GROUPS[group].close });
        }
    };

    const select = item => {
        if (!placeOf(item.orbit, Date.now())) {
            starMap.showNotice('This orbit is too old or unavailable today.');
            return;
        }
        const object = satellites.choose(item);
        station = satellites.chosen;
        view.open = false;
        satellites.onChange();
        explore.refresh();
        explore.body.scrollTop = 0;
        if (starMap.sky.available) {
            starMap.visit(object);
            explore.makeRoom();
        }
    };

    const drawCatalog = () => catalogBox.replaceChildren(catalog(satellites, select, show, view));

    const renderPasses = (body) => {
        if (station.orbit.isDeep) {
            body.append(el('p.muted', { text: 'High orbits are approximate. Pass predictions are available for low Earth orbits.' }));
            return;
        }
        const now = Date.now();
        const clock = clockOf(starMap);
        const day = new Intl.DateTimeFormat('en-US', { timeZone: clock.zone, weekday: 'short', month: 'short', day: 'numeric' });
        const passes = nextPasses(starMap, station, now);
        body.append(el('h3', { text: `Next over ${starMap.homeBase.name}` }));
        if (!passes.length) {
            body.append(el('p', { text: 'No sunlit pass above 10° in a dark sky is predicted here in the next ten days.' }));
            return;
        }
        if (station.bright == null) body.append(el('p.muted', { text: 'Sunlit passes only. The satellite may be too faint to see.' }));
        for (const pass of passes.slice(0, SHOWN)) {
            const { from, to, top, magnitude } = pass.seen;
            const minutes = Math.round((to.time - from.time) / MINUTE);
            body.append(el('div.event.pass', {},
                el('p.lead', {}, el('strong', { text: `${day.format(from.time)}, ${clock.time(from.time)}` }), el('span.need', { text: `${minutes < 1 ? 'under a minute' : `${minutes} min`}, up to ${Math.round(top.altitude)}° high` })),
                el('p', { text: nameWay(from, to) + (station.bright == null ? '.' : ', ' + nameOfBrightness(magnitude) + '.') }),
                starMap.sky.available && el('div.buttons', {},
                    el('button.small', { text: 'Watch', click: () => {
                        watchPass(starMap, player, station, pass);
                        explore.close();
                    } }),
                    el('button.small', { text: 'Through a telescope', click: () => {
                        watchPass(starMap, player, station, pass, true);
                        explore.close();
                    } }))));
        }
        body.append(el('p.muted', { text: [
            'Predicted times can drift as orbits change. Pass times start from today, independent of the sky clock.', clock.note
        ].filter(Boolean).join(' ') }));
    };

    const render = (body) => {
        if (state === 'idle') load();
        if (state === 'loading') {
            body.append(el('p', { text: 'Getting the latest orbits…' }));
            return;
        }
        catalogBox = el('div');
        body.append(catalogBox);
        drawCatalog();
        const tracked = satellites.tracked;
        station = tracked.find(item => item.id === station?.id) ??
            tracked.find(item => item.name === starMap.selectedObject?.name) ?? tracked[0];
        if (!station) {
            body.append(el('p.warning', { role: 'alert', text: 'The space station orbits could not be loaded. Try another group or reconnect to CelesTrak.' }),
                el('button.small', { text: 'Try again', click: () => {
                    load();
                    explore.refresh();
                } }));
            return;
        }
        body.append(el('div.filters.wrap.sat-tracked', { role: 'group', 'aria-label': 'Satellite' }, ...tracked.map(item => el('button', {
            text: item.short ?? item.name, 'aria-pressed': String(item === station), click: () => {
                station = item;
                view.open = false;
                explore.refresh();
            }
        }))));
        live = el('p', { text: describeNow() });
        const valid = placeOf(station.orbit, Date.now());
        const period = station.orbit.period;
        const span = period < 120 ? Math.round(period) + ' min' : (period / 60).toFixed(1) + ' h';
        const epoch = new Date(station.orbit.epoch).toISOString().slice(0, 10);
        body.append(el('p.muted', { text: `NORAD ${station.id} · Orbit ${span} · Epoch ${epoch} UTC` }),
            el('p.muted', { text: (station.note ?? 'The spacecraft model is illustrative') + '.' }), live);
        if (!valid) body.append(el('p.warning', { text: 'This orbit is too old or unavailable today. Reconnect to refresh it.' }));
        else if (!starMap.sky.available) body.append(el('p.muted', { text: 'Flights and pass replays require WebGL 2.' }));
        else body.append(el('button.main-button', {
            text: 'Fly there', click: () => {
                starMap.visit({ name: station.name, type: 'satellite', note: station.note });
                explore.makeRoom();
            }
        }));
        if (valid) renderPasses(body);
        body.append(el('p.muted', {}, 'Predicted positions from ', el('a', { href: 'https://celestrak.org/NORAD/elements/', target: '_blank', rel: 'noopener noreferrer', text: 'CelesTrak' }),
            ' orbital data. Groups download when selected.'));
    };

    const feature = {
        id: 'satellites', label: 'Satellites', title: 'Satellites around Earth', hint: 'Find satellites by name or NORAD number and see upcoming passes.', render,
        onClose() {
            queued = null;
            station = null;
        }
    };
    explore.add(feature);
    satellites.browse = group => {
        if (!Object.hasOwn(GROUPS, group)) return;
        explore.open(feature);
        if (state === 'loading') queued = group;
        else show(group);
    };

    let home = starMap.homeBase;
    starMap.onChange(() => {
        if (explore.current !== feature || state === 'loading' || !station) return;
        if (home !== starMap.homeBase) {
            home = starMap.homeBase;
            explore.refresh();
        } else if (live) live.textContent = describeNow();
    });
}
