// The SpaceX public tracker can be empty or retain an earlier flight. StarDash
// mirrors the feed with different field names. Both can serve a new HTTP
// response with old GPS data, so freshness belongs to each vehicle's fix.
export const STARSHIP_URL = 'https://content.spacex.com/cms-assets/starship_tracker_public.json';
export const STARDASH_URL = 'https://stardash.live/api/feed';
export const MAX_AGE = 90000;

// GPS − UTC since 2017. Update after a leap second (https://maia.usno.navy.mil/information/eo-values).
const GPS_OFFSET = Date.UTC(1980, 0, 6) - 18000;

/** Latest fresh SpaceX fix per vehicle. Ignore trajectory predictions, including ones with past timestamps. */
export function parseStarship(payload, now = Date.now()) {
    if (!payload || typeof payload !== 'object' || payload.test || payload.simulated || !Number.isFinite(now)) return [];
    const latest = new Map();
    function add(key, gps, lat, lon, meters, mps, source) {
        const match = typeof key === 'string' && /^(ship|booster)\d+$/i.exec(key);
        if (!match || !Number.isFinite(gps) || !Number.isFinite(lat) || !Number.isFinite(lon) ||
            Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
        const time = GPS_OFFSET + Math.round(gps * 1000);
        const vehicle = match[1].toLowerCase() === 'ship' ? 'Starship' : 'Super Heavy';
        if (time > now || now - time > MAX_AGE || latest.get(vehicle)?.time >= time) return;
        const altitude = Number.isFinite(meters) ? meters / 1000 : null;
        // Previous launches report zero even at orbital speed. Leave that field blank.
        const speed = Number.isFinite(mps) && mps > 0 ? mps * 3.6 : null;
        latest.set(vehicle, { time, lat, lon, altitude, speed, vehicle, source });
    }
    if (Array.isArray(payload.samples)) {
        for (const s of payload.samples) {
            if (s?.gps_src !== 'gps_time' || s.simulated || s.predicted) continue;
            add(s.veh, s.gps, s.lat, s.lon, s.alt, s.spd, 'StarDash');
        }
    } else {
        for (const [key, record] of Object.entries(payload)) {
            const point = record?.current;
            if (!point || point.predicted || point.simulated) continue;
            add(key, point.gps_time, point.latitude, point.longitude, point.altitude, point.speed, 'SpaceX');
        }
    }
    return [...latest.values()];
}

/** One check, with a possible mirror fallback. The launch view owns the polling interval. */
export async function loadStarship({ signal } = {}) {
    for (const url of [STARSHIP_URL, STARDASH_URL]) {
        const controller = new AbortController();
        const stop = () => controller.abort();
        if (signal?.aborted) throw signal.reason;
        signal?.addEventListener('abort', stop, { once: true });
        const timer = setTimeout(stop, 6000);
        try {
            const response = await fetch(url, {
                signal: controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer'
            });
            if (!response.ok) throw new Error('Starship feed unavailable');
            const fixes = parseStarship(await response.json());
            if (fixes.length) return fixes;
        } catch (error) {
            if (signal?.aborted || url === STARDASH_URL) throw error;
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', stop);
        }
    }
    return [];
}
