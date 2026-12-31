// A continuous tour and a user-directed recorder share one temporary, clean camera view.
import { planTour } from '../components/Tours.js';
import { TOURS } from '../data/Tours.js';
import { el } from '../utils/Dom.js';
import { DEFAULT_FLIGHT_FOV } from '../utils/Constants.js';
import { LIMIT, INTERVAL, CAPTIONS, addFrame, decodeFilm, encodeFilm, frameAt, parseFilm, sample, showFrame } from './CinemaPath.js';

const KEY = 'cinema-v1';
const HASH = '#cinema=';
const button = (text, click, primary = false) => el(primary ? 'button.main-button' : 'button', { type: 'button', text, click });
const row = (...children) => el('div.cinema-row', {}, ...children);
const note = text => el('p.cinema-note', { text });
const clock = ms => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
const lengthOf = film => film.frames.at(-1)[0];
const held = map => map.challenge || map.space.telescope;

function library(raw) {
    try {
        return JSON.parse(raw ?? '[]').slice(0, 6).map(parseFilm).filter(Boolean);
    } catch {
        return [];
    }
}

/** Use independently understandable stops from the app's narrated tours. */
function automatic(map) {
    const names = ['Saturn', 'M42', 'Europa', 'M31', 'M87*', 'M45', 'Jupiter', 'M8', 'VFTS 102', 'Titan',
        'M104', 'Betelgeuse', 'SS 433', 'Mars', 'M57', 'M16', 'Io', 'Sirius', 'Neptune', 'Milky Way'];
    const catalog = TOURS.flatMap(tour => tour.stops);
    const stops = names.map(name => catalog.find(stop => stop.at.name === name)).filter(Boolean);
    return planTour(map, { stops: stops.map(stop => ({ ...stop, turn: map.animated ? 0.75 : 0 })) }).stops;
}

