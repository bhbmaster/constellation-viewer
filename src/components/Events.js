// The panel with eclipses, meteor showers and planets that meet, and how each of them is watched
import { clockFor, clockOf } from './Tonight.js';
import { findLunarEclipses, findSolarEclipses, findTransits, lookAtSun, coveredPart, pathOfShadow, seeFrom, seeMoonFrom } from './Eclipses.js';
import { formatPlace } from './HomeBase.js';
import { findEvents, findMeetings, measureGap, planShower, spanOf } from './SkyEvents.js';
import { Meteors } from '../space/Meteors.js';
import { el } from '../utils/Dom.js';
import { DAY, MINUTE, nameOfWind, standOn } from '../utils/Horizon.js';
import { add, direction, lookRotation, normalize, scale, smoothstep } from '../utils/Vector.js';

const HOUR = 60 * MINUTE;
const SUN = { name: 'Sun', type: 'sun' };
const MOON = { name: 'Moon', type: 'moon' };
const EARTH = { name: 'Earth', type: 'planet' };

/** Events worth a journey through time. find: searches in the days around the date. */
const FAMOUS = [
    { title: 'Total eclipse over Texas', date: '2024-04-08', find: findSolarEclipses, place: { name: 'Dallas', latitude: 32.7767, longitude: -96.797, zone: 'America/Chicago' } },
    { title: 'Six minutes of darkness in Luxor', date: '2027-08-02', find: findSolarEclipses, place: { name: 'Luxor', latitude: 25.687, longitude: 32.64, zone: 'Africa/Cairo' } },
    { title: 'Total eclipse over Sydney', date: '2028-07-22', find: findSolarEclipses, place: { name: 'Sydney', latitude: -33.87, longitude: 151.21, zone: 'Australia/Sydney' } },
    { title: 'Ring of fire over New Mexico', date: '2023-10-14', find: findSolarEclipses, place: { name: 'Albuquerque', latitude: 35.084, longitude: -106.65, zone: 'America/Denver' } },
    { title: 'Red Moon over America', date: '2025-03-14', find: findLunarEclipses, place: { name: 'Los Angeles', latitude: 34.05, longitude: -118.24, zone: 'America/Los_Angeles' } },
    { title: 'Venus crosses the Sun', date: '2012-06-06', find: findTransits, place: { name: 'Honolulu', latitude: 21.31, longitude: -157.86, zone: 'Pacific/Honolulu' } },
    { title: 'Jupiter meets Saturn', date: '2020-12-21', find: findMeetings },
    { title: 'The eclipse that made Einstein famous', date: '1919-05-29', find: findSolarEclipses, place: { name: 'Sobral, Brazil', latitude: -3.69, longitude: -40.35, zone: 'UTC' } }
];

const FILTERS = [['', 'All'], ['eclipses', 'Eclipses'], ['meteors', 'Meteors'], ['planets', 'Planets']];
const YEARS = { '': 1.2, eclipses: 4, meteors: 1, planets: 2.5 }; // how much one page of the list covers

const minutes = (ms) => {
    const seconds = Math.round(ms / 1000);
    if (seconds < 60) return `${seconds} seconds`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
    return `${Math.floor(seconds / 3600)} h ${Math.round(seconds % 3600 / 60)} min`;
};
const listNames = names => names.join(', ').replace(/, ([^,]*)$/, ' and $1');
const percent = (part) => {
    const value = part * 100;
    return value > 99 && value < 100 ? '99%' : `${Math.round(value)}%`;
};

/** Name of an event */
export function nameEvent(event) {
    switch (event.type) {
        case 'solar': return { total: 'Total solar eclipse', annular: 'Ring of fire (annular eclipse)', hybrid: 'Total solar eclipse (hybrid)', partial: 'Partial solar eclipse' }[event.kind];
        case 'lunar': return { total: 'Total lunar eclipse, a red Moon', partial: 'Partial lunar eclipse', penumbral: 'Faint lunar eclipse (penumbral)' }[event.kind];
        case 'transit': return `${event.planet} crosses the Sun`;
        case 'meteors': return `${event.shower.name} meteor shower`;
        case 'meeting': return `${event.planets[0]} meets ${event.planets[1]}`;
        default: return `${event.planets.length === 5 ? 'All five' : 'Four'} bright planets in one sky`;
    }
}

