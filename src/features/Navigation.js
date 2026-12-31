// Navigation belongs to the sky. A drag with the right button still steers the camera.
import { el, foldOptions } from '../utils/Dom.js';

const $ = id => document.getElementById(id);

function immersive(api) {
    const root = document.documentElement;
    const toggle = $('fullscreenToggle');
    const hideButton = $('hideUi'), showButton = $('showUi');
    const full = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const hidden = () => document.body.classList.contains('no-panels');
    const show = () => document.body.classList.remove('no-panels');
    let combined = false; // Only Immersive mode owns both changes.
    let pending;
    let hideHint;

    // A tap on the sky, H and Escape also restore the controls.
    const restored = new MutationObserver(() => {
        if (hidden()) return;
        restored.disconnect();
        hideHint?.();
        hideHint = null;
        if (combined && full()) change(false);
    });
    const hide = (hint = 'Tap the sky or press H to show controls.') => {
        document.body.classList.add('no-panels');
        restored.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        hideHint = api.notify(hint);
    };
    hideButton.onclick = event => {
        hide();
        if (!event.detail) showButton.focus({ preventScroll: true });
    };
    showButton.onclick = event => {
        show();
        if (!event.detail) hideButton.focus({ preventScroll: true });
    };

    function sync() {
        pending = null;
        const active = full();
        toggle.title = active ? 'Exit fullscreen' : 'Enter fullscreen';
        toggle.setAttribute('aria-label', toggle.title);
        toggle.setAttribute('aria-pressed', String(active));
        if (combined && !active) {
            combined = false;
            show();
        } else if (combined && !hidden()) {
            // The user restored the controls before the browser finished entering.
            change(false);
        }
    }
    function failed() {
        if (!pending) return; // Browsers may both reject and report an error event.
        const entering = pending === 'enter';
        pending = null;
        const cancelled = combined && !hidden();
        combined = false;
        if (!entering) api.notify('Use your browser’s fullscreen control to exit.');
        else if (!cancelled) hide('Fullscreen unavailable. Try Add to Home Screen. Tap the sky to return.');
    }
    function change(enter, together = false) {
        if (pending) return;
        pending = enter ? 'enter' : 'exit';
        combined = together;
        const method = enter ? root.requestFullscreen ?? root.webkitRequestFullscreen
            : document.exitFullscreen ?? document.webkitExitFullscreen;
        if (!method) return failed();
        try {
            // Older WebKit reports success and failure only through events.
            method.call(enter ? root : document)?.catch(failed);
        } catch { failed(); }
    }
    for (const prefix of ['', 'webkit']) {
        document.addEventListener(prefix + 'fullscreenchange', sync);
        document.addEventListener(prefix + 'fullscreenerror', failed);
    }
    sync();
    toggle.onclick = () => change(!full());

    return () => {
        api.close();
        if ($('settings').open) $('settings').close();
        api.explore.close();
        foldOptions();
        api.map.stopKeys();
        hide();
        if (!full()) change(true, true);
    };
}

