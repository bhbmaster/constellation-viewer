// Device preferences stay here. Temporary changes from a shared view or tour never overwrite them.
import { LINK_OPTIONS } from '../utils/ViewLink.js';

const $ = id => document.getElementById(id);
const key = name => `constellation-viewer.${name}`;

function read(name) {
    try {
        return localStorage.getItem(key(name));
    } catch {
        return null;
    }
}

function save(name, value) {
    try {
        localStorage.setItem(key(name), value);
    } catch {
        // Settings still work for this visit if storage is blocked.
    }
}

// Count presented sky updates, including background twinkling. Multiple draws in one
// browser frame count once. A still sky can read zero without starting a render loop.
function frameCounter(map) {
    const displays = [$('fps'), $('sampleFps')];
    let timer, start, last, count;
    const reset = () => {
        start = performance.now();
        last = null;
        count = 0;
        for (const display of displays) display.textContent = '— FPS';
    };
    const sample = () => {
        const now = performance.now();
        const rate = Math.round(count * 1000 / (now - start));
        for (const display of displays) display.textContent = `${rate} FPS`;
        count = 0;
        start = now;
    };
    const record = () => {
        const now = document.timeline?.currentTime ?? performance.now();
        if (now !== last) count++;
        last = now;
    };
    const resume = () => {
        clearInterval(timer);
        reset();
        if (!document.hidden) timer = setInterval(sample, 1000);
    };
    return enabled => {
        for (const display of displays) display.hidden = !enabled;
        map.recordFrame = enabled ? record : null;
        if (enabled) {
            document.addEventListener('visibilitychange', resume);
            resume();
        } else {
            document.removeEventListener('visibilitychange', resume);
            clearInterval(timer);
        }
    };
}

export function setupSettings(map) {
    const dialog = $('settings');
    if (!dialog) return;
    $('settingsButton').addEventListener('click', event => {
        event.preventDefault(); // leave Find & fly in its current state
        map.stopKeys();
        dialog.showModal();
    });
    $('closeSettings').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });

    const toggle = (id, initial, apply) => {
        const box = $(id);
        const saved = read(id);
        box.checked = saved === 'true' || (saved !== 'false' && initial);
        apply(box.checked);
        box.addEventListener('change', () => {
            apply(box.checked);
            save(id, box.checked);
            map.requestRender();
        });
    };
    toggle('showFps', false, frameCounter(map));
    toggle('nightMode', false, enabled => document.documentElement.classList.toggle('night-mode', enabled));
    toggle('showEffects', map.animated, enabled => { map.animated = enabled; });
    toggle('minimalHud', false, enabled => document.body.classList.toggle('minimal-hud', enabled));
    const choice = (id, apply) => {
        const select = $(id);
        const saved = read(id);
        if ([...select.options].some(option => option.value === saved)) select.value = saved;
        apply(select.value);
        select.addEventListener('change', () => {
            apply(select.value);
            save(id, select.value);
            map.requestRender();
        });
    };
    choice('skyTheme', value => { document.documentElement.dataset.theme = value; });
    choice('speedUnits', value => { map.speedUnits = value; });
    choice('speedDisplay', value => { map.speedDisplay = value; });
    choice('cruiseMode', value => { map.cruiseMode = value; });
    for (const name of LINK_OPTIONS) toggle(name, map[name], value => { map[name] = value; });
    $('resetLayers').addEventListener('click', () => {
        for (const name of LINK_OPTIONS) {
            const value = $(name).defaultChecked;
            map.setOption(name, value);
            save(name, value);
        }
    });

    for (const [name, property] of [['scrolling', 'scrolling'], ['timezone', 'selectedTimezone']]) {
        const select = $(name + 'Select');
        const saved = read(name);
        if ([...select.options].some(option => option.value === saved)) map[property] = saved;
        select.value = map[property];
        select.addEventListener('change', () => {
            map[property] = select.value;
            save(name, select.value);
            map.updateDisplay();
        });
    }
}
