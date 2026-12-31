// Plays something from beginning to end, with a title, captions and a timeline: an eclipse, or a guided tour.
// Meanwhile the panels are hidden. Closing it brings back what was on the screen before.
import { el } from '../utils/Dom.js';
import { MathUtils } from '../utils/MathUtils.js';

const SPEEDS = [1, 3, 0.25];
const STEPS = 1000; // of the slider

export class Player {
    /**
     * @param {StarMap} starMap
     * @param {Function} [share] - Opens the panel with the link to the view
     */
    constructor(starMap, share = null) {
        this.map = starMap;
        this.current = null;
        this.title = el('strong');
        this.caption = el('p', { 'aria-live': 'polite' });
        this.clock = el('span.clock');
        this.playButton = el('button.play', { click: () => this.toggle() });
        this.slider = el('input', {
            type: 'range', min: 0, max: STEPS, value: 0, 'aria-label': 'Position', input: () => this.seek(Number(this.slider.value) / STEPS),
            keydown: (event) => {
                const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
                if (!way || this.current?.kind !== 'tour') return;
                event.preventDefault(); // one step of the slider would stay at the same stop
                this.goTo(this.stop + way);
            }
        });
        this.marks = el('div.marks', { 'aria-hidden': 'true' });
        this.speedButton = el('button.speed', { title: 'Change the speed', click: () => this.changeSpeed() });
        this.back = el('button', { text: '‹', 'aria-label': 'Previous stop', click: () => this.goTo(this.stop - 1) });
        this.next = el('button', { text: '›', 'aria-label': 'Next stop', click: () => this.goTo(this.stop + 1) });
        this.panel = el('section.panel.player', { hidden: true, 'aria-label': 'Player' },
            el('header', {}, this.title, this.clock,
                share ? el('button.small', { text: 'Share', click: share }) : null,
                el('button.small', { text: 'Done', title: 'Go back to where you were (Escape)', click: () => this.close() })),
            this.caption,
            el('div.track', {}, this.back, this.playButton, this.next, el('div.rail', {}, this.marks, this.slider), this.speedButton));
        document.body.append(this.panel);
        starMap.onKeys.push(key => this.handleKey(key));
    }

    get isOpen() {
        return Boolean(this.current);
    }

    /** Add a button next to Share */
    addButton(button) {
        this.clock.after(button);
    }

    /**
     * Play an event. Time runs from start to end.
     * @param {Object} show - {title, from, to (ms), start (ms, where to begin), rate(time): how many times faster than real,
     *   caption(time), clock(time), marks: [{time, label}], onTime(time): optional, before each picture, onClose()}
     */
    playEvent(show) {
        const time = show.start ?? show.from;
        this.open({ ...show, kind: 'event', time });
        this.showTime(time);
    }

    /**
     * Play a tour from stop to stop
     * @param {Object} show - {title, stops: [{caption, name, seconds, go(): moves the camera and returns how long that takes in seconds,
     *   act(share, seconds): optional, called for each picture}], onClose()}
     */
    playTour(show) {
        this.open({ ...show, kind: 'tour', time: 0 });
        this.goTo(0);
    }

    open(show) {
        this.pause();
        this.map.stopKeys();
        // One show can follow another without going back in between
        const restore = this.current ? this.restore : this.map.keepView();
        this.current?.onClose?.();
        this.restore = restore;
        this.current = show;
        this.map.stopPlayback();
        this.stop = 0;
        this.speed = 1;
        this.speedButton.textContent = '1×';
        this.title.textContent = show.title;
        this.clock.textContent = '';
        for (const button of [this.back, this.next]) button.hidden = show.kind !== 'tour';
        const length = show.kind === 'tour' ? show.stops.length : show.to - show.from;
        const marks = show.kind === 'tour' ? show.stops.map(({ name }, i) => ({ time: i, label: name })) : (show.marks ?? []).map(({ time, label }) => ({ time: time - show.from, label }));
        this.marks.replaceChildren(...marks.map(({ time, label }) => el('i', { style: `left: ${(time / length * 100).toFixed(2)}%`, title: label })));
        this.panel.hidden = false;
        document.body.classList.add('has-player');
        this.play();
    }

