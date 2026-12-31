// One saved edition per installation. The page never starts a download on its own.
import { el } from '../utils/Dom.js';

const root = new URL('./', document.baseURI).href;
const page = root + 'index.html';
const state = root + '#viewer-state';
const prefix = root + '#viewer-copy-';
const worker = root + 'sw.js';
const mb = bytes => (bytes / 1e6).toFixed(1) + ' MB';

function inventoryURL() {
    const script = document.querySelector('script[type="module"][src$="/main.js"]');
    return script && new URL('offline.json', script.src).href;
}

async function current() {
    const entry = await caches.match(page, { cacheName: state });
    if (!entry) return null;
    const copy = await entry.json();
    if (!copy.cacheName?.startsWith(prefix) || !await caches.has(copy.cacheName)) return null;
    const registration = await navigator.serviceWorker.getRegistration(root);
    return { ...copy, ready: registration?.active?.scriptURL === worker };
}

async function enableWorker() {
    const registration = await navigator.serviceWorker.register(worker, { scope: root, updateViaCache: 'none' });
    if (registration.active?.scriptURL === worker) return;
    const waiting = registration.installing ?? registration.waiting;
    if (!waiting) throw new Error('Worker unavailable');
    await new Promise((resolve, reject) => {
        const changed = () => {
            if (waiting.state !== 'activated' && waiting.state !== 'redundant') return;
            waiting.removeEventListener('statechange', changed);
            if (waiting.state === 'activated') resolve();
            else reject(new Error('Worker could not activate'));
        };
        waiting.addEventListener('statechange', changed);
        changed();
    });
}

// Cache Storage is shared across tabs. Serialize changes where Web Locks is supported.
const exclusive = task => navigator.locks ? navigator.locks.request(state, task) : task();

async function cleanup(previous) {
    // A closed tab may have left an incomplete download. Under a lock it is safe to
    // reclaim all such copies. Otherwise only retire the snapshot we replaced.
    const active = await current();
    const names = navigator.locks ? await caches.keys() : [previous?.cacheName];
    for (const name of names) {
        if (name?.startsWith(prefix) && name !== active?.cacheName) await caches.delete(name);
    }
}

