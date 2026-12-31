// Launch Library uses placeholders for coarse dates. Never count down to those.
const MINUTE = 60000;
const DAY = 86400000;
const format = (ms, options) => new Date(ms).toLocaleString(undefined, options);
const part = n => String(n).padStart(2, '0');
export const localTime = ms => format(ms, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
});

export function scheduled(launch) {
    if (!Number.isFinite(launch?.net)) return 'Date pending';
    if (launch.precise) return localTime(launch.net);
    const precision = launch.precision?.toLowerCase();
    if (!['year', 'month', 'day', 'hour'].includes(precision)) return 'Date pending';
    const opts = { timeZone: 'UTC', year: 'numeric' };
    if (precision !== 'year') opts.month = 'long';
    if (['day', 'hour'].includes(precision)) opts.day = 'numeric';
    return format(launch.net, opts) + ' · Time pending';
}

export function watchTime(launch) {
    if (!launch?.precise || !Number.isFinite(launch.net) || launch.statusCode === 'TBD' ||
        /hold|scrub|cancel|postpon/i.test(launch.status)) return null;
    const start = Number.isFinite(launch.start) ? Math.min(launch.start, launch.net) : launch.net;
    return start - 30 * MINUTE;
}

export function countdown(launch, now) {
    if (/in flight|deployed/i.test(launch?.status)) return launch.status;
    if (watchTime(launch) == null) return launch?.precise ? 'Awaiting update' : 'Time pending';
    const delta = launch.net - now;
    // Reaching the scheduled time does not prove a rocket left the pad.
    if (delta <= 0) return launch.end > now ? 'In launch window' : 'Target time passed';
    const sec = Math.ceil(delta / 1000);
    const days = Math.floor(sec / 86400);
    return 'T−' + (days ? days + 'd ' : '') + [Math.floor(sec / 3600) % 24, Math.floor(sec / 60) % 60, sec % 60].map(part).join(':');
}

export function guidance(launch, now) {
    const start = watchTime(launch);
    if (start == null) return 'Check for an updated window. Start watching 30 minutes before liftoff once a time is set.';
    if (start > now) return 'Start watching ' + localTime(start) + ', 30 minutes before the target window.';
    if (now > (launch.end || launch.net) + DAY) return 'Check the official mission page for an updated status.';
    return 'Check the official webcast now. Countdown holds and delays can change the window.';
}

// A fictional 9-minute training run. Positions, speed and timing are illustrative.
export const PRACTICE_PAD = { name: 'Starbase', lat: 25.997, lon: -97.156 };
const climb = [
    [0, 0, 0, 0], [45, 8, 1100, 2], [105, 32, 3500, 27], [155, 68, 5650, 85]
];
const paths = {
    Starship: [...climb, [230, 110, 8500, 213], [340, 155, 13800, 541], [470, 185, 21800, 1170], [540, 192, 26900, 1640]],
    'Super Heavy': [...climb, [202, 89, 1950, 131], [270, 72, 3260, 101],
        [338, 37, 3550, 40], [390, 9, 1300, 7], [417, 0.8, 327, 0.7], [430, 0, 0, 0]]
};

function trainingPoint(vehicle, seconds) {
    const path = paths[vehicle];
    const i = path.findIndex(p => p[0] >= seconds);
    const from = path[Math.max(0, i - 1)], to = path[i];
    const fraction = i === 0 ? 0 : (seconds - from[0]) / (to[0] - from[0]);
    const lerp = j => from[j] + (to[j] - from[j]) * fraction;
    const angle = lerp(3) / 6371;
    const start = PRACTICE_PAD.lat * Math.PI / 180;
    return {
        time: seconds * 1000, vehicle, altitude: lerp(1), speed: lerp(2),
        lat: Math.asin(Math.sin(start) * Math.cos(angle)) * 180 / Math.PI,
        lon: PRACTICE_PAD.lon + Math.atan2(Math.sin(angle), Math.cos(angle) * Math.cos(start)) * 180 / Math.PI
    };
}

export function practice(seconds) {
    const stop = Math.max(0, Math.min(540, seconds));
    const points = [];
    for (const [vehicle, path] of Object.entries(paths)) {
        if (vehicle !== 'Starship' && stop < 155) continue;
        const end = Math.min(stop, path.at(-1)[0]);
        for (let s = vehicle === 'Starship' ? 0 : 155; s < end; s += 5) points.push(trainingPoint(vehicle, s));
        points.push(trainingPoint(vehicle, end));
    }
    return points.sort((a, b) => a.time - b.time);
}
