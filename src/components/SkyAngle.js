import { CONSTANTS } from '../utils/Constants.js';

// On the stereographic sky map a point θ from center is scale × tan(θ/2)
// pixels away. Measure the full angle across the shorter side of the screen.
// At low zoom the hemisphere ends before that side, leaving a margin.
const halfSide = 0.5 / CONSTANTS.PROJECTION.BASE_SCALE;
const quarterDegree = Math.PI / 720;
const minimum = Math.atan(halfSide / CONSTANTS.INTERACTION.ZOOM_MAX) / quarterDegree;

export function mapAngle(map) {
    return Math.min(180, Math.atan(halfSide / map.zoom) / quarterDegree);
}

export function setMapAngle(map, degrees) {
    if (!Number.isFinite(degrees)) return;
    // Restore the original framing and margin for the full hemisphere.
    const zoom = degrees >= 180 ? 1 : halfSide / Math.tan(Math.max(minimum, degrees) * quarterDegree);
    map.glide.stop();
    map.zoomAt(zoom / map.zoom);
}

export function setupSkyAngle(map) {
    const slider = document.getElementById('mapFov');
    const output = document.getElementById('mapFovValue');
    const sync = () => {
        const degrees = mapAngle(map);
        const label = Math.round(degrees * 10) / 10 + '°';
        slider.value = Math.round(degrees);
        slider.setAttribute('aria-valuetext', label);
        output.value = label;
    };
    const apply = degrees => {
        setMapAngle(map, degrees);
        sync();
    };
    slider.addEventListener('input', () => apply(slider.valueAsNumber));
    document.getElementById('mapFovReset').addEventListener('click', () => apply(180));

    // Pinches, shared views and flights can all change the map zoom. Follow
    // any zoom already in progress when opening Settings until it settles.
    const dialog = document.getElementById('settings');
    function onOpen() {
        sync();
        if (map.flight || map.glide.zoom) requestAnimationFrame(() => {
            if (dialog.open) onOpen();
        });
    }
    document.getElementById('settingsButton').addEventListener('click', onOpen);
}
