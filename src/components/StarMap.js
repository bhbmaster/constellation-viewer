// Main star map rendering and interaction engine
import { BODIES, MOONS, SolarSystem } from './SolarSystem.js';
import { CoordinateUtils } from '../utils/CoordinateUtils.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { MathUtils } from '../utils/MathUtils.js';
import { CONSTANTS } from '../utils/Constants.js';
import { foldOptions, isSmall } from '../utils/Dom.js';
import { SkyRenderer } from '../graphics/SkyRenderer.js';
import { objectRadius } from '../graphics/sizes.js';
import { Help } from './Help.js';
import { formatPlace, loadHomeBase } from './HomeBase.js';
import { MapGlide } from './MapGlide.js';
import { KIND_NAMES, ObjectSearch } from './ObjectSearch.js';
import { SpaceView, placeOnBody } from '../space/SpaceView.js';
import { Satellites } from '../space/Satellites.js';
import { Arsenal } from '../space/Arsenal.js';
import { FIGURES, MOVING_STARS, findMovingStar, moveStars, starPosition } from '../data/StarMotion.js';
import { setupSettings } from './Settings.js';
import { LINK_OPTIONS } from '../utils/ViewLink.js';
import { altitudeOf, azimuthOf, nameOfWind, sightLine, standOn } from '../utils/Horizon.js';
import { PLACED_DEEP_SKY } from '../data/Distances.js';
import { SPINNING_STARS } from '../data/Wonders.js';
import { dragThreshold, listenForGestures, pick, readKey, readModifiers, readWheel } from '../utils/Pointing.js';
import { LIGHT_YEAR, PARSEC } from '../utils/Units.js';
import { add, direction, dot, length, mix, scale, subtract, toSky } from '../utils/Vector.js';
import { BLACK_HOLES, CONSTELLATIONS, DEEP_SKY_OBJECTS, STARS } from '../data/ConstellationData.js';

const TIME_UNITS = ['Year', 'Month', 'Day', 'Hour', 'Minute', 'Second'];
const MOVING_TYPES = ['sun', 'moon', 'planet'];
const FONT = '"Avenir Next", "Segoe UI", Inter, system-ui, sans-serif';
const ORBIT_REFRESH = 10 * 60 * 1000; // orbits change so slowly that one shape serves for this long (ms)
const AMBIENT_INTERVAL = 1000 / 31; // ms between frames when only stars twinkle
const MAPPED_DEEP_SKY = DEEP_SKY_OBJECTS.filter(({ spaceOnly }) => !spaceOnly); // the rest stands in the same place as something else

/** Whether a key press belongs to the focused part of the page rather than to the map */
function belongsToPage(target, key) {
    const tag = target?.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT' && target.type === 'range') return /^(arrow|page|home$|end$)/.test(key);
    if (tag === 'INPUT' && target.type !== 'checkbox') return true;
    return ['BUTTON', 'SUMMARY', 'A', 'INPUT'].includes(tag) && (key === ' ' || key === 'enter');
}

/**
 * Give the keys back to the map after a click on a button, a box, a slider or a menu. Otherwise Space would press the
 * button again, and the arrow keys would move the slider. Whoever comes there with the Tab key keeps them.
 */
function releaseFocus() {
    let isPointer = false;
    document.addEventListener('pointerdown', () => { isPointer = true; }, true);
    document.addEventListener('keydown', () => { isPointer = false; }, true);
    const release = selector => event => {
        const control = document.activeElement;
        if (isPointer && control?.matches(selector) && control.contains(event.target)) control.blur();
    };
    document.addEventListener('click', release('button, summary, a, [type=checkbox], [type=range]'));
    document.addEventListener('change', release('select'));
}

const setText = (id, text) => {
    const element = document.getElementById(id);
    if (element) element.textContent = text;
};

export class StarMap {
    constructor() {
        this.canvas = document.getElementById('starCanvas');
        if (!this.canvas) {
            throw new Error('Canvas element not found');
        }

        this.ctx = this.canvas.getContext('2d');
        if (!this.ctx) {
            throw new Error('2D context not supported');
        }

        this.sky = new SkyRenderer(document.getElementById('skyCanvas'), () => {
            const button = document.getElementById('spaceButton');
            if (button) button.hidden = !this.sky.available;
            this.requestRender();
        });
        this.solarSystem = new SolarSystem();
        this.glide = new MapGlide(this);
        this.scrolling = 'auto'; // what a wheel or a swipe does: 'auto', 'zoom' or 'move'
        this.orbits = new Map(); // shapes of orbits by name: {time, points}

        // View
        this.viewCenter = { ra: 12, dec: 0 }; // RA in hours, Dec in degrees
        this.zoom = 1.0;
        this.size = { width: 0, height: 0 }; // CSS pixels
        this.isDragging = false;

        // Time. While isLive is true the map follows the real clock.
        this.currentDate = new Date();
        this.isLive = true;
        this.selectedTimezone = 'local';

        // Playback
        this.isPlaying = false;
        this.playbackSpeed = 1; // seconds per real second
        this.playbackDirection = 1; // 1 for forward, -1 for reverse

        // Objects
        this.followingObject = null;
        this.selectedObject = null;

        for (const option of LINK_OPTIONS) this[option] = option !== 'showHorizon';
        this.homeBase = loadHomeBase(); // {name, latitude, longitude}
        this.offeredPlace = null; // clicked place on Earth that can become the home base

        this.renderRequest = null;
        this.listeners = []; // called when the time or the home base changes
        this.onTap = null; // called with {x, y} for each click on the sky; true means that it was used
        this.challenge = null; // the challenge that is played: see Challenges.js
        this.onKeys = []; // called for keys the map does not use itself; true means the key was used
        this.labels = [];
        this.scene = null; // what the sky renderer drew last
        this.flight = null; // running camera move
        this.meteor = null;
        this.animated = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        this.satellites = new Satellites(() => {
            this.systemTime = null;
            this.space.time = null;
            this.updateDisplay();
        });
        this.arsenal = new Arsenal(this);
        this.space = new SpaceView(this);
        this.resizeCanvas();
        window.addEventListener('resize', () => {
            this.resizeCanvas();
            this.updateObjectInfo();
        });
        this.setupPointerEvents();
        this.setupKeyboardEvents();
        this.setupControlEvents();
        this.setupTimeControls();
        this.setupPlaybackControls();
        this.updateDisplay();

        setInterval(() => this.tickClock(), 1000);
        if (this.sky.available) requestAnimationFrame(now => this.animateSky(now));
    }

    // ---------------------------------------------------------------- View

    /**
     * Fit the canvas to the window at the screen's full resolution
     */
    resizeCanvas() {
        this.setSize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
        this.render();
    }

