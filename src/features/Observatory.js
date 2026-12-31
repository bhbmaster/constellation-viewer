// Personal observing records. Only identifiers and deliberate journal entries persist.
// Visits never save the observer's location, sky layers, or the camera position.
import { KIND_NAMES } from '../components/ObjectSearch.js';
import { planNight } from '../components/NightPlan.js';
import { clockOf } from '../components/Tonight.js';
import { el, foldOptions } from '../utils/Dom.js';
import { TimeUtils } from '../utils/TimeUtils.js';

const LIBRARY = 'constellation-viewer.observatory.v1';
const RECENT = 'constellation-viewer.recent.v1';
const FAVORITES = 'Favorites';
const HISTORY_LIMIT = 64;
const RECENT_LIMIT = 24;

const validTarget = item => item && typeof item.type === 'string' && typeof item.name === 'string'
    && [item.faintIndex, item.id].every(i => i == null || (Number.isInteger(i) && i >= 0));
const validNote = note => note && Number.isFinite(note.time) && TimeUtils.isValidDate(new Date(note.time))
    && typeof note.instrument === 'string' && typeof note.text === 'string';
const validItem = item => validTarget(item?.target) && typeof item.collection === 'string'
    && Array.isArray(item.notes) && item.notes.every(validNote);

function load(raw, valid) {
    try {
        const data = JSON.parse(raw);
        return Array.isArray(data) ? data.filter(valid) : [];
    } catch {
        return [];
    }
}

function targetOf({ name, type, id, faintIndex }) {
    if (type !== 'star') return { name, type };
    if (faintIndex != null) return { type, faintIndex, name: name || 'Faint star' };
    return { type, id, name: name || 'Unnamed star' };
}

// A name alone can identify several different stars. Keep the same catalog rows as shared views.
function keyOf(target) {
    if (target.faintIndex != null) return 'faint:' + target.faintIndex;
    if (target.type === 'star' && target.id != null) return 'bright:' + target.id;
    return target.type + ':' + target.name;
}

function label(target) {
    if (target.faintIndex != null && !/^HIP /.test(target.name)) return 'Faint star #' + (target.faintIndex + 1);
    if (target.id != null && target.name === 'Unnamed star') return 'Star #' + (target.id + 1);
    return target.name;
}

const countNotes = count => count + (count === 1 ? ' observation' : ' observations');

class Observatory {
    constructor(api) {
        this.map = api.map;
        this.notify = api.notify;
        this.entries = new Map();
        this.recent = [];
        this.sync();
        this.start = { ...api.map.viewCenter, zoom: api.map.zoom };
        this.history = [null]; // first Back returns to the original sky
        this.index = 0;
        this.last = null;
        this.record();
    }

    sync() {
        if (this.temporary) return;
        try {
            const items = load(localStorage.getItem(LIBRARY), validItem);
            this.entries = new Map(items.map(item => [keyOf(item.target), item]));
            this.recent = load(localStorage.getItem(RECENT), validTarget).slice(0, RECENT_LIMIT);
        } catch {
            this.temporary = true;
        }
    }

    store(key, items) {
        if (this.temporary) return;
        try {
            localStorage.setItem(key, JSON.stringify(items));
        } catch {
            this.temporary = true;
        }
    }

    entry(object) {
        const target = targetOf(object);
        return this.entries.get(keyOf(target)) ?? { target, collection: '', notes: [] };
    }

    update(item, changes) {
        // Merge unrelated objects, but never replace notes edited in another tab.
        this.sync();
        if (JSON.stringify(this.entry(item.target)) !== JSON.stringify(item)) {
            this.notify('This object changed in another tab. Copy any draft notes, then reopen it from Library.');
            return false;
        }
        Object.assign(item, changes);
        const key = keyOf(item.target);
        this.entries.delete(key);
        if (item.collection || item.notes.length) this.entries.set(key, item);
        this.store(LIBRARY, [...this.entries.values()]);
        this.onChange?.();
        return true;
    }

