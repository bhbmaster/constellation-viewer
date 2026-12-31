// The panel that tells what to look for tonight
import { el, svg } from '../utils/Dom.js';
import { NIGHT_WORKER_URL } from '../graphics/assets.js';
import { nameOfWind } from '../utils/Horizon.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { nameOfPhase, planNight } from './NightPlan.js';

const WIDTH = 100;
const HEIGHT = 24;
const PLAN_AGE = 5 * 60000; // simulated time between updates to "Up now"
const REFRESH_INTERVAL = 200; // real milliseconds between plans in fast playback

/** Write clock times for a place. Falls back to the clock of the map where the time zone is unknown. */
export function clockOf(starMap) {
    // Some places have no zone of their own in the list
    return clockFor(starMap.homeBase.zone || (starMap.selectedTimezone === 'local' ? undefined : starMap.selectedTimezone));
}

/** Clock times in a time zone, or in that of this device */
export function clockFor(wanted) {
    const zone = TimeUtils.knowsZone(wanted) ? wanted : undefined;
    const time = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' });
    const day = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long', month: 'long', day: 'numeric' });
    const precise = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
    const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return {
        zone, time: value => time.format(new Date(value)), day: value => day.format(new Date(value)),
        precise: value => `${precise.format(new Date(value))}${zone === 'UTC' ? ' UTC' : ''}`,
        zoneNote: zone === 'UTC' ? ' UTC' : zone && zone !== own ? ' local time' : '',
        note: zone && zone !== own ? `Times are in the time zone of ${zone.split('/').pop().replace(/_/g, ' ')}.` : ''
    };
}

/** The night as a strip: dusk, darkness and dawn, with the best hour and the current time */
function drawNight(plan) {
    const at = time => (time - plan.from) / (plan.to - plan.from) * WIDTH;
    const stops = plan.sunCurve.map((altitude, i) => {
        const day = Math.min(1, Math.max(0, (altitude + 18) / 18));
        const color = `rgb(${Math.round(10 + 150 * day * day)}, ${Math.round(14 + 105 * day * day)}, ${Math.round(38 + 110 * day)})`;
        return ['stop', { offset: `${i / (plan.sunCurve.length - 1) * 100}%`, 'stop-color': color }];
    });
    const parts = [
        ['defs', {}, ['linearGradient', { id: 'nightColors' }, ...stops]],
        ['rect', { width: WIDTH, height: 14, rx: 2, fill: 'url(#nightColors)' }]
    ];
    if (plan.best) {
        parts.push(['rect', { x: at(plan.best.from), y: 0.4, width: at(plan.best.to) - at(plan.best.from), height: 13.2, rx: 1, class: 'best' }]);
    }
    parts.push(['line', { y1: 0, y2: 14, class: 'now' }]);
    return svg('svg', { viewBox: `0 0 ${WIDTH} 14`, preserveAspectRatio: 'none', class: 'night', 'aria-hidden': 'true' }, ...parts);
}

