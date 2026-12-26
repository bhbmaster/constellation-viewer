// Sounds of the sky weapons and other short sounds.
// Each function plans a sound: (ctx, {dry, wet}, at, flight, step). dry is heard directly, wet goes through the hall.
// The shot starts at the time at and hits after flight seconds, like the picture does. step counts what happens in a row.
import { bell, gainOf, noise, panOf, tone, warmthOf } from './Synth.js';

/** Both the direct sound and its echo */
const both = (ctx, { dry, wet }, echo = 0.5) => gainOf(ctx, 1, dry, gainOf(ctx, echo, wet));

/** A black hole opens, sucks everything in, and collapses */
function skyeater(ctx, out, at, flight) {
    const main = both(ctx, out, 0.55);
    const heavy = warmthOf(ctx, 2.2, main);
    const hit = at + flight;
    // Launch: a dull thump, then a whine that climbs until it hits
    tone(ctx, heavy, { at, pitch: [[0, 170], [0.35, 38]], level: [[0, 0.5], [0.5, 0]] });
    tone(ctx, main, { type: 'sawtooth', at, pitch: [[0, 70], [flight, 520]], level: [[0, 0], [flight * 0.9, 0.16], [flight, 0]], filter: { sweep: [[0, 200], [flight, 2600]], q: 6 } });
    // It opens: the bottom falls out
    tone(ctx, heavy, { at: hit, pitch: [[0, 120], [0.8, 31], [3.4, 24]], level: [[0, 0], [0.02, 0.6], [1.4, 0.32], [3.2, 0.2], [3.5, 0]] });
    tone(ctx, heavy, { type: 'triangle', at: hit, pitch: [[0, 180], [1, 46.5], [3.4, 36]], level: [[0, 0], [0.02, 0.3], [2, 0.15], [3.4, 0]] });
    // A growl that small speakers can play too
    for (const detune of [-20, 21]) {
        tone(ctx, main, { type: 'sawtooth', at: hit, detune, pitch: [[0, 233], [1, 87.3], [3.3, 58.3]], level: [[0, 0], [0.03, 0.34], [1.2, 0.2], [3.2, 0.26], [3.35, 0]], filter: { type: 'bandpass', q: 1.4, sweep: [[0, 1500], [1, 480], [3.2, 900]] } });
    }
    // Everything is dragged in, faster and faster
    noise(ctx, main, { at: hit + 0.1, level: [[0, 0.01], [1.4, 0.16], [2.4, 0.4], [3.05, 1.1], [3.12, 0]], filter: { type: 'bandpass', q: 1.8, sweep: [[0, 180], [2.2, 900], [3.1, 5200]] } });
    for (const [detune, side] of [[0, -0.8], [14, 0.8]]) {
        tone(ctx, panOf(ctx, side, main), {
            type: 'sawtooth', at: hit + 0.3, detune, pitch: [[0, 880], [2.8, 41]], level: [[0, 0], [0.5, 0.13], [2.6, 0.2], [2.8, 0]],
            filter: { q: 9, sweep: [[0, 2600], [2.8, 160]] }
        });
    }
    // Collapse: a crack, a blow, and then nothing
    const end = hit + 3.2;
    noise(ctx, main, { at: end, level: [[0, 0.7], [0.12, 0.1], [0.5, 0]], filter: { sweep: [[0, 9000], [0.4, 300]] } });
    tone(ctx, heavy, { at: end, pitch: [[0, 95], [0.5, 27]], level: [[0, 0.8], [0.7, 0.25], [2.2, 0]] });
    noise(ctx, main, { color: 'brown', at: end, level: [[0, 1.6], [0.5, 0.5], [2.4, 0]], filter: { sweep: [[0, 3000], [0.6, 700], [2.4, 120]] } });
    return flight + 5.6;
}