    isSaved(object = this.map.selectedObject) {
        return Boolean(object && this.entry(object).collection);
    }

    save(object = this.map.selectedObject) {
        if (!object) {
            this.notify('Select an object to save it.');
            return false;
        }
        const item = this.entry(object);
        if (!this.update(item, { collection: item.collection || FAVORITES })) return false;
        this.notify(this.temporary ? 'Saved for this session only. Browser storage is unavailable.'
            : `${label(item.target)} saved in ${item.collection}.`);
        return true;
    }

    remember(target) {
        const key = keyOf(target);
        this.recent = [target, ...this.recent.filter(other => keyOf(other) !== key)].slice(0, RECENT_LIMIT);
        this.store(RECENT, this.recent);
    }

    // Called by StarMap on selection changes and clock ticks. Ignore animation frames,
    // scripted tours and the transient space entry before a flight has its destination.
    record() {
        const { selectedObject: object, space, challenge } = this.map;
        if (this.moving || challenge || document.body.matches('.has-player, .cinema-playing, .has-game')) return;
        if (this.last === object && this.inSpace === space.active) return;
        if (this.last === object && space.active && !space.target && !space.telescope) return;
        this.last = object;
        this.inSpace = space.active;
        if (object) {
            const target = targetOf(object);
            const key = keyOf(target);
            const current = this.history[this.index];
            const destination = { target, flight: space.active };
            if (current && keyOf(current.target) === key && current.flight === destination.flight) {
                this.history[this.index] = destination;
            } else {
                this.history.splice(this.index + 1, Infinity, destination);
                if (this.history.length > HISTORY_LIMIT) this.history.shift();
                this.index = this.history.length - 1;
            }
            if (!this.recent.length || keyOf(this.recent[0]) !== key) this.remember(target);
        }
        this.onChange?.();
    }

    get canBack() { return this.index > 0; }
    get canForward() { return this.index + 1 < this.history.length; }
    back() { return this.move(-1); }
    forward() { return this.move(1); }

    clearRecent() {
        this.recent = [];
        this.history = [null];
        this.index = 0;
        this.store(RECENT, []);
        this.onChange?.();
    }

    resolve(target) {
        const object = this.map.findObject(target);
        if (object && target.type === 'star' && /^HIP \d+$/.test(target.name)) return { ...object, name: target.name };
        if (object) return object;
        if (target.type === 'satellite' && this.map.satellites.has(target.name)) return target;
        return this.map.arsenal.clouds.find(item => item.name === target.name && item.type === target.type);
    }

    go(object, flight) {
        const map = this.map;
        foldOptions();
        if (!flight && map.space.active) {
            const moving = this.moving;
            this.moving = true;
            try { map.space.leave(); } finally { this.moving = moving; }
        }
        if (!object) {
            map.followingObject = null;
            map.selectObject(null);
            map.flyTo(this.start, this.start.zoom);
        } else if (flight || object.type === 'satellite') map.visit(object);
        else map.followObject(object);
    }

    move(step) {
        const index = this.index + step;
        if (index < 0 || index >= this.history.length) return false;
        const destination = this.history[index];
        const object = destination && this.resolve(destination.target);
        // A temporary object (for instance a user-created nebula) can disappear.
        if (destination && !object) {
            this.history.splice(index, 1);
            if (step < 0) this.index--;
            this.onChange?.();
            return this.move(step);
        }
        this.index = index;
        this.moving = true;
        try {
            this.go(object, destination?.flight);
            if (destination) this.remember(destination.target);
        } finally {
            this.moving = false;
            this.last = this.map.selectedObject;
            this.inSpace = this.map.space.active;
            this.onChange?.();
        }
        return true;
    }
}

const button = (text, click, primary = false) =>
    el(primary ? 'button.main-button' : 'button', { text, click, type: 'button' });
