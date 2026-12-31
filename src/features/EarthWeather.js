// The forecast follows real UTC. A simulated visit to another era uses the bundled cloud map.
import { el } from '../utils/Dom.js';
import { loadCloudWeather, CLOUD_LICENCE, CLOUD_SOURCE, CLOUD_URL } from './CloudWeather.js';

const KEY = 'constellation-viewer.forecastClouds';
const HOUR = 3600000;
const nearNow = (time, now) => Math.abs(time - now) < 3 * HOUR;
const date = new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
});
const link = (text, href) => el('a', { href, text, target: '_blank', rel: 'noopener noreferrer' });

export function setupWeather(api) {
    const { map } = api;
    const toggle = document.getElementById('forecastClouds');
    const status = document.getElementById('cloudStatus');
    const defaults = !navigator.connection?.saveData;
    toggle.checked = defaults;
    try {
        const pref = localStorage.getItem(KEY);
        if (pref != null) toggle.checked = pref === 'true';
    } catch { /* Settings still work in private browsing. */ }
    toggle.disabled = !map.sky.available;
    let panel, report, applied, job, failed = false, next = 0, last = '';
    let validAt;
    function sync() {
        const now = Date.now();
        const enabled = toggle.checked && map.sky.available;
        const current = nearNow(map.currentDate.getTime(), now);
        if (report && !nearNow(report.time, now)) report = null;
        const data = enabled && current && report;
        if (data && data !== applied) {
            if (map.sky.setCloudCover(data)) applied = data;
        } else if (!data && applied) {
            map.sky.setCloudCover(null);
            applied = null;
        }
        const wanted = panel || (enabled && current && map.space.active);
        if (wanted && now >= next && !job && !document.hidden && navigator.onLine !== false) fetchMap();
        const text = !map.sky.available ? '3D clouds require WebGL 2.' :
            !enabled ? 'Using the built-in cloud map.' :
                !current ? 'The sky clock is away from now. Using built-in clouds.' :
                    applied ? 'Forecast for ' + validAt :
                        failed || navigator.onLine === false ? 'Forecast unavailable. Using built-in clouds.' :
                            job ? 'Loading the cloud forecast…' : 'Loads from Environment Canada when you fly into space.';
        if (text !== last) {
            status.textContent = text;
            last = text;
        }
        panel?.refresh(report, Boolean(job), failed);
    }
    async function fetchMap() {
        const request = job = new AbortController();
        failed = false;
        try {
            const loaded = await loadCloudWeather({ signal: request.signal });
            if (job !== request) return;
            if (!nearNow(loaded.time, Date.now())) throw new Error('Old forecast');
            report = loaded;
            validAt = date.format(report.time);
            next = (Math.floor(Date.now() / HOUR) + 1) * HOUR;
        } catch {
            if (job !== request) return;
            failed = true;
            next = Date.now() + 10 * 60000;
        } finally {
            if (job === request) {
                job = null;
                sync();
            }
        }
    }
    function cancel() {
        job?.abort();
        job = null;
    }
    toggle.addEventListener('change', () => {
        try { localStorage.setItem(KEY, String(toggle.checked)); } catch { /* Session only. */ }
        if (!toggle.checked && !panel) cancel();
        sync();
    });
    document.getElementById('openWeather').onclick = () => {
        document.getElementById('settings').close();
        api.open('weather');
    };
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('online', () => { if (failed) next = 0; sync(); });
    map.weather = { sync };
    sync();

    api.register({
        id: 'weather', title: 'Earth weather', group: 'Observe',
        description: 'See the current global cloud forecast on a map or fly above Earth.',
        open(body) {
            const heading = el('strong', { role: 'status' });
            const chart = el('canvas', { role: 'img', 'aria-label': 'Forecast cloud cover across Earth' });
            const option = el('input', { type: 'checkbox', disabled: !map.sky.available,
                change: () => { toggle.checked = option.checked; toggle.dispatchEvent(new Event('change')); } });
            const retry = el('button', { text: 'Retry forecast', click: () => { next = 0; sync(); } });
            let flying = false;
            const fly = el('button.main-button', { text: 'View Earth now', disabled: !map.sky.available, click: () => {
                flying = true;
                api.close();
                map.stopPlayback();
                map.setDate(new Date(), true);
                map.visit({ type: 'planet', name: 'Earth' });
            } });
            body.append(el('section.weather-view', {},
                el('div.weather-head', {}, el('h3', { text: 'Global cloud cover' }), heading),
                el('div.weather-map', {}, el('img', { src: 'textures/earth-2048.webp', alt: 'Earth surface' }), chart),
                el('div.weather-actions', {}, el('label', {}, option, ' Use forecast in 3D'), retry, fly),
                el('p', { text: 'Brighter white means more cloud cover. This hourly forecast estimates coverage. The 3D view adds fine cloud detail and shadows.' }),
                el('p', { text: 'View Earth now resets the clock to the present. Built-in clouds take over when no recent forecast is available or the clock is three hours or more from now.' }),
                el('p', {}, 'GDPS forecast from ', link(CLOUD_SOURCE, CLOUD_URL), ' · ', link('Data licence', CLOUD_LICENCE))));
            let previous;
            panel = { refresh(data, loading, error) {
                option.checked = toggle.checked;
                const message = data ? 'Valid ' + validAt + (error ? ' · Last available' : '') :
                    loading ? 'Loading forecast…' : 'Forecast unavailable · Surface only';
                if (heading.textContent !== message) heading.textContent = message;
                retry.hidden = loading || (!error && navigator.onLine !== false);
                chart.hidden = !data;
                if (!data || previous === data) return;
                previous = data;
                chart.width = data.width;
                chart.height = data.height;
                const ctx = chart.getContext('2d');
                const pixels = ctx.createImageData(data.width, data.height);
                pixels.data.fill(255);
                for (let i = 0; i < data.data.length; i++) pixels.data[4 * i + 3] = data.data[i] * 0.86;
                ctx.putImageData(pixels, 0, 0);
            } };
            sync();
            return () => {
                panel = null;
                if (!toggle.checked || (!flying && !map.space.active)) cancel();
            };
        }
    });
}
