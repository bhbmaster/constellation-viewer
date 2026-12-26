import { Sound, describeMood } from '../audio/Sound.js';
import { Ambience } from '../audio/Ambience.js';
import { EFFECTS } from '../audio/effects.js';
import { WEAPONS } from '../space/Arsenal.js';
import { HOLES } from '../space/SpaceView.js';
import { BLACK_HOLES } from '../data/ConstellationData.js';
import { add } from '../utils/Vector.js';

/** Stands in for the audio of a browser, and complains about values that a real one refuses */
class FakeAudioContext {
    constructor() {
        this.sampleRate = 500;
        this.currentTime = 0;
        this.state = 'suspended';
        this.started = [];
        this.destination = this.node();
    }

    param() {
        const check = (...values) => values.forEach((value) => {
            if (!Number.isFinite(value)) throw new TypeError('not a finite number');
        });
        return {
            value: 0,
            setValueAtTime(value, at) { check(value, at); this.value = value; },
            linearRampToValueAtTime(value, at) { check(value, at); this.value = value; },
            exponentialRampToValueAtTime(value, at) {
                check(value, at);
                if (value <= 0) throw new RangeError('must be above zero');
            },
            setTargetAtTime(value, at, time) { check(value, at, time); this.value = value; }
        };
    }

    node(more) {
        const context = this;
        const made = { connect: jest.fn(), disconnect: jest.fn(), ...more };
        for (const name of ['gain', 'frequency', 'detune', 'Q', 'pan', 'threshold', 'ratio', 'attack', 'release']) made[name] = this.param();
        made.start = (at = 0) => context.started.push(at);
        made.stop = (at) => { made.stopsAt = at; };
        return made;
    }

    createBuffer(channels, count) {
        const data = Array.from({ length: channels }, () => new Float32Array(count));
        return { getChannelData: channel => data[channel] };
    }

    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
}
for (const name of ['Gain', 'BiquadFilter', 'StereoPanner', 'WaveShaper', 'Oscillator', 'BufferSource', 'Convolver', 'DynamicsCompressor']) {
    FakeAudioContext.prototype[`create${name}`] = function create() { return this.node(); };
}

const createMap = () => ({
    size: { width: 1200, height: 800 }, zoom: 1, viewCenter: { ra: 6, dec: 0 }, animated: true,
    arsenal: { listeners: [], eaten: new Set() },
    space: {
        active: false, telescope: null, camera: { position: [1, 0, 0] }, speed: 0, nearest: { distance: 1 },
        body: () => ({ position: [0, 0, 0], radius: 0.00465 })
    }
});

describe('effects', () => {
    test.each(Object.keys(EFFECTS))('%s starts on time and ends', (name) => {
        const ctx = new FakeAudioContext();
        const seconds = EFFECTS[name](ctx, { dry: ctx.node(), wet: ctx.node() }, 10, 1.1);
        expect(seconds).toBeGreaterThan(0.5);
        expect(seconds).toBeLessThan(9);
        expect(Math.min(...ctx.started)).toBeGreaterThanOrEqual(10);
    });

    test('every weapon has its own', () => {
        for (const weapon of Object.keys(WEAPONS)) expect(EFFECTS[weapon]).toBeInstanceOf(Function);
    });
});

describe('mood', () => {
    test('is calm on the map, and dark close to a black hole', () => {
        const map = createMap();
        expect(describeMood(map)).toEqual({ hole: 0, clock: 1, sun: 0, speed: 0 });
        const [hole] = BLACK_HOLES;
        map.viewCenter = { ra: hole.ra, dec: hole.dec };
        map.zoom = 40;
        expect(describeMood(map).hole).toBeGreaterThan(0.5);
        map.arsenal.eaten.add(hole.name);
        expect(describeMood(map).hole).toBeLessThan(0.5);
    });

    test('follows the camera through space', () => {
        const map = createMap();
        map.space.active = true;
        expect(describeMood(map)).toMatchObject({ hole: 0, sun: 0, speed: 0 });
        map.space.camera.position = [0.012, 0, 0];
        expect(describeMood(map).sun).toBeGreaterThan(0.9);
        const [hole] = HOLES;
        map.space.camera.position = add(hole.position, [hole.radius * 2, 0, 0]);
        map.space.speed = 2;
        const mood = describeMood(map);
        expect(mood.hole).toBe(1);
        expect(mood.clock).toBeCloseTo(Math.SQRT2, 2); // time runs 1.41 times slower at two radii
        expect(mood.speed).toBeGreaterThan(0.9);
        map.space.telescope = {};
        expect(describeMood(map).hole).toBe(0);
    });

    test('the clock near a black hole ticks faster than far from it', () => {
        const ticksIn = (clock) => {
            const ctx = new FakeAudioContext();
            const ambience = new Ambience(ctx, ctx.node());
            ambience.nextChord = Infinity;
            ambience.nextCall = Infinity;
            const { length } = ctx.started;
            for (; ctx.currentTime < 20; ctx.currentTime += 0.1) ambience.follow({ hole: 1, clock, sun: 0, speed: 0 });
            return (ctx.started.length - length) / 2;
        };
        expect(ticksIn(1)).toBeGreaterThan(14); // one every 1.25 seconds
        expect(ticksIn(1)).toBeLessThan(18);
        expect(ticksIn(2)).toBeGreaterThan(ticksIn(1) * 1.8);
    });
});

describe('switching', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        window.AudioContext = FakeAudioContext;
        localStorage.clear();
    });

    afterEach(() => {
        jest.useRealTimers();
        delete window.AudioContext;
        localStorage.clear();
    });

    test('is off at first, and remembers the choice', () => {
        const map = createMap();
        const sound = new Sound(map);
        map.arsenal.listeners[0]('fire', { weapon: 'skyeater', flight: 1.1 });
        expect(sound.ctx).toBeNull();
        sound.set({ on: true });
        expect(sound.ctx.state).toBe('running');
        const { length } = sound.ctx.started;
        map.arsenal.listeners[0]('fire', { weapon: 'skyeater', flight: 1.1 });
        expect(sound.ctx.started.length).toBeGreaterThan(length + 5);

        const next = new Sound(createMap());
        expect(next.settings.on).toBe(true);
        expect(next.ctx).toBeNull(); // waits for the first click
        document.dispatchEvent(new Event('pointerup'));
        expect(next.ctx.state).toBe('running');
        next.set({ on: false });
    });

    test('rests while it is off, and leaves out what is not wanted', () => {
        const map = createMap();
        const sound = new Sound(map);
        sound.set({ on: true, effects: false, ambience: false });
        const { length } = sound.ctx.started;
        sound.play('supernova', 1);
        jest.advanceTimersByTime(3000);
        expect(sound.ctx.started).toHaveLength(length);
        sound.set({ on: false });
        expect(sound.master.gain.value).toBe(0);
        jest.advanceTimersByTime(1000);
        expect(sound.ctx.state).toBe('suspended');
    });

    test('bringing back the sky stops the shots', () => {
        const map = createMap();
        const sound = new Sound(map);
        sound.set({ on: true });
        sound.play('supernova', 1);
        const { effects } = sound;
        map.arsenal.listeners[0]('restore');
        jest.advanceTimersByTime(1000);
        expect(effects.disconnect).toHaveBeenCalled();
        expect(sound.effects).not.toBe(effects);
    });
});