function play(api, { film, ambience, facts = true }) {
    const { map, player, explore } = api;
    const { space, sound } = map;
    const needsSpace = !film || film.frames.some(f => f.length !== 5);
    if (needsSpace && !map.sky.available) return api.notify('Space flights require WebGL 2.');
    if (held(map)) return api.notify('Finish the challenge or telescope view before watching.');
    const tour = !film && automatic(map);
    if (!film && !tour.length) return api.notify('Restore the sky to bring the tour stops back.');
    window.dispatchEvent(new CustomEvent('viewer:mode', { detail: 'cinema' }));
    api.close();
    explore.close();
    player.close();

    const restore = map.keepView();
    const { isPlaying, withoutNames, showOrbits, showGrid, showConstellations } = map;
    const hidden = document.body.classList.contains('no-panels');
    const oldSound = sound && { on: sound.settings.on, ambience: sound.settings.ambience };
    map.stopKeys();
    map.glide.stop();
    map.stopPlayback();
    map.flight = null;
    space.stopDrifting();
    if (!film) space.viewFov = DEFAULT_FLIGHT_FOV;
    space.target = null;
    Object.assign(map, {
        withoutNames: true, showGrid: false, showOrbits: false, showConstellations: false,
        followingObject: null, selectedObject: null, isLive: false
    });
    // The screensaver never changes the user's saved audio preferences.
    const mix = settings => {
        if (sound && ambience != null) {
            Object.assign(sound.settings, settings);
            sound.update();
        }
    };
    mix({ on: ambience, ambience: true });
    document.body.classList.add('no-panels', 'cinema-playing');

    const heading = el('strong');
    const line = el('span');
    const caption = el('div.cinema-words', {}, heading, line);
    const stage = el('dialog.cinema-stage', { 'aria-label': film?.title || 'Screensaver' }, caption);
    const hint = el('div.cinema-hint', { text: 'Tap anywhere or press Escape to exit' });
    const captions = film && [...film.captions].sort((a, b) => a[0] - b[0]);
    const duration = film && lengthOf(film);
    let request, previous, elapsed = 0, index = -1, current, closed = false, paused = false;

    const stop = (returnToEditor = false) => {
        if (closed) return;
        closed = true;
        cancelAnimationFrame(request);
        window.removeEventListener('viewer:mode', interrupt);
        window.removeEventListener('hashchange', interrupt, true);
        stage.close();
        stage.remove();
        document.body.classList.remove('cinema-playing');
        document.body.classList.toggle('no-panels', hidden);
        space.stopDrifting();
        Object.assign(map, { withoutNames, showGrid, showOrbits, showConstellations });
        mix(oldSound);
        restore();
        if (isPlaying) map.startPlayback();
        if (film && returnToEditor) api.open('cinema', { film });
    };
    const interrupt = () => stop();
    window.addEventListener('viewer:mode', interrupt);
    window.addEventListener('hashchange', interrupt, true);
    stage.addEventListener('cancel', e => { e.preventDefault(); stop(true); });

    const slider = el('input', { type: 'range', min: 0, max: duration, step: 1, value: 0, 'aria-label': 'Tour position' });
    const time = el('output');
    const pause = button('Pause', () => {
        if (elapsed >= duration) elapsed = 0;
        paused = !paused;
        pause.textContent = paused ? 'Play' : 'Pause';
    });
    const write = (name, text) => {
        if (line.textContent !== text) line.textContent = text;
        if (heading.textContent !== name) heading.textContent = name;
        caption.hidden = !(name || text);
    };
    const preview = () => {
        showFrame(map, frameAt(film.frames, elapsed));
        const active = captions.filter(c => c[0] <= elapsed).at(-1);
        write(elapsed < 3000 ? film.title : '', active && elapsed < active[0] + 6500 ? active[1] : '');
        slider.value = elapsed;
        time.textContent = clock(elapsed) + ' / ' + clock(duration);
        if (elapsed >= duration) {
            paused = true;
            pause.textContent = 'Replay';
        }
    };
    if (film) {
        slider.addEventListener('input', () => { elapsed = Number(slider.value); preview(); });
        stage.append(el('div.cinema-track', {}, pause, slider, time, button('Done', () => stop(true))));
        stage.addEventListener('keydown', e => {
            if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); pause.click(); }
        });
    } else {
        stage.append(hint);
        stage.addEventListener('click', () => stop());
        stage.addEventListener('keydown', e => {
            if (!e.metaKey && !e.ctrlKey && e.key !== 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                stop();
            }
        });
    }
    document.body.append(stage);
    stage.showModal();

    const next = () => {
        index = (index + 1) % tour.length;
        // Open with Saturn. Keep the rest fresh on each pass, without revisiting a
        // destination until the viewer has seen the whole set.
        if (!index) {
            for (let i = tour.length - 1; i > 1; i--) {
                const j = 1 + Math.floor(Math.random() * i);
                [tour[i], tour[j]] = [tour[j], tour[i]];
            }
        }
        current = tour[index];
        current.go();
        if (space.camera.flight) space.camera.flight.duration *= 1.4;
        map.selectedObject = null;
        elapsed = 0;
        write('', '');
    };
    const step = now => {
        if (closed) return;
        if (needsSpace && !map.sky.available) {
            stop(true);
            api.notify('Space flight stopped because WebGL became unavailable.');
            return;
        }
        const delta = Math.max(0, Math.min(100, now - (previous ?? now)));
        previous = now;
        if (film && !paused) {
            elapsed = Math.min(duration, elapsed + delta);
            preview();
        } else if (!film && !space.camera.flight) {
            elapsed += delta;
            current.act(0, delta / 1000);
            if (facts && elapsed > 1100 && elapsed < current.seconds * 1000 + 1100) write(current.name, current.caption);
            else write('', '');
            if (elapsed > Math.max(16000, current.seconds * 1000 + 5800)) next();
        }
        request = requestAnimationFrame(step);
    };
    if (!film) next();
    request = requestAnimationFrame(step);
}

function saver(body, api, stopRecording) {
    const { map } = api;
    const sound = map.sound?.settings;
    const facts = el('input', { type: 'checkbox', checked: true });
    const ambience = el('input', { type: 'checkbox', checked: Boolean(sound?.on && sound?.ambience) });
    const start = button('Start screensaver', () => {
        stopRecording();
        play(api, { facts: facts.checked, ambience: ambience.checked });
    }, true);
    start.disabled = !map.sky.available;
    body.append(el('section.cinema-intro', {},
        el('span.cinema-kicker', { text: 'Continuous flight' }),
        el('h2', { text: 'Drift through the universe' }),
        note('Circle Saturn, cross the Orion Nebula and visit distant galaxies. The camera keeps moving until you tap or press a key.'),
        row(el('label', {}, facts, ' Show facts'), sound && el('label', {}, ambience, ' Ambient sound')),
        row(start, button('Record a tour', () => api.open('cinema'))),
        !map.sky.available && note('The screensaver needs WebGL 2.')));
}

