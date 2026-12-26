// Tells a mouse wheel, a trackpad swipe and a pinch apart, and names the modifier keys

const SAME_GESTURE = 250; // ms between two events of one movement
let last = { time: -Infinity, isTrackpad: false };

/** Browsers do not say which device was used, so look at how the numbers are made */
function looksLikeTrackpad(event) {
    if (event.deltaMode !== 0) return false; // lines or pages: a wheel
    if (event.wheelDeltaY === undefined && event.wheelDeltaX === undefined) return false;
    // Trackpads report 3 units for each pixel. A wheel reports 120 for each notch.
    const isExact = (wheel, delta) => Math.abs((wheel ?? 0) + 3 * delta) < 1;
    return isExact(event.wheelDeltaY, event.deltaY) && isExact(event.wheelDeltaX, event.deltaX);
}

/**
 * Read a wheel event
 * @param {string} mode - 'auto', or 'zoom' or 'move' to treat every wheel and swipe the same
 * @returns {Object} {kind: 'pinch' | 'swipe' | 'wheel', x, y: movement in pixels, notches: clicks of the wheel}
 */
export function readWheel(event, mode = 'auto') {
    const now = event.timeStamp || Date.now();
    const isSame = now - last.time < SAME_GESTURE;
    const isTrackpad = isSame ? last.isTrackpad : looksLikeTrackpad(event);
    last = { time: now, isTrackpad };
    const unit = [1, 18, 400][event.deltaMode] ?? 1;
    // Browsers report a pinch on a trackpad as a wheel with the Control key
    let kind = isTrackpad ? 'swipe' : 'wheel';
    if (mode !== 'auto') kind = mode === 'zoom' ? 'wheel' : 'swipe';
    if (event.ctrlKey && isTrackpad) kind = 'pinch';
    // One notch is anything from 4 to 120 pixels, depending on the system
    const turned = event.wheelDeltaY ? -event.wheelDeltaY / 120 : Math.sign(event.deltaY);
    const notches = isTrackpad ? event.deltaY / 40 : Math.sign(turned) * Math.min(4, Math.max(0.25, Math.abs(turned)));
    return { kind, x: event.deltaX * unit, y: event.deltaY * unit, notches: event.deltaY ? notches : 0 };
}

/** The modifier keys of an event: Command on a Mac and Control elsewhere are the same thing */
export const readModifiers = event => ({
    shift: event.shiftKey, option: event.altKey, command: event.metaKey || event.ctrlKey
});

/** Letter of a key by its place on the keyboard, so that W, A, S and D stay together in every layout */
export function readKey(event) {
    const letter = /^Key([A-Z])$/.exec(event.code ?? '')?.[1];
    const isLatin = /^[a-z]$/i.test(event.key);
    // Option turns letters into signs on a Mac
    return letter && (event.altKey || !isLatin) ? letter.toLowerCase() : event.key.toLowerCase();
}

/**
 * Report pinches and twists that only Safari sends
 * @param {Function} onGesture - Called with ({zoom, turn, x, y}): factor and radians since the last call
 */
export function listenForGestures(element, onGesture) {
    let scale = 1;
    let angle = 0;
    element.addEventListener('gesturestart', (event) => {
        event.preventDefault();
        [scale, angle] = [1, 0];
    });
    element.addEventListener('gesturechange', (event) => {
        event.preventDefault();
        onGesture({
            zoom: event.scale / scale, turn: (event.rotation - angle) * Math.PI / 180, x: event.clientX, y: event.clientY
        });
        [scale, angle] = [event.scale, event.rotation];
    });
    element.addEventListener('gestureend', event => event.preventDefault());
}