function skyMenu(api) {
    const { map } = api;
    const menu = el('dialog.sky-menu', { 'aria-labelledby': 'skyMenuTitle' });
    document.body.append(menu);
    const dismiss = () => { if (menu.open) menu.close(); };
    // Lifting the finger after a long press may synthesize a click on the
    // newly opened menu. Only a fresh press or keyboard click can act on it.
    let pressed = false;
    menu.addEventListener('pointerdown', () => { pressed = true; });
    menu.addEventListener('click', event => {
        if (!pressed && event.detail > 0) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
        pressed = false;
    }, true);
    menu.addEventListener('click', event => { if (event.target === menu) dismiss(); });
    window.addEventListener('resize', dismiss);
    function show(x, y) {
        if (map.onTap || document.body.matches('.no-panels, .has-player') || document.querySelector('dialog[open]')) return;
        const object = (map.space.active ? map.space : map).findObjectAt(x, y);
        const item = (label, action) => el('button', { text: label, click: () => { dismiss(); action(); } });
        const title = el('strong', { id: 'skyMenuTitle', text: object ? object.name || 'Unnamed star' : 'Sky map' });
        const rows = [title];
        if (object) {
            const saved = map.observatory.isSaved(object);
            rows.push(
                item('Object details', () => { map.selectObject(object); $('detailsButton').click(); }),
                item(map.space.active ? 'Fly there' : 'Follow object', () => map.followObject(object)),
                item(saved ? 'Edit saved object' : 'Save to favorites', () => saved ? api.open('observatory', { object }) : map.observatory.save(object)),
                item('Log an observation', () => api.open('observatory', { object })),
                item('Measure from here', () => api.open('measure', { object }))
            );
            if (object.type === 'constellation') rows.push(item('See in 3D', () => api.open('depth', { object })));
            else if (map.sky.available) rows.push(item('Plan journey', () => api.open('travel', { object })));
        } else {
            rows.push(item('My observatory', () => api.open('observatory')), item('Measure two objects', () => api.open('measure')));
        }
        rows.push(item('Discover', () => api.open()), item('Cancel', dismiss));
        pressed = false;
        menu.replaceChildren(el('div', {}, ...rows));
        map.stopKeys();
        menu.showModal();
        const margin = 10;
        const clamp = (at, max) => Math.max(margin, Math.min(at + margin, max - margin)) + 'px';
        menu.style.left = clamp(x, innerWidth - menu.offsetWidth);
        menu.style.top = clamp(y, innerHeight - menu.offsetHeight);
    }

    let timer, start, moved, lastRight;
    const canvas = map.canvas;
    canvas.addEventListener('pointerdown', e => {
        clearTimeout(timer);
        moved = e.isPrimary === false;
        start = e;
        if (!moved && e.pointerType === 'touch') timer = setTimeout(() => show(e.clientX, e.clientY), 550);
    });
    canvas.addEventListener('pointermove', e => {
        if (start && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 7) {
            clearTimeout(timer);
            moved = true;
        }
    });
    for (const event of ['pointercancel', 'pointerup', 'lostpointercapture']) {
        canvas.addEventListener(event, e => {
            clearTimeout(timer);
            start = null;
            if (event === 'pointerup' && e.button === 2 && !moved) {
                lastRight = performance.now();
                show(e.clientX, e.clientY);
            }
        });
    }
    canvas.addEventListener('contextmenu', event => {
        event.preventDefault();
        if (start || moved || performance.now() - lastRight < 300) return;
        show(event.clientX, event.clientY);
    });
    return () => menu.open;
}

export function setupNavigation(api) {
    const { map, register, close } = api;
    const book = map.observatory;
    const back = $('historyBack'), next = $('historyNext');
    book.onChange = () => {
        back.disabled = !book.canBack;
        next.disabled = !book.canForward;
    };
    book.onChange();
    back.onclick = () => book.back();
    next.onclick = () => book.forward();
    map.onKeys.push(key => {
        if (map.challenge || api.player.isOpen) return false;
        if (key === '[') book.back();
        else if (key === ']') book.forward();
        else return false;
        return true;
    });
    const enter = immersive(api);
    $('settingsImmersive').onclick = enter;
    api.contextOpen = skyMenu(api);
    const action = (id, title, description, run, group = 'Tools') => register({
        id, title, group, description, open: () => { close(); foldOptions(); run(); }
    });
    action('fullscreen', 'Immersive mode', 'Hide controls and use full screen where available.', enter);
    action('settings', 'Settings', 'Adjust flight speed units, themes, minimal controls, FPS and sky layers.', () => $('settingsButton').click());
    action('help', 'Help', 'Learn the controls and keyboard shortcuts.', () => map.help.toggle(true));
    action('challenges', 'Sky weapons', 'Try the original five arcade challenges.', () => api.challenges.open(), 'Play');
    for (const [feature, button] of api.explore.buttons) {
        if (feature.id === 'help') continue;
        action('quick-' + feature.id, feature.label, feature.hint, () => button.click());
    }
    // History is available from the command palette even on a very narrow phone.
    action('previous', 'Previous view', 'Return to the previous destination. Shortcut [', () => book.canBack ? book.back() : api.notify('No earlier destination yet.'));
    action('next', 'Next view', 'Go forward through your destinations. Shortcut ]', () => book.canForward ? book.forward() : api.notify('No later destination yet.'));
    $('skyDock').hidden = false;
}
