// Pictures of the sky in high resolution, and links to the exact view
import { STATIONS } from '../space/Satellites.js';
import { el } from '../utils/Dom.js';
import { CONSTANTS, DEFAULT_FLIGHT_FOV } from '../utils/Constants.js';
import { MathUtils } from '../utils/MathUtils.js';
import { LINK_OPTIONS, readStarKey, readView, writeView } from '../utils/ViewLink.js';

const SIZES = [
    { id: 'screen', label: 'This window, sharp', size: () => scaleTo(window.innerWidth, window.innerHeight, 2560) },
    { id: '4k', label: 'Desktop 4K, 3840 × 2160', size: () => [3840, 2160] },
    { id: '8k', label: 'Poster 8K, 7680 × 4320', size: () => [7680, 4320], isLarge: true },
    { id: 'phone', label: 'Phone, 1320 × 2868', size: () => [1320, 2868] },
    { id: 'square', label: 'Square, 2160 × 2160', size: () => [2160, 2160] }
];

function scaleTo(width, height, longest) {
    const factor = Math.max(window.devicePixelRatio || 1, longest / Math.max(width, height));
    return [Math.round(width * factor), Math.round(height * factor)];
}

/** Everything a link needs to know about what is on the screen */
export function describeView(starMap) {
    const { space, selectedObject } = starMap;
    const options = Object.fromEntries(LINK_OPTIONS.map(name => [name, starMap[name]]));
    const view = { date: starMap.currentDate, options, selected: selectedObject };
    if (space.active && space.telescope) {
        const { place, field, turned, aim, object } = space.telescope;
        view.watch = { place, field, turned, aim };
        view.selected = object ?? selectedObject;
    } else if (space.active) {
        const carrier = space.anchor && space.body(space.anchor);
        // Only the stations can be found again by their name
        const anchor = carrier?.type === 'satellite' && !STATIONS.some(({ name }) => name === carrier.name) ? space.body('Earth') : carrier;
        view.space = space.describePlace(anchor || undefined);
        view.space.fov = space.flightFov;
    } else {
        view.map = { ...starMap.viewCenter, zoom: starMap.zoom };
        if (starMap.showHorizon) view.home = starMap.homeBase;
    }
    return view;
}

const pendingLinks = new WeakMap();

/** Show the view of a link. Returns whether there was one. */
export function openLink(starMap, hash) {
    pendingLinks.delete(starMap);
    const view = readView(hash);
    if (!view) return false;
    const pending = [];
    const anchor = view.space?.anchor;
    if (view.selected?.type === 'satellite' || STATIONS.some(({ name }) => name === anchor)) {
        pending.push(starMap.satellites.start());
    }
    const { sky } = starMap;
    if (!sky.faintStars && sky.faintReady && (view.selected?.faintIndex != null || readStarKey(anchor)?.faintIndex != null)) {
        pending.push(sky.faintReady);
    }
    if (!pending.length) applyView(starMap, view);
    else {
        // A newer link takes precedence when moving through browser history during a download.
        pendingLinks.set(starMap, view);
        Promise.allSettled(pending).then(() => {
            if (pendingLinks.get(starMap) !== view) return;
            pendingLinks.delete(starMap);
            applyView(starMap, view);
        });
    }
    return true;
}

function applyView(starMap, view) {
    // A position relative to a missing star would put the camera next to the Sun.
    const anchor = readStarKey(view.space?.anchor);
    if (anchor && !starMap.findObject(anchor)) {
        starMap.showNotice('The star in this link is unavailable. Try reloading the page.', 9000);
        return;
    }
    starMap.stopPlayback();
    if (view.date) starMap.setDate(view.date);
    for (const [name, value] of Object.entries(view.options ?? {})) starMap.setOption(name, value);
    // The home base of a link is only for this visit and does not replace the own one
    if (view.home) starMap.visitHomeBase(view.home);
    const selected = view.selected && starMap.findObject(view.selected);
    const isKnown = view.selected?.type !== 'satellite' || starMap.system().some(({ name }) => name === view.selected.name);
    if (!isKnown) starMap.showNotice('This link shows a satellite whose orbit is not known for that day.', 9000);
    starMap.flight = null;
    starMap.followingObject = null;
    if (view.watch && (selected || view.watch.aim) && starMap.sky.available) {
        const { place, field, turned, aim } = view.watch;
        starMap.space.watch(place, aim ? null : selected, field, aim);
        starMap.space.telescope.turned = turned;
    } else if (view.space && starMap.sky.available && !(view.selected?.type === 'satellite' && !isKnown)) {
        starMap.space.jumpTo({ fov: DEFAULT_FLIGHT_FOV, ...view.space }, selected);
    } else {
        starMap.space.leave();
        if (view.map) {
            starMap.viewCenter = { ra: view.map.ra % 24, dec: view.map.dec };
            starMap.zoom = MathUtils.clamp(view.map.zoom, CONSTANTS.INTERACTION.ZOOM_MIN, CONSTANTS.INTERACTION.ZOOM_MAX);
        }
    }
    starMap.selectObject(isKnown ? selected ?? null : null);
    starMap.updateDisplay();
}

