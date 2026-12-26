// The panel that tells what to look for tonight
import { el, svg } from '../utils/Dom.js';
import { nameOfWind } from '../utils/Horizon.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { nameOfPhase, planNight } from './NightPlan.js';

const WIDTH = 100;
const HEIGHT = 24;
const MAX_SPEED = 40000; // seconds per second up to which the list follows from night to night
const PATIENCE = 300000; // ms after which 'up now' and the marks for the time are too old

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
function drawNight(plan, now) {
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
    if (now > plan.from && now < plan.to) parts.push(['line', { x1: at(now), x2: at(now), y1: 0, y2: 14, class: 'now' }]);
    return svg('svg', { viewBox: `0 0 ${WIDTH} 14`, preserveAspectRatio: 'none', class: 'night', 'aria-hidden': 'true' }, ...parts);
}

/** How high something stands through the night */
function drawCurve({ curve, best }, plan, now) {
    const y = altitude => HEIGHT - 1 - Math.max(0, altitude) / 90 * (HEIGHT - 3);
    const x = i => i / (curve.length - 1) * WIDTH;
    const line = curve.map((altitude, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(altitude).toFixed(2)}`).join('');
    const at = time => (time - plan.from) / (plan.to - plan.from) * WIDTH;
    const parts = [['path', { d: `${line}L${WIDTH} ${HEIGHT}L0 ${HEIGHT}Z`, class: 'area' }], ['path', { d: line, class: 'line' }]];
    if (now > plan.from && now < plan.to) parts.push(['line', { x1: at(now), x2: at(now), y1: 0, y2: HEIGHT, class: 'now' }]);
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
    let shown = '';
    let shownAt = 0;

    const show = (object, time) => {
        starMap.lookFromHome(object, time);
        explore.makeRoom();
    };

    const render = (body) => {
        const { homeBase } = starMap;
        const now = starMap.currentDate.getTime();
        plan = planNight(starMap.solarSystem, homeBase, starMap.currentDate);
        shown = `${homeBase.name} ${plan.from}`;
        shownAt = now;
        const clock = clockOf(starMap);

        body.append(el('p.lead', {}, el('strong', { text: homeBase.name }), `, ${plan.isNow ? 'night of ' : ''}${clock.day(plan.from)}`));
        if (plan.sun === 'stays up') {
            body.append(el('p', { text: 'The Sun stays up all day here, so there are no stars to see. Try another home base or date.' }));
            return;
        }
        body.append(drawNight(plan, now), el('div.ends', {},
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
                    drawCurve(target, plan, now),
                    el('p', { text: describe(target, plan, clock, now) }), note ? el('p.muted', { text: note }) : null,
                    isUp && peak && peak.time - now > 1200000
                        ? el('button.small', { text: `Show at ${clock.time(peak.time)}`, click: () => show(object, peak.time) }) : null);
            }));
        }
    };

    const feature = {
        id: 'tonight', label: 'Tonight', title: 'Tonight\'s sky', hint: 'What you can see from your home base tonight', render
    };
    explore.add(feature);

    // The list follows the home base, the night and the time, but not every second
    starMap.onChange(() => {
        if (explore.current !== feature) return;
        const now = starMap.currentDate.getTime();
        const isHere = shown.startsWith(starMap.homeBase.name);
        const isSameNight = isHere && now > (plan.sun === 'sets' ? plan.from : 0) - 43200000 && now < plan.to;
        if (isSameNight && Math.abs(now - shownAt) < PATIENCE) return;
        // The work takes longer than a picture may, so while time runs fast it has to wait
        const isFast = starMap.playbackSpeed > (isSameNight ? 60 : MAX_SPEED);
        if (isHere && starMap.isPlaying && isFast) explore.refreshLater();
        else explore.refresh();
    });
}