    /** Draw at a size in CSS pixels, with `ratio` real pixels for each of them */
    setSize(width, height, ratio) {
        this.ratio = ratio;
        this.size = { width, height };
        this.canvas.width = Math.round(this.size.width * ratio);
        this.canvas.height = Math.round(this.size.height * ratio);
        // Draw in CSS pixels; the browser canvas holds more pixels on high density screens
        this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    /**
     * Draw the current view at any size
     * @param {Object} options - {width, height (real pixels), names, lines (whether to draw them)}
     * @returns {Promise<HTMLCanvasElement>} The picture
     */
    async takePicture({ width, height, names, lines }) {
        const { sky, canvas } = this;
        const wanted = { showConstellations: lines, showGrid: lines, showOrbits: lines };
        let before = {};
        // Keep texts and glows as large as on this screen, unless it is tiny
        const ratio = Math.min(width, height) / Math.max(640, Math.min(window.innerWidth, window.innerHeight));
        const draw = () => {
            before = Object.fromEntries(Object.keys(wanted).map(name => [name, this[name]]));
            for (const name of Object.keys(wanted)) this[name] = before[name] && wanted[name];
            this.withoutNames = !names;
            sky.isExact = true;
            this.setSize(width / ratio, height / ratio, ratio);
            this.render();
            if (sky.available && (sky.canvas.width !== width || sky.isLost)) throw new Error('The graphics hardware gave up');
        };
        const restore = () => {
            Object.assign(this, before);
            before = {}; // the options can change while the maps load
            this.withoutNames = false;
            sky.isExact = false;
            this.resizeCanvas();
        };
        try {
            draw(); // asks for the sharpest maps
            restore();
            await sky.whenLoaded(6000);
            draw();
            const picture = document.createElement('canvas');
            picture.width = width;
            picture.height = height;
            const ctx = picture.getContext('2d');
            if (sky.available) ctx.drawImage(sky.canvas, 0, 0, width, height);
            ctx.drawImage(canvas, 0, 0, width, height);
            return picture;
        } finally {
            restore();
        }
    }

    /**
     * Convert RA/Dec to screen coordinates
     * @returns {Object|null} Screen coordinates {x, y} or null if behind viewer
     */
    skyToScreen(ra, dec) {
        return CoordinateUtils.skyToScreen(ra, dec, this.viewCenter, this.zoom, this.size);
    }

    /**
     * Convert screen coordinates to RA/Dec
     * @returns {Object} Sky coordinates {ra, dec, visible}
     */
    screenToSky(x, y) {
        return CoordinateUtils.screenToSky(x, y, this.viewCenter, this.zoom, this.size);
    }

    /**
     * Pan by a distance on screen, so the sky moves with the pointer
     */
    panBy(dx, dy) {
        this.flight = null;
        const degreesPerPixel = 2 * MathUtils.radToDeg(1) / CoordinateUtils.getScale(this.zoom, this.size);
        // RA lines converge at the poles, so the same distance covers more RA there
        const cosDec = Math.max(0.15, Math.cos(MathUtils.degToRad(this.viewCenter.dec)));
        this.viewCenter = {
            ra: CoordinateUtils.normalizeRA(this.viewCenter.ra + dx * degreesPerPixel / 15 / cosDec),
            dec: CoordinateUtils.clampDec(this.viewCenter.dec + dy * degreesPerPixel)
        };
        this.requestRender();
    }

    /**
     * Zoom while keeping the sky under a screen point roughly in place
     */
    zoomAt(factor, x = this.size.width / 2, y = this.size.height / 2) {
        this.flight = null;
        const before = this.screenToSky(x, y);
        const { ZOOM_MIN, ZOOM_MAX } = CONSTANTS.INTERACTION;
        this.zoom = MathUtils.clamp(this.zoom * factor, ZOOM_MIN, ZOOM_MAX);

        if (!this.followingObject && before.visible) {
            const after = this.skyToScreen(before.ra, before.dec);
            if (after) this.panBy(x - after.x, y - after.y);
        }
        this.requestRender();
    }

    // ---------------------------------------------------------------- Input

    /**
     * Mouse, trackpad, touch and pen: drag or swipe to pan, pinch or wheel to zoom,
     * click to identify, double-click or double-tap to follow an object or to zoom in
     */
    setupPointerEvents() {
        const pointers = new Map();
        let start = null; // where a pointer went down, as long as it has not moved: {x, y, isClick}
        let lastClick = null;
        let pinchDistance = 0;

        const measurePinch = () => {
            const [a, b] = [...pointers.values()];
            return { distance: CoordinateUtils.distance(a, b), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        };

        this.canvas.addEventListener('pointerdown', (e) => {
            if (e.button > 0 || this.space.active) return;
            // Keep receiving events when the pointer leaves the canvas or window mid-drag
            this.canvas.setPointerCapture?.(e.pointerId);
            document.activeElement?.blur?.();
            this.glide.stop();
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pointers.size === 1) {
                start = { x: e.clientX, y: e.clientY, isClick: true };
            } else {
                start = null; // a pinch never counts as a click
                pinchDistance = measurePinch().distance;
            }
        });

        this.canvas.addEventListener('pointermove', (e) => {
            if (this.space.active) return;
            const point = { x: e.clientX, y: e.clientY };
            const previous = pointers.get(e.pointerId);
            if (!previous) {
                this.showCoordinates(point);
                return;
            }

            if (pointers.size === 1) {
                if (start && CoordinateUtils.distance(start, point) < dragThreshold(e)) return;
                if (start) {
                    start = null;
                    this.isDragging = true;
                    this.canvas.style.cursor = 'grabbing';
                    if (this.followingObject) this.unfollowObject(); // otherwise the view snaps back
                }
                this.panBy(point.x - previous.x, point.y - previous.y);
                this.glide.track(point.x - previous.x, point.y - previous.y, performance.now());
            }
            pointers.set(e.pointerId, point);

            if (pointers.size === 2) {
                const pinch = measurePinch();
                if (pinchDistance > 0) this.zoomAt(pinch.distance / pinchDistance, pinch.x, pinch.y);
                pinchDistance = pinch.distance;
            }
        });

        /** Returns whether it was a click */
        const release = (e) => {
            const isClick = pointers.delete(e.pointerId) && Boolean(start?.isClick);
            const [left] = pointers.values();
            // The finger that is left after a pinch starts a new drag, but it is no click
            start = pointers.size === 1 ? { ...left, isClick: false } : null;
            pinchDistance = 0;
            if (!left) {
                if (this.isDragging) this.glide.letGo(performance.now());
                this.isDragging = false;
                this.canvas.style.cursor = CONSTANTS.CANVAS.CURSOR;
            }
            return isClick;
        };

        this.canvas.addEventListener('pointerup', (e) => {
            if (!release(e) || this.space.active) return;
            const click = { x: e.clientX, y: e.clientY, time: Date.now() };
            if (this.revealPanels() || this.onTap?.(click)) return;
            const { DOUBLE_CLICK_TIME, MAX_CLICK_DISTANCE } = CONSTANTS.INTERACTION;
            const object = this.findObjectAt(click.x, click.y);
            if (object) foldOptions();
            if (lastClick && click.time - lastClick.time < DOUBLE_CLICK_TIME &&
                CoordinateUtils.distance(lastClick, click) < MAX_CLICK_DISTANCE) {
                lastClick = null;
                if (object) this.followObject(object);
                else this.glide.zoomBy(e.altKey ? 0.5 : 2, click.x, click.y);
            } else {
                lastClick = click;
                this.selectObject(object);
            }
        });
        this.canvas.addEventListener('pointercancel', release);

        this.canvas.addEventListener('wheel', (e) => {
            if (this.space.active) return;
            e.preventDefault();
            const { ZOOM_STEP } = CONSTANTS.INTERACTION;
            const { command, shift, option } = readModifiers(e);
            const { kind, x, y, notches } = readWheel(e, this.scrolling);
            if (kind === 'pinch') {
                this.zoomAt(Math.exp(-y * 0.012), e.clientX, e.clientY);
            } else if ((kind === 'swipe' && !command) || shift) {
                if (this.followingObject) this.unfollowObject();
                this.panBy(...(kind === 'swipe' ? [-x, -y] : [(x ? -Math.sign(x) : -notches) * 60, 0]));
            } else if (kind === 'swipe') {
                this.zoomAt(Math.exp(-y * 0.006), e.clientX, e.clientY);
            } else if (y) {
                const step = option ? 1 + (ZOOM_STEP - 1) / 4 : ZOOM_STEP;
                this.zoomAt(Math.pow(step, -notches), e.clientX, e.clientY);
            }
        }, { passive: false });
        listenForGestures(this.canvas, ({ zoom, turn, x, y }) => {
            if (pointers.size || this.space.pointers.size) return; // fingers on a screen, which count already
            if (this.space.active) this.space.pinch(zoom, turn);
            else this.zoomAt(zoom, x, y);
        });
    }

    /** A tap that brings the controls back must not also change the selection. */
    revealPanels() {
        if (this.discover?.contextOpen?.()) return true;
        if (!document.body.classList.contains('no-panels')) return false;
        document.body.classList.remove('no-panels');
        return true;
    }

    /**
     * Show the sky position under the pointer
     */
    showCoordinates({ x, y }) {
        const { ra, dec, visible } = this.screenToSky(x, y);
        setText('mouseCoords', visible ? CoordinateUtils.format(ra, dec) : '');
    }

    /**
     * Setup keyboard events
     */
    setupKeyboardEvents() {
        releaseFocus();
        document.addEventListener('keydown', (e) => {
            if (document.querySelector('dialog[open]')) return;
            if (e.key === 'Meta') this.stopKeys(); // a Mac does not report letting go of keys while Command is down
            const key = readKey(e);
            if (e.ctrlKey || e.metaKey || belongsToPage(e.target, key)) return;
            if (this.help.isOpen) {
                // The other keys scroll the text
                if (key === 'escape' || key === '?') this.help.toggle(false);
                return;
            }

            if (this.space.active ? this.space.keyDown(key, readModifiers(e), e.repeat) : this.glide.press(key, readModifiers(e))) {
                e.preventDefault();
                return;
            }
            if (e.altKey) return;
            if (e.repeat && !['+', '=', '-', 'x'].includes(key)) return; // held down: once is enough

            if (this.onKeys.some(listener => listener(key))) return;
            switch (key) {
                case 'i':
                    document.getElementById('detailsButton')?.click();
                    break;
                case ',':
                    document.getElementById('settingsButton')?.click();
                    break;
                case 'l':
                    document.getElementById('nightMode')?.click();
                    break;
                case 'g':
                    this.toggleSpace();
                    break;
                case 'u':
                    this.unfollowObject();
                    break;
                case '?':
                    this.help.toggle(true);
                    break;
                case 'escape':
                    this.unfollowObject();
                    break;
                case '+':
                case '=':
                    this.glide.zoomBy(1.35);
                    break;
                case '0':
                    if (!this.space.active) this.glide.zoomTo(1);
                    break;
                case 'z':
                    this.zoomToObject();
                    break;
                case '-':
                    this.glide.zoomBy(1 / 1.35);
                    break;
                case ' ':
                    e.preventDefault();
                    this.togglePlayback();
                    break;
            }
        });
        document.addEventListener('keyup', (e) => {
            const key = readKey(e);
            this.glide.release(key);
            this.space.keyUp(key);
        });
        window.addEventListener('blur', () => this.stopKeys());
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.stopKeys();
        });
    }

    /** Forget which keys are held */
    stopKeys() {
        this.glide.pressed.clear();
        this.space.pressed.clear();
        this.space.cruise.stop();
    }

    /**
     * Setup control panel events
     */
    setupControlEvents() {
        setupSettings(this);
        document.getElementById('zoomToObject')?.addEventListener('click', () => this.zoomToObject());

        document.getElementById('setHomeBase')?.addEventListener('click', () => this.setHomeBase(this.offeredPlace));
        document.getElementById('spaceButton')?.addEventListener('click', () => {
            foldOptions();
            this.toggleSpace();
        });
        this.updateSpaceControls();

        this.help = new Help(this);
    }

    /**
     * Setup time control events
     */
    setupTimeControls() {
        for (const unit of TIME_UNITS) {
            for (const [prefix, amount] of [['prev', -1], ['next', 1]]) {
                document.getElementById(prefix + unit)?.addEventListener('click', () => {
                    this.setDate(TimeUtils.shift(
                        this.currentDate, unit.toLowerCase(), amount, this.selectedTimezone
                    ));
                });
            }
        }

        document.getElementById('resetToNow')?.addEventListener('click', () => {
            this.stopPlayback();
            this.setDate(new Date(), true);
        });

        const dateInput = document.getElementById('dateInput');
        const timeInput = document.getElementById('timeInput');
        const readInputs = () => {
            const date = TimeUtils.fromInputValues(dateInput.value, timeInput.value, this.selectedTimezone);
            if (date) this.setDate(date);
        };
        dateInput?.addEventListener('change', readInputs);
        timeInput?.addEventListener('change', readInputs);
    }

    /**
     * Setup playback control events
     */
    setupPlaybackControls() {
        const selectedSpeed = () => Number(document.getElementById('speedSelect')?.value ?? 1);
        const play = (id, direction, multiplier) => {
            document.getElementById(id)?.addEventListener('click', () => {
                this.playbackDirection = direction;
                this.playbackSpeed = selectedSpeed() * multiplier;
                this.startPlayback();
            });
        };
        play('fastRewind', -1, 10);
        play('rewind', -1, 1);
        play('fastForward', 1, 10);

        document.getElementById('playPause')?.addEventListener('click', () => this.togglePlayback());
        document.getElementById('speedSelect')?.addEventListener('change', () => {
            this.playbackSpeed = selectedSpeed();
            this.updateSpeedDisplay();
        });
    }

    // ---------------------------------------------------------------- Time

    /**
     * Set the time shown on the map
     * @param {Date} date - New time
     * @param {boolean} live - Whether to keep following the real clock from here
     */
    setDate(date, live = false) {
        this.currentDate = date;
        this.isLive = live;
        this.updateDisplay();
        for (const listener of this.listeners) listener();
    }

    /**
     * Advance to the current time while the map is live
     */
    tickClock() {
        if (this.isLive && !this.isPlaying && !document.hidden) {
            this.setDate(new Date(), true);
        }
    }

    /**
     * Toggle playback state
     */
    togglePlayback() {
        if (this.isPlaying) {
            this.stopPlayback();
        } else {
            this.playbackDirection = 1;
            this.playbackSpeed = Number(document.getElementById('speedSelect')?.value ?? 1);
            this.startPlayback();
        }
    }

    /**
     * Start playback. Runs on animation frames, so it pauses by itself in a hidden tab.
     */
    startPlayback() {
        this.updateSpeedDisplay();
        if (this.isPlaying) return; // the running loop picks up the new speed

        this.isPlaying = true;
        this.updatePlayButton();
        let previous = null;
        let fraction = 0; // Date keeps whole milliseconds, so carry the rest to the next frame

        const step = (now) => {
            if (!this.isPlaying) return;
            // Cap the gap so returning to the tab does not jump years ahead
            const seconds = previous === null ? 0 : Math.min((now - previous) / 1000, 0.25);
            previous = now;

            const target = this.currentDate.getTime() + fraction +
                seconds * 1000 * this.playbackSpeed * this.playbackDirection;
            fraction = target - Math.floor(target);
            const date = TimeUtils.clamp(new Date(Math.floor(target)));
            this.setDate(date);
            if (date.getTime() !== Math.floor(target)) {
                this.stopPlayback(); // reached the end of the supported range
                return;
            }
            this.playbackRequest = requestAnimationFrame(step);
        };
        this.playbackRequest = requestAnimationFrame(step);
    }

    /**
     * Stop playback
     */
    stopPlayback() {
        cancelAnimationFrame(this.playbackRequest);
        this.isPlaying = false;
        this.updatePlayButton();
    }

    // ---------------------------------------------------------------- Panels

    /**
     * Update every panel and redraw
     */
    updateDisplay() {
        this.forgetLost();
        this.updateTimeInputs();
        setText('currentDateTime', TimeUtils.formatTime(this.currentDate, this.selectedTimezone));
        setText('liveStatus', this.isLive ? '● Live' : '');
        this.updateObjectInfo();
        this.updateSpeedDisplay();
        this.updateFollowingView();
        this.requestRender();
    }

    /**
     * Update time input fields, unless the user is editing one of them
     */
    updateTimeInputs() {
        const dateInput = document.getElementById('dateInput');
        const timeInput = document.getElementById('timeInput');
        if (!dateInput || !timeInput) return;
        if ([dateInput, timeInput].includes(document.activeElement)) return;

        const { date, time } = TimeUtils.toInputValues(this.currentDate, this.selectedTimezone);
        dateInput.value = date;
        timeInput.value = time;
    }

    /**
     * Describe the selected and followed objects
     */
    updateObjectInfo() {
        this.onUpdate?.();
        const object = this.selectedObject;
        let details = '';
        const position = object && !this.space.active && object.name !== 'Earth' && this.locate(object);
        this.updateBearing(position);
        if (object) {
            const magnitude = object.magnitude ?? object.mag;
            details = [
                object.name || 'Unnamed star',
                object.type !== object.name?.toLowerCase() && [KIND_NAMES[object.type] ?? object.type, object.constellation && `in ${object.constellation}`]
                    .filter(Boolean).join(' '),
                // On phones the story lives in Details so the panel stays clear of the target.
                !isSmall() && (object.note ?? (object.type === 'star' && SPINNING_STARS[object.name]?.note)),
                magnitude !== undefined && !MOVING_TYPES.includes(object.type) && `Magnitude ${magnitude.toFixed(1)}`,
                position && CoordinateUtils.format(position.ra, position.dec)
            ].filter(Boolean).join('\n');
        }
        setText('selectedObject', details);
        if (object !== this.displayedObject) {
            this.displayedObject = object;
            const info = document.querySelector('.info-text');
            if (info) info.scrollTop = 0;
            if (object && this.animated) {
                document.getElementById('selectedObject')?.animate?.(
                    [{ opacity: 0.4, transform: 'translateY(-3px)' }, { opacity: 1, transform: 'none' }],
                    { duration: 180, easing: 'ease-out' });
            }
        }
        const actions = document.querySelector('.object-actions');
        if (actions) actions.hidden = !object;
        const zoomButton = document.getElementById('zoomToObject');
        if (zoomButton) {
            zoomButton.hidden = !object;
            zoomButton.textContent = this.space.active ? 'Fly there' : 'Zoom in';
        }
        setText('followingObject', this.followingObject ? `Following: ${this.followingObject.name || 'star'}` : '');
        this.observatory?.record();
        this.weather?.sync();
    }

    /** True bearing and geometric height from home, including the Moon's near-field parallax. */
    updateBearing(position) {
        const dial = document.getElementById('bearing');
        if (!dial) return;
        dial.hidden = !position || !Number.isFinite(position.ra) || !Number.isFinite(position.dec);
        if (dial.hidden) return;
        const stand = standOn(this.homeBase, this.currentDate);
        const { name } = this.selectedObject;
        const way = BODIES[name] ? sightLine(this.solarSystem, name, this.currentDate, stand) : direction(position.ra, position.dec);
        const azimuth = azimuthOf(way, stand);
        const altitude = altitudeOf(way, stand);
        const vertical = Math.abs(altitude) > 89.95;
        const needle = document.getElementById('needle');
        needle.style.visibility = vertical ? 'hidden' : 'visible';
        needle.setAttribute('transform', `rotate(${azimuth} 20 20)`);
        setText('bearingPlace', this.homeBase.name);
        setText('bearingDirection', vertical ? (altitude > 0 ? 'Straight up' : 'Straight down')
            : `${Math.round(azimuth) % 360}° ${nameOfWind(azimuth)}`);
        setText('bearingAltitude', `${Math.abs(altitude).toFixed(1)}° ${altitude < 0 ? 'below' : 'above'} horizon`);
    }

    /**
     * Update speed display
     */
    updateSpeedDisplay() {
        const speed = this.playbackSpeed;
        const direction = this.playbackDirection === 1 ? '' : 'Reverse ';
        const units = [
            [31556952, 'yr'], [2629746, 'mo'], [604800, 'wk'], [86400, 'day'], [3600, 'hr'], [60, 'min']
        ];
        const unit = units.find(([seconds]) => speed >= seconds);
        const text = unit ? `${Math.round(speed / unit[0]).toLocaleString('en-US')} ${unit[1]}/sec` : `${speed}x`;
        setText('timeAcceleration', `Speed: ${direction}${text}`);
    }

    updatePlayButton() {
        const button = document.getElementById('playPause');
        if (!button) return;
        button.textContent = this.isPlaying ? '⏸' : '▶';
        button.setAttribute('aria-label', this.isPlaying ? 'Pause' : 'Play');
    }

    // ---------------------------------------------------------------- Objects

    /**
     * Current position of any object
     * @param {Object} object - Something with a type and either a ra/dec or a solar system name
     * @returns {Object|null} {ra, dec}, or null for a satellite far from the day of its orbit
     */
    locate(object) {
        const { type, name } = object;
        if (type === 'satellite') return this.satellites.seenFrom(name, this.homeBase, this.currentDate);
        if (MOVING_TYPES.includes(type)) return this.solarSystem.getPosition(name, this.currentDate);
        // What was found or clicked is a copy with the position of that time, and stars move on
        if (type === 'star') {
            const entry = findMovingStar(object);
            return entry ? toSky(this.arsenal.bend(scale(starPosition(entry, this.years()), PARSEC))) : object;
        }
        if (type === 'constellation') {
            moveStars(this.years());
            return CONSTELLATIONS.find(constellation => constellation.name === name) ?? object;
        }
        return this.arsenal.clouds.find(cloud => cloud.name === name) ?? object;
    }

    /**
     * Find the drawn object that a click at a screen point means
     * @returns {Object|null} The object, or null when nothing is near
     */
    findObjectAt(x, y) {
        const project = CoordinateUtils.createProjector(this.viewCenter, this.zoom, this.size);
        const mark = (list, getRadius, type) => list.flatMap((object) => {
            const at = project(object.ra, object.dec);
            return at ? [{ object: { ...object, type: type ?? object.type }, x: at.x, y: at.y, pixels: getRadius(object) }] : [];
        });
        const measure = object => objectRadius(object, this.zoom);
        const { stars, deepSky, blackHoles } = this.objects;

        const bodies = mark(this.visibleBodies(), measure);
        const holes = this.showDeepSky ? mark(blackHoles, measure) : [];
        const satellites = mark(this.satellites.isOn ? this.passing ?? [] : [], () => 3);
        const far = [...mark(stars, star => MathUtils.getStarSize(star.mag), 'star'), ...(this.showDeepSky ? mark(deepSky, measure) : [])];
        // What stands behind a planet or a black hole cannot be seen
        const isHidden = (at, covers) => covers.some(cover => CoordinateUtils.distance(at, cover) < cover.pixels);
        const seen = [
            ...bodies, ...satellites, ...holes.filter(at => !isHidden(at, bodies)), ...far.filter(at => !isHidden(at, [...bodies, ...holes]))
        ];
        const chosen = pick(seen, x, y);
        // The small-moon preference in pick can favor a faint neighbor even
        // when a tap lands exactly on a bright star in a crowded field.
        if (chosen?.object.type === 'star') {
            let nearest = 1.5;
            let center;
            for (const mark of seen) {
                if (mark.object.type !== 'star') continue;
                const distance = Math.hypot(mark.x - x, mark.y - y);
                if (distance < nearest) {
                    nearest = distance;
                    center = mark;
                }
            }
            if (center) return center.object;
        }
        const edge = chosen ? Math.hypot(chosen.x - x, chosen.y - y) - chosen.pixels : Infinity;
        if (edge <= 0 || this.zoom < 4 || !this.sky.available || !this.sky.faintBuffer || this.arsenal.isDamaged) {
            return chosen?.object ?? null;
        }
        // Only test faint stars on demand. Use the same motion as the shader and a
        // small hit area so a drag or a tap on empty sky can still clear the selection.
        let closest = Math.min(8, edge);
        let result = chosen?.object ?? null;
        const point = this.screenToSky(x, y);
        if (!point.visible) return result;
        const toward = direction(point.ra, point.dec);
        const limit = Math.cos(2 * Math.atan(closest / this.mapScale()));
        for (const { index, position } of this.sky.faintNear(toward, limit, this.years())) {
            const sky = toSky(position);
            const at = project(sky.ra, sky.dec);
            if (!at || isHidden(at, bodies) || isHidden(at, holes)) continue;
            const distance = Math.hypot(at.x - x, at.y - y);
            if (distance >= closest) continue;
            closest = distance;
            result = this.findObject({ type: 'star', faintIndex: index });
        }
        return result;
    }

    /** Positions and phases are shared by picking, labels and the GPU, even while panning. */
    mapBodies() {
        const time = this.currentDate.getTime();
        if (time !== this.mapTime) {
            this.bodies2D = this.solarSystem.getAllObjects(this.currentDate);
            this.mapTime = time;
        }
        return this.bodies2D;
    }

    /** Solar system objects that the display options allow. The Sun counts as a planet here. */
    visibleBodies() {
        return this.mapBodies()
            .filter(({ name, type }) => (type === 'moon' ? this.showMoon : this.showPlanets) && !this.arsenal.eaten.has(name));
    }

    /**
     * Show details of an object, or clear them with null
     */
    selectObject(object) {
        this.selectedObject = object;
        this.updateObjectInfo();
        this.requestRender();
    }

    /**
     * Follow an object: keep it centered as time passes
     * @param {Object} object - Object to follow
     */
    followObject(object) {
        // Moons of other planets, Earth and our galaxy are only worth seeing up close
        if (this.space.active || (!this.isOnMap(object) && (this.sky.available || !MOONS[object.name]))) {
            this.visit(object);
            return;
        }
        if (MOONS[object.name]) object = { name: MOONS[object.name].parent, type: 'planet' };
        this.arsenal.tellIfGone(object);
        this.followingObject = object;
        this.selectedObject = object;
        // A black hole is only worth looking at up close
        if (object.type === 'blackhole') this.zoomToObject();
        else if (this.sky.available) this.flyTo(this.locate(object), this.zoom);
        this.updateDisplay();
    }

    /** Whether the sky map itself draws an object */
    isOnMap(object) {
        return 'ra' in object ? object.name !== 'Milky Way' && !object.spaceOnly : object.name in BODIES;
    }

    /** Fly to a place from the menu: through space where possible, otherwise on the map */
    visit(object) {
        if (this.sky.available && object.type === 'satellite') this.visitSatellite(object);
        else if (this.sky.available) {
            this.space.visit(object);
        } else if (this.isOnMap(object) || MOONS[object.name]) {
            this.followObject(object);
            this.zoomToObject();
        } else this.showNotice('Visiting this object requires WebGL 2.');
    }

    /** Fly to a satellite, once its orbit is there. Orbits change, so this only works for a few weeks around now. */
    async visitSatellite(object) {
        if (!this.sky.available) return;
        if (!this.satellites.has(object.name)) this.showNotice('Getting the latest orbits…');
        await this.satellites.start();
        if (!this.satellites.has(object.name)) {
            this.showNotice('The orbits of satellites could not be loaded. Try again later.', 8000);
            return;
        }
        if (!this.system().some(({ name }) => name === object.name)) {
            // A cached catalog can outlast the orbit. Only move the clock and
            // camera if there is still a position to fly to today.
            const now = new Date();
            if (!this.satellites.seenFrom(object.name, this.homeBase, now)) {
                this.showNotice('No current orbit for this satellite. Reconnect or try again later.', 8000);
                return;
            }
            this.stopPlayback();
            this.setDate(now, true);
            this.showNotice('The clock went back to now, because orbits of satellites are only known for a few weeks.', 8000);
        } else this.showNotice('');
        this.space.visit(object);
    }

    /** Switch between the sky as seen from Earth and the flight through space */
    toggleSpace() {
        if (this.space.active) {
            this.space.leave();
        } else if (this.selectedObject && this.selectedObject.type !== 'constellation') {
            this.space.visit(this.selectedObject);
        } else {
            this.space.takeOff();
        }
    }

    /**
     * Change where on Earth we are. On the map this shows the sky above the new place,
     * in space it starts a new take-off.
     */
    setHomeBase(place) {
        this.homeBase = place;
        this.offerHomeBase(null);
        this.onHomeBase?.(place);
        for (const listener of this.listeners) listener();
        if (this.space.active) {
            this.space.takeOff();
            return;
        }
        this.lookFromHome(null);
    }

    /**
     * Look at the sky above the home base
     * @param {Object|null} object - What to center, or null for the sky overhead
     * @param {number|Date|null} time - Moment to show, or null for the shown one
     */
    lookFromHome(object, time = null, zoom = object ? 1.6 : 1) {
        this.space.leave();
        if (time !== null) {
            this.stopPlayback();
            this.setDate(new Date(time));
        }
        this.setOption('showHorizon', true);
        this.followingObject = null;
        this.selectObject(object);
        const { ra, dec } = (object && this.locate(object)) ?? toSky(this.zenith());
        this.flyTo({ ra, dec: CoordinateUtils.clampDec(dec) }, zoom);
        this.updateDisplay();
    }

    /** Remember what is on the screen. Returns a function that brings it back. */
    keepView() {
        const { currentDate, isLive, viewCenter, zoom, selectedObject, followingObject, space, showHorizon } = this;
        const place = space.active && !space.telescope ? space.describePlace() : null;
        const { target } = space;
        return () => {
            this.stopPlayback();
            this.setDate(isLive ? new Date() : currentDate, isLive);
            this.setOption('showHorizon', showHorizon);
            if (place) {
                space.jumpTo(place, target);
                space.target = target;
            } else {
                space.leave();
                Object.assign(this, { viewCenter, zoom, followingObject });
            }
            this.selectObject(selectedObject);
            this.updateDisplay();
        };
    }

    /** Use a home base from a link for this visit only */
    visitHomeBase(place) {
        this.homeBase = place;
        this.onHomeBase?.(place, false);
    }

    /** Resolve a search result or shared view. Catalog indices also identify unnamed stars. */
    findObject({ type, name, id, faintIndex }) {
        if (type === 'star' && faintIndex != null) {
            const star = Number.isInteger(faintIndex) && this.sky.faintStars?.[faintIndex];
            return star ? { ...star, type, name: 'Faint star', faintIndex } : null;
        }
        if (type === 'star' && id != null) {
            const star = Number.isInteger(id) && STARS[id];
            return star ? { ...star, type } : null;
        }
        if (!name) return null;
        this.search ??= new ObjectSearch();
        const found = this.search.findByName(name);
        return found?.type === type ? found : null;
    }

    /** Change a display option and its checkbox */
    setOption(option, value) {
        this[option] = value;
        const box = document.getElementById(option);
        if (box) box.checked = value;
        this.requestRender();
    }

    /** Call a function whenever the shown time or the home base has changed */
    onChange(listener) {
        this.listeners.push(listener);
    }

    /** Direction straight up at the home base */
    zenith() {
        const earth = this.system().find(body => body.name === 'Earth');
        return placeOnBody(this.homeBase, earth.axes);
    }

    /** Show or hide the button that makes a clicked place on Earth the home base */
    offerHomeBase(place) {
        this.offeredPlace = place && { ...place, name: formatPlace(place) };
        const button = document.getElementById('setHomeBase');
        if (!button) return;
        button.hidden = !place;
        button.textContent = place ? `Move home base to ${this.offeredPlace.name}` : '';
    }

    /** Show a short message. Its owner may dismiss it early without clearing a newer one. */
    showNotice(text, duration = 5000) {
        setText('notice', text);
        clearTimeout(this.noticeTimer);
        const dismiss = () => {
            if (this.noticeTimer !== timer) return;
            clearTimeout(timer);
            this.noticeTimer = null;
            setText('notice', '');
        };
        const timer = setTimeout(dismiss, duration);
        this.noticeTimer = timer;
        return dismiss;
    }

    /** Match buttons and texts to the current mode */
    updateSpaceControls() {
        const button = document.getElementById('spaceButton');
        if (button) {
            button.hidden = !this.sky.available;
            button.textContent = this.space.active ? 'Back to the sky map' : 'Fly into space';
        }
        this.showSpaceStatus('');
        this.offerHomeBase(null);
        setText('mouseCoords', '');
        this.updateObjectInfo();
    }

    showSpaceStatus(text) {
        if (text === this.spaceStatus) return;
        this.spaceStatus = text;
        setText('spaceStatus', text);
    }

    /** Every body of the solar system in 3D at the shown time */
    system() {
        const time = this.currentDate.getTime();
        if (this.systemTime !== time) {
            this.systemTime = time;
            const bodies = this.solarSystem.getSystem(this.currentDate);
            const earth = bodies.find(({ name }) => name === 'Earth');
            this.bodies3D = earth ? [...bodies, ...this.satellites.bodies(this.currentDate, earth)] : bodies;
        }
        return this.bodies3D;
    }

    /** Shape of an orbit at the shown time (see SolarSystem.getOrbit) */
    orbit(name) {
        const time = this.currentDate.getTime();
        const known = this.orbits.get(name);
        // The middle of the line must stay on the moon, so moons need the exact time
        const allowed = this.isPlaying || MOONS[name] || name === 'Moon' ? 0 : ORBIT_REFRESH;
        if (known && Math.abs(known.time - time) <= allowed) return known.points;
        const points = this.solarSystem.getOrbit(name, this.currentDate);
        this.orbits.set(name, { time, points });
        return points;
    }

    /**
     * Move the camera close to the selected object and follow it
     */
    zoomToObject() {
        const object = this.selectedObject;
        if (!object) return;
        if (this.space.active || !this.isOnMap(object)) {
            this.space.visit(object);
            return;
        }
        this.followingObject = object;
        const side = Math.min(this.size.width, this.size.height);
        const { ZOOM_MIN, ZOOM_MAX } = CONSTANTS.INTERACTION;
        let zoom = { star: 8, constellation: 2.5 }[object.type];
        if (!zoom) {
            // Find the zoom at which the object fills a good part of the window
            const { type, size } = this.visualSize(object);
            const share = { blackhole: 0.46, sun: 0.2, open: 0.2, globular: 0.2 }[type] ?? 0.16;
            const wanted = side * share;
            zoom = ZOOM_MIN;
            while (zoom < ZOOM_MAX && objectRadius({ type, size }, zoom) < wanted) zoom *= 1.03;
        }
        this.flyTo(this.locate(object), MathUtils.clamp(zoom, ZOOM_MIN, ZOOM_MAX));
        this.updateDisplay();
    }

    /** Search results carry no drawing size, so look it up */
    visualSize(object) {
        return [...DEEP_SKY_OBJECTS, ...BLACK_HOLES, ...this.mapBodies()]
            .find(item => item.name === object.name) ?? { ...object, size: 5 };
    }

    /**
     * Glide to a position and zoom level. Jumps there when animation is off.
     */
    flyTo({ ra, dec }, zoom) {
        const from = { ...this.viewCenter, zoom: this.zoom };
        const distance = CoordinateUtils.angularSeparation(from, { ra, dec });
        const depth = Math.abs(Math.log2(zoom / from.zoom));
        if (!this.animated || !this.sky.available || (distance < 0.01 && depth < 0.01)) {
            this.flight = null;
            this.viewCenter = { ra, dec };
            this.zoom = zoom;
            this.requestRender();
            return;
        }
        this.flight = { from, to: { ra, dec }, zoom, start: null, duration: Math.min(3200, 700 + distance * 9 + depth * 330) };
        this.requestRender();
    }

    /** Advance a running camera move */
    stepFlight(now) {
        const { flight } = this;
        if (!flight) return;
        flight.start ??= now;
        const t = Math.min(1, (now - flight.start) / flight.duration);
        const eased = t * t * t * (t * (t * 6 - 15) + 10);
        const target = (this.followingObject && this.locate(this.followingObject)) ?? flight.to;
        // Turn toward the target early and do most of the zooming once it is in view
        const turn = 1 - Math.pow(1 - eased, 3);
        this.viewCenter = CoordinateUtils.interpolate(flight.from, target, turn);
        this.zoom = flight.from.zoom * Math.pow(flight.zoom / flight.from.zoom, eased);
        if (t === 1) this.flight = null;
    }

    /**
     * Unfollow current object
     */
    unfollowObject() {
        this.flight = null;
        this.followingObject = null;
        this.updateDisplay();
    }

    /**
     * Center the view on the followed object
     */
    updateFollowingView() {
        if (!this.followingObject || this.flight || this.space.active) return;
        const { ra, dec } = this.locate(this.followingObject);
        this.viewCenter = { ra, dec };
    }

    /** Satellites are only there while they are switched on, and for a few weeks around the day of their orbits */
    forgetLost() {
        if (this.space.active) return; // it does the same
        const lost = ['selectedObject', 'followingObject'].filter(key => this[key]?.type === 'satellite' && !this.locate(this[key]));
        if (!lost.length) return;
        for (const key of lost) this[key] = null;
        if (this.satellites.isOn) this.showNotice('The orbits of satellites are only known for a few weeks around today.', 8000);
    }

    // ---------------------------------------------------------------- Drawing

    /**
     * Draw on the next animation frame. Many calls in one frame cause a single draw,
     * and the last change is always drawn.
     */
    requestRender() {
        this.renderRequest ??= requestAnimationFrame((now) => {
            this.stepFlight(now);
            this.render(now);
            if (this.flight) this.requestRender();
        });
    }

    /**
     * Draw everything now
     */
    render(now) {
        cancelAnimationFrame(this.renderRequest);
        this.renderRequest = null;

        // With effects disabled or WebGL unavailable the ambient loop never advances a pending shot.
        if ((!this.animated || !this.sky.available) && this.arsenal.shots.length) this.arsenal.step(0, false);
        moveStars(this.years());
        this.labels = [];
        if (this.space.active && this.sky.available) {
            this.ctx.clearRect(0, 0, this.size.width, this.size.height);
            this.space.render(now);
            if (!this.sky.isExact) this.recordFrame?.();
            this.drawLabels();
            this.drawAim(now);
            return;
        }

        this.project = CoordinateUtils.createProjector(this.viewCenter, this.zoom, this.size);
        this.objects = this.findObjects();
        // Hide the same stars in the chart, the labels and the click targets.
        const { pollution } = this.sky;
        if (pollution) this.objects.stars = this.objects.stars.filter(star => star.mag <= pollution.limit);

        const richSky = this.sky.available;
        if (richSky) {
            this.scene = this.describeScene();
            this.drawSky();
            this.ctx.clearRect(0, 0, this.size.width, this.size.height);
        } else {
            if (!this.sky.isExact) this.recordFrame?.();
            this.ctx.fillStyle = pollution?.background ?? CONSTANTS.CANVAS.BACKGROUND_COLOR;
            this.ctx.fillRect(0, 0, this.size.width, this.size.height);
        }

        if (this.showGrid) this.drawGrid();
        if (this.showOrbits) this.drawOrbits();
        if (this.showConstellations) this.drawConstellations();
        if (this.showDeepSky) this.drawDeepSkyObjects();
        this.drawStars();
        this.eraseVoids();
        this.drawSolarSystemObjects();
        if (this.satellites.isOn) this.drawSatellites();
        this.drawSmallBodies?.();
        if (this.showHorizon) this.drawHorizon();
        this.drawSelection();
        this.drawLabels();
        this.drawAim(now);
    }

    drawAim(now) {
        this.arsenal.drawCrosshair(this.ctx);
        this.challenge?.draw(this.ctx, now);
    }

    /** What there is to see from Earth, apart from what the weapons took: {stars, deepSky, blackHoles} */
    findObjects() {
        const { arsenal } = this;
        const stars = STARS;
        if (!arsenal.isDamaged) return { stars, deepSky: MAPPED_DEEP_SKY, blackHoles: BLACK_HOLES };
        const eye = arsenal.eye();
        const years = this.years();
        const far = ({ ra, dec, lightYears }) => scale(direction(ra, dec), lightYears * LIGHT_YEAR);
        return {
            stars: MOVING_STARS.flatMap((entry) => {
                const position = arsenal.place(entry, years);
                if (!position || arsenal.hides(position, eye)) return [];
                return [arsenal.twists.length ? { ...entry.star, ...toSky(position) } : entry.star];
            }),
            deepSky: [
                ...PLACED_DEEP_SKY.filter(object => !object.spaceOnly && arsenal.shows(object, far(object), eye)),
                // Not when Earth itself is in the middle of it
                ...arsenal.clouds.filter(cloud => length(subtract(cloud.position, eye)) > cloud.radius && arsenal.shows(cloud, cloud.position, eye))
            ],
            blackHoles: BLACK_HOLES.filter(object => arsenal.shows(object, far(object), eye))
        };
    }

    /** Lines and labels also end where the sky does */
    eraseVoids() {
        const { ctx, arsenal } = this;
        for (const { center, radius, blocks } of arsenal.voids) {
            const at = blocks && radius && arsenal.project(center, radius);
            if (!at) continue;
            const x = this.size.width / 2 + at.x;
            const y = this.size.height / 2 - at.y;
            ctx.save();
            ctx.globalCompositeOperation = 'destination-out';
            this.fillCircle(x, y, at.radius * 0.97, '#000');
            ctx.restore();
        }
    }

    /** The shown time in years since 2000 */
    years() {
        return TimeUtils.getDaysSinceJ2000(this.currentDate) / 365.25;
    }

    mapScale() {
        return CoordinateUtils.getScale(this.zoom, this.size);
    }

    /** Everything the sky renderer needs for one picture */
    describeScene() {
        return {
            viewCenter: this.viewCenter, zoom: this.zoom, size: this.size, project: this.project,
            scale: CoordinateUtils.getScale(this.zoom, this.size), ratio: this.ratio,
            bodies: this.visibleBodies(),
            deepSky: this.showDeepSky ? this.objects.deepSky : [],
            blackHoles: this.showDeepSky ? this.objects.blackHoles : [],
            years: this.years(), damage: this.arsenal.uniforms(this.arsenal.eye()), effects: this.arsenal.effects(),
            isDark: this.arsenal.eaten.has('Sun'),
            system: this.system().filter(({ name, type }) => type !== 'satellite' && !this.arsenal.eaten.has(name)), orbitOf: this.showOrbits ? name => this.orbit(name) : null
        };
    }

    drawSky(now = performance.now()) {
        if (!this.sky.isExact) this.recordFrame?.();
        this.lastSkyDraw = now;
        this.sky.draw({ ...this.scene, twinkle: this.animated, meteor: this.meteor }, this.animated ? now / 1000 : 20);
    }

    /**
     * Keep the sky alive between changes: twinkling stars, turning disks and shooting stars.
     * Lines and labels stay as they are. Browsers pause this in hidden tabs.
     */
    animateSky(now) {
        requestAnimationFrame(next => this.animateSky(next));
        if (!this.animated || !this.sky.available || !this.scene || this.space.active) return;
        if (this.arsenal.step(now)) {
            this.render(now);
            return;
        }
        const elapsed = now - this.lastSkyDraw;
        if (elapsed < AMBIENT_INTERVAL - 4) return;

        this.watchSpeed(elapsed);

        this.updateMeteor(now);
        this.drawSky(now);
    }

    /** Fall back to a lower resolution when the graphics hardware cannot keep up */
    watchSpeed(elapsed) {
        this.slowFrames = elapsed > 60 && elapsed < 1000 ? (this.slowFrames ?? 0) + 1 : 0;
        if (this.slowFrames > 12 && this.sky.reduceQuality()) this.slowFrames = 0;
    }

    /** A shooting star now and then */
    updateMeteor(now) {
        if (this.meteor) {
            this.meteor.age = (now - this.meteor.start) / 900;
            if (this.meteor.age >= 1) this.meteor = null;
            return;
        }
        this.nextMeteor ??= now + 6000;
        if (now < this.nextMeteor) return;
        this.nextMeteor = now + 12000 + Math.random() * 25000;
        const reach = Math.min(this.scene.scale, Math.hypot(this.size.width, this.size.height) / 2);
        const angle = Math.random() * Math.PI * 2;
        const x = Math.cos(angle) * reach * 0.6 * Math.random();
        const y = Math.abs(Math.sin(angle)) * reach * 0.6;
        const heading = -0.4 - Math.random() * 2.3;
        const length = reach * (0.35 + 0.3 * Math.random());
        this.meteor = {
            start: now, age: 0,
            path: [x, y, x + Math.cos(heading) * length, y + Math.sin(heading) * length]
        };
    }

    /** Project a point and drop it when it is outside the window */
    projectOnScreen(ra, dec, margin = 20) {
        const position = this.project(ra, dec);
        if (!position) return null;
        const { x, y } = position;
        const inside = x > -margin && y > -margin &&
            x < this.size.width + margin && y < this.size.height + margin;
        return inside ? position : null;
    }

    /** Draw a line through sky points, leaving gaps where it passes behind the viewer */
    strokeSkyLine(points) {
        this.ctx.beginPath();
        let penDown = false;
        for (const [ra, dec] of points) {
            const position = this.project(ra, dec);
            if (position && penDown) this.ctx.lineTo(position.x, position.y);
            else if (position) this.ctx.moveTo(position.x, position.y);
            penDown = Boolean(position);
        }
        this.ctx.stroke();
    }

    fillCircle(x, y, radius, color) {
        this.ctx.fillStyle = color;
        this.ctx.beginPath();
        this.ctx.arc(x, y, radius, 0, Math.PI * 2);
        this.ctx.fill();
    }

    /**
     * Draw coordinate grid
     */
    drawGrid() {
        const { ctx } = this;
        ctx.strokeStyle = CONSTANTS.CANVAS.GRID_COLOR;
        ctx.lineWidth = CONSTANTS.CANVAS.GRID_LINE_WIDTH;

        // Edge of the visible hemisphere
        ctx.beginPath();
        ctx.arc(this.size.width / 2, this.size.height / 2,
            CoordinateUtils.getScale(this.zoom, this.size), 0, Math.PI * 2);
        ctx.stroke();

        const range = (from, to, step) =>
            Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
        const label = (text, ra, dec) => {
            const position = this.projectOnScreen(ra, dec);
            if (position) {
                this.addLabel(text, position.x + 3, position.y - 3, {
                    font: `10px ${FONT}`, color: CONSTANTS.COLORS.UI.GRID_LABEL, priority: 5
                });
            }
        };

        // RA lines (every 2 hours)
        for (const ra of range(0, 22, 2)) {
            this.strokeSkyLine(range(-90, 90, 3).map(dec => [ra, dec]));
            label(`${ra}h`, ra, 0);
        }
        // Dec lines (every 15 degrees)
        for (const dec of range(-75, 75, 15)) {
            this.strokeSkyLine(range(0, 24, 0.2).map(ra => [ra, dec]));
            if (dec !== 0) label(`${dec > 0 ? '+' : '−'}${Math.abs(dec)}°`, Math.round(this.viewCenter.ra / 2) * 2, dec);
        }
    }

    /** Darken the half of the sky that is below the horizon at the home base */
    drawHorizon() {
        const { ctx, size } = this;
        const { up, north, east } = standOn(this.homeBase, this.currentDate);
        const { ra, dec } = this.viewCenter;
        const a = ra * Math.PI / 12;
        const d = dec * Math.PI / 180;
        const right = dot(up, [Math.sin(a), -Math.cos(a), 0]);
        const top = dot(up, [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)]);
        const front = dot(up, [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]);
        // In this projection the horizon is a circle, and nearly a straight line when it runs through the middle
        const depth = Math.abs(front) < 1e-3 ? 1e-3 : front;
        const pixels = this.mapScale();
        const x = size.width / 2 + right / depth * pixels;
        const y = size.height / 2 - top / depth * pixels;
        const radius = pixels / Math.abs(depth);

        ctx.save();
        ctx.beginPath();
        ctx.arc(size.width / 2, size.height / 2, pixels, 0, Math.PI * 2);
        ctx.clip();
        ctx.beginPath();
        if (depth > 0) ctx.rect(0, 0, size.width, size.height); // the ground is outside the circle
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(7, 14, 16, 0.78)';
        ctx.fill('evenodd');
        for (const [width, alpha] of [[14, 0.10], [6, 0.16], [1.5, 0.8]]) {
            ctx.strokeStyle = `rgba(255, 190, 120, ${alpha})`;
            ctx.lineWidth = width;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();

        // Looking straight up, the letters stand on the very edge of what the map shows, and some a little behind it
        const center = direction(ra, dec);
        for (const [text, way] of [['N', north], ['E', east], ['S', scale(north, -1)], ['W', scale(east, -1)]]) {
            const behind = Math.max(0, 0.001 - dot(way, center));
            if (behind > 0.1) continue;
            const sky = toSky(add(way, scale(center, behind)));
            const at = this.projectOnScreen(sky.ra, sky.dec);
            if (at) this.addLabel(text, at.x, at.y + 5, { font: `700 15px ${FONT}`, color: '#ffd9a8', align: 'center', priority: -1 });
        }
    }

    /**
     * Draw the paths of the Sun, the Moon and the planets around the sky. Each planet's line is its whole
     * orbit around the Sun, seen from where Earth is now.
     */
    drawOrbits() {
        const { ctx } = this;
        const earth = this.system().find(body => body.name === 'Earth').position;
        ctx.lineCap = 'round';
        for (const [name, { color, type }] of Object.entries(BODIES)) {
            if (type === 'moon' ? !this.showMoon : !this.showPlanets) continue;
            if (this.arsenal.eaten.has(name)) continue;
            const points = this.orbit(name === 'Sun' ? 'Earth' : name).map((point) => {
                const seen = name === 'Moon' ? point : subtract(name === 'Sun' ? [0, 0, 0] : point, name === 'Sun' ? point : earth);
                const { ra, dec } = toSky(seen);
                return [ra, dec];
            });
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.globalAlpha = 0.28 / Math.max(1, this.zoom / 8);
            this.strokeSkyLine(points);
        }
        ctx.globalAlpha = 1;
    }

    /**
     * Draw stars
     */
    drawStars() {
        // Zooming in spreads the stars out, so it can also show more names and larger dots
        const simple = !this.sky.available;
        const growth = Math.pow(Math.max(1, this.zoom), 0.3);
        const labelLimit = CONSTANTS.STARS.LABEL_MAGNITUDE + 1.2 * Math.log2(this.zoom);

        // Stars behind a planet or black hole seen up close need no name
        const covers = [...this.visibleBodies(), ...(this.showDeepSky ? this.objects.blackHoles : [])]
            .map(object => ({ at: this.project(object.ra, object.dec), radius: objectRadius(object, this.zoom) }))
            .filter(({ at, radius }) => at && radius > 30);
        const isCovered = position => covers.some(({ at, radius }) => CoordinateUtils.distance(at, position) < radius);

        for (const star of this.objects.stars) {
            const position = this.projectOnScreen(star.ra, star.dec);
            if (!position) continue;

            const size = MathUtils.getStarSize(star.mag) * growth;
            const color = MathUtils.getStarColor(star.bv);
            if (simple) {
                if (star.mag < 1.5) this.fillCircle(position.x, position.y, size * 2.2, color + '33');
                this.fillCircle(position.x, position.y, size, color);
            }

            if (this.showStarNames && star.name && star.mag <= labelLimit && !isCovered(position)) {
                this.addLabel(star.name, position.x + size + 4, position.y + 3, {
                    font: `500 12px ${FONT}`, color: CONSTANTS.COLORS.UI.STAR_NAME,
                    // The brightest stars matter more than constellation names (priority 1)
                    priority: (star.mag < 1.5 ? 0.5 : 2) + star.mag / 10
                });
            }
        }
    }

    /**
     * Draw constellation lines and names
     */
    drawConstellations() {
        const { ctx } = this;
        ctx.strokeStyle = CONSTANTS.COLORS.UI.CONSTELLATION_LINE;
        ctx.lineCap = 'round';
        // A wide faint stroke under a thin one looks like a glowing thread. Lines fade as you zoom
        // in, so that they do not cover what you came to see.
        const strength = 1 / Math.max(1, this.zoom / 6);

        const { arsenal } = this;
        const twisted = arsenal.twists.length > 0;
        for (const [index, { name, ra, dec, lines: straight }] of CONSTELLATIONS.entries()) {
            const lines = twisted ? this.twistLines(FIGURES[index].lines) : straight;
            for (const [width, alpha] of [[5, 0.09], [1.1, 0.5]]) {
                ctx.lineWidth = width;
                ctx.globalAlpha = alpha * strength;
                for (const line of lines) this.strokeSkyLine(line);
            }
            ctx.globalAlpha = 1;

            const position = this.projectOnScreen(ra, dec);
            const isGone = arsenal.voids.length && arsenal.hides(scale(direction(ra, dec), 1e9), arsenal.eye());
            if (position && !isGone) {
                this.addLabel(name, position.x, position.y, {
                    font: `italic 13px ${FONT}`, color: CONSTANTS.COLORS.UI.CONSTELLATION_NAME,
                    align: 'center', priority: 1
                });
            }
        }
    }

    /** Lines of a constellation, bent by the twists in the sky */
    twistLines(lines) {
        const years = this.years();
        const pieces = 10;
        return lines.map((line) => {
            const points = line.map(star => scale(starPosition(star, years), PARSEC));
            return points.slice(1).flatMap((to, i) => Array.from({ length: pieces + 1 }, (_, k) => {
                const { ra, dec } = toSky(this.arsenal.bend(mix(points[i], to, k / pieces)));
                return [ra, dec];
            }));
        });
    }

    /**
     * Draw solar system objects
     */
    drawSolarSystemObjects() {
        for (const body of this.visibleBodies()) {
            const position = this.projectOnScreen(body.ra, body.dec);
            if (!position) continue;

            const size = objectRadius(body, this.zoom);
            if (!this.sky.available) {
                if (body.type === 'sun') this.fillCircle(position.x, position.y, size * 2.5, body.color + '44');
                this.fillCircle(position.x, position.y, size, body.color);
            }
            const gap = size * (body.name === 'Saturn' ? 1.3 : 1) + 7;
            this.addLabel(body.name, position.x, position.y - gap, {
                font: `600 14px ${FONT}`, color: body.color, align: 'center', priority: 0,
                fallbackY: position.y + gap + 11
            });
        }
        for (const { name, x, y, size } of this.sky.available ? this.sky.moonMarks : []) {
            this.addLabel(name, x, y - size - 6, {
                font: `500 11px ${FONT}`, color: '#C9D6F2', align: 'center', priority: 1.5, fallbackY: y + size + 14
            });
        }
    }

    /** Satellites above the horizon of the home base, where they stand in its sky */
    drawSatellites() {
        const { satellites, homeBase, currentDate } = this;
        this.passing = satellites.tracked.flatMap(({ name, short, note }) => {
            const seen = this.arsenal.eaten.has(name) ? null : satellites.seenFrom(name, homeBase, currentDate);
            return seen?.altitude > 0 ? [{ name, type: 'satellite', note, short, ra: seen.ra, dec: seen.dec }] : [];
        });
        for (const { short, name, ra, dec } of this.passing) {
            const at = this.projectOnScreen(ra, dec);
            if (!at) continue;
            this.fillCircle(at.x, at.y, 5, 'rgba(170, 210, 255, 0.25)');
            this.fillCircle(at.x, at.y, 2.2, '#ffffff');
            this.addLabel(short ?? name, at.x, at.y - 9, { font: `600 12px ${FONT}`, color: '#BFE0FF', align: 'center', priority: 0.5, fallbackY: at.y + 20 });
        }
    }

    /**
     * Draw labels of deep sky objects and black holes, and their symbols when WebGL is missing
     */
    drawDeepSkyObjects() {
        const { ctx } = this;
        const colors = CONSTANTS.COLORS.DEEP_SKY;
        const labelLimit = 4.5 + 2 * Math.log2(this.zoom);

        for (const object of [...this.objects.deepSky, ...this.objects.blackHoles]) {
            const position = this.projectOnScreen(object.ra, object.dec);
            if (!position) continue;

            const { x, y } = position;
            const color = colors[object.type.toUpperCase()] ?? '#CCCCCC';
            const size = objectRadius(object, this.zoom);
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;

            if (this.sky.available) {
                // Already drawn by the sky renderer
            } else if (object.type === 'galaxy') {
                ctx.beginPath();
                ctx.ellipse(x, y, size, size * 0.6, 0, 0, Math.PI * 2);
                ctx.stroke();
            } else if (object.type === 'nebula') {
                this.fillCircle(x, y, size, color + '99');
            } else if (object.type === 'globular') {
                this.fillCircle(x, y, size, color + '88');
                this.fillCircle(x, y, size * 0.5, color);
            } else if (object.type === 'open') {
                for (let i = 0; i < 6; i++) {
                    const angle = (i / 6) * Math.PI * 2;
                    this.fillCircle(
                        x + Math.cos(angle) * size * 0.8, y + Math.sin(angle) * size * 0.8, 1, color
                    );
                }
            } else {
                ctx.beginPath();
                ctx.arc(x, y, size, 0, Math.PI * 2);
                ctx.stroke();
            }

            if (object.type === 'blackhole' || size > 40) {
                if (this.zoom < 1.8) continue;
                this.addLabel(object.name, x, y + size * (object.type === 'blackhole' ? 0.62 : 0.9) + 16, {
                    font: `600 12px ${FONT}`, color, align: 'center', priority: 0.4
                });
            } else if (object.mag <= labelLimit) {
                this.addLabel(object.name, x + size + 4, y + 4, {
                    font: `11px ${FONT}`, color, priority: 3 + object.mag / 20
                });
            }
        }
    }

    /**
     * Draw a ring around the selected object
     */
    drawSelection() {
        if (!this.selectedObject || this.selectedObject.type === 'constellation') return;
        const place = this.locate(this.selectedObject);
        const position = place && this.projectOnScreen(place.ra, place.dec);
        if (!position) return;
        this.ctx.strokeStyle = 'rgba(140, 225, 255, 0.75)';
        this.ctx.lineWidth = 1.2;
        this.ctx.beginPath();
        const radius = ['star', 'constellation'].includes(this.selectedObject.type)
            ? 0
            : objectRadius(this.visualSize(this.selectedObject), this.zoom);
        if (radius > 45) return; // large enough to need no marker
        this.ctx.arc(position.x, position.y, Math.max(14, radius * 1.35 + 6), 0, Math.PI * 2);
        this.ctx.stroke();
    }

    /**
     * Queue a label. drawLabels decides which ones fit.
     */
    addLabel(text, x, y, { font, color, align = 'left', priority, fallbackY }) {
        this.labels.push({ text, x, y, font, color, align, priority, fallbackY });
    }

    /**
     * Draw queued labels, most important first, skipping any that would overlap another
     */
    drawLabels() {
        const { ctx } = this;
        const placed = [];
        const hud = this.space.hud.bounds;
        if (hud && this.space.active && !this.sky.isExact) placed.push(hud);
        const opacity = this.space.active && !this.sky.isExact ? this.space.labelOpacity : 1;
        const compact = Math.min(this.size.width, this.size.height) < 540;
        const gap = compact ? 6 : 2;
        if (this.withoutNames) return;
        const holes = this.arsenal.effects().filter(({ type, core }) => type === 'lens' && core > 0.1);
        this.labels.sort((a, b) => a.priority - b.priority);

        for (const label of this.labels) {
            const alpha = label.text === this.selectedObject?.name ? 1 : opacity;
            if (alpha < 0.01) continue;
            const isInHole = holes.some(({ x, y, radius, core }) =>
                Math.hypot(label.x - this.size.width / 2 - x, this.size.height / 2 - label.y - y) < radius * core * 1.05);
            if (isInHole) continue;
            ctx.font = label.font;
            const width = ctx.measureText(label.text).width;
            const height = parseInt(label.font.match(/(\d+)px/)[1], 10);
            const left = label.align === 'center' ? label.x - width / 2 : label.x;
            if (left < 2 || left + width > this.size.width - 2) continue;
            const boxAt = y => ({ left, right: left + width, top: y - height, bottom: y + 2 });
            const isFree = box => box.top >= 0 && box.bottom <= this.size.height && !placed.some(other =>
                box.left < other.right + gap && box.right > other.left - gap &&
                box.top < other.bottom + gap && box.bottom > other.top - gap);

            const y = [label.y, label.fallbackY].find(option => option !== undefined && isFree(boxAt(option)));
            if (y === undefined) continue;

            placed.push(boxAt(y));
            ctx.globalAlpha = alpha;
            ctx.textAlign = 'left';
            // A soft dark edge keeps text readable over the Milky Way
            ctx.strokeStyle = 'rgba(2, 4, 14, 0.7)';
            ctx.lineWidth = 3;
            ctx.lineJoin = 'round';
            ctx.strokeText(label.text, left, y);
            ctx.fillStyle = label.color;
            ctx.fillText(label.text, left, y);
        }
        ctx.globalAlpha = 1;
    }
}