export async function saveCopy(pack, hd, signal, progress) {
    const files = hd ? [...pack.core, ...pack.hd] : pack.core;
    const previous = await current();
    const cacheName = prefix + crypto.randomUUID();
    const bytes = pack.coreBytes + (hd ? pack.hdBytes : 0);
    const saved = { cacheName, bytes, hd, build: pack.build, savedAt: Date.now() };
    try {
        const copy = await caches.open(cacheName);
        // Limit concurrent fetches and writes, especially for the optional 8K maps.
        for (let i = 0; i < files.length; i += 4) {
            signal.throwIfAborted();
            const batch = files.slice(i, i + 4).map(asset => {
                const url = new URL(asset, root);
                if (!url.href.startsWith(root)) throw new Error('Unexpected file location');
                return new Request(url, { cache: 'reload', signal, mode: 'same-origin' });
            });
            await copy.addAll(batch);
            progress(i + batch.length, files.length);
        }
        await copy.put(page, new Response(pack.shell, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
        await copy.put(root + pack.build + '/offline.json', Response.json(pack));
        signal.throwIfAborted();
        await enableWorker();
        const pointer = await caches.open(state);
        signal.throwIfAborted();
        // Final commit point. The old copy stays usable throughout a failed or cancelled download.
        await pointer.put(page, Response.json(saved));
    } catch (error) {
        await caches.delete(cacheName).catch(() => {});
        throw error;
    }
    await cleanup(previous).catch(() => {});
    return { ...saved, ready: true };
}

async function removeCopy() {
    const previous = await current();
    await caches.delete(state);
    await cleanup(previous);
    const reg = await navigator.serviceWorker.getRegistration(root);
    if (reg?.active?.scriptURL === worker && reg.scope === root) await reg.unregister();
}

export function setupOffline(api) {
    let invitation;
    let refreshInstall;
    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        invitation = event;
        refreshInstall?.();
    });
    window.addEventListener('appinstalled', () => {
        invitation = null;
        refreshInstall?.();
    });

    api.register({
        id: 'offline', title: 'Offline access', group: 'Tools',
        description: 'Save the sky, catalogs and planet maps on this device.',
        open(body) {
            const status = el('p.offline-status', { role: 'status' });
            const detail = el('p.muted');
            const progress = el('progress', { hidden: true, 'aria-label': 'Files saved' });
            const hd = el('input', { type: 'checkbox' });
            const extra = el('span');
            const options = el('label', { hidden: true }, hd, extra);
            const save = el('button.main-button', { hidden: true });
            const remove = el('button', { text: 'Remove offline copy', hidden: true });
            const install = el('button', { text: 'Install app', hidden: true });
            const how = el('p.muted');
            const icon = el('img', { src: 'app-icon-192.png', alt: '', width: 60, height: 60 });
            body.append(el('div.offline-panel', {},
                el('section', {},
                    el('div.offline-heading', {}, icon, el('div', {}, el('h3', { text: 'Take the sky with you' }), status)),
                    detail, options, progress, save, remove,
                    el('p.muted', { text: 'Keep this window open while saving. Live satellite updates and external links require a connection. Clearing browser data removes your copy.' })),
                el('section', {}, el('h3', { text: 'Home screen' }), how, install)));
            refreshInstall = () => {
                const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
                install.hidden = standalone || !invitation;
                if (standalone) how.textContent = 'You opened the installed app.';
                else if (invitation) how.textContent = 'Open the viewer from its own icon. Save a copy above for offline use.';
                else how.textContent = 'If available, choose Install app in the browser menu. On iPhone or iPad, use Share → Add to Home Screen in Safari, then save your offline copy from the installed app.';
            };
            refreshInstall();
            install.onclick = async () => {
                const event = invitation;
                invitation = null;
                install.hidden = true;
                try { await event?.prompt(); } catch { /* fall back to manual steps */ }
                refreshInstall?.();
            };

            let pack, saved, job;
            const show = message => {
                const ready = saved?.ready;
                const latest = ready && saved.build === pack?.build;
                status.textContent = message || (ready ? (latest ? 'Ready offline' : 'Earlier edition saved') : 'No active offline copy');
                detail.textContent = saved ? `${saved.build} · ${mb(saved.bytes)} · ${new Date(saved.savedAt).toLocaleDateString()}`
                    : 'Includes the sky map, star profiles, flight, games and standard planet textures.';
                options.hidden = !pack;
                save.hidden = !pack;
                remove.hidden = !saved;
                hd.disabled = remove.disabled = Boolean(job);
                progress.hidden = !job;
                if (pack) {
                    extra.textContent = `Add high-resolution maps (+${mb(pack.hdBytes)})`;
                    save.textContent = job ? 'Cancel download' : (saved ? 'Replace copy' : 'Save offline') +
                        ' · ' + mb(pack.coreBytes + (hd.checked ? pack.hdBytes : 0));
                }
            };
            hd.onchange = () => show();
            const load = async () => {
                status.textContent = 'Checking this device…';
                if (!window.isSecureContext || !navigator.serviceWorker || !window.caches) {
                    return show('Offline access needs HTTPS and browser storage.');
                }
                const url = inventoryURL();
                if (!url) return show('Offline downloads are available in the published site or a local build.');
                try {
                    saved = await current();
                    hd.checked = saved?.hd ?? false;
                    const response = await fetch(url);
                    if (!response.ok) throw new Error('Missing offline inventory');
                    const data = await response.json();
                    if (url !== root + data.build + '/offline.json' || !data.shell.includes(`src="${data.build}/main.js"`)) {
                        throw new Error('Stale inventory');
                    }
                    pack = data;
                    show();
                } catch {
                    show(saved?.ready ? 'Copy saved. Reconnect to check for updates.' : 'Storage or download unavailable. Reconnect and reopen Offline access.');
                }
            };
            save.onclick = async () => {
                if (job) return job.abort();
                job = new AbortController();
                const { signal } = job;
                progress.value = 0;
                show('Starting download…');
                let result;
                try {
                    saved = await exclusive(() => saveCopy(pack, hd.checked, signal, (done, total) => {
                        progress.max = total;
                        progress.value = done;
                        status.textContent = `Saved ${done} of ${total} files`;
                    }));
                    result = 'Ready offline';
                } catch (error) {
                    result = signal.aborted ? 'Download cancelled.' : 'Could not save. Check your connection and available storage.';
                    if (saved?.ready) result += ' Your previous copy is still available.';
                } finally {
                    job = null;
                    show(result);
                }
            };
            remove.onclick = async () => {
                save.disabled = remove.disabled = true;
                try {
                    await exclusive(removeCopy);
                    saved = null;
                    show('Offline copy removed. Preferences and scores are unchanged.');
                } catch {
                    show('Removal incomplete. Reopen Offline access to retry.');
                } finally {
                    save.disabled = remove.disabled = false;
                }
            };
            load();
            return () => {
                refreshInstall = null;
                job?.abort();
            };
        }
    });
}
