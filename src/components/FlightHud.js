import { flightSpeed } from '../utils/Units.js';

// The camera can move hundreds of times per second. Leave each sample up
// long enough to read, and bridge the short gaps between touch events.
export class FlightHud {
    constructor() {
        this.display = document.getElementById('flightHud');
        this.mode = document.getElementById('flightMode');
        this.value = document.getElementById('flightValue');
        this.unit = document.getElementById('flightUnit');
        this.light = document.getElementById('lightMultiple');
        // Keep labels clear of the instrument without reading layout every frame.
        if (this.display && window.ResizeObserver) {
            new ResizeObserver(() => {
                const box = this.display.getBoundingClientRect();
                this.bounds = box.width ? box : null;
            }).observe(this.display);
        }
    }

    hide() {
        if (this.display && !this.display.hidden) this.display.hidden = true;
    }

    update(now, speed, units, boost, cruise = 0) {
        if (!this.display) return;
        if (!(speed > 0) || !Number.isFinite(speed)) {
            if (now - this.lastMotion > 180) this.hide();
            return;
        }
        this.lastMotion = now;
        const modeChanged = boost !== this.boost || cruise !== this.cruise;
        if (!this.display.hidden && now - this.lastSample < 100 && this.units === units && !modeChanged) return;
        this.lastSample = now;
        this.units = units;
        if (modeChanged) {
            this.boost = boost;
            this.cruise = cruise;
            this.display.classList.toggle('boost', boost);
            this.mode.textContent = cruise ? (cruise > 0 ? 'Cruise' : 'Reverse cruise') : boost ? '4× boost' : 'Flight speed';
        }
        const { value, unit, light } = flightSpeed(speed, units);
        this.value.textContent = value;
        this.unit.textContent = unit;
        this.light.textContent = light ? light + ' × light speed' : '';
        this.display.hidden = false;
    }
}
