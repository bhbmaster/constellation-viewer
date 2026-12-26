// The "Sky weapons" panel: choose a weapon, how far it flies and how large the blast is
import { WEAPONS } from '../space/Arsenal.js';
import { LIGHT_YEAR, formatDistance } from '../utils/Units.js';

const NEAREST = 0.001; // AU
const FARTHEST = 100000 * LIGHT_YEAR;
const STEPS = 1000;
const SMALLEST = 0.02; // blast radius as a share of the distance
const LARGEST = 0.6;

/** Turn a slider position into a value on a scale where each step multiplies */
export const fromSlider = (step, low, high) => low * Math.pow(high / low, step / STEPS);
export const toSlider = (value, low, high) => Math.round(Math.log(value / low) / Math.log(high / low) * STEPS);

/** Connect the panel to the map */
export function setupWeapons(starMap) {
    const panel = document.getElementById('weaponPanel');
    if (!panel) return;
    const { arsenal } = starMap;
    const $ = id => document.getElementById(id);
    const keys = Object.keys(WEAPONS).filter(id => !WEAPONS[id].isHidden);

    const list = $('weaponList');
    keys.forEach((id, i) => {
        const button = document.createElement('button');
        button.dataset.weapon = id;
        const name = document.createElement('span');
        name.textContent = ` ${WEAPONS[id].name}`;
        button.append(WEAPONS[id].icon, name);
        button.setAttribute('aria-label', WEAPONS[id].name);
        button.title = `${WEAPONS[id].name} (key ${i + 1})`;
        button.addEventListener('click', () => choose(id));
        list.append(button);
    });

    const range = $('weaponRange');
    const size = $('weaponSize');
    range.max = STEPS;
    size.max = STEPS;
    range.value = toSlider(arsenal.range, NEAREST, FARTHEST);
    size.value = toSlider(arsenal.size, SMALLEST, LARGEST);

    /** Show what the next shot will do */
    function update() {
        const aim = arsenal.aim();
        range.disabled = Boolean(aim.target);
        $('weaponRangeText').textContent = aim.target
            ? `Target: ${aim.target.name || 'star'}, ${formatDistance(aim.range)}`
            : `Distance: ${formatDistance(aim.range)}`;
        $('weaponSizeText').textContent = `Blast: ${formatDistance(aim.radius * 2)} wide`;
        $('restoreSky').disabled = !arsenal.isDamaged;
    }

    function choose(id) {
        arsenal.weapon = id;
        for (const button of list.children) button.setAttribute('aria-pressed', String(button.dataset.weapon === id));
        $('weaponNote').textContent = WEAPONS[id].note;
    }

    function fire() {
        panel.open = true;
        arsenal.armed = true;
        arsenal.fire();
        update();
    }

    range.addEventListener('input', () => {
        arsenal.range = fromSlider(Number(range.value), NEAREST, FARTHEST);
        starMap.requestRender();
        update();
    });
    size.addEventListener('input', () => {
        arsenal.size = fromSlider(Number(size.value), SMALLEST, LARGEST);
        starMap.requestRender();
        update();
    });
    $('weaponLock').addEventListener('change', (e) => {
        arsenal.lock = e.target.checked;
        starMap.requestRender();
        update();
    });
    $('weaponChains').addEventListener('change', (e) => { arsenal.chains = e.target.checked; });
    $('fireWeapon').addEventListener('click', fire);
    $('restoreSky').addEventListener('click', () => arsenal.restore());
    /** Two open panels fit above each other only on a high screen: fold the one that was open before */
    const options = document.querySelector('.controls');
    const makeRoom = (other) => {
        if (!panel.open || !options?.open) return;
        if (options.getBoundingClientRect().bottom > panel.getBoundingClientRect().top) other.open = false;
    };
    options?.addEventListener('toggle', () => makeRoom(panel));
    panel.addEventListener('toggle', () => {
        if (!panel.isConnected) return;
        arsenal.armed = panel.open;
        makeRoom(options);
        starMap.requestRender();
        update();
    });

    /** Keys: X fires, numbers choose a weapon while the panel is open */
    starMap.onKeys.push((key) => {
        if (key === 'x') fire();
        else if (panel.open && keys[Number(key) - 1]) choose(keys[Number(key) - 1]);
        else return false;
        return true;
    });
    starMap.onUpdate = () => {
        if (panel.open) update();
    };
    choose(arsenal.weapon);
    update();
}
