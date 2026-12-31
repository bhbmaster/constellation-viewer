// Hold a forward or reverse input at a chosen multiple of the local flight
// speed. SpaceView still owns steering, acceleration and surface clearance.
import { isSmall } from '../utils/Dom.js';

const PACES = [0.2, 0.5, 1, 1.5, 2, 3, 4];

export class CruiseControl {
    constructor(space) {
        this.space = space;
        this.direction = 0;
        this.pace = 1;
        this.panel = document.getElementById('cruiseControls');
        this.button = document.getElementById('cruiseToggle');
        this.slower = document.getElementById('cruiseSlower');
        this.faster = document.getElementById('cruiseFaster');
        this.rate = document.getElementById('cruiseRate');
        this.status = document.getElementById('cruiseStatus');
        this.button?.addEventListener('click', () => this.toggle());
        this.slower?.addEventListener('click', () => this.adjust(-1));
        this.faster?.addEventListener('click', () => this.adjust(1));
        // On phones these panels cover the brake. Hiding the entire UI with
        // the eye button is deliberate and leaves cruise running.
        for (const panel of document.querySelectorAll('.controls, .weapons')) {
            panel.addEventListener('toggle', () => {
                if (panel.open && isSmall()) this.stop();
            });
        }
    }

    get active() {
        return this.direction !== 0;
    }

    toggle(boost = false) {
        if (this.active) return this.stop();
        const { space } = this;
        if (!space.active || space.isLocked || space.telescope || space.journey || space.map.challenge ||
            document.body.matches('.has-player, .has-sheet, .cinema-playing, .travel-active')) return;

        if (isSmall()) {
            for (const panel of document.querySelectorAll('.controls[open], .weapons[open]')) panel.open = false;
        }
        // Allow a thumb to leave the pad and reach Cruise while still coasting.
        const held = Number(space.pressed.has('forward')) - Number(space.pressed.has('back'));
        const direction = held || (space.velocity[2] < -0.01 ? -1 : 1);
        const pace = boost ? 4 : space.pace;
        space.release();
        space.push = 0;
        for (const action of ['forward', 'back', 'closer', 'farther']) space.pressed.delete(action);
        this.set(direction, pace);
    }

    adjust(step) {
        if (!this.active) return;
        const pace = PACES[PACES.indexOf(this.pace) + step];
        if (pace) this.set(this.direction, pace);
    }

    stop() {
        if (!this.active) return;
        const { space } = this;
        space.velocity = [0, 0, 0];
        space.spin = null;
        space.push = 0;
        space.hud.hide();
        this.set(0, 1);
    }

    set(direction, pace) {
        this.direction = direction;
        this.pace = pace;
        this.space.setFast(pace === 4);
        if (!this.panel) return;
        this.button.setAttribute('aria-pressed', String(this.active));
        this.button.title = this.active ? 'Stop cruise (C or Esc)' : 'Cruise control (C)';
        this.slower.hidden = this.faster.hidden = !this.active;
        this.slower.disabled = pace === PACES[0];
        this.faster.disabled = pace === PACES.at(-1);
        this.rate.textContent = this.active ? (direction > 0 ? '↑ ' : '↓ ') + pace + '×' : '';
        this.status.textContent = this.active
            ? `Cruising ${direction > 0 ? 'forward' : 'backward'} at ${pace} times normal speed`
            : 'Cruise off';
    }
}