/** A torpedo whistles away and a star explodes */
function supernova(ctx, out, at, flight) {
    const main = both(ctx, out, 0.7);
    const heavy = warmthOf(ctx, 3, main);
    const hit = at + flight;
    noise(ctx, main, { at, level: [[0, 0.3], [0.25, 0.09], [flight, 0.02]], filter: { type: 'bandpass', q: 1.2, sweep: [[0, 3000], [flight, 700]] } });
    tone(ctx, main, { at, pitch: [[0, 1500], [flight, 240]], level: [[0, 0], [0.05, 0.07], [flight, 0.03]] });
    // The blast in three layers: crack, fire and pressure
    noise(ctx, main, { at: hit, level: [[0, 0.9], [0.09, 0.3], [0.4, 0]], filter: { type: 'highpass', sweep: [[0, 1800], [0.4, 900]] } });
    noise(ctx, main, { color: 'brown', at: hit, level: [[0, 0.02], [0.03, 1.3], [0.8, 0.6], [4.4, 0]], filter: { sweep: [[0, 6500], [0.7, 900], [4, 90]] } });
    tone(ctx, heavy, { at: hit, pitch: [[0, 150], [0.25, 58], [2.6, 25]], level: [[0, 0.02], [0.015, 1], [0.9, 0.55], [3.4, 0]] });
    // Embers crackle
    for (let i = 0; i < 16; i++) {
        const after = 0.5 + Math.random() ** 1.6 * 3;
        noise(ctx, panOf(ctx, Math.random() * 1.8 - 0.9, main), {
            at: hit + after, level: [[0, 0.16 * (1 - after / 4)], [0.03 + Math.random() * 0.05, 0]],
            filter: { type: 'bandpass', q: 5, sweep: [[0, 900 + Math.random() * 3800]] }
        });
    }
    // The nebula that stays behind glows
    for (const [i, frequency] of [116.5, 174.6, 233.1, 349.2].entries()) {
        tone(ctx, out.wet, { type: 'triangle', at: hit + 1.2, detune: i * 5 - 8, pitch: [[0, frequency]], level: [[0, 0], [1.6, 0.075], [4.6, 0]] });
    }
    return flight + 6;
}

/** A beam of gamma rays cuts from side to side */
function slicer(ctx, out, at, flight) {
    const main = gainOf(ctx, 1.9, both(ctx, out, 0.4));
    const hit = at + flight;
    tone(ctx, main, { type: 'square', at, pitch: [[0, 180], [flight, 3200]], level: [[0, 0], [0.03, 0.10], [flight, 0.05]], filter: { q: 4, sweep: [[0, 900], [flight, 7000]] } });
    // The beam moves along the cut
    const way = panOf(ctx, -0.9, main);
    way.pan.setValueAtTime(-0.9, hit);
    way.pan.linearRampToValueAtTime(0.9, hit + 1.15);
    const beam = gainOf(ctx, 1, way);
    const flutter = ctx.createOscillator(); // the buzz of high voltage
    flutter.type = 'sawtooth';
    flutter.frequency.setValueAtTime(48, hit);
    flutter.frequency.linearRampToValueAtTime(96, hit + 1.2);
    flutter.connect(gainOf(ctx, 0.7, beam.gain));
    flutter.start(hit);
    flutter.stop(hit + 1.4);
    for (const detune of [-18, 0, 17]) {
        tone(ctx, beam, { type: 'sawtooth', at: hit, detune, pitch: [[0, 1900], [0.12, 420], [1.15, 260]], level: [[0, 0.02], [0.01, 0.17], [1.05, 0.10], [1.25, 0]], filter: { q: 7, sweep: [[0, 8500], [0.3, 3400], [1.2, 900]] } });
    }
    noise(ctx, beam, { at: hit, level: [[0, 0.35], [0.1, 0.14], [1.1, 0.10], [1.25, 0]], filter: { type: 'highpass', sweep: [[0, 3500], [1.2, 6000]] } });
    // The sky rings like cut steel
    for (const [i, ratio] of [1, 1.414, 2.09, 2.76, 3.93].entries()) {
        tone(ctx, main, { at: hit + 0.05 + i * 0.012, pitch: [[0, 940 * ratio]], level: [[0, 0], [0.004, 0.085 / (1 + i * 0.4)], [2.6 / (1 + i * 0.3), 0]] });
    }
    tone(ctx, warmthOf(ctx, 2, main), { at: hit, pitch: [[0, 220], [0.4, 42]], level: [[0, 0.35], [0.7, 0]] });
    return flight + 3.4;
}