function record(api, finish) {
    const { map } = api;
    if (held(map)) return api.notify('Finish the challenge or telescope view before recording.');
    api.close();
    const frames = [];
    const title = map.selectedObject?.name || 'My sky tour';
    const timer = el('span', { text: '0:00' });
    const badge = el('div.cinema-rec', {}, timer, button('Stop', () => stop(true)));
    document.body.append(badge);
    const start = performance.now();
    let request;
    const elapsed = () => Math.max(1, Math.min(LIMIT, Math.round(performance.now() - start)));
    const stop = (open = false) => {
        if (!badge.isConnected) return;
        cancelAnimationFrame(request);
        badge.remove();
        const ms = Math.max(elapsed(), frames.at(-1)[0] + 1);
        if (ms <= LIMIT) addFrame(frames, held(map) ? [ms, ...frames.at(-1).slice(1)] : sample(map, ms));
        finish({ frames, title: title.slice(0, 64), captions: [] }, open);
    };
    const tick = () => {
        const ms = elapsed();
        if (ms >= LIMIT || held(map)) {
            stop(!document.querySelector('dialog[open]') && !held(map));
            return;
        }
        if (ms >= frames.at(-1)[0] + INTERVAL) addFrame(frames, sample(map, ms));
        timer.textContent = clock(ms);
        request = requestAnimationFrame(tick);
    };
    addFrame(frames, sample(map, 0));
    request = requestAnimationFrame(tick);
    return stop;
}

function editor(film, api, store) {
    const duration = lengthOf(film);
    const title = el('input', { type: 'text', maxlength: 64, value: film.title, 'aria-label': 'Tour title' });
    const captions = el('div.cinema-captions');
    const share = el('div.cinema-share');
    const dirty = () => share.replaceChildren();
    title.addEventListener('input', () => { film.title = title.value; dirty(); });
    const add = button('Add caption', () => {
        const start = Math.min(duration - 1, (film.captions.at(-1)?.[0] ?? -6500) + 6500);
        film.captions.push([start, '']);
        render();
        captions.querySelector('div:last-child input[type=text]')?.focus();
    });
    const render = () => {
        dirty();
        captions.replaceChildren();
        for (const item of film.captions) {
            const at = el('input', {
                type: 'number', min: 0, max: (duration - 1) / 1000, step: 'any', value: item[0] / 1000, 'aria-label': 'Start in seconds',
                input: () => {
                    item[0] = Math.max(0, Math.min(duration - 1, Math.round(Number(at.value) * 1000)));
                    dirty();
                }, change: () => { at.value = item[0] / 1000; }
            });
            const caption = el('input', {
                type: 'text', maxlength: 140, value: item[1], placeholder: 'Caption', 'aria-label': 'Caption',
                input: () => { item[1] = caption.value; dirty(); }
            });
            const remove = button('×', () => {
                film.captions.splice(film.captions.indexOf(item), 1);
                render();
            });
            remove.setAttribute('aria-label', 'Remove caption');
            captions.append(row(at, caption, remove));
        }
        add.disabled = film.captions.length >= CAPTIONS;
    };
    render();
    const valid = () => {
        if (parseFilm(film)) return true;
        api.notify('This recording cannot be reopened. Record a new path to save or share it.');
        return false;
    };
    const copy = button('Share link', async () => {
        if (!valid()) return;
        const data = JSON.stringify(film);
        const token = await encodeFilm(film).catch(() => encodeURIComponent(data));
        if (JSON.stringify(film) !== data || !share.isConnected) return;
        const url = location.origin + location.pathname + HASH + token;
        const field = el('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Tour link', focus: () => field.select() });
        const status = note('Copy the selected link.');
        share.replaceChildren(field, status);
        try {
            await navigator.clipboard.writeText(url);
            status.textContent = 'Tour link copied.';
        } catch {
            field.focus();
        }
    });
    return el('section.cinema-card', {},
        el('span.cinema-kicker', { text: 'Editor · ' + clock(duration) }), title,
        row(button('Watch', () => play(api, { film }), true), button('Save here', () => valid() && store(film)), copy),
        note('The link contains your track, dates and captions. Scenes close to Earth can reveal your location. Long flights produce long links.'),
        share, el('h3', { text: 'Captions' }), note('Enter a start time in seconds. Each caption lasts up to 6.5 seconds.'),
        captions, add);
}

