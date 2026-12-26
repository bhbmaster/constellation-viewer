// The panel with the space stations, the next times they pass over the home base, and swarms of satellites
import { GROUPS, STATIONS } from '../space/Satellites.js';
import { Lookout, nameOfBrightness } from '../space/Passes.js';
import { el } from '../utils/Dom.js';
import { DAY, MINUTE, nameOfWind } from '../utils/Horizon.js';
import { clockFor, clockOf } from './Tonight.js';

const SEARCH = 10 * DAY; // how far to look ahead. Later, the stations have changed their orbits.
const SHOWN = 6;
const RAD = Math.PI / 180;
const FIELD = 84; // degrees, for a pass across the whole sky

/** The next passes of a station in a dark sky. now: ms */
export function nextPasses(starMap, station, now) {
    const { satellites, solarSystem, homeBase } = starMap;
    const orbit = satellites.orbits.get(station.name);
    if (!orbit) return [];
    return new Lookout(solarSystem, orbit, homeBase, station.bright).find(now - 10 * MINUTE, now + SEARCH)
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
    const lookout = new Lookout(solarSystem, satellites.orbits.get(station.name), homeBase, station.bright);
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

/**
 * Add the panel to the row of features
 * @param {StarMap} starMap
 * @param {Explore} explore
 * @param {Player} player
 */
export function setupSatellites(starMap, explore, player) {
    const { satellites } = starMap;
    let station = STATIONS[0];
    let state = 'idle'; // idle, loading, ready or failed
    let isGroupMissing = false;
    let live = null; // line that follows the station

    const describeNow = () => {
        const body = starMap.system().find(({ name }) => name === station.name);
        if (!body) return 'Its orbit is only known for a few weeks around today.';
        const seen = satellites.seenFrom(station.name, starMap.homeBase, starMap.currentDate);
        const place = seen.altitude > 0 ? `above the horizon of ${starMap.homeBase.name}` : `below the horizon of ${starMap.homeBase.name}`;
        return `${Math.round(body.height)} km up, ${Math.round(body.speed * 3600 / 100) * 100 / 1000} thousand km/h, ${body.lit > 0.5 ? 'in sunlight' : 'in the shadow of Earth'}, ${place}.`;
    };

    const load = async () => {
        state = 'loading';
        state = await satellites.start() ? 'ready' : 'failed';
        if (explore.current === feature) explore.refresh();
    };

    const show = async (group) => {
        isGroupMissing = false;
        const loading = satellites.show(group);
        explore.refresh();
        isGroupMissing = !await loading;
        if (explore.current === feature) explore.refresh();
        if (group === satellites.group && group && !isGroupMissing) starMap.space.visit({ name: 'Earth', type: 'planet' }, { close: GROUPS[group].close });
    };

    const renderPasses = (body) => {
        const now = Date.now();
        const clock = clockOf(starMap);
        const day = new Intl.DateTimeFormat('en-US', { timeZone: clock.zone, weekday: 'short', month: 'short', day: 'numeric' });
        const passes = nextPasses(starMap, station, now);
        body.append(el('h3', { text: `Next over ${starMap.homeBase.name}` }));
        if (!passes.length) {
            body.append(el('p', { text: `${station.short} does not cross a dark sky there in the next ten days. This comes and goes: it must pass after dusk or before dawn, while the Sun still reaches it.` }));
            return;
        }
        for (const pass of passes.slice(0, SHOWN)) {
            const { from, to, top, magnitude } = pass.seen;
            const minutes = Math.round((to.time - from.time) / MINUTE);
            body.append(el('div.event.pass', {},
                el('p.lead', {}, el('strong', { text: `${day.format(from.time)}, ${clock.time(from.time)}` }), el('span.need', { text: `${minutes < 1 ? 'under a minute' : `${minutes} min`}, up to ${Math.round(top.altitude)}° high` })),
                el('p', { text: `${nameWay(from, to)}, ${nameOfBrightness(magnitude)}.` }),
                el('div.buttons', {},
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
            'It looks like a bright star that moves steadily and does not blink. After some days, times can be off by a few minutes, because the stations change their orbits.', clock.note
        ].filter(Boolean).join(' ') }));
    };

    const render = (body) => {
        if (state === 'idle') load();
        if (state === 'loading') {
            body.append(el('p', { text: 'Getting the latest orbits…' }));
            return;
        }
        if (state === 'failed') {
            body.append(el('p.warning', { role: 'alert', text: 'The orbits could not be loaded. They come from celestrak.org, which may be busy or blocked in your network.' }),
                el('button.small', { text: 'Try again', click: () => {
                    load();
                    explore.refresh();
                } }));
            return;
        }
        body.append(el('div.filters', { role: 'group', 'aria-label': 'Satellite' }, ...STATIONS.filter(({ name }) => satellites.orbits.has(name)).map(item => el('button', {
            text: item.short, 'aria-pressed': String(item === station), click: () => {
                station = item;
                explore.refresh();
            }
        }))));
        live = el('p', { text: describeNow() });
        body.append(el('p.muted', { text: `${station.note}.` }), live, el('button.main-button', {
            text: 'Fly there', click: () => {
                starMap.visit({ name: station.name, type: 'satellite', note: station.note });
                explore.makeRoom();
            }
        }));
        renderPasses(body);

        body.append(el('h3', { text: 'Satellites around Earth' }), el('div.filters.wrap', { role: 'group', 'aria-label': 'Satellites to show' },
            ...[[null, 'None'], ...Object.entries(GROUPS).map(([id, { label }]) => [id, label])].map(([id, text]) => el('button', {
                text, 'aria-pressed': String(id === satellites.group), click: () => show(id)
            }))));
        if (satellites.group) {
            const count = satellites.swarm.length;
            body.append(el('p', { text: isGroupMissing ? 'They could not be loaded. Try again later.' : count ? `${count.toLocaleString('en-US')} satellites. ${GROUPS[satellites.group].text} Click one to see its name.` : 'Loading…' }));
        }
        body.append(el('p.muted', {}, `Orbits of ${clockFor(undefined).day(satellites.readAt)} from `, el('a', { href: 'https://celestrak.org', target: '_blank', rel: 'noopener noreferrer', text: 'CelesTrak' }), '. Your browser asks for them when you open this panel.'));
    };

    const feature = {
        id: 'satellites', label: 'Satellites', title: 'Satellites and the Space Station', hint: 'Where the Space Station is, and when it passes over you', render
    };
    explore.add(feature);

    let home = starMap.homeBase;
    starMap.onChange(() => {
        if (explore.current !== feature || state !== 'ready') return;
        if (home !== starMap.homeBase) {
            home = starMap.homeBase;
            explore.refresh();
        } else if (live) live.textContent = describeNow();
    });
}
