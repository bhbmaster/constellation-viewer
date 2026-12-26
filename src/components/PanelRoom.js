// Keeps the panels at the edges of the window from covering each other, also while the window changes its size
import { SMALL } from '../utils/Dom.js';

/** Windows in which open panels would cover most of the sky */
const CROWDED = `${SMALL}, (max-width: 960px) and (max-height: 1000px)`;

const isCrowded = () => window.matchMedia?.(CROWDED)?.matches ?? false;

/** Whether two panels cover each other. One that does not show takes no room. */
function collide(one, other) {
    const [a, b] = [one, other].map(panel => panel.getBoundingClientRect());
    return a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** Fold panels that are in the way, and open them again once there is room */
export function keepPanelsApart() {
    const [options, weapons, legend, info] = ['.controls', '.weapons', '.legend', '.info-panel'].map(name => document.querySelector(name));
    const panels = [options, weapons, legend];
    if (!panels.every(Boolean) || !info) return;
    // Panels that were folded here or while the page loaded, and not by a person
    const folded = new Set(panels.filter(panel => 'folded' in panel.dataset));
    let latest = null; // the panel that was opened last
    let wasCrowded = folded.size > 0; // one that was opened again while the page loaded stays open

    const fold = (panel) => {
        if (!panel.open) return;
        panel.open = false;
        folded.add(panel);
    };
    const isInTheWay = panel => (panel === legend ? collide(legend, info) : options.open && weapons.open && collide(options, weapons));
    const separate = () => {
        if (isInTheWay(weapons)) fold(latest === weapons ? options : weapons);
        if (legend.open && isInTheWay(legend)) fold(legend);
    };

    const fit = () => {
        const crowded = isCrowded();
        if (crowded && !wasCrowded) panels.forEach(fold);
        wasCrowded = crowded;
        if (!crowded) {
            for (const panel of [...folded]) {
                panel.open = true;
                if (isInTheWay(panel)) panel.open = false;
                else folded.delete(panel);
            }
        }
        separate();
    };

    for (const panel of panels) {
        panel.addEventListener('toggle', () => {
            if (!panel.open) return;
            folded.delete(panel);
            latest = panel;
            // The small layouts have their own rules for what shows next to what
            if (!isCrowded()) separate();
        });
    }
    window.addEventListener('resize', fit);
    // The info panel grows with what is selected
    if (window.ResizeObserver) new ResizeObserver(() => { if (!isCrowded()) separate(); }).observe(info);
    fit();
}
