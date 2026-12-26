// Turns the sound on and off, follows the view, and gives the weapons their voices
import { BLACK_HOLES } from '../data/ConstellationData.js';
import { objectRadius } from '../graphics/sizes.js';
import { icon } from '../components/Explore.js';
import { HOLES } from '../space/SpaceView.js';
import { el } from '../utils/Dom.js';
import { direction, dot, length, smoothstep, subtract } from '../utils/Vector.js';
import { Ambience } from './Ambience.js';
import { EFFECTS } from './effects.js';
import { createHall, createLimiter, gainOf } from './Synth.js';

const STORAGE_KEY = 'sound';
const DEFAULTS = { on: false, volume: 0.7, ambience: true, effects: true };

/** 1 up close, 0 far away. Counts in steps that multiply the distance, like the ear and the eye do. */
const nearness = (distance, near, far) => 1 - Math.min(1, Math.max(0, Math.log(distance / near) / Math.log(far / near)));

/**
 * What the place we are looking from should sound like
 * @param {StarMap} starMap
 * @returns {Object} See Ambience.follow
 */
export function describeMood(starMap) {
    const { space, arsenal } = starMap;
    const mood = { hole: 0, clock: 1, sun: 0, speed: 0 };
    if (space.telescope) return mood; // both feet on the ground
    if (!space.active) {
        const side = Math.min(starMap.size.width, starMap.size.height);
        const { ra, dec } = starMap.viewCenter;
        const forward = direction(ra, dec);
        for (const hole of BLACK_HOLES) {
            if (arsenal.eaten.has(hole.name)) continue;
            const share = objectRadius(hole, starMap.zoom) / side; // of the window that it fills
            const away = Math.acos(Math.min(1, dot(forward, direction(hole.ra, hole.dec)))) * starMap.zoom; // on the screen
            mood.hole = Math.max(mood.hole, smoothstep(0.06, 0.5, share) * (1 - smoothstep(0.4, 1.2, away)));
        }
        mood.clock = 1 + 0.25 * mood.hole;
        return mood;
    }
    const { position } = space.camera;
    for (const hole of HOLES) {
        if (arsenal.eaten.has(hole.name)) continue;
        const radii = Math.max(1.1, length(subtract(hole.position, position)) / hole.radius);
        const near = nearness(radii, 8, 2000);
        if (near <= mood.hole) continue;
        mood.hole = near;
        // Time runs slower near a black hole, so clocks far away seem to run fast
        mood.clock = 1 / Math.sqrt(1 - 1 / radii);
    }
    const sun = arsenal.eaten.has('Sun') ? null : space.body('Sun');
    if (sun) mood.sun = nearness(length(subtract(sun.position, position)) / sun.radius, 2, 90);
    if (space.speed > 0) mood.speed = nearness(space.nearest.distance / space.speed, 0.4, 60);
    return mood;
}

export class Sound {
    /** @param {StarMap} starMap */
    constructor(starMap) {
        this.map = starMap;
        this.ctx = null;
        this.settings = { ...DEFAULTS };
        try {
            Object.assign(this.settings, JSON.parse(localStorage.getItem(STORAGE_KEY)));
        } catch {
            // Without storage the sound starts out off
        }
        starMap.arsenal.listeners.push((event, shot) => this.hear(event, shot));
        document.addEventListener('visibilitychange', () => this.update());
        // Browsers only allow sound after a click or a key
        const begin = () => {
            if (this.settings.on && this.ctx?.state !== 'running') this.update();
        };
        for (const event of ['pointerup', 'keydown']) document.addEventListener(event, begin);
    }

    static get isPossible() {
        return typeof window.AudioContext === 'function';
    }