export function setupCinema(api) {
    let saved = [], temporary = false;
    const originals = new WeakMap();
    let draft, recording;
    // Refresh the shelf before a write, leaving any open draft untouched.
    const sync = () => {
        if (temporary) return;
        try { saved = library(localStorage.getItem(KEY)); }
        catch { temporary = true; }
    };
    const nameDraft = film => {
        sync();
        const name = film.title;
        for (let n = 2; saved.some(entry => entry.title === film.title); n++) {
            film.title = name.slice(0, 60) + ' ' + n;
        }
    };
    const finish = (film, open) => {
        recording = null;
        nameDraft(film);
        draft = film;
        if (open) api.open('cinema', { film });
    };
    const save = () => {
        if (!temporary) {
            try {
                localStorage.setItem(KEY, JSON.stringify(saved));
                return true;
            } catch { temporary = true; }
        }
        api.notify('Storage unavailable. Changes are temporary. Use Share link to keep a tour.');
        return false;
    };
    api.register({
        id: 'screensaver', title: 'Screensaver', group: 'Fly',
        description: 'An endless flight with optional facts and ambient sound.',
        open: body => saver(body, api, () => recording?.())
    });
    api.register({
        id: 'cinema', title: 'Cinematic tours', group: 'Fly',
        description: 'Record a flight, add timed captions and share the replay.',
        open(body, { film } = {}) {
            recording?.();
            if (film) draft = film;
            sync();
            const layout = el('div.cinema-layout');
            const shelf = el('section.cinema-card');
            const refresh = () => {
                shelf.replaceChildren(el('h3', { text: temporary ? 'This tab only' : 'Saved on this device' }));
                if (!saved.length) shelf.append(note('Save up to six tours here. Each recording starts a new draft.'));
                for (const entry of saved) {
                    const remove = button('Delete', () => {
                        if (remove.textContent !== 'Confirm') {
                            remove.textContent = 'Confirm';
                            setTimeout(() => { remove.textContent = 'Delete'; }, 4000);
                            return;
                        }
                        sync();
                        const index = saved.findIndex(other => other.title === entry.title);
                        if (JSON.stringify(saved[index]) !== JSON.stringify(entry)) {
                            api.notify('This tour changed in another tab. Review the updated list before deleting.');
                        } else {
                            saved.splice(index, 1);
                            save();
                        }
                        refresh();
                    });
                    shelf.append(row(button((entry.title || 'Untitled') + ' · ' + clock(lengthOf(entry)), () => {
                        const edit = JSON.parse(JSON.stringify(entry));
                        originals.set(edit, entry);
                        api.open('cinema', { film: edit });
                    }), remove));
                }
            };
            const store = movie => {
                if (!movie.title.trim()) return api.notify('Give your tour a title.');
                sync();
                refresh();
                const index = saved.findIndex(entry => entry.title === movie.title);
                const original = originals.get(movie);
                if (original?.title === movie.title) {
                    if (JSON.stringify(saved[index]) !== JSON.stringify(original)) {
                        return api.notify('This tour changed in another tab. Choose a new title to keep your draft.');
                    }
                } else if (index >= 0) return api.notify('A tour already has this title. Choose another.');
                if (index < 0 && saved.length >= 6) return api.notify('Delete a saved tour to make room.');
                const copy = JSON.parse(JSON.stringify(movie));
                if (index < 0) saved.unshift(copy);
                else saved[index] = copy;
                originals.set(movie, copy);
                if (save()) api.notify('Tour saved in this browser.');
                refresh();
            };
            refresh();
            const intro = el('section.cinema-intro', {},
                el('span.cinema-kicker', { text: 'Camera recorder' }), el('h2', { text: 'Direct a sky tour' }),
                note('Fly, pan or zoom for up to a minute. Tap Stop to add captions and share the replay. Save your draft before starting another flight.'),
                row(button('Record path', () => { recording = record(api, finish); }, true),
                    button('Screensaver', () => api.open('screensaver'))));
            layout.append(el('div.cinema-column', {}, intro, shelf));
            if (draft) layout.prepend(editor(draft, api, store));
            body.append(layout);
        }
    });
    const receive = async () => {
        const { hash } = location;
        if (!hash.startsWith(HASH)) return;
        const film = await decodeFilm(hash.slice(HASH.length));
        if (location.hash !== hash) return;
        if (!film) return api.notify('This tour link is incomplete or unsupported.');
        nameDraft(film);
        api.open('cinema', { film });
    };
    window.addEventListener('hashchange', receive);
    receive();
}