    close() {
        if (!this.current) return;
        const { current, restore } = this;
        this.pause();
        this.current = null;
        this.panel.hidden = true;
        document.body.classList.remove('has-player');
        current.onClose?.();
        restore();
    }

    // ---------------------------------------------------------------- Running

    play() {
        const { current } = this;
        if (!current) return;
        if (this.position() >= 0.9999) { // begin again
            if (current.kind === 'tour') this.goTo(0);
            else this.showTime(current.from);
        }
        if (this.isPlaying) return;
        this.isPlaying = true;
        this.updateButton();
        let previous = null;
        const step = (now) => {
            if (!this.isPlaying) return;
            const seconds = previous === null ? 0 : Math.min((now - previous) / 1000, 0.25) * this.speed;
            previous = now;
            this.advance(seconds);
            this.request = requestAnimationFrame(step);
        };
        this.request = requestAnimationFrame(step);
    }

    pause() {
        cancelAnimationFrame(this.request);
        this.isPlaying = false;
        this.updateButton();
    }

    toggle() {
        if (this.isPlaying) this.pause();
        else this.play();
    }

    changeSpeed() {
        this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length];
        this.speedButton.textContent = `${String(this.speed).replace('0.25', '¼')}×`;
    }

    /** Go on by some seconds of watching */
    advance(seconds) {
        const { current } = this;
        if (current.kind === 'tour') {
            const { stops } = current;
            current.time += seconds;
            const stop = stops[this.stop];
            stop.act?.(Math.min(1, current.time / current.length), seconds);
            if (current.time >= current.length) {
                if (this.stop < stops.length - 1) this.goTo(this.stop + 1);
                else this.pause();
            }
            this.updateSlider();
            return;
        }
        const time = Math.min(current.to, current.time + seconds * 1000 * current.rate(current.time));
        this.showTime(time);
        if (time >= current.to) this.pause();
    }

    /** Share of the whole that is over, from 0 to 1 */
    position() {
        const { current } = this;
        if (current.kind === 'tour') {
            return (this.stop + Math.min(1, current.time / current.length)) / current.stops.length;
        }
        return (current.time - current.from) / (current.to - current.from);
    }

    /** Jump to a share of the whole */
    seek(share) {
        const { current } = this;
        if (current.kind === 'tour') this.goTo(Math.floor(share * current.stops.length));
        else this.showTime(current.from + share * (current.to - current.from));
    }

    showTime(time) {
        const { current } = this;
        current.time = time;
        current.onTime?.(time);
        this.map.setDate(new Date(time));
        this.write(current.caption?.(time) ?? '');
        const clock = current.clock?.(time) ?? '';
        if (this.clock.textContent !== clock) this.clock.textContent = clock;
        this.updateSlider();
    }

    goTo(index) {
        const { current } = this;
        this.stop = MathUtils.clamp(index, 0, current.stops.length - 1);
        current.time = 0;
        const stop = current.stops[this.stop];
        current.length = (stop.go?.() ?? 0) + stop.seconds;
        this.write(stop.caption);
        this.clock.textContent = `${this.stop + 1} of ${current.stops.length}`;
        this.updateSlider();
    }

    write(text) {
        if (this.caption.textContent !== text) this.caption.textContent = text;
    }

    updateSlider() {
        this.slider.value = Math.round(this.position() * STEPS);
        if (this.current.kind === 'tour') {
            this.back.disabled = this.stop === 0;
            this.next.disabled = this.stop === this.current.stops.length - 1;
        }
    }

    updateButton() {
        this.playButton.textContent = this.isPlaying ? '❚❚' : '▶';
        this.playButton.setAttribute('aria-label', this.isPlaying ? 'Pause' : 'Play');
    }

    handleKey(key) {
        if (!this.current) return false;
        const { kind } = this.current;
        if (key === ' ') this.toggle();
        else if (key === 'escape') this.close();
        else if (kind === 'tour' && (key === 'n' || key === 'enter')) this.goTo(this.stop + 1);
        else if (kind === 'tour' && (key === 'b' || key === 'backspace')) this.goTo(this.stop - 1);
        else return false;
        return true;
    }
}
