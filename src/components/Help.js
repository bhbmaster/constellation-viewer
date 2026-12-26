// The help window: a page each for the controls, the game modes, a guide to everything else, and who made this
import { isSmall } from '../utils/Dom.js';

const $ = id => document.getElementById(id);

export class Help {
    /** @param {StarMap} starMap */
    constructor(starMap) {
        this.map = starMap;
        this.window = $('helpModal');
        if (!this.window) return;
        this.tabs = [...this.window.querySelectorAll('[role="tab"]')];
        this.tabs.forEach((tab, i) => tab.addEventListener('click', () => this.turnTo(i)));
        for (const id of ['helpButton', 'helpPill']) $(id)?.addEventListener('click', () => this.toggle(true));
        $('closeHelp').addEventListener('click', () => this.toggle(false));
        this.window.addEventListener('click', ({ target }) => {
            if (target === this.window) this.toggle(false); // next to the window
        });
        this.window.addEventListener('keydown', (event) => {
            const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
            if (!way || event.metaKey || event.ctrlKey || event.altKey) return;
            event.preventDefault();
            this.turnTo((this.page + way + this.tabs.length) % this.tabs.length, document.activeElement?.getAttribute('role') === 'tab');
        });
        // Fingers first where there is no mouse
        if (window.matchMedia?.('(pointer: coarse)')?.matches) $('helpControls').prepend($('helpTouch'));
    }

    get isOpen() {
        return this.window?.hidden === false;
    }

    /** Number of the page that shows */
    get page() {
        return this.tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
    }

    /**
     * Show or hide the window
     * @param {boolean} [show] - Leave out to toggle
     * @returns {boolean} Whether anything changed
     */
    toggle(show = !this.isOpen) {
        if (!this.window || show === this.isOpen) return false;
        this.map.stopKeys();
        if (show) this.before = document.activeElement;
        this.window.hidden = !show;
        // Keep the Tab key inside. The sky stays reachable, so that a drag that is under way can end.
        for (const element of document.body.children) {
            if (element !== this.window && element.tagName !== 'CANVAS') element.inert = show;
        }
        if (show) {
            for (const place of this.window.querySelectorAll('.app-version')) place.textContent = $('appVersion')?.textContent ?? '';
            this.turnTo(this.page);
        } else this.before?.focus?.({ preventScroll: true });
        return true;
    }

    /** Turn to a page. The keyboard then scrolls it, unless it is used to walk along the tabs. */
    turnTo(index, stayOnTab = false) {
        this.tabs.forEach((tab, i) => {
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
            $(tab.getAttribute('aria-controls')).hidden = i !== index;
        });
        const target = stayOnTab ? this.tabs[index] : $(this.tabs[index].getAttribute('aria-controls'));
        target.focus({ preventScroll: true });
    }
}

/**
 * Add Help to the row of features, and connect the buttons that lead from the help to what it describes
 * @param {StarMap} starMap
 * @param {Explore} explore
 * @param {Player} player
 * @param {Challenges} challenges
 */
export function setupHelp(starMap, explore, player, challenges) {
    const { help, space } = starMap;
    const button = explore.add({ id: 'help', label: 'Help', hint: 'Keys, game modes and who made this (?)', act: () => help.toggle(true) });
    button.classList.add('wide-only'); // small screens have #helpPill instead
    button.setAttribute('aria-haspopup', 'dialog');

    const ways = {
        map: () => space.active && space.leave(),
        space: () => space.active || starMap.toggleSpace(),
        weapons: () => {
            if (isSmall()) document.querySelector('.controls').open = false; // there is no room for both
            $('weaponPanel').open = true;
        },
        challenges: () => challenges.open()
    };
    for (const link of document.querySelectorAll('#helpModal [data-open]')) {
        link.addEventListener('click', () => {
            help.toggle(false);
            player.close();
            explore.close();
            const { open } = link.dataset;
            if (ways[open]) ways[open]();
            else explore.openById(open);
        });
    }
}
