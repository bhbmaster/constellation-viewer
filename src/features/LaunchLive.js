// Launch status, webcast availability and vehicle positions have separate clocks.
// Only a time-stamped vehicle fix can light the green tracking indicator.
import { el } from '../utils/Dom.js';
import { KM_PER_MILE } from '../utils/Units.js';
import { loadLaunches } from './LaunchFeed.js';
import { createLaunchGlobe } from './LaunchGlobe.js';
import { loadStarship, MAX_AGE } from './StarshipFeed.js';
import { countdown, guidance, localTime, practice, PRACTICE_PAD, scheduled } from './LaunchTimeline.js';

const link = (text, href) => el('a', { href, text: text + ' ↗', target: '_blank', rel: 'noopener noreferrer' });
const button = (text, click, label) => el('button', { type: 'button', text, click, 'aria-label': label });
const badge = text => el('span.launch-badge', { text });
const reading = (label, field) => el('div', {}, el('span', { text: label }), field);
const number = (value, unit) => Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: 1 }) + unit : '—';
const timeOf = ms => new Date(ms).toLocaleTimeString();
const code = ms => new Date(ms).toISOString().slice(11, 19);
const official = 'https://www.spacex.com/launches/';
const modes = ['Schedule', 'Starship tracker', 'Practice flight'];
const vehicles = ['Starship', 'Super Heavy'];
const POLL = 30000;