/** Speeds for a time with one interesting stretch: the rest runs by quickly */
export function paceFor(from, to, core, { outside = 26, inside = 24 } = {}) {
    if (!core) return () => (to - from) / 1000 / (outside + inside * 0.4);
    const [start, end] = core;
    const fast = (to - from - (end - start)) / 1000 / outside;
    const slow = (end - start) / 1000 / inside;
    const soft = Math.min((end - start) * 0.6 + 45000, 400000);
    return (time) => {
        const away = Math.max(start - time, time - end, 0);
        return slow * Math.pow(fast / slow, smoothstep(0, soft, away));
    };
}

export class EventGuide {
    /**
     * @param {StarMap} starMap
     * @param {Player} player
     */
    constructor(starMap, player) {
        this.map = starMap;
        this.player = player;
    }

    get system() {
        return this.map.solarSystem;
    }

    /** Clock of a place: {time, day, precise} */
    clock(place) {
        return place === this.map.homeBase ? clockOf(this.map) : clockFor(place.zone || 'UTC');
    }

    /**
     * What can be seen of an event, and ways to watch it
     * @param {Object} event - From findEvents
     * @param {Object} [special] - A place that is known for it
     * @returns {Object} {lines: [text], actions: [{text, run()}]}
     */
    describe(event, special = null) {
        return this[{ solar: 'describeSolar', transit: 'describeSolar', lunar: 'describeLunar', meteors: 'describeMeteors', meeting: 'describeMeeting', lineup: 'describeLineup' }[event.type]](event, special);
    }

    describeSolar(event, special) {
        const { homeBase } = this.map;
        const lines = [];
        const actions = [];
        const tell = (place) => {
            const view = seeFrom(this.system, event, place);
            if (!view?.isUp) {
                lines.push(`${place.name}: ${view ? 'the Sun is below the horizon' : 'the Sun stays whole'}.`);
                return;
            }
            const clock = this.clock(place);
            const deep = view.isTotalUp && view.kind !== 'partial';
            const what = view.kind === 'transit' ? `${event.planet} is a small black dot on the Sun from ${clock.time(view.start)} to ${clock.time(view.end)}`
                : deep && view.kind === 'total' ? `total for ${minutes(view.totalEnd - view.totalStart)} from ${clock.time(view.totalStart)}`
                    : deep ? `a ring for ${minutes(view.totalEnd - view.totalStart)} from ${clock.time(view.totalStart)}`
                        : `up to ${percent(view.covered)} of the Sun is covered, at ${clock.time(view.max)}`;
            lines.push(`${place.name}: ${what}${clock.zoneNote}.`);
            actions.push({ text: `Watch from ${place.name}`, run: () => this.watchSolar(event, place, view) });
        };
        if (special) tell(special);
        if (special?.name !== homeBase.name) tell(homeBase);
        if (!special && event.type === 'solar') {
            const best = { name: event.kind === 'partial' ? 'the best place' : 'the middle of its path', zone: 'UTC', ...event.place };
            const view = seeFrom(this.system, event, best);
            if (view?.isUp) {
                const length = view.totalStart ? `, ${minutes(view.totalEnd - view.totalStart)} long` : `, ${percent(view.covered)} covered`;
                lines.push(`Best place: ${formatPlace(event.place)}${length}.`);
                actions.push({ text: 'Watch from the best place', run: () => this.watchSolar(event, best, view) });
            }
        }
        if (event.type === 'solar') actions.push({ text: event.kind === 'partial' ? 'See Earth from space' : 'See the shadow from space', run: () => this.watchShadow(event) });
        return { lines, actions };
    }

