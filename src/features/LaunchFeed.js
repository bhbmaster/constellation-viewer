// Launch Library 2 allows 15 anonymous requests per hour. A single detailed
// request brings back the launch window, pad and webcast links for each flight.
export const LAUNCH_FEED = 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?lsp__id=121&mode=detailed&limit=20&include_suborbital=true&format=json';
const STORE = 'constellation-viewer.launches.v1';
const HOUR = 3600000;
const INTERVAL = HOUR / 12;
const WEEK = 168 * HOUR;
const text = value => typeof value === 'string' ? value.trim() : '';
const instant = value => {
    const ms = Date.parse(text(value));
    return Number.isFinite(ms) ? ms : null;
};
const coordinate = (value, max) =>
    (typeof value === 'number' || text(value)) && Math.abs(Number(value)) <= max ? Number(value) : null;

function link(value, video = false) {
    try {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
        const allowed = video ? ['spacex.com', 'x.com', 'twitter.com', 'youtube.com', 'youtu.be', 'nasa.gov'] : ['spacex.com'];
        return allowed.some(host => url.hostname === host || url.hostname.endsWith('.' + host)) ? url.href : null;
    } catch { return null; }
}

function launch(row) {
    const { name, pad, rocket, mission, status, net_precision: precision } = row;
    const [vehicle, payload] = name.split('|');
    const net = instant(row.net);
    const info = (Array.isArray(row.info_urls) ? row.info_urls : []).map(i => link(i?.url)).filter(Boolean);
    const videos = (Array.isArray(row.vid_urls) ? row.vid_urls : []).filter(v => link(v?.url, true));
    // A delayed mission can have links left over from a previous attempt.
    const score = v => (v.live ? 4 : 0) + (v.type?.id === 1 || v.publisher === 'SpaceX' ? 2 : 0);
    const video = videos.filter(v => {
        const start = instant(v.start_time);
        return v.live || !net || !start || start >= net - 24 * HOUR;
    })
        .sort((a, b) => score(b) - score(a) || a.priority - b.priority)[0];
    return {
        id: row.id, name: text(name), rocket: text(rocket?.configuration?.full_name) || text(vehicle),
        mission: text(mission?.name) || text(payload) || text(name),
        pad: text(pad?.name), location: text(pad?.location?.name),
        lat: coordinate(pad?.latitude, 90), lon: coordinate(pad?.longitude, 180),
        net, start: instant(row.window_start), end: instant(row.window_end), precision: text(precision?.name),
        // A TBD record can carry a placeholder minute even before the day is known.
        precise: net !== null && status?.id !== 2 && /^(minute|second)$/i.test(precision?.name),
        status: text(status?.name) || 'Unknown', statusCode: text(status?.abbrev),
        starship: /\bstarship\b/i.test(name), live: row.webcast_live === true,
        webcast: link(video?.url, true), official: info.find(url => url.includes('/launches/')) ?? info[0] ?? null
    };
}

function schedule(data) {
    const rows = data?.results;
    if (!Array.isArray(rows)) throw new Error('Invalid schedule');
    const valid = rows.filter(row => text(row?.id) && text(row.name) && row.launch_service_provider?.id === 121);
    if (rows.length && !valid.length) throw new Error('No usable launch records');
    // LL2 keeps completed flights in upcoming for 24 hours. Retain in-flight missions.
    return valid.filter(row => ![3, 4, 7].includes(row.status?.id)).map(launch);
}

let memory, pending;
function save(state) {
    memory = state;
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* Session only. */ }
}

function recall(now) {
    try {
        const state = JSON.parse(localStorage.getItem(STORE));
        if (Number.isFinite(state?.retryAt) && state.retryAt <= now + WEEK && state.retryAt >= (memory?.retryAt ?? 0)) {
            return state;
        }
    } catch { /* Storage may be disabled or damaged. */ }
    return memory ?? {};
}

async function refresh() {
    const now = Date.now();
    const state = recall(now);
    const cached = () => {
        const { launches, fetchedAt, retryAt } = state;
        if (!Array.isArray(launches) || !Number.isFinite(fetchedAt) || fetchedAt > now || now - fetchedAt > WEEK ||
            !launches.every(item => text(item?.id) && text(item.name) && typeof item.precision === 'string')) {
            throw Object.assign(new Error('Launch schedule unavailable.'), { retryAt: retryAt ?? now });
        }
        const stale = now - fetchedAt >= INTERVAL || navigator.onLine === false;
        return { cached: true, stale, fetchedAt, retryAt, launches: launches.map(item => ({
            ...item, live: !stale && item.live === true, webcast: link(item.webcast, true), official: link(item.official)
        })) };
    };
    if (navigator.onLine === false || now < state.retryAt) return cached();

    // Reserve the next slot before starting the request, even across reloads.
    state.retryAt = now + INTERVAL;
    save(state);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(LAUNCH_FEED, {
            signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store'
        });
        if (!response.ok) {
            if (response.status === 429) {
                const retry = response.headers?.get('Retry-After');
                const until = Number(retry) > 0 ? now + Number(retry) * 1000 : instant(retry);
                state.retryAt = Math.max(state.retryAt, until || now + HOUR);
                save(state);
            }
            throw new Error('Schedule request failed');
        }
        const launches = schedule(await response.json());
        const fresh = { launches, fetchedAt: Date.now(), retryAt: state.retryAt };
        save(fresh);
        return { ...fresh, cached: false, stale: false };
    } catch {
        return cached();
    } finally {
        clearTimeout(timeout);
    }
}

/** All times are epoch milliseconds. A webcast flag never indicates vehicle telemetry. */
export function loadLaunches() {
    pending ??= (navigator.locks ? navigator.locks.request(STORE, refresh) : refresh())
        .finally(() => { pending = null; });
    return pending;
}
