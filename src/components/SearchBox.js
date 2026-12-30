// Search box: shows matches while typing and follows the chosen object
import { el, foldOptions } from '../utils/Dom.js';
import { KIND_NAMES, ObjectSearch } from './ObjectSearch.js';
import { catalog } from './Profile.js';

const MAX_RESULTS = 50;
const TYPE_ICONS = {
    star: '★', constellation: '✦', sun: '☉', moon: '☽', planet: '●',
    galaxy: '◯', nebula: '◯', globular: '●', open: '∴', dark: '◯', blackhole: '◉', satellite: '◇',
    pulsar: '✺', binary: '⚭', spinner: '★'
};

function option(object, index, choose) {
    const { type, name, constellation, parent } = object;
    const mag = object.magnitude ?? object.mag;
    const kind = KIND_NAMES[type] ?? type;
    const description = object.catalogLabel || constellation || parent;
    const magnitude = mag != null && 'ra' in object && mag.toFixed(1);
    const detail = [description || kind, magnitude && `Mag ${magnitude}`].filter(Boolean).join(' · ');
    const label = [name, kind, description, magnitude && `Magnitude ${magnitude}`].filter(Boolean).join(', ');
    return el('div.search-result-item', {
        id: `searchOption-${index}`, role: 'option', 'aria-selected': 'false', 'aria-label': label, click: () => choose(object)
    },
    el('span.search-icon', { text: TYPE_ICONS[type], 'aria-hidden': 'true' }),
    el('span.search-name', { text: name }),
    el('small.search-meta', { text: detail }));
}

/** Connect the search box to the map. */
export function setupSearch(starMap) {
    const input = document.getElementById('searchInput');
    const list = document.getElementById('searchResults');
    const status = document.getElementById('searchStatus');
    const search = starMap.search ??= new ObjectSearch();
    let results = [];
    let selected = -1;
    let pending;

    const close = () => {
        clearTimeout(pending?.timer);
        pending = null;
        list.hidden = true;
        status.textContent = '';
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        results = [];
        selected = -1;
    };

    const choose = (object) => {
        starMap.followObject(object);
        input.value = '';
        input.blur();
        close();
        foldOptions();
    };

    const highlight = (index) => {
        selected = index;
        [...list.children].forEach((item, i) => {
            item.classList.toggle('selected', i === selected);
            item.setAttribute('aria-selected', String(i === selected));
        });
        const item = list.children[index];
        input.setAttribute('aria-activedescendant', item.id);
        item.scrollIntoView?.({ block: 'nearest' });
    };

    const render = (matches, message = 'No objects found') => {
        results = matches.slice(0, MAX_RESULTS);
        list.replaceChildren(...results.map((object, i) => option(object, i, choose)));
        if (!results.length) list.append(el('div', { role: 'option', 'aria-disabled': 'true', text: message }));
        status.textContent = results.length ? `${results.length} ${results.length === 1 ? 'match' : 'matches'}` : message;
        list.scrollTop = 0;
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
    };

    // Only explicit catalog numbers fetch profiles. A new query or dismissal cancels
    // the pending choice, including an Enter pressed while the stars were loading.
    const lookup = async request => {
        if (request.started) return;
        request.started = true;
        let matches = [];
        let message;
        try {
            for (const faint of [false, true]) {
                const rows = await catalog(faint);
                if (pending !== request) return;
                const indexes = [];
                // A few HD numbers identify multiple components with different HIP numbers.
                rows.forEach((row, i) => {
                    if (Number(row[request.column]) === request.number) indexes.push(i);
                });
                if (!indexes.length) continue;
                if (faint) await starMap.sky.faintReady;
                if (pending !== request) return;
                if (faint && !starMap.sky.available) {
                    message = 'Faint stars require WebGL 2.';
                    break;
                }
                matches = indexes.map(index => {
                    const star = starMap.findObject({ type: 'star', [faint ? 'faintIndex' : 'id']: index });
                    if (!star) throw new Error('Star position unavailable');
                    const hip = `HIP ${rows[index][0]}`;
                    const hd = rows[index][7] && `HD ${rows[index][7]}`;
                    const name = faint ? hip : star.name || hip;
                    return { ...star, name, catalogLabel: [name !== hip && hip, hd].filter(Boolean).join(' · ') };
                });
                break;
            }
        } catch {
            message = 'Star data unavailable. Try again.';
        }
        if (pending !== request) return;
        pending = null;
        if (request.choose && matches.length) choose(matches[0]);
        else render(matches, message);
    };

    const show = () => {
        close();
        const query = input.value.trim();
        if (query.length < 2) return;
        const match = /^(hip|hd)\s*(\d{1,6})$/i.exec(query);
        if (match && Number(match[2]) > 0) {
            const request = { column: match[1].toLowerCase() === 'hip' ? 0 : 7, number: Number(match[2]) };
            pending = request;
            render([], 'Searching star catalogs…');
            request.timer = setTimeout(() => lookup(request), 180);
        } else render(search.search(query));
    };

    input.addEventListener('input', show);
    input.addEventListener('focus', show);
    // Keep focus in the combobox until a pointer click can select the option.
    list.addEventListener('mousedown', event => event.preventDefault());
    input.addEventListener('blur', close);
    input.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape') {
            close();
            input.blur();
        } else if (e.key === 'ArrowDown' && results.length) {
            e.preventDefault();
            highlight(Math.min(selected + 1, results.length - 1));
        } else if (e.key === 'ArrowUp' && results.length) {
            e.preventDefault();
            highlight(selected < 0 ? results.length - 1 : Math.max(selected - 1, 0));
        } else if (e.key === 'Enter' && pending) {
            e.preventDefault();
            pending.choose = true;
            clearTimeout(pending.timer);
            lookup(pending);
        } else if (e.key === 'Enter' && results.length) {
            e.preventDefault();
            choose(results[Math.max(selected, 0)]);
        }
    });
    document.addEventListener('pointerdown', (e) => {
        if (!input.contains(e.target) && !list.contains(e.target)) close();
    });
}