    describeLunar(event, special) {
        const { homeBase } = this.map;
        const { contacts } = event;
        const lines = [];
        const actions = [];
        if (contacts.totalStart) lines.push(`The Moon is fully in the shadow for ${minutes(contacts.totalEnd - contacts.totalStart)}.`);
        if (event.kind === 'penumbral') lines.push('The Moon only gets a little darker, which is hard to notice.');
        for (const place of special && special.name !== homeBase.name ? [special, homeBase] : [homeBase]) {
            const view = seeMoonFrom(this.system, event, place);
            const clock = this.clock(place);
            if (!view.isUp) {
                lines.push(`${place.name}: the Moon is below the horizon.`);
                continue;
            }
            lines.push(`${place.name}: visible from ${clock.time(view.seenFrom)} to ${clock.time(view.seenTo)}${clock.zoneNote}. Deepest at ${clock.time(view.max)}, ${Math.max(0, Math.round(view.altitude))}° high in the ${nameOfWind(view.azimuth)}.`);
            actions.push({ text: `Watch from ${place.name}`, run: () => this.watchLunar(event, place, view) });
        }
        if (!actions.length) {
            // Somewhere the Moon stands high: below the point where it is overhead
            const longitude = ((180 - (event.time % DAY) / DAY * 360 + 180) % 360 + 540) % 360 - 180;
            const best = { name: 'the best place', latitude: 10, longitude, zone: 'UTC' };
            const view = seeMoonFrom(this.system, event, best);
            if (view.isUp) actions.push({ text: `Watch from ${formatPlace(best)}`, run: () => this.watchLunar(event, { ...best, name: formatPlace(best) }, view) });
        }
        return { lines, actions };
    }

    describeMeteors(event) {
        const { homeBase } = this.map;
        const { shower } = event;
        const plan = planShower(this.system, event, homeBase);
        const lines = [`Dust from ${shower.from} burns up in our air at ${shower.speed} km/s.`];
        if (!plan) return { lines: [...lines, `${homeBase.name}: they stay below the horizon.`], actions: [] };
        const clock = this.clock(homeBase);
        const moon = plan.moon > 0.4 ? ', with a bright Moon in the way' : plan.moon > 0.05 ? ', with some moonlight' : ', without moonlight';
        lines.push(`${homeBase.name}: best on ${clock.day(plan.time)} at ${clock.time(plan.time)}, about ${Math.max(1, Math.round(plan.rate))} an hour under a dark sky${moon}. Look toward the ${nameOfWind(plan.azimuth)}.`);
        return { lines, actions: [{ text: `Watch from ${homeBase.name}`, run: () => this.watchMeteors(event, homeBase, plan) }] };
    }

    describeMeeting(event) {
        const { planets, apart } = event;
        const size = apart < 0.15 ? 'so close that they look like one star' : apart < 0.5 ? 'closer than the width of the Moon' : `about ${Math.round(apart / 0.52)} Moon widths`;
        return {
            lines: [`${listNames(planets)} pass at ${apart.toFixed(1)}°, ${size}.`],
            actions: [{ text: 'Watch them meet', run: () => this.watchMeeting(event) }]
        };
    }

    describeLineup(event) {
        const { homeBase } = this.map;
        const clock = this.clock(homeBase);
        const faint = event.faint.length ? ` ${listNames(event.faint.map(({ name }) => name))} ${event.faint.length > 1 ? 'are' : 'is'} up too, for binoculars.` : '';
        return {
            lines: [
                `${listNames(event.planets.map(({ name }) => name))}.${faint}`,
                `${homeBase.name}: ${event.part === 'evening' ? 'after sunset' : 'before sunrise'} from ${clock.day(event.from)} to ${clock.day(event.to)}. Best on ${clock.day(event.time)} at ${clock.time(event.time)}.`
            ],
            actions: [{ text: `Watch from ${homeBase.name}`, run: () => this.watchLineup(event, homeBase) }]
        };
    }

    // ---------------------------------------------------------------- Watching

    /** Point the telescope so that the object stands clear of the player at the bottom */
    look(place, object, field, aim) {
        const { space } = this.map;
        space.watch(place, object, field, aim);
        if (space.telescope) space.telescope.turned = [0, -field * 0.09 * Math.PI / 180];
    }

