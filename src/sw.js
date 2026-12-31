// Opt-in read-only fallback. The page writes a complete snapshot, then swaps
// one pointer in Cache Storage. Project paths isolate sites sharing a Pages origin.
const root = self.registration.scope;
const state = root + '#viewer-state';
const page = root + 'index.html';

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function saved(url) {
    try {
        const entry = await caches.match(page, { cacheName: state });
        if (!entry) return null;
        const { cacheName } = await entry.json();
        if (cacheName?.startsWith(root + '#viewer-copy-')) return await caches.match(url, { cacheName });
    } catch {
        // Clearing site data or losing storage must not interrupt online use.
    }
    return null;
}

async function navigate(request) {
    // Always try the current release first, including after a previous offline install.
    try {
        const response = await fetch(request);
        if (response.ok) return response;
        return await saved(page) ?? response;
    } catch (error) {
        const offline = await saved(page);
        if (offline) return offline;
        throw error;
    }
}

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET' || !request.url.startsWith(root) || request.headers.has('range')) return;
    if (request.mode === 'navigate') {
        const url = request.url.split('?')[0];
        if (url === root || url === page) event.respondWith(navigate(request));
    } else if (request.cache !== 'reload' && request.cache !== 'no-store') {
        // Download jobs explicitly use reload. Other assets must match their exact URL,
        // including the release directory. External satellite data always uses the network.
        event.respondWith(saved(request).then(hit => hit ?? fetch(request)));
    }
});