/** The sky is turned like water in a drain */
function twister(ctx, out, at, flight) {
    const main = both(ctx, out, 0.8);
    const hit = at + flight;
    tone(ctx, main, { at, pitch: [[0, 220], [flight, 660]], level: [[0, 0], [0.1, 0.10], [flight, 0.02]] });
    // Around the listener, faster in the middle of the twist
    const around = panOf(ctx, 0, main);
    const turn = ctx.createOscillator();
    turn.frequency.setValueAtTime(0.5, hit);
    turn.frequency.linearRampToValueAtTime(3.6, hit + 1.7);
    turn.frequency.linearRampToValueAtTime(0.4, hit + 3.9);
    turn.connect(gainOf(ctx, 0.95, around.pan));
    turn.start(hit);
    turn.stop(hit + 4.6);
    noise(ctx, around, { at: hit, level: [[0, 0.03], [1.5, 0.8], [4, 0]], filter: { type: 'bandpass', q: 2.4, sweep: [[0, 260], [1.7, 1900], [4, 180]] } });
    [146.8, 220, 277.2, 415.3, 622.3].forEach((frequency, i) => {
        tone(ctx, around, {
            type: 'triangle', at: hit, detune: i * 7, pitch: [[0, frequency], [1.7, frequency * 2.02], [4.2, frequency * 0.5]],
            level: [[0, 0], [0.7, 0.17], [2.4, 0.15], [4.3, 0]]
        });
    });
    tone(ctx, warmthOf(ctx, 2, main), { at: hit, pitch: [[0, 36], [1.7, 74], [4, 30]], level: [[0, 0], [0.4, 0.2], [3, 0.14], [4.2, 0]] });
    return flight + 6;
}

/** A seed falls, and stars light up one after the other */
function genesis(ctx, out, at, flight) {
    const main = gainOf(ctx, 2.6, both(ctx, out, 1));
    const hit = at + flight;
    tone(ctx, main, { at, pitch: [[0, 1320], [flight, 330]], level: [[0, 0], [0.06, 0.06], [flight, 0.02]] });
    tone(ctx, main, { at: hit, pitch: [[0, 98], [0.4, 65.4]], level: [[0, 0.4], [1.4, 0]] });
    const scale = [1, 1.125, 1.25, 1.5, 1.667, 2, 2.25, 2.5, 3, 3.333, 4]; // no two of these notes clash
    for (let i = 0; i < 20; i++) {
        const step = Math.min(scale.length - 1, Math.floor(i / 2 + Math.random() * 2));
        bell(ctx, panOf(ctx, Math.random() * 1.6 - 0.8, main), {
            at: hit + 0.15 + i * 0.15 + Math.random() * 0.06, frequency: 392 * scale[step], loudness: 0.075 * (1 - i / 32), seconds: 2.2
        });
    }
    for (const [i, frequency] of [130.8, 196, 261.6, 329.6, 392].entries()) {
        tone(ctx, main, { type: 'triangle', at: hit, detune: i * 6 - 12, pitch: [[0, frequency]], level: [[0, 0], [2.2, 0.075], [3.4, 0.055], [5.4, 0]] });
    }
    return flight + 6;
}

/** The sky comes back: a chord opens */
function restore(ctx, out, at) {
    const main = gainOf(ctx, 2.4, both(ctx, out, 1));
    [110, 164.8, 220, 277.2, 329.6, 440, 659.3].forEach((frequency, i) => tone(ctx, main, {
        type: i > 4 ? 'sine' : 'triangle', at, pitch: [[0, frequency * 0.5], [0.9, frequency]], detune: (i % 3 - 1) * 6,
        level: [[0, 0.003], [0.9, 0.085], [2.8, 0]]
    }));
    noise(ctx, main, { at, level: [[0, 0.003], [0.9, 0.12], [1.5, 0]], filter: { type: 'bandpass', q: 1, sweep: [[0, 400], [0.9, 6000]] } });
    bell(ctx, main, { at: at + 0.9, frequency: 880, loudness: 0.12 });
    return 3.5;
}

/** A quick shot that bursts a rock */
function breaker(ctx, out, at, flight) {
    const main = both(ctx, out, 0.35);
    const hit = at + flight;
    tone(ctx, main, { type: 'sawtooth', at, pitch: [[0, 1400], [flight, 180]], level: [[0, 0.16], [flight, 0]], filter: { q: 4, sweep: [[0, 5000], [flight, 700]] } });
    noise(ctx, main, { at: hit, level: [[0, 0.6], [0.08, 0.2], [0.35, 0]], filter: { type: 'bandpass', q: 1.2, sweep: [[0, 2600], [0.3, 500]] } });
    noise(ctx, main, { color: 'brown', at: hit, level: [[0, 0.9], [0.3, 0.3], [1.1, 0]], filter: { sweep: [[0, 2400], [1, 160]] } });
    tone(ctx, main, { at: hit, pitch: [[0, 130], [0.3, 42]], level: [[0, 0.6], [0.6, 0]] });
    return flight + 1.4;
}