    /** Change settings: {on, volume, ambience, effects} */
    set(changes) {
        Object.assign(this.settings, changes);
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
        } catch {
            // Then they last for this visit only
        }
        this.update();
        this.onChange?.();
    }

    build() {
        const ctx = new window.AudioContext({ latencyHint: 'playback' });
        this.ctx = ctx;
        this.master = gainOf(ctx, 0, createLimiter(ctx));
        this.duck = gainOf(ctx, 1, this.master); // makes room for explosions
        this.ambience = new Ambience(ctx, this.duck);
        this.hall = createHall(ctx, 5);
        this.hall.connect(gainOf(ctx, 1.1, this.master));
        this.effects = null;
    }

    /** Bring what is heard in line with the settings and whether the page is visible */
    update() {
        const { on, volume, ambience } = this.settings;
        const isHeard = on && !document.hidden;
        if (!this.ctx) {
            if (!isHeard) return;
            this.build();
        }
        const { ctx } = this;
        clearTimeout(this.pause);
        if (isHeard && ctx.state !== 'running') ctx.resume();
        this.master.gain.setTargetAtTime(isHeard ? volume ** 2 : 0, ctx.currentTime, on ? 0.15 : 0.08);
        this.ambience.fade(ambience ? 0.8 : 0, 3);
        if (!isHeard) this.pause = setTimeout(() => ctx.suspend(), 500); // costs nothing while silent
        clearInterval(this.timer);
        this.timer = isHeard && ambience ? setInterval(() => this.ambience.follow(describeMood(this.map)), 100) : null;
    }

    /** Something happened in the arsenal */
    hear(event, shot) {
        if (event === 'fire') this.play(shot.weapon, this.map.animated ? shot.flight : 0.05);
        if (event === 'chain') this.play('chain', 0, shot.chain.at(-1).link);
        if (event === 'restore') {
            this.silence();
            this.play('restore');
        }
    }

    /**
     * Play a short sound
     * @param {string} name - One of EFFECTS
     * @param {number} [flight] - Seconds until a shot hits
     * @param {number} [step] - For sounds that rise when something happens many times in a row
     */
    play(name, flight = 0, step = undefined) {
        const { ctx, settings } = this;
        if (!ctx || !settings.on || !settings.effects || document.hidden) return;
        this.effects ??= gainOf(ctx, 0.8, this.master);
        const bus = gainOf(ctx, 1, this.effects);
        const wet = gainOf(ctx, 0.6, this.hall);
        const at = ctx.currentTime + 0.02;
        const seconds = EFFECTS[name](ctx, { dry: bus, wet }, at, flight, step);
        setTimeout(() => {
            bus.disconnect();
            wet.disconnect();
        }, (seconds + 1) * 1000);
        if (!flight) return;
        const { gain } = this.duck;
        gain.setTargetAtTime(0.25, at + flight - 0.05, 0.05);
        gain.setTargetAtTime(1, at + flight + 2.5, 1.2);
    }

    /** Stop the sounds of all shots */
    silence() {
        if (!this.effects) return;
        const old = this.effects;
        this.effects = null;
        old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
        setTimeout(() => old.disconnect(), 600);
    }
}

/**
 * Add the button, the key M and the settings
 * @param {StarMap} starMap
 * @param {Explore} explore
 * @param {...(Player|Challenges)} hosts - Get a button too, since they hide the row
 */
export function setupSound(starMap, explore, ...hosts) {
    const group = document.getElementById('soundSettings');
    if (!Sound.isPossible) {
        group?.remove();
        return null;
    }
    const sound = new Sound(starMap);
    const toggle = () => sound.set({ on: !sound.settings.on });
    const hint = 'Turn the sound on or off (M)';
    const buttons = [explore.add({ id: 'sound', label: 'Sound', hint, act: toggle })];
    for (const host of hosts) {
        const button = el('button.small.switch', { title: hint, 'aria-label': 'Sound', click: toggle }, icon('sound'));
        host.addButton(button);
        buttons.push(button);
    }
    starMap.onKeys.push((key) => {
        if (key !== 'm') return false;
        toggle();
        return true;
    });

    const volume = document.getElementById('soundVolume');
    const boxes = { on: document.getElementById('soundOn'), ambience: document.getElementById('soundAmbience'), effects: document.getElementById('soundEffects') };
    const show = () => {
        const { settings } = sound;
        for (const button of buttons) button.setAttribute('aria-pressed', String(settings.on));
        volume.value = Math.round(settings.volume * 100);
        for (const [name, box] of Object.entries(boxes)) box.checked = settings[name];
    };
    volume.addEventListener('input', () => sound.set({ volume: Number(volume.value) / 100, on: true }));
    for (const [name, box] of Object.entries(boxes)) box.addEventListener('change', () => sound.set({ [name]: box.checked }));
    sound.onChange = show;
    show();
    return sound;
}
