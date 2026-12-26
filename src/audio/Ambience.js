// The sound of being alone in space. It is not real, since sound does not travel through empty space.
// It follows the view: deeper and darker close to a black hole, a roar close to the Sun, wind while flying fast.
import { createHall, filterOf, gainOf, noiseBuffer, panOf, tone, warmthOf } from './Synth.js';

// Slow chords of the pad in Hz, low and never quite at rest. All of them share the drone on B flat.
const CHORDS = [
    [116.54, 138.59, 174.61, 277.18],
    [116.54, 146.83, 185.00, 220.00],
    [103.83, 123.47, 174.61, 246.94],
    [110.00, 138.59, 164.81, 233.08]
];
const CHORD_SECONDS = 19;
const DRONE = 58.27; // B flat, the note that NASA assigned to the sound waves around the black hole in Perseus, 55 octaves higher
const LOW = 330; // how far the drone opens, in Hz. Lower tones alone would be lost on small speakers
const FALLING = 6; // voices of the endless fall near a black hole

export class Ambience {
    /**
     * @param {BaseAudioContext} ctx
     * @param {AudioNode} output
     */
    constructor(ctx, output) {
        this.ctx = ctx;
        this.out = gainOf(ctx, 0, output);
        this.hall = createHall(ctx, 7);
        this.hall.connect(gainOf(ctx, 0.9, this.out));
        this.sources = [];
        this.chord = 0;
        this.nextChord = 0;
        this.nextCall = 0;
        this.nextTick = 0;
        this.fall = 0; // where the endless fall is, 0 to 1
        this.last = null;
        this.mood = { hole: 0, clock: 1, sun: 0, speed: 0 };
        this.build();
    }

    play(source) {
        source.start();
        this.sources.push(source);
        return source;
    }

    oscillator(type, frequency, detune, output) {
        const node = this.ctx.createOscillator();
        node.type = type;
        node.frequency.value = frequency;
        node.detune.value = detune;
        node.connect(output);
        return this.play(node);
    }

    noise(color, output) {
        const node = this.ctx.createBufferSource();
        node.buffer = noiseBuffer(this.ctx, color);
        node.loop = true;
        node.connect(output);
        return this.play(node);
    }

    /** A slow wave that moves a parameter up and down */
    sway(param, seconds, depth) {
        this.oscillator('sine', 1 / seconds, 0, gainOf(this.ctx, depth, param));
    }

    build() {
        const { ctx, out, hall } = this;

        // Drone: beating low tones behind a filter that breathes
        this.droneLevel = gainOf(ctx, 0.5, out, gainOf(ctx, 0.35, hall));
        this.droneFilter = filterOf(ctx, 'lowpass', LOW, 3, warmthOf(ctx, 1.6, this.droneLevel));
        this.sway(this.droneFilter.frequency, 23, 150);
        const drone = gainOf(ctx, 0.12, this.droneFilter);
        this.drones = [[1, -7], [1, 6], [1.5, 3], [0.5, 0], [2, -4]].map(([ratio, detune]) => this.oscillator('sawtooth', DRONE * ratio, detune, drone));
        const deep = gainOf(ctx, 0.12, out);
        this.sway(deep.gain, 11, 0.06);
        this.drones.push(this.oscillator('sine', DRONE / 2, 0, deep));

        // Solar wind
        const wind = gainOf(ctx, 0.09, out, gainOf(ctx, 0.6, hall));
        const windFilter = filterOf(ctx, 'bandpass', 480, 1.6, wind);
        this.sway(windFilter.frequency, 31, 260);
        this.sway(wind.gain, 17, 0.06);
        this.noise('white', windFilter);

        // Flying fast
        this.rush = gainOf(ctx, 0, out);
        this.rushFilter = filterOf(ctx, 'bandpass', 300, 0.8, this.rush);
        this.noise('white', this.rushFilter);

        // The Sun boils
        this.sunLevel = gainOf(ctx, 0, out);
        const boil = gainOf(ctx, 1, this.sunLevel);
        this.sway(boil.gain, 0.7, 0.25);
        this.sway(boil.gain, 1.9, 0.3);
        this.noise('brown', filterOf(ctx, 'lowpass', 900, 0.7, boil));

        // Black hole: a throbbing abyss, and tones that fall forever
        this.holeLevel = gainOf(ctx, 0, out, gainOf(ctx, 0.5, hall));
        const throb = gainOf(ctx, 0.45, warmthOf(ctx, 2.5, this.holeLevel));
        this.throb = this.oscillator('sine', 0.4, 0, gainOf(ctx, 0.25, throb.gain));
        this.oscillator('sine', 29.14, 0, throb);
        this.oscillator('triangle', 43.65, 0, gainOf(ctx, 0.5, throb));
        this.noise('brown', filterOf(ctx, 'lowpass', 130, 1, gainOf(ctx, 0.6, throb)));
        this.oscillator('sawtooth', DRONE, 9, filterOf(ctx, 'bandpass', 380, 1.2, gainOf(ctx, 0.9, throb))); // a growl on top
        this.falling = Array.from({ length: FALLING }, (_, i) => {
            const level = gainOf(ctx, 0, panOf(ctx, i % 2 ? 0.5 : -0.5, this.holeLevel));
            return { level, voice: this.oscillator('triangle', 60, i * 3, level) };
        });
    }

