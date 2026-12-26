// Building blocks for sound. Everything is made from oscillators and noise, there are no recordings.
// The functions take any BaseAudioContext, so sounds can also be rendered faster than real time to check them.

const SILENT = 0.0001; // exponential ramps can not reach zero

const buffers = new WeakMap();

/** Noise of 4 seconds that can be looped. color: 'white', or 'brown' for a deep rumble */
export function noiseBuffer(ctx, color = 'white') {
    const known = buffers.get(ctx) ?? {};
    if (known[color]) return known[color];
    const { sampleRate } = ctx;
    const count = sampleRate * 4;
    const buffer = ctx.createBuffer(1, count, sampleRate);
    const data = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < count; i++) {
        const white = Math.random() * 2 - 1;
        low = (low + 0.02 * white) / 1.02;
        data[i] = color === 'brown' ? low * 3.5 : white;
    }
    // Blend the end into the start, so that the loop does not click
    const blend = Math.floor(sampleRate * 0.05);
    for (let i = 0; i < blend; i++) {
        const t = i / blend;
        data[count - blend + i] = data[count - blend + i] * (1 - t) + data[i] * t;
    }
    known[color] = buffer;
    buffers.set(ctx, known);
    return buffer;
}

/** Echo of a huge dark hall */
export function createHall(ctx, seconds = 6) {
    const count = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, count, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
        const data = buffer.getChannelData(channel);
        let low = 0;
        for (let i = 0; i < count; i++) {
            const t = i / count;
            // High tones die away first
            const open = 0.55 * Math.pow(1 - t, 3) + 0.03;
            low += (Math.random() * 2 - 1 - low) * open;
            data[i] = low * Math.pow(1 - t, 2.6) * Math.min(1, i / (ctx.sampleRate * 0.02));
        }
    }
    const hall = ctx.createConvolver();
    hall.buffer = buffer;
    return hall;
}

/**
 * Set a parameter along points in time
 * @param {AudioParam} param
 * @param {number} at - Start in seconds
 * @param {Array<Array<number>>} points - [seconds after the start, value]. Moves between them evenly in pitch or loudness
 */
export function shape(param, at, points) {
    points.forEach(([after, value], i) => {
        const safe = Math.max(SILENT, value);
        if (i) param.exponentialRampToValueAtTime(safe, at + after);
        else param.setValueAtTime(safe, at + after);
    });
}

export function gainOf(ctx, value, ...outputs) {
    const gain = ctx.createGain();
    gain.gain.value = value;
    for (const output of outputs) gain.connect(output);
    return gain;
}

export function filterOf(ctx, type, frequency, q, output) {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    if (output) filter.connect(output);
    return filter;
}

export function panOf(ctx, value, output) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = value;
    pan.connect(output);
    return pan;
}

/** Bend a signal softly at its peaks, which makes low tones audible on small speakers */
export function warmthOf(ctx, amount, output) {
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 512 - 1) * amount) / Math.tanh(amount);
    shaper.curve = curve;
    shaper.connect(output);
    return shaper;
}

/** The last stage: evens out loud passages and rounds off peaks, so that nothing ever crackles */
export function createLimiter(ctx) {
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) curve[i] = 0.92 * Math.tanh((i / 1024 - 1) * 2 / 0.92);
    shaper.curve = curve;
    shaper.connect(ctx.destination);
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.3;
    compressor.connect(gainOf(ctx, 0.5, shaper));
    return compressor;
}

/**
 * A tone
 * @param {Object} options - {type, at, pitch: points in Hz, level: points, detune, filter: {type, q, sweep: points in Hz}}
 * @returns {OscillatorNode}
 */
export function tone(ctx, output, { type = 'sine', at, pitch, level, detune = 0, filter }) {
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.detune.value = detune;
    shape(oscillator.frequency, at, pitch);
    connectVoice(ctx, oscillator, output, at, level, filter);
    oscillator.start(at);
    oscillator.stop(at + level.at(-1)[0] + 0.05);
    return oscillator;
}

/** Filtered noise. Options as for tone, without a pitch */
export function noise(ctx, output, { color = 'white', at, level, filter }) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(ctx, color);
    source.loop = true;
    connectVoice(ctx, source, output, at, level, filter);
    source.start(at, Math.random() * 3);
    source.stop(at + level.at(-1)[0] + 0.05);
    return source;
}

function connectVoice(ctx, source, output, at, level, filter) {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    shape(gain.gain, at, level);
    gain.connect(output);
    if (filter) {
        const node = filterOf(ctx, filter.type ?? 'lowpass', filter.sweep[0][1], filter.q ?? 0.7, gain);
        shape(node.frequency, at, filter.sweep);
        source.connect(node);
    } else source.connect(gain);
}

/** A bell: a tone whose overtones do not fit together */
export function bell(ctx, output, { at, frequency, loudness, seconds = 2.5 }) {
    [[1, 1], [2.76, 0.45], [5.4, 0.22], [8.93, 0.1]].forEach(([ratio, share], i) => tone(ctx, output, {
        at, pitch: [[0, frequency * ratio]], level: [[0, 0], [0.004, loudness * share], [seconds / (1 + i * 0.7), 0]]
    }));
}