/** How high something stands through the night */
function drawCurve({ curve, best }, plan) {
    const y = altitude => HEIGHT - 1 - Math.max(0, altitude) / 90 * (HEIGHT - 3);
    const x = i => i / (curve.length - 1) * WIDTH;
    const line = curve.map((altitude, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(altitude).toFixed(2)}`).join('');
    const at = time => (time - plan.from) / (plan.to - plan.from) * WIDTH;
    const parts = [['path', { d: `${line}L${WIDTH} ${HEIGHT}L0 ${HEIGHT}Z`, class: 'area' }], ['path', { d: line, class: 'line' }]];
    parts.push(['line', { y1: 0, y2: HEIGHT, class: 'now' }]);
    if (best) parts.push(['line', { x1: at(best.time), x2: at(best.time), y1: y(best.altitude), y2: HEIGHT, class: 'peak' }]);
    return svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, preserveAspectRatio: 'none', class: 'curve', 'aria-hidden': 'true' }, ...parts);
}

/** Say when and where to look for something */
function describe({ isUp, altitude, azimuth, rise, set, best }, plan, clock, now) {
    const place = spot => `${Math.round(spot.altitude)}° high in the ${nameOfWind(spot.azimuth)}`;
    const parts = [];
    if (isUp) parts.push(`Up now, ${place({ altitude, azimuth })}.`);
    if (!isUp && rise && rise < plan.to) parts.push(`Rises ${clock.time(rise)}.`);
    if (set && set < plan.to) parts.push(`Sets ${clock.time(set)}.`);
    if (isUp && best && best.time - now < 900000) parts.push('It sinks from now on.');
    else if (best) parts.push(`${isUp ? 'Highest' : 'Best'} at ${clock.time(best.time)}, ${place(best)}.`);
    return parts.join(' ');
}

/**
 * Add the panel to the row of features
 * @param {StarMap} starMap
 * @param {Explore} explore
 */
export function setupTonight(starMap, explore) {
    let plan = null;
    let shown;
    let shownAt = 0;
    let marks = [];
    let worker, timer, prepared;
    let canUseWorker = typeof Worker !== 'undefined';
    let computing = false;
    let nextUpdate = 0;

    // All charts span the same sunset-to-sunrise interval. Only the cursor
    // moves every tick. There is no cursor during the daytime.
    const moveMarks = now => {
        const x = WIDTH * (now - plan.from) / (plan.to - plan.from);
        const visible = x >= 0 && x < WIDTH;
        for (const mark of marks) {
            mark.style.display = visible ? '' : 'none';
            if (visible) mark.setAttribute('transform', `translate(${x} 0)`);
        }
    };

    const cancel = () => {
        clearTimeout(timer);
        timer = null;
        worker?.terminate();
        worker = null;
        computing = false;
        marks = [];
    };

    const show = (object, time) => {
        starMap.lookFromHome(object, time);
        explore.makeRoom();
    };

    const fill = (body, now) => {
        const { homeBase } = starMap;
        const clock = clockOf(starMap);

        body.append(el('p.lead', {}, el('strong', { text: homeBase.name }), `, ${plan.isNow ? 'night of ' : ''}${clock.day(plan.from)}`));
        if (plan.sun === 'stays up') {
            body.append(el('p', { text: 'The Sun stays up all day here, so there are no stars to see. Try another home base or date.' }));
            return;
        }
        body.append(drawNight(plan), el('div.ends', {},
            el('span', { text: plan.sun === 'sets' ? `Sunset ${clock.time(plan.from)}` : 'The Sun does not rise' }),
            el('span', { text: plan.sun === 'sets' ? `Sunrise ${clock.time(plan.to)}` : '' })));

        const { best, moon } = plan;
        if (best) {
            const [last, ...first] = [
                best.isDark ? 'the sky is fully dark' : 'it is as dark as it gets', best.isMoonUp ? 'the Moon is up' : 'the Moon is down',
                best.planets.length ? `${best.planets.join(', ').replace(/, ([^,]*)$/, ' and $1')} can be seen` : null
            ].filter(Boolean).reverse();
            const reasons = `${first.reverse().join(', ')} and ${last}.`;
            body.append(el('button.best-hour', { click: () => starMap.lookFromHome(null, best.from + (best.to - best.from) / 2) },
                el('strong', { text: `Best hour: ${clock.time(best.from)} to ${clock.time(best.to)}` }),
                el('span', { text: reasons.replace(/^./, letter => letter.toUpperCase()) })));
        } else {
            body.append(el('p', { text: 'The best hours of this night are over. The next one starts at sunset.' }));
        }
        const moonTimes = [moon.rise && ` Rises ${clock.time(moon.rise)}.`, moon.set && ` Sets ${clock.time(moon.set)}.`];
        if (moonTimes[0] && moon.set < moon.rise) moonTimes.reverse();
        body.append(el('p.muted', { text: [
            plan.darkFrom ? `Fully dark from ${clock.time(plan.darkFrom)} to ${clock.time(plan.darkTo)}.` : 'It does not get fully dark.',
            ` ${nameOfPhase(moon)}, ${Math.round(moon.lit * 100)}% lit.`, ...moonTimes.filter(Boolean), clock.note && ` ${clock.note}`
        ].filter(Boolean).join('') }));

        for (const group of new Set(plan.targets.map(target => target.group))) {
            const list = plan.targets.filter(target => target.group === group);
            if (group !== 'Moon and planets') list.sort((a, b) => b.isUp - a.isUp || (a.best?.time ?? 0) - (b.best?.time ?? 0));
            body.append(el('h3', { text: group }), ...list.map((target) => {
                const { object, need, note, isUp, best: peak } = target;
                return el('div.target', {},
                    el('button.name', { click: () => show(object, isUp ? null : peak.time), title: isUp ? 'Show where it is now' : 'Show it at its best' },
                        el('strong', { text: object.name.replace(/^(\S+\d) \((.*)\)$/, '$2 ($1)') }), el('span.need', { text: need })),
                    drawCurve(target, plan),
                    el('p', { text: describe(target, plan, clock, now) }), note ? el('p.muted', { text: note }) : null,
                    isUp && peak && peak.time - now > 1200000
                        ? el('button.small', { text: `Show at ${clock.time(peak.time)}`, click: () => show(object, peak.time) }) : null);
            }));
        }
    };

    const render = body => {
        if (!prepared) cancel();
        shown = starMap.homeBase;
        shownAt = prepared?.time ?? starMap.currentDate.getTime();
        plan = prepared?.plan ?? planNight(starMap.solarSystem, shown, starMap.currentDate);
        prepared = null;
        fill(body, shownAt);
        marks = body.querySelectorAll('line.now');
        moveMarks(starMap.currentDate.getTime());
    };

    const feature = {
        id: 'tonight', label: 'Tonight', title: 'Tonight\'s sky', hint: 'What you can see from your home base tonight', render, onClose: cancel
    };
    explore.add(feature);

    // Sample the latest clock, never queue a backlog of nights. A pause or
    // change of place takes precedence over a calculation still in flight.
    const update = () => {
        timer = null;
        if (explore.current !== feature) return;
        nextUpdate = performance.now() + REFRESH_INTERVAL;
        if (!starMap.isPlaying || !canUseWorker) return explore.refresh();
        try {
            if (!worker) {
                const job = new Worker(NIGHT_WORKER_URL, { type: 'module' });
                worker = job;
                job.onmessage = ({ data }) => {
                    if (worker !== job) return;
                    computing = false;
                    if (starMap.isPlaying) prepared = data;
                    explore.refresh();
                };
                job.onerror = () => {
                    if (worker !== job) return;
                    canUseWorker = false;
                    explore.refresh();
                };
            }
            computing = true;
            worker.postMessage({ place: starMap.homeBase, time: starMap.currentDate.getTime() });
        } catch {
            canUseWorker = false;
            explore.refresh();
        }
    };

    starMap.onChange(() => {
        if (explore.current !== feature) return;
        const now = starMap.currentDate.getTime();
        if (shown !== starMap.homeBase) return explore.refresh();
        moveMarks(now);
        const crossedSunset = plan.sun === 'sets' && (shownAt < plan.from) !== (now < plan.from);
        const newNight = now >= plan.to || now < plan.previousSunrise;
        if (!newNight && !crossedSunset && Math.abs(now - shownAt) < PLAN_AGE) return;
        if (!starMap.isPlaying || starMap.playbackSpeed <= 60) return explore.refresh();
        if (computing) return;
        // Prioritize sunrise in either direction. At speeds above a day per
        // second even whole nights can pass between two frames, so sample.
        if (newNight && starMap.playbackSpeed <= 86400) {
            clearTimeout(timer);
            update();
        } else if (timer == null) timer = setTimeout(update, Math.max(0, nextUpdate - performance.now()));
    });
}