    /**
     * Follow the view. Called several times a second.
     * @param {Object} mood - {hole: 0 far from a black hole to 1 at its edge, clock: how much faster clocks far away seem to run there,
     *   sun: 0 to 1, speed: 0 to 1}
     */
    follow(mood) {
        const { ctx } = this;
        const now = ctx.currentTime;
        this.mood = mood;
        const { hole, sun, speed } = mood;
        const ease = (param, value, seconds = 0.4) => param.setTargetAtTime(value, now, seconds);
        ease(this.holeLevel.gain, 0.62 * hole ** 1.5);
        ease(this.throb.frequency, 0.35 + 1.5 * hole ** 2);
        ease(this.droneLevel.gain, 0.5 - 0.25 * hole);
        ease(this.droneFilter.frequency, LOW - 140 * hole + 120 * sun);
        for (const drone of this.drones) ease(drone.detune, -260 * hole ** 2, 1); // everything sinks
        ease(this.sunLevel.gain, 0.8 * sun ** 1.5);
        ease(this.rush.gain, 0.34 * speed ** 1.5, 0.25);
        ease(this.rushFilter.frequency, 220 + 1500 * speed ** 2, 0.25);

        const passed = Math.min(0.5, now - (this.last ?? now));
        this.last = now;
        this.fall = (this.fall + passed / (34 - 20 * hole)) % 1;
        this.falling.forEach(({ voice, level }, i) => {
            const at = (this.fall + i / FALLING) % 1; // from 5 octaves above to the bottom, loudest in the middle
            // A voice jumps back to the top while it can not be heard
            if (at < 0.04) voice.frequency.setValueAtTime(41 * 2 ** (5 * (1 - at)), now);
            else ease(voice.frequency, 41 * 2 ** (5 * (1 - at)), 0.1);
            ease(level.gain, 0.3 * Math.sin(Math.PI * at) ** 2, 0.1);
        });

        if (now >= this.nextChord) this.playChord(now);
        if (now >= this.nextCall) this.playCall(now);
        if (hole > 0.35) this.playTick(now);
        else this.nextTick = 0;
    }

    /** A chord that swells and fades while the next one begins */
    playChord(now) {
        const length = CHORD_SECONDS * 1.5;
        for (const [i, frequency] of CHORDS[this.chord].entries()) {
            for (const detune of [-8, 8]) {
                tone(this.ctx, panOf(this.ctx, (i % 2 ? 0.6 : -0.6) * Math.sign(detune), this.hall), {
                    type: 'sawtooth', at: now + 0.05, detune, pitch: [[0, frequency]],
                    level: [[0, 0.0005], [length * 0.3, 0.08], [length * 0.6, 0.08], [length, 0]], filter: { q: 1.5, sweep: [[0, 300], [length * 0.5, 1000], [length, 260]] }
                });
            }
        }
        this.chord = (this.chord + 1) % CHORDS.length;
        this.nextChord = now + CHORD_SECONDS;
    }

    /** Something far away in the dark: a groan, a howl or a knock */
    playCall(now) {
        const { ctx, hall } = this;
        const at = now + 0.1;
        const pick = Math.random();
        const place = panOf(ctx, Math.random() * 1.6 - 0.8, hall);
        if (pick < 0.4) {
            const base = 65 + Math.random() * 60;
            for (const ratio of [1, 1.06, 2.13]) {
                tone(ctx, place, { type: 'sawtooth', at, pitch: [[0, base * ratio], [2.2, base * ratio * 1.35], [5.5, base * ratio * 0.6]], level: [[0, 0.0005], [1.8, 0.3], [5.5, 0]], filter: { type: 'bandpass', q: 7, sweep: [[0, 180], [2.2, 620], [5.5, 140]] } });
            }
        } else if (pick < 0.75) {
            const base = 420 + Math.random() * 380;
            tone(ctx, place, { at, pitch: [[0, base], [1.4, base * 1.5], [4.5, base * 0.74]], level: [[0, 0.0005], [1.3, 0.16], [4.5, 0]] });
            tone(ctx, place, { at: at + 0.08, pitch: [[0, base * 1.01], [1.5, base * 1.49], [4.6, base * 0.75]], level: [[0, 0.0005], [1.4, 0.13], [4.6, 0]] });
        } else {
            for (let i = 0; i < 3; i++) {
                tone(ctx, warmthOf(ctx, 2, place), { at: at + i * (0.5 + Math.random() * 0.4), pitch: [[0, 90], [0.3, 41]], level: [[0, 0.5 / (i + 1)], [0.9, 0]] });
            }
        }
        this.nextCall = now + 9 + Math.random() * 16;
    }

    /** A clock far away, heard from where time runs slower. It ticks every 1.25 seconds out there. */
    playTick(now) {
        const { hole, clock } = this.mood;
        const pause = 1.25 / clock;
        if (!this.nextTick || this.nextTick < now - 1) this.nextTick = now + 0.1;
        while (this.nextTick < now + 0.3) {
            const loud = 0.4 * (hole - 0.35);
            tone(this.ctx, this.out, { at: this.nextTick, type: 'triangle', pitch: [[0, 2300], [0.02, 1500]], level: [[0, loud], [0.045, 0]] });
            tone(this.ctx, this.hall, { at: this.nextTick, pitch: [[0, 760]], level: [[0, loud], [0.12, 0]] });
            this.nextTick += pause;
        }
    }

    fade(level, seconds) {
        this.out.gain.setTargetAtTime(level, this.ctx.currentTime, seconds / 3);
    }
}