    watchSolar(event, place, view) {
        const clock = this.clock(place);
        const isTransit = event.type === 'transit';
        const [from, to] = [view.seenFrom - 2 * MINUTE, view.seenTo + 2 * MINUTE];
        const isDeep = view.isTotalUp;
        const core = isDeep && !isTransit ? [view.totalStart - 25000, view.totalEnd + 25000] : null;
        const isTotal = view.kind === 'total';
        const caption = (time) => {
            if (time < view.start) return isTransit ? `${event.planet} is about to reach the Sun.` : 'The Moon is about to touch the Sun.';
            if (time > view.end) return 'It is over.';
            if (isTransit) return `${event.planet} moves across the Sun. From Earth it is ${event.planet === 'Venus' ? 'a thirtieth' : 'less than a hundredth'} as wide.`;
            if (isDeep && time > view.totalStart && time < view.totalEnd) {
                return isTotal ? 'Totality. The corona appears, the outer air of the Sun, which is a million degrees hot. Planets and bright stars come out.'
                    : 'The Moon is too far away to cover the whole Sun, so a ring of fire remains.';
            }
            if (isDeep && isTotal && Math.abs(time - view.totalStart) < 25000) return 'The last ray of the Sun: the diamond ring.';
            if (isDeep && isTotal && Math.abs(time - view.totalEnd) < 25000) return 'The first ray returns.';
            const now = lookAtSun(this.system, place, time);
            return `The Moon covers ${percent(coveredPart(now.sun, now.front, now.apart))} of the Sun.`;
        };
        this.player.playEvent({
            title: `${nameEvent(event)}, seen from ${place.name}`, from, to, rate: paceFor(from, to, core), caption, clock: clock.precise,
            marks: [[view.start, 'It begins'], [view.totalStart, isTotal ? 'Totality begins' : 'The ring closes'], [view.totalEnd, isTotal ? 'Totality ends' : 'The ring opens'], [view.end, 'It ends']]
                .filter(([time]) => time && time >= from && time <= to).map(([time, label]) => ({ time, label }))
        });
        this.look(place, SUN, isTransit ? 0.75 : isTotal && isDeep ? 2 : 1.3);
    }

    watchShadow(event) {
        const { space } = this.map;
        const reach = event.kind === 'partial' ? 2 * HOUR : 3 * HOUR;
        const [from, to] = [event.time - reach, event.time + reach];
        this.player.playEvent({
            title: `${nameEvent(event)}, seen from space`, from, to, rate: () => (to - from) / 1000 / 40, clock: clockFor('UTC').precise,
            caption: () => (event.kind === 'partial' ? 'The middle of the shadow misses Earth. Only its soft edge touches the ground.'
                : `The shadow of the Moon races over Earth. Along the red line people see the ${event.kind === 'annular' ? 'ring of fire' : 'Sun disappear completely'}, on both sides only a part of it is covered.`),
            marks: [{ time: event.time, label: 'Greatest eclipse' }],
            onClose: () => { space.path = null; }
        });
        space.path = pathOfShadow(this.system, event);
        // Hover where the eclipse is greatest, turned a little so that the night side shows
        const { up } = standOn(event.place, new Date(event.time));
        const { radius } = space.map.system().find(({ name }) => name === 'Earth');
        const isTall = this.map.size.height > this.map.size.width;
        const north = event.place.latitude > 0 ? 1 : -1;
        const side = normalize(add(up, [0, 0, -0.35 * north]));
        const position = scale(side, radius * (isTall ? 5.4 : 3.6));
        space.jumpTo({ position, rotation: lookRotation(add(scale(side, -1), [0, 0, -0.07]), [0, 0, 1]), anchor: 'Earth' }, EARTH);
        this.map.selectObject(null);
    }

