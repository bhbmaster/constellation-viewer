// Hold a forward or reverse input at a chosen multiple of the local flight
// speed. SpaceView still owns steering, acceleration and surface clearance.
import { isSmall } from '../utils/Dom.js';

// Give the slow end enough travel for precise approaches, even on a phone.
const PACES = [0.2, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100];
export const MAX_CRUISE_PACE = PACES.at(-1);

export class CruiseControl {
    constructor(space) {
        this.space = space;
        this.direction = 0;
        this.pace = 1;
        this.room = null;
        this.baseSpeed = null;
        this.panel = document.getElementById('cruiseControls');
        this.button = document.getElementById('cruiseToggle');
        this.slower = document.getElementById('cruiseSlower');
        this.faster = document.getElementById('cruiseFaster');
        this.slider = document.getElementById('cruiseSpeed');
        this.rate = document.getElementById('cruiseRate');
        this.status = document.getElementById('cruiseStatus');
        this.button?.addEventListener('click', () => this.toggle());
        this.slower?.addEventListener('click', () => this.adjust(-1));
        this.faster?.addEventListener('click', () => this.adjust(1));
        if (this.slider) {
            this.slider.max = PACES.length - 1;
            this.slider.addEventListener('input', () => {
                if (this.active) this.set(this.direction, PACES[this.slider.valueAsNumber]);
            });
        }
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

    /** Speed in AU/s, or null for distance-based flight. */
    get speed() {
        return this.baseSpeed === null ? null : this.baseSpeed * this.pace;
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
        // Lock the actual speed, including partial acceleration or coasting.
        // At rest, sample the local flight scale once at takeoff.
        if (space.map.cruiseMode !== 'adaptive') {
            if (space.speed > 0) this.baseSpeed = space.speed / pace;
            else {
                space.nearest = space.findNearest();
                this.baseSpeed = 1.1 * space.flightRoom;
            }
        }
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

    // On departure the distance to the nearest body can grow exponentially.
    // Limit that automatic acceleration to the old 4× rate, even through a
    // downshift. The selected multiplier and approaching hazards act immediately.
    flightRoom(clearance, seconds) {
        if (this.pace <= 4 && this.room === null) return clearance;
        const allowed = (this.room ?? clearance) * Math.exp(4.4 * seconds);
        this.room = Math.min(clearance, allowed);
        return this.room;
    }

    stop() {
        if (!this.active) return;
        const { space } = this;
        space.velocity = [0, 0, 0];
        space.spin = null;
        space.push = 0;
        space.hud.hide();
        this.room = null;
        this.baseSpeed = null;
        this.set(0, 1);
    }

    set(direction, pace) {
        const index = PACES.indexOf(pace);
        if (index < 0) return;
        const directionChanged = this.direction !== direction;
        if (direction * this.space.velocity[2] < 0) this.space.velocity[2] = 0;
        this.direction = direction;
        this.pace = pace;
        this.space.setFast(pace === 4);
        if (!this.panel) return;
        document.body.classList.toggle('cruising', this.active);
        this.button.setAttribute('aria-pressed', String(this.active));
        this.button.title = this.active ? 'Stop cruise (C or Esc)' : 'Cruise control (C)';
        this.slower.hidden = this.faster.hidden = this.slider.hidden = !this.active;
        this.slower.disabled = pace === PACES[0];
        this.faster.disabled = pace === MAX_CRUISE_PACE;
        this.slider.value = index;
        this.slider.classList.toggle('boost', pace >= 4);
        this.slider.style.setProperty('--fill', 100 * index / (PACES.length - 1) + '%');
        this.slider.setAttribute('aria-valuetext', `${pace} times normal speed`);
        this.rate.textContent = this.active ? (direction > 0 ? '↑ ' : '↓ ') + pace + '×' : '';
        // The focused slider already announces its new value.
        if (!directionChanged && document.activeElement === this.slider) return;
        this.status.textContent = this.active
            ? `Cruising ${direction > 0 ? 'forward' : 'backward'} at ${pace} times normal speed`
            : 'Cruise off';
    }
}
