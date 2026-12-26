// The row of things to do, and the panel that opens for each of them
import { el, isSmall, svg } from '../utils/Dom.js';

// Outlines on a grid of 24 by 24
const ICONS = {
    tonight: ['M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z', 'M16 3.5v4M14 5.5h4'],
    events: ['M12 20a8 8 0 1 1 8-8', 'M20.5 15.5a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z'],
    tours: ['M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'M8 17h7a3.5 3.5 0 0 0 0-7H9a3 3 0 0 1 0-6h7'],
    satellites: ['m9 15 6-6M7.5 10.5l6 6M4 11l3.5-3.5L11 11 7.500 14.500ZM13 20l3.500-3.500L13 13l-3.500 3.500Z', 'M15.500 4.500a5 5 0 0 1 4 4'],
    point: ['M8 3h8a1.500 1.500 0 0 1 1.500 1.500v15A1.500 1.500 0 0 1 16 21H8a1.500 1.500 0 0 1-1.500-1.500v-15A1.500 1.500 0 0 1 8 3Z', 'm12 8 1 2.800 2.800 1-2.800 1-1 2.800-1-2.800-2.800-1 2.800-1Z'],
    sound: ['M4 9.500h3.500L12 5.500v13L7.500 14.500H4Z', 'M15 9.500a3.500 3.500 0 0 1 0 5M17.500 7a7 7 0 0 1 0 10'],
    photo: ['M4 8h3l1.500-2.500h7L17 8h3v11H4Z', 'M12 16.500a3.250 3.250 0 1 0 0-6.500 3.250 3.250 0 0 0 0 6.500Z'],
    share: ['M12 15V4M8 7.500 12 3.500l4 4', 'M6 11v9h12v-9']
};
export const icon = name => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, ...ICONS[name].map(d => ['path', { d }]));

export class Explore {
    /**
     * @param {StarMap} starMap - Map that the panels act on
     */
    constructor(starMap) {
        this.map = starMap;
        this.current = null; // the feature whose panel is open
        this.buttons = new Map();
        this.row = el('nav.explore', { 'aria-label': 'Explore' });
        this.title = el('h2', { id: 'sheetTitle' });
        this.body = el('div.sheet-body');
        this.sheet = el('section.panel.sheet', { hidden: true, 'aria-labelledby': 'sheetTitle' },
            el('header', {}, this.title, el('button.close', { 'aria-label': 'Close', click: () => this.close(), text: '×' })), this.body);
        document.body.append(this.sheet);
        this.placeRow();
        window.matchMedia?.('(max-width: 768px)').addEventListener?.('change', () => this.placeRow());
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && this.current && !this.map.isHelpOpen) {
                this.close();
                event.stopPropagation();
            }
        }, true);
    }

    /** At the top on large screens, on top of the time controls on phones */
    placeRow() {
        const controls = document.querySelector('.time-controls');
        if (isSmall() && controls) controls.prepend(this.row);
        else document.body.append(this.row);
    }

    /**
     * Add a feature
     * @param {Object} feature - {id: name of its icon, label, title, hint, render(body, explore): fills the panel, onClose()},
     *   or {id, label, hint, act(): does something at once}
     * @returns {HTMLElement} Its button
     */
    add(feature) {
        const button = el('button', {
            title: feature.hint, 'aria-expanded': feature.act ? null : 'false',
            click: () => {
                button.blur(); // so that Space plays time instead of pressing this again
                if (feature.act) feature.act();
                else if (this.current === feature) this.close();
                else this.open(feature);
            }
        }, icon(feature.id), el('span', { text: feature.label }));
        this.buttons.set(feature, button);
        this.row.append(button);
        return button;
    }

    open(feature) {
        this.close();
        this.current = feature;
        this.buttons.get(feature)?.setAttribute('aria-expanded', 'true');
        this.title.textContent = feature.title ?? feature.label;
        this.sheet.hidden = false;
        document.body.classList.add('has-sheet');
        this.refresh();
    }

    /** Open a feature by its name */
    openById(id) {
        for (const feature of this.buttons.keys()) if (feature.id === id) this.open(feature);
    }

    /**
     * Fill the open panel again, once time stands still. Working out some of the lists takes longer than a
     * picture may, so the sky would stutter if they followed the time while it runs.
     */
    refreshLater() {
        clearTimeout(this.waiting);
        this.waiting = setTimeout(() => (this.map.isPlaying ? this.refreshLater() : this.refresh()), 300);
    }

    /** Fill the open panel again */
    refresh() {
        clearTimeout(this.waiting);
        if (!this.current) return;
        const { scrollTop } = this.body;
        this.body.replaceChildren();
        this.current.render(this.body, this);
        this.body.scrollTop = scrollTop;
    }

    close() {
        if (!this.current) return;
        const feature = this.current;
        this.current = null;
        this.buttons.get(feature)?.setAttribute('aria-expanded', 'false');
        this.sheet.hidden = true;
        document.body.classList.remove('has-sheet');
        feature.onClose?.();
    }

    /** Make room for the sky on phones once something was chosen */
    makeRoom() {
        if (isSmall()) this.close();
    }
}
