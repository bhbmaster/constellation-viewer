// Global Deterministic Prediction System. One world map per UTC hour, with
// the valid time fixed explicitly so a cached forecast keeps the right label.
export const CLOUD_SOURCE = 'Environment and Climate Change Canada';
export const CLOUD_URL = 'https://eccc-msc.github.io/open-data/en/msc-data/nwp_gdps/readme_gdps-geomet/';
export const CLOUD_LICENCE = 'https://eccc-msc.github.io/open-data/en/licence/';

const HOUR = 3600000;
const WIDTH = 2048, HEIGHT = 1024;
const SERVICE = 'https://geo.weather.gc.ca/geomet';
const LAYER = 'GDPS_15km_TotalCloudCover';
let saved;

function forecastURL(time) {
    // CRS:84 uses longitude first. The first scanline is at the north pole.
    const query = new URLSearchParams({
        SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: LAYER, STYLES: 'CLOUD',
        CRS: 'CRS:84', BBOX: '-180,-90,180,90', WIDTH, HEIGHT, FORMAT: 'image/png',
        TRANSPARENT: 'TRUE', TIME: new Date(time).toISOString().replace('.000Z', 'Z')
    });
    return SERVICE + '?' + query;
}

// The GeoMet CLOUD legend runs from dark gray (#202020) to white (#fefefe).
// Clear cells are transparent. Recover approximate coverage from the stepped
// palette and reject blank or recolored layers before changing the sky.
export function cloudMask(rgba) {
    const data = new Uint8Array(rgba.length / 4);
    let clear = 0, overcast = 0;
    for (let i = 0, j = 0; i < rgba.length; i += 4, j++) {
        const alpha = rgba[i + 3];
        const gray = rgba[i];
        if (alpha && (Math.abs(gray - rgba[i + 1]) > 2 || Math.abs(gray - rgba[i + 2]) > 2)) {
            throw new Error('Unrecognized cloud palette');
        }
        data[j] = Math.round(Math.max(0, Math.min(1, (gray - 32) / 222)) * alpha);
        if (data[j] < 25) clear++;
        if (data[j] > 220) overcast++;
    }
    if (!data.length || Math.min(clear, overcast) < data.length / 100) throw new Error('Incomplete cloud forecast');
    return data;
}

async function readMap(response) {
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png')) {
        throw new Error('Cloud forecast unavailable');
    }
    const image = await createImageBitmap(await response.blob());
    try {
        if (image.width !== WIDTH || image.height !== HEIGHT) throw new Error('Invalid cloud map dimensions');
        const canvas = document.createElement('canvas');
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(image, 0, 0);
        return cloudMask(ctx.getImageData(0, 0, WIDTH, HEIGHT).data);
    } finally {
        image.close();
    }
}

/** Current forecast in a north-up, single-channel equirectangular texture. */
export async function loadCloudWeather({ signal } = {}) {
    const time = Math.floor(Date.now() / HOUR) * HOUR;
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    if (saved?.time === time) return saved;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 15000);
    try {
        const response = await fetch(forecastURL(time), {
            signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'
        });
        const data = await readMap(response);
        if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        saved = { width: WIDTH, height: HEIGHT, data, time, source: CLOUD_SOURCE, url: CLOUD_URL };
        return saved;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
    }
}