const field = (title, control) => el('label', {}, title, control);
const option = (value, text = value) => el('option', { value, text });
const typeOf = target => KIND_NAMES[target.type] ?? target.type;
const badges = {
    star: '✦', planet: '◉', sun: '☉', moon: '☽', constellation: '✧', satellite: '◇',
    galaxy: '◎', blackhole: '◌', nebula: '∴', binary: '⚭'
};

function heading(target, eyebrow) {
    return el('div.obs-heading', {},
        el('span.obs-glyph', { 'aria-hidden': 'true', text: badges[target.type] ?? '✧' }),
        el('div', {}, el('small', { text: eyebrow }), el('h3', { text: label(target) })));
}

function openLibrary(api, body, book, context) {
    const { map } = api;
    book.sync();
    const root = el('section.observatory');
    const content = el('div');
    const warnings = el('p.obs-hint', { role: 'status' });
    const storage = () => {
        warnings.textContent = book.temporary
            ? 'Browser storage is unavailable or full. New changes will be lost when you leave this page.'
            : 'Your library and recent destinations stay in this browser. Clearing site data erases them.';
    };
    root.append(content, warnings);
    body.append(root);
    storage();
    const all = () => [...book.entries.values()].reverse();
    const collections = () => [...new Set([FAVORITES, ...all().map(item => item.collection).filter(Boolean)])];
    const zone = map.selectedTimezone || 'local';
    const stamp = time => TimeUtils.formatTime(new Date(time), zone);
    let section = 'Saved';
    let query = '';
    let filter = '';
    let closed = false;
    let suggestions;

    const go = async (target, flight = false, time) => {
        if (target.faintIndex != null && !map.sky.faintStars) await map.sky.faintReady;
        if (closed) return;
        const object = book.resolve(target);
        if (!object) {
            api.notify('This object is unavailable. For a temporary satellite, reload its group and select it again.');
            return;
        }
        api.close();
        if (time != null) {
            map.stopPlayback();
            map.setDate(new Date(time));
        }
        book.go(object, flight);
    };

    // Offer a first target using the same place, time and visibility calculations as Tonight.
    function ideas(results) {
        suggestions ??= planNight(map.solarSystem, map.homeBase, map.currentDate).targets
            .filter(item => item.best)
            .sort((a, b) => b.best.altitude - a.best.altitude)
            .filter((item, index, items) => index === items.findIndex(other => item.group === other.group));
        if (!suggestions.length) return;
        const clock = clockOf(map);
        results.append(el('h3.obs-title', { text: 'Ideas for the night sky over ' + map.homeBase.name }));
        for (const { object, best, need, note = '' } of suggestions) {
            const target = targetOf(object);
            results.append(el('article.obs-card', {},
                heading(target, need),
                el('p', { text: `${Math.round(best.altitude)}° high on ${clock.day(best.time)} at ${clock.time(best.time)}${clock.zoneNote}. ${note}` }),
                el('div.obs-actions', {},
                    button('☆ Save', () => { book.save(object); library(); }),
                    button('Preview', () => go(target, false, best.time)))));
        }
    }

    function library() {
        const records = all();
        const pinned = records.filter(item => item.collection);
        const log = records.flatMap(item => item.notes.map(note => ({ ...item, note }))).sort((a, b) => b.note.time - a.note.time);
        const recent = book.recent.map(target => book.entry(target));
        const sections = { Saved: pinned, Log: log, Recent: recent };
        const top = el('div.obs-banner');
        const selected = map.selectedObject ?? book.recent[0];
        if (selected) {
            const item = book.entry(selected);
            top.append(heading(item.target, (map.selectedObject ? 'Selected · ' : 'Last visited · ') + typeOf(item.target)),
                el('div.obs-actions', {},
                    !item.collection && button('☆ Save', () => { book.save(selected); library(); }),
                    button('Log observation', () => editor(item), true)));
        } else {
            top.append(el('div', {}, el('h3', { text: 'Your observing journal' }),
                el('p', { text: 'Select a target in the sky to save it or record what you saw.' })),
            button('Return to sky', () => api.close()));
        }
        const tabs = el('div.obs-tabs', { role: 'group', 'aria-label': 'Library sections' });
        for (const [name, items] of Object.entries(sections)) {
            const tab = button(name + ' · ' + items.length, () => { section = name; filter = query = ''; library(); });
            tab.setAttribute('aria-pressed', String(section === name));
            tabs.append(tab);
        }
        const results = el('div.obs-results');
        const search = el('input', { type: 'search', placeholder: 'Search objects and notes', value: query,
            'aria-label': 'Search my observatory', input: () => { query = search.value; render(); } });
        const select = el('select', { 'aria-label': 'Filter by collection', change: () => { filter = select.value; render(); } },
            option('', 'All collections'), ...collections().map(name => option(name)));
        select.value = filter;
        if (select.selectedIndex < 0) filter = select.value = '';
        const controls = el('div.obs-tools', {}, search, section !== 'Recent' && select);
        if (section === 'Recent' && recent.length) {
            const clear = button('Clear history', () => {
                if (clear.textContent === 'Confirm clear') { book.clearRecent(); library(); }
                else clear.textContent = 'Confirm clear';
            });
            controls.append(clear);
        }
        function render() {
            const wanted = query.trim().toLowerCase();
            const matches = sections[section].filter(({ target, collection, notes, note }) => {
                const parts = [label(target), typeOf(target), collection, ...(note ? [note] : notes).flatMap(n => [n.instrument, n.text])];
                return (!filter || collection === filter) && parts.some(p => p.toLowerCase().includes(wanted));
            });
            const empty = {
                Saved: 'Choose Save on a selected object to begin your first collection.',
                Log: 'Open an object to record what you saw and when.',
                Recent: 'Objects you select on the sky map or visit in flight appear here.'
            };
            results.replaceChildren(...matches.map(item => {
                const { target, note, notes, collection } = item;
                const detail = note ? stamp(note.time) : [typeOf(target), collection, notes.length && countNotes(notes.length)].filter(Boolean).join(' · ');
                return el('article.obs-card', {}, heading(target, detail),
                    note && el('p.obs-excerpt', { text: note.text }),
                    el('div.obs-actions', {}, button(note ? 'Show at time' : 'Go there', () => go(target, false, note?.time)),
                        button(note ? 'Edit entry' : 'Open', () => editor(book.entry(target), note))));
            }));
            if (!matches.length) results.append(el('p.obs-hint', { text: wanted || filter ? 'No matches. Try a different search.' : empty[section] }));
            if (section === 'Saved' && !pinned.length && !wanted && !filter) ideas(results);
        }
        content.replaceChildren(top, tabs, ...(sections[section].length ? [controls] : []), results);
        render();
        storage();
        body.scrollTop = 0;
    }

    function editor(item, edit, added) {
        const { target } = item;
        const header = el('div.obs-banner', {}, heading(target, typeOf(target)),
            el('div.obs-actions', {}, button('Go there', () => go(target)),
                map.sky.available && button('Fly there', () => go(target, true))));
        const shelf = el('form.obs-collection');
        const collection = el('input', { type: 'text', maxlength: 48, placeholder: FAVORITES, list: 'obs-collections' });
        const choices = el('datalist', { id: 'obs-collections' }, ...collections().map(name => option(name)));
        const save = el('button', { type: 'submit' });
        const status = el('p.obs-hint', { role: 'status' });
        const change = value => {
            if (!book.update(item, { collection: value })) return;
            showCollection();
            storage();
            status.textContent = value ? 'Saved in ' + value + '.' : 'Removed from saved objects. Your observations are unchanged.';
        };
        const remove = button('Unsave', () => change(''));
        function showCollection() {
            save.textContent = item.collection ? 'Update collection' : 'Save object';
            collection.value = item.collection;
            remove.hidden = !item.collection;
        }
        shelf.append(field('Collection', collection), choices, save, remove);
        shelf.addEventListener('submit', event => {
            event.preventDefault();
            change(collection.value.trim() || FAVORITES);
        });
        showCollection();

        const fields = TimeUtils.toInputValues(edit ? new Date(edit.time) : map.currentDate, zone);
        const date = el('input', { type: 'date', required: true, value: fields.date });
        const time = el('input', { type: 'time', required: true, step: 1, value: fields.time });
        const instrument = el('input', { type: 'text', maxlength: 80, placeholder: 'Eyes, binoculars, telescope…', value: edit?.instrument ?? '' });
        const text = el('textarea', { required: true, rows: 4, maxlength: 3000, placeholder: 'What did you see?' });
        text.value = edit?.text ?? '';
        const error = el('p.obs-hint', { role: 'alert' });
        const form = el('form.obs-card', {}, el('h3', { text: edit ? 'Edit observation' : 'New observation' }),
            el('div.obs-when', {}, field('Date', date), field(`Time (${zone})`, time)),
            field('Equipment (optional)', instrument), field('Notes', text), error,
            el('div.obs-actions', {}, el('button.main-button', { type: 'submit', text: edit ? 'Save changes' : 'Add observation' }),
                edit && button('Cancel', () => editor(item))));
        form.addEventListener('submit', event => {
            event.preventDefault();
            const instant = TimeUtils.fromInputValues(date.value, time.value, zone);
            if (!instant || !text.value.trim()) {
                error.textContent = 'Enter a date, time and observation.';
                return;
            }
            const values = TimeUtils.toInputValues(instant, zone);
            if (date.value !== values.date || values.time !== (time.value.length === 5 ? time.value + ':00' : time.value)) {
                error.textContent = 'That time falls outside the viewer’s range or skips ahead for daylight saving time.';
                return;
            }
            const note = { time: instant.getTime(), instrument: instrument.value.trim(), text: text.value.trim() };
            const notes = [...item.notes.filter(n => n !== edit), note].sort((a, b) => b.time - a.time);
            if (!book.update(item, { notes })) return;
            editor(item, null, note);
            if (!edit) api.achieve?.('observatory-first', 'First observation');
        });

        const timeline = el('div.obs-journal', {}, el('h3', { text: countNotes(item.notes.length) }));
        let savedRow;
        for (const note of item.notes) {
            const drop = button('Delete', () => {
                if (drop.textContent !== 'Confirm delete') {
                    drop.textContent = 'Confirm delete';
                    return;
                }
                if (!book.update(item, { notes: item.notes.filter(n => n !== note) })) return;
                editor(item, edit === note ? null : edit);
            });
            const row = el('article.obs-card', {},
                el('small', { text: [stamp(note.time), note.instrument].filter(Boolean).join(' · ') }),
                el('p', { text: note.text }),
                el('div.obs-actions', {}, button('Show at time', () => go(target, false, note.time)), button('Edit', () => editor(item, note)), drop));
            timeline.append(row);
            if (note === added) savedRow = row;
        }
        if (!item.notes.length) timeline.append(el('p.obs-hint', { text: 'The date and time start at the viewer’s clock. Set them to match your observing session.' }));
        content.replaceChildren(button('← Library', library), header, shelf, status, el('div.obs-editor', {}, form, timeline));
        storage();
        body.scrollTop = 0;
        savedRow?.scrollIntoView?.({ block: 'nearest' });
        if (edit) form.scrollIntoView?.({ block: 'nearest' });
    }

    if (context.object) editor(book.entry(context.object));
    else library();
    return () => { closed = true; };
}

export function setupObservatory(api) {
    const book = api.map.observatory = new Observatory(api);
    api.register({
        id: 'observatory', title: 'My observatory', group: 'Observe',
        description: 'Save favorite objects, log observations and return to recent destinations.',
        open: (body, context = {}) => openLibrary(api, body, book, context)
    });
}
