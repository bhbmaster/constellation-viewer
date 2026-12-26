// The real page with a map on it, and ways to use it like a person does
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { jest } from '@jest/globals';
import { StarMap } from '../components/StarMap.js';

const page = readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const body = page.slice(page.indexOf('<body>') + 6, page.indexOf('<script type="module"'));
let removeListeners = () => {};

export const $ = id => document.getElementById(id);
export const click = id => $(id).click();
export const change = (id, value) => {
    $(id).value = value;
    $(id).dispatchEvent(new Event('change'));
};
/** Press a key. Returns whether the browser still does its own thing with it. */
export const press = (key, target = document.body, values = {}) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...values }));
export const release = key => document.dispatchEvent(new KeyboardEvent('keyup', { key }));
export const pointer = (type, x, y, pointerId = 1) => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true });
    Object.defineProperty(event, 'pointerId', { value: pointerId });
    $('starCanvas').dispatchEvent(event);
};
export const drawnText = starMap => starMap.ctx.fillText.mock.calls.map(([text]) => text);

/** Open the page at a fixed moment. Call closePage afterwards. */
export function openPage() {
    jest.useFakeTimers({ now: new Date('2026-12-26T05:00:00Z') });
    document.body.innerHTML = body;
    window.innerWidth = 1600;
    window.innerHeight = 1200;

    // Listeners on document outlive the page markup, so remove them after each test
    const added = [];
    const add = document.addEventListener.bind(document);
    jest.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
        added.push([type, listener, options]);
        add(type, listener, options);
    });
    removeListeners = () => added.forEach(([type, listener, options]) => document.removeEventListener(type, listener, options));
    return new StarMap();
}

export function closePage(starMap) {
    starMap.stopPlayback();
    removeListeners();
    document.body.innerHTML = '';
    jest.restoreAllMocks();
    jest.useRealTimers();
}

/** Pretend that there is WebGL, so that flights through space work */
export function addGraphics(starMap) {
    starMap.sky = {
        available: true, moonMarks: [], canvas: $('skyCanvas'),
        draw: jest.fn(), drawSpace: jest.fn(), reduceQuality: jest.fn()
    };
    starMap.animated = true;
    starMap.updateSpaceControls();
}