    watchLunar(event, place, view) {
        const { contacts } = event;
        const clock = this.clock(place);
        const [from, to] = [view.seenFrom - 5 * MINUTE, view.seenTo + 5 * MINUTE];
        const caption = (time) => {
            if (event.kind === 'penumbral') return 'The Moon passes through the soft edge of Earth\'s shadow.';
            if (time < contacts.start) return 'The Moon is about to enter the shadow of Earth.';
            if (time > contacts.end) return 'The Moon has left the shadow.';
            if (contacts.totalStart && time > contacts.totalStart && time < contacts.totalEnd) {
                return 'The Moon is fully in the shadow. The red light comes from all the sunrises and sunsets on Earth at once.';
            }
            return `The round shadow of Earth ${time < event.time ? 'moves over' : 'leaves'} the Moon.`;
        };
        this.player.playEvent({
            title: `${nameEvent(event)}, seen from ${place.name}`, from, to, rate: () => (to - from) / 1000 / 45, caption, clock: clock.precise,
            marks: [[contacts.start, 'It begins'], [contacts.totalStart, 'Fully in the shadow'], [contacts.totalEnd, 'Light returns'], [contacts.end, 'It ends']]
                .filter(([time]) => time && time >= from && time <= to).map(([time, label]) => ({ time, label }))
        });
        this.look(place, MOON, 1.3);
    }

    watchMeteors(event, place, plan) {
        const { space } = this.map;
        const clock = this.clock(place);
        const { shower } = event;
        const pause = Math.min(1300, Math.max(180, 18000 / Math.max(plan.rate, 1)));
        const [from, to] = [plan.time - 45 * MINUTE, plan.time + 45 * MINUTE];
        this.player.playEvent({
            title: `${shower.name}, seen from ${place.name}`, from, to, rate: () => 90, clock: clock.precise, start: plan.time - 20 * MINUTE,
            caption: () => `They all seem to come from one point, the radiant. In reality about ${Math.max(1, Math.round(plan.rate))} an hour are expected, here they fall much faster.`,
            onClose: () => { space.meteors = null; }
        });
        this.look(place, null, 82, { azimuth: plan.azimuth, altitude: Math.min(Math.max(plan.altitude, 30), 65) });
        space.meteors = new Meteors(direction(shower.ra, shower.dec), pause, shower.speed);
    }

    watchMeeting(event) {
        const { planets, apart } = event;
        const [from, to] = [event.time - 12 * DAY, event.time + 12 * DAY];
        const day = clockFor('UTC');
        const core = [event.time - 1.5 * DAY, event.time + 1.5 * DAY];
        const target = { name: planets[1], type: 'planet' };
        this.player.playEvent({
            title: nameEvent(event), from, to, rate: paceFor(from, to, core, { outside: 22, inside: 12 }), clock: day.day, start: event.time - 8 * DAY,
            caption: time => (Math.abs(time - event.time) < 0.6 * DAY
                ? `Closest: ${apart.toFixed(1)}° apart. In space, ${planets[1]} is still far behind ${planets[0]} or in front of it.`
                : `${planets[0]} and ${planets[1]} ${time < event.time ? 'draw closer' : 'part again'}.`),
            marks: [{ time: event.time, label: 'Closest' }],
            // Zoom in while they come closer, until the user takes over
            onTime: (time) => {
                const { telescope } = this.map.space;
                if (!telescope || telescope.isTouched) return;
                const now = measureGap(this.system, planets, time);
                telescope.field = Math.max(now * 3.2, 0.25);
                telescope.turned = [0, -telescope.field * 0.09 * Math.PI / 180];
            }
        });
        this.look(null, target, 5);
    }

    watchLineup(event, place) {
        const clock = this.clock(place);
        const { middle, width } = spanOf(event.planets.map(({ azimuth }) => azimuth));
        const [from, to] = event.part === 'evening' ? [event.time - 25 * MINUTE, event.time + 50 * MINUTE] : [event.time - 50 * MINUTE, event.time + 25 * MINUTE];
        const names = listNames(event.planets.map(({ name }) => name));
        this.player.playEvent({
            title: `${nameEvent(event)}, seen from ${place.name}`, from, to, rate: () => (to - from) / 1000 / 40, clock: clock.precise, start: event.time - 12 * MINUTE,
            caption: () => `${names}. They stand along one line because all planets go around the Sun in nearly the same plane.${width > 120 ? ' Drag to see all of them.' : ''}`,
            marks: [{ time: event.time, label: 'Best view' }]
        });
        this.look(place, null, Math.min(100, Math.max(60, width * 0.8)), { azimuth: middle, altitude: 26 });
    }
}