function launchView(api, body) {
    let mode = 0, selection, schedule, scheduleError, loading, nextRefresh = 0, disposed = false;
    let focus = vehicles[0], monitoring = false, job, lastCheck, nextPoll = 0, failed;
    let playing = false, elapsed = 0, lastTick, animation;
    const track = [];
    const tabs = modes.map((name, i) => button(name, () => changeMode(i)));
    const canvas = el('canvas', { role: 'img' });
    const signal = badge('Schedule');
    const title = el('h3');
    const clock = el('strong.launch-clock');
    const caption = el('div.launch-caption');
    const extra = el('div.launch-extra');
    const watch = el('span');
    const info = el('p.launch-note');
    const source = el('span');
    const bar = el('div.launch-buttons', {},
        button('−', () => globe.zoom(0.5), 'Zoom out'), button('+', () => globe.zoom(2), 'Zoom in'),
        button('Recenter', () => globe.reset()));
    const pad = el('div.launch-location');
    const picker = el('select', { 'aria-label': 'SpaceX mission', change: () => {
        selection = picker.value;
        render();
        globe.reset();
    } });
    const choose = el('label.launch-picker', {}, 'Upcoming missions', picker);
    const height = el('strong'), speed = el('strong'), position = el('strong');
    const readings = el('div.launch-readings', {},
        reading('Altitude', height), reading('Speed', speed), reading('Coordinates', position));
    const follow = vehicles.map(vehicle => button(vehicle, () => {
        focus = vehicle;
        updatePath();
    }));
    const controls = el('div.launch-buttons', {}, ...follow);
    const monitor = button('Start monitoring', () => {
        if (monitoring) stopTracker();
        else monitoring = true;
        tick();
    });
    monitor.className = 'main-button';
    const play = button('Play 20×', () => {
        if (elapsed >= 540) elapsed = 0;
        animate(!playing);
    });
    const slider = el('input', { type: 'range', min: 0, max: 540, step: 1, 'aria-label': 'Practice seconds after liftoff',
        input: () => { animate(false); elapsed = Number(slider.value); updatePath(); } });
    const practiceControls = el('div.launch-training', {}, play, slider,
        button('Separation', () => { animate(false); elapsed = 155; updatePath(); }));
    const satellites = button('Track recent satellites', () => {
        api.close();
        api.map.satellites.browse('last-30-days');
    });
    satellites.hidden = !api.map.sky.available;
    const refresh = button('Refresh', () => refreshSchedule());
    body.append(el('div.launch-shell', {},
        el('nav.launch-tabs', { 'aria-label': 'Launch views' }, ...tabs),
        el('div.launch-grid', {},
            el('div.launch-visual', {},
                el('div.launch-globe', {}, canvas, signal),
                el('div.launch-line', {}, pad, bar), practiceControls),
            el('section.launch-details', {}, choose, title, clock, caption, controls, readings, monitor, info, extra)),
        el('footer.launch-footer', {}, el('div.launch-line', {}, source, refresh),
            el('div.launch-line', {}, link('SpaceX launches', official), link('Launch Library 2', 'https://thespacedevs.com/llapi'), satellites))));
    const globe = createLaunchGlobe(canvas);
    function mission() {
        const selected = schedule?.launches.find(item => item.id === selection);
        return mode === 1 && !selected?.starship ? schedule?.launches.find(item => item.starship) : selected;
    }
    // Watch guidance can change at T−30 between schedule downloads.
    function updateTiming(now) {
        if (mode === 2) return;
        const item = mission();
        if (!item) return;
        if (mode === 0) clock.textContent = countdown(item, now);
        const advice = guidance(item, now);
        if (watch.textContent !== advice) watch.textContent = advice;
    }
    const setBadge = (name, state = '') => { signal.textContent = name; signal.dataset.state = state; };
    const latest = vehicle => track.findLast(p => p.vehicle === vehicle);
    function updatePath() {
        const item = mission();
        const site = mode === 2 ? PRACTICE_PAD : Number.isFinite(item?.lat) && Number.isFinite(item?.lon) ?
            { lat: item.lat, lon: item.lon, name: item.pad } : null;
        const points = mode === 2 ? practice(elapsed) : mode === 1 ? track : [];
        const together = mode === 2 && elapsed < 155;
        const point = points.findLast(p => together || p.vehicle === focus);
        globe.update({ pad: site, points, focus });
        pad.textContent = mode === 2 ? 'Starbase · Practice' : item?.location || site?.name || 'Earth';
        follow.forEach((b, i) => b.setAttribute('aria-pressed', String(vehicles[i] === focus)));
        height.textContent = number(point?.altitude, ' km');
        speed.textContent = api.map.speedUnits === 'imperial' && Number.isFinite(point?.speed)
            ? number(point.speed / KM_PER_MILE, ' mph') : number(point?.speed, ' km/h');
        position.textContent = point ? point.lat.toFixed(2) + '°, ' + point.lon.toFixed(2) + '°' : '—';
        if (mode === 2) {
            clock.textContent = 'T+' + code(elapsed * 1000);
            slider.value = elapsed;
            caption.textContent = together ? 'Climbing together' : elapsed < 430 ? 'Stages separated · Booster returning' :
                elapsed < 540 ? 'Booster down · Ship climbing' : 'End of practice flight';
            if (!playing) play.textContent = elapsed >= 540 ? 'Replay 20×' : 'Play 20×';
        } else if (mode === 1) trackerStatus(Date.now());
    }

    function animate(start) {
        cancelAnimationFrame(animation);
        playing = start;
        play.textContent = playing ? 'Pause' : elapsed >= 540 ? 'Replay 20×' : 'Play 20×';
        if (!playing) return;
        lastTick = performance.now();
        const advance = now => {
            if (now - lastTick >= 75) {
                elapsed = Math.min(540, elapsed + Math.min(500, now - lastTick) / 50);
                lastTick = now;
                updatePath();
            }
            if (elapsed < 540) animation = requestAnimationFrame(advance);
            else animate(false);
        };
        animation = requestAnimationFrame(advance);
    }

    function trackerStatus(now) {
        const point = latest(focus);
        const age = point && Math.max(0, Math.round((now - point.time) / 1000));
        const fresh = point && point.time <= now && now - point.time <= MAX_AGE && monitoring && !failed && navigator.onLine !== false;
        const idle = !monitoring ? 'Standby' : failed || navigator.onLine === false ? 'Feed unavailable' :
            job ? 'Checking…' : 'Awaiting signal';
        setBadge(fresh ? 'Live · ' + focus : point ? 'Last position' : idle, fresh ? 'live' : '');
        clock.textContent = point ? timeOf(point.time) : '—';
        caption.textContent = point ? point.source + ' · ' + (age < 120 ? age + 's ago' : localTime(point.time)) :
            !monitoring ? 'Start monitoring during a Starship flight.' :
                failed || navigator.onLine === false ? 'Unable to reach the tracker.' :
                    job ? 'Checking for a time-stamped position…' : 'No fresh position for ' + focus + '.';
        monitor.textContent = monitoring ? 'Stop monitoring' : 'Start monitoring';
        info.textContent = monitoring ?
            'Checks every 30 seconds while visible.' + (lastCheck ? ' Last check ' + timeOf(lastCheck) + '.' : '') :
            'Experimental public feed. Position reports may be delayed or unavailable. Leave this view open while monitoring.';
    }

    function stopTracker() {
        monitoring = false;
        job?.abort();
        job = null;
    }

    async function checkTracker(now) {
        if (job || now < nextPoll || navigator.onLine === false) return;
        const controller = job = new AbortController();
        nextPoll = now + POLL;
        try {
            const points = await loadStarship({ signal: controller.signal });
            if (job !== controller) return;
            failed = false;
            for (const point of points) {
                if (point.time > (latest(point.vehicle)?.time ?? 0)) track.push(point);
            }
            track.sort((a, b) => a.time - b.time);
            if (track.length > 1440) track.splice(0, track.length - 1440);
        } catch { if (job === controller) failed = true; }
        finally {
            if (job === controller) {
                lastCheck = Date.now();
                job = null;
                updatePath();
            }
        }
    }

    function render() {
        const item = mission();
        tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(mode === i)));
        choose.hidden = mode !== 0 || !schedule?.launches.length;
        controls.hidden = readings.hidden = mode === 0;
        monitor.hidden = mode !== 1;
        practiceControls.hidden = mode !== 2;
        extra.replaceChildren();
        if (mode === 2) {
            setBadge('Simulation', 'demo');
            title.textContent = 'Starship practice flight';
            info.textContent = 'Fictional flight from Texas. Drag the globe, switch vehicles after separation or scrub along the timeline. All readings are simulated.';
        } else {
            title.textContent = item?.mission || (mode === 1 ? 'Starship' : loading ? 'Loading missions…' : 'Schedule unavailable');
            if (!mode) {
                setBadge(schedule?.stale ? 'Saved schedule' : item?.status || 'Schedule');
                if (!item) clock.textContent = '—';
                caption.textContent = item ? scheduled(item) : 'Open SpaceX launches for the latest window.';
                info.replaceChildren(item ? watch : 'The tracker and practice flight work independently of the schedule.');
            } else {
                extra.append(item ? el('p', {}, scheduled(item) + ' · ', watch) : el('p', { text: 'No scheduled Starship window available.' }),
                    link('StarDash data', 'https://stardash.live/'));
            }
            if (item) {
                updateTiming(Date.now());
                const interval = item.precise && item.end > item.start && Number.isFinite(item.start)
                    ? localTime(item.start) + ' – ' + localTime(item.end) : null;
                extra.append(el('p', { text: [item.rocket, item.pad, interval].filter(Boolean).join(' · ') }));
                if (item.webcast) extra.append(link(item.live && !schedule.stale ? 'Watch live webcast' : 'Webcast', item.webcast));
                if (item.official) extra.append(link('Mission page', item.official));
                if (!mode && item.starship) extra.append(button('Open Starship tracker', () => changeMode(1)));
            }
        }
        updatePath();
    }

    function changeMode(i) {
        if (i === mode) return;
        stopTracker();
        animate(false);
        mode = i;
        focus = vehicles[0];
        render();
        globe.reset();
        if (mode === 2) globe.zoom(4);
    }

    async function refreshSchedule() {
        if (loading || disposed) return;
        loading = true;
        refresh.disabled = true;
        source.textContent = 'Checking launch schedule…';
        if (!schedule) render();
        try {
            schedule = await loadLaunches();
            if (disposed) return;
            nextRefresh = Math.max(Date.now() + 30000, schedule.retryAt);
            scheduleError = false;
            if (!schedule.launches.some(item => item.id === selection)) selection = schedule.launches[0]?.id;
            picker.replaceChildren(...schedule.launches.map(item => el('option', {
                text: item.name + ' · ' + scheduled(item), value: item.id, selected: item.id === selection
            })));
        } catch (error) {
            scheduleError = true;
            nextRefresh = Math.max(Date.now() + 60000, error.retryAt || 0);
            if (schedule) schedule.stale = true;
        } finally {
            loading = false;
            if (!disposed) {
                source.textContent = schedule ? (schedule.stale ? 'Saved schedule · ' : 'Schedule updated ') + localTime(schedule.fetchedAt)
                    : 'Schedule unavailable. Check SpaceX directly.';
                render();
                refresh.disabled = nextRefresh > Date.now();
            }
        }
    }
    function tick() {
        if (document.hidden || disposed) return;
        const now = Date.now();
        if (!loading) {
            refresh.disabled = now < nextRefresh;
            refresh.textContent = now < nextRefresh ? 'Refresh in ' + Math.ceil((nextRefresh - now) / 60000) + ' min' : 'Refresh';
            if (now >= nextRefresh && (!scheduleError || navigator.onLine !== false)) refreshSchedule();
        }
        updateTiming(now);
        if (mode === 1) {
            if (monitoring) checkTracker(now);
            trackerStatus(now);
        }
    }
    const timer = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    refreshSchedule();
    return () => {
        disposed = true;
        stopTracker();
        animate(false);
        clearInterval(timer);
        document.removeEventListener('visibilitychange', tick);
        globe.destroy();
    };
}

export function setupLaunchLive(api) {
    api.register({
        id: 'launch', title: 'Launch Live', group: 'Fly',
        description: 'SpaceX countdowns, webcast links, Starship tracking and a practice flight.',
        open: body => launchView(api, body)
    });
}