/** The next star of a chain explodes. Each one sounds higher than the one before. */
function chain(ctx, out, at, flight, step = 1) {
    const main = both(ctx, out, 0.6);
    const note = 98 * Math.pow(2, [0, 3, 5, 7, 10][(step - 1) % 5] / 12 + Math.floor((step - 1) / 5));
    noise(ctx, main, { color: 'brown', at, level: [[0, 0.9], [0.3, 0.35], [1.5, 0]], filter: { sweep: [[0, 4200], [0.4, 700], [1.4, 100]] } });
    tone(ctx, main, { at, pitch: [[0, 140], [0.2, 48], [1, 30]], level: [[0, 0.6], [1.1, 0]] });
    for (const [ratio, loudness] of [[1, 0.2], [2, 0.12], [3.01, 0.05]]) {
        tone(ctx, main, { type: 'triangle', at, pitch: [[0, note * ratio]], level: [[0, 0], [0.015, loudness], [1.6, 0]] });
    }
    return 2;
}

/** Points. Higher with each one in a row. */
function point(ctx, out, at, flight, step = 1) {
    const main = both(ctx, out, 0.4);
    const note = 587.3 * Math.pow(2, [0, 2, 4, 7, 9][(step - 1) % 5] / 12 + Math.min(1, Math.floor((step - 1) / 5)));
    tone(ctx, main, { type: 'triangle', at, pitch: [[0, note]], level: [[0, 0], [0.005, 0.16], [0.09, 0]] });
    tone(ctx, main, { type: 'triangle', at: at + 0.07, pitch: [[0, note * 1.5]], level: [[0, 0], [0.005, 0.16], [0.35, 0]] });
    return 0.8;
}

/** A challenge is over: one chord for each star that was won, or a fall into the dark for none */
function finale(ctx, out, at, flight, step = 0) {
    const main = both(ctx, out, 0.8);
    if (!step) {
        for (const [i, frequency] of [220, 207.7, 155.6, 110].entries()) {
            tone(ctx, main, { type: 'sawtooth', at: at + i * 0.28, pitch: [[0, frequency], [1.2, frequency * 0.94]], level: [[0, 0], [0.04, 0.16], [1.3, 0]], filter: { sweep: [[0, 900], [1.2, 200]] } });
        }
        return 3;
    }
    [[293.7, 370, 440], [329.6, 415.3, 493.9], [440, 554.4, 659.3, 880]].slice(0, step).forEach((notes, i) => {
        for (const frequency of notes) {
            tone(ctx, main, { type: 'triangle', at: at + i * 0.32, pitch: [[0, frequency]], level: [[0, 0], [0.02, 0.13], [i === step - 1 ? 2.2 : 0.5, 0]] });
        }
        bell(ctx, main, { at: at + i * 0.32, frequency: notes.at(-1) * 2, loudness: 0.07 });
    });
    return 4;
}

/** A rock hits Earth */
function impact(ctx, out, at) {
    const main = both(ctx, out, 0.8);
    noise(ctx, main, { color: 'brown', at, level: [[0, 1.6], [0.5, 0.7], [2.8, 0]], filter: { sweep: [[0, 2600], [0.6, 500], [2.8, 70]] } });
    tone(ctx, main, { at, pitch: [[0, 110], [0.5, 34], [2.4, 24]], level: [[0, 1], [0.8, 0.5], [2.6, 0]] });
    for (const start of [0.25, 0.75]) {
        tone(ctx, main, { type: 'square', at: at + start, pitch: [[0, 392], [0.3, 311]], level: [[0, 0], [0.02, 0.07], [0.3, 0.05], [0.36, 0]], filter: { sweep: [[0, 1400], [0.3, 900]] } });
    }
    return 3.5;
}

export const EFFECTS = { skyeater, supernova, slicer, twister, genesis, breaker, chain, point, finale, impact, restore };