/** A name for the picture, such as saturn-2026-12-26.png */
const fileName = (starMap) => {
    const subject = starMap.selectedObject?.name ?? (starMap.space.active ? 'space' : 'night-sky');
    return `${subject.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${starMap.currentDate.toISOString().slice(0, 10)}.png`;
};

/**
 * Add the panel to the row of features, and open the view of a link when there is one
 * @param {StarMap} starMap
 * @param {Explore} explore
 */
export function setupShare(starMap, explore) {
    const choice = { size: 'screen', names: true, lines: true };
    let picture = null; // {url, file}
    let capture = 0; // closing this sheet discards any pending export

    const forget = () => {
        if (picture) URL.revokeObjectURL(picture.url);
        picture = null;
    };

    const link = () => `${location.origin}${location.pathname}#${writeView(describeView(starMap))}`;

    const renderLink = (body) => {
        const field = el('input', { type: 'text', readonly: true, value: link(), 'aria-label': 'Link to this view', focus: () => field.select() });
        const copy = el('button', { text: 'Copy link', click: async () => {
            field.value = link();
            try {
                await navigator.clipboard.writeText(field.value);
                copy.textContent = 'Copied';
            } catch {
                field.select(); // the browser does not allow it, so make copying by hand easy
                copy.textContent = 'Press Command or Control + C';
            }
            setTimeout(() => { copy.textContent = 'Copy link'; }, 2500);
        } });
        body.append(el('p', { text: 'Whoever opens this link sees the same place, direction and time.' }), field, el('div.buttons', {}, copy,
            navigator.share ? el('button', { text: 'Send to...', click: () => navigator.share({ title: 'Constellation Viewer', url: link() }).catch(() => {}) }) : null));
        const { telescope } = starMap.space;
        if (telescope?.place && telescope.place === starMap.homeBase) {
            body.append(el('p.muted', { text: `The link contains your home base, ${starMap.homeBase.name}, because you look at the sky from there.` }));
        }
        if (!starMap.space.active && starMap.showHorizon) {
            body.append(el('p.muted', { text: `The link contains your home base, ${starMap.homeBase.name}, because its horizon shows. Switch the horizon off to leave it out.` }));
        }
    };

    const renderPicture = (body) => {
        const canBeLarge = starMap.sky.largestPicture() >= 7680;
        const select = el('select', { 'aria-label': 'Size of the picture', change: () => { choice.size = select.value; } },
            ...SIZES.filter(({ isLarge }) => !isLarge || canBeLarge).map(({ id, label }) => el('option', { value: id, text: label, selected: id === choice.size })));
        const toggle = (key, text) => el('label', {},
            el('input', { type: 'checkbox', checked: choice[key], change: (event) => { choice[key] = event.target.checked; } }), text);
        const status = el('p.muted', { role: 'status' });
        const take = el('button.main-button', { text: 'Take the picture', click: async () => {
            const request = ++capture;
            take.disabled = true;
            status.textContent = 'Loading the sharpest maps and drawing...';
            const [width, height] = SIZES.find(({ id }) => id === choice.size).size();
            try {
                const canvas = await starMap.takePicture({ width, height, names: choice.names, lines: choice.lines });
                if (request !== capture) return;
                const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
                if (request !== capture) return;
                if (!blob) throw new Error('The picture is empty');
                forget();
                const file = new File([blob], fileName(starMap), { type: 'image/png' });
                picture = { url: URL.createObjectURL(blob), file, note: `${width} × ${height}, ${(blob.size / 1e6).toFixed(1)} MB` };
                explore.refresh();
            } catch (error) {
                console.warn('No picture:', error);
                status.textContent = 'This device cannot make a picture of that size. Try a smaller one.';
                take.disabled = false;
            }
        } });
        body.append(el('h3', { text: 'Picture' }), select, toggle('names', 'Names'), toggle('lines', 'Constellation lines, orbits and grid'), take, status);
        if (!picture) return;
        const { url, file, note } = picture;
        const canSend = navigator.canShare?.({ files: [file] });
        body.append(el('img.preview', { src: url, alt: 'Your picture' }), el('div.buttons', {},
            el('a.button', { href: url, download: file.name, text: 'Save' }),
            canSend ? el('button', { text: 'Send to...', click: () => navigator.share({ files: [file] }).catch(() => {}) }) : null), el('p.muted', { text: note }));
    };

    const hidePanels = hide => document.body.classList.toggle('no-panels', hide);

    const feature = {
        id: 'photo', label: 'Share', title: 'Share this view', hint: 'Save a picture or copy a link to this view',
        render: (body) => {
            renderLink(body);
            renderPicture(body);
            body.append(el('h3', { text: 'Only the sky' }), el('button', { text: 'Hide all panels (H)', click: () => {
                explore.close();
                hidePanels(true);
            } }), el('p.muted', { text: 'Press H or tap the sky to bring them back.' }));
        },
        onClose: () => {
            capture++;
            forget();
        }
    };
    explore.add(feature);

    starMap.onKeys.push((key) => {
        if (key === 'h') {
            explore.close();
            hidePanels(!document.body.classList.contains('no-panels'));
        } else if (key === 'escape' && document.body.classList.contains('no-panels')) hidePanels(false);
        else return false;
        return true;
    });

    openLink(starMap, location.hash);
    window.addEventListener('hashchange', () => openLink(starMap, location.hash));
}