/**
 * Add the panel to the row of features
 * @param {StarMap} starMap
 * @param {Explore} explore
 * @param {Player} player
 */
export function setupEvents(starMap, explore, player) {
    const guide = new EventGuide(starMap, player);
    let family = '';
    let start = null; // beginning of the page, or null to follow the shown time
    let opened = null; // key of the event whose details are open
    let cache = { key: '', events: [] };
    let shown = {}; // {home, time} of the list on the screen

    const keyOf = event => `${event.type} ${Math.round(event.time / DAY)} ${event.part ?? event.planets?.join() ?? ''}`;
    const run = (action) => {
        action.run();
        explore.close();
    };

    const addEvent = (body, { event, title, special, day }) => {
        const key = `${special ? 'famous ' : ''}${keyOf(event)}`;
        const isOpen = opened === key;
        const row = el('div.event', {}, el('button.name', {
            'aria-expanded': String(isOpen), click: () => {
                opened = isOpen ? null : key;
                explore.refresh();
            }
        }, el('strong', { text: title }), el('span.need', { text: day })));
        if (isOpen) {
            const { lines, actions } = guide.describe(event, special === true ? null : special);
            row.append(...lines.map(text => el('p', { text })), el('div.buttons', {}, ...actions.map((action, i) =>
                el(i ? 'button.small' : 'button.main-button.small', { text: action.text, click: () => run(action) }))));
        }
        body.append(row);
    };

    const render = (body) => {
        const { homeBase, solarSystem } = starMap;
        const from = start ?? starMap.currentDate.getTime() - 0.5 * DAY;
        const to = from + YEARS[family] * 365.25 * DAY;
        const key = [family, homeBase.name, Math.round(from / DAY)].join();
        shown = { home: homeBase, time: from };
        if (cache.key !== key) cache = { key, events: findEvents(solarSystem, homeBase, from, to, family || null) };

        const zone = clockOf(starMap).zone;
        const long = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short', day: 'numeric', year: 'numeric' });
        body.append(el('div.filters', { role: 'group', 'aria-label': 'Kind' }, ...FILTERS.map(([id, text]) => el('button', {
            text, 'aria-pressed': String(id === family), click: () => {
                family = id;
                explore.refresh();
            }
        }))));
        for (const event of cache.events) addEvent(body, { event, title: nameEvent(event), day: long.format(event.time) });
        if (!cache.events.length) body.append(el('p.muted', { text: 'Nothing in this time.' }));
        const turn = (years) => {
            start = from + years * 365.25 * DAY;
            opened = null;
            explore.refresh();
            body.scrollTop = 0;
        };
        body.append(el('div.buttons', {},
            el('button.small', { text: 'Earlier', click: () => turn(-YEARS[family]) }), el('button.small', { text: 'Later', click: () => turn(YEARS[family]) }),
            start === null ? null : el('button.small', { text: 'Back to the shown time', click: () => {
                start = null;
                explore.refresh();
            } })));

        body.append(el('h3', { text: 'Famous ones' }));
        for (const { title, date, find, place } of FAMOUS) {
            const there = new Intl.DateTimeFormat('en-US', { timeZone: place?.zone, month: 'short', day: 'numeric', year: 'numeric' });
            const [event] = find(solarSystem, Date.parse(date) - 3 * DAY, Date.parse(date) + 3 * DAY);
            if (event) addEvent(body, { event, title, special: place ?? true, day: there.format(event.time) });
        }
    };

    const feature = { id: 'events', label: 'Events', title: 'Eclipses and sky events', hint: 'Eclipses, meteor showers and planets that meet', render, onClose: () => { start = null; } };
    explore.add(feature);
    starMap.onChange(() => {
        if (explore.current !== feature) return;
        const isOld = start === null && Math.abs(starMap.currentDate.getTime() - 0.5 * DAY - shown.time) > 1.5 * DAY;
        if (shown.home !== starMap.homeBase) explore.refresh();
        else if (isOld && starMap.isPlaying) explore.refreshLater();
        else if (isOld) explore.refresh();
    });
    return guide;
}
