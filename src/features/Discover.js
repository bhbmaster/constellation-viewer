// One window for the field tools, simulators and games. Each open call gets a
// fresh scroll area and may return a disposer for its animation and input handlers.
import { el, foldOptions, svg } from '../utils/Dom.js';
import { KIND_NAMES } from '../components/ObjectSearch.js';
import { setupNavigation } from './Navigation.js';

const GROUPS = ['Explore', 'Observe', 'Fly', 'Play', 'Tools'];
const FEATURED = [['what-if', 'comets', 'eclipse-lab'], ['worlds', 'depth', 'daily']];
const ICONS = {
    Explore: 'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',
    Observe: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 0 -6 0a3 3 0 1 0 6 0',
    Fly: 'M3 11 21 3l-8 18-2-8-8-2M11 13 21 3',
    Play: 'M8 5h8l2 4 3 2 1 7-2 2-4-4H8l-4 4-2-2 1-7 3-2ZM6 11h4M8 9v4M15 12h.1M17 10h.1',
    Tools: 'M5 3v6m0 4v8M3 9h4v4H3zM12 3v11m0 4v3m-2-7h4v4h-4zM19 3v3m0 4v11m-2-15h4v4h-4z'
};
const glyph = name => svg('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, ['path', { d: ICONS[name] }]);
const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function rewards(api) {
    const key = 'constellation-viewer.achievements';
    let entries = [];
    try {
        const stored = JSON.parse(localStorage.getItem(key));
        if (Array.isArray(stored)) entries = stored.filter(row => row && typeof row.title === 'string' && Number.isFinite(row.time));
    } catch { /* In-memory progress still works. */ }
    api.achieve = (id, title) => {
        if (entries.some(row => row.id === id)) return;
        entries.unshift({ id, title, time: Date.now() });
        try { localStorage.setItem(key, JSON.stringify(entries)); } catch { /* Session only. */ }
        api.notify('Achievement unlocked · ' + title);
    };
    api.register({
        id: 'awards', title: 'Achievements', group: 'Play', description: 'Review your discoveries and challenge awards.',
        open(body) {
            const list = el('section.award-list', {}, el('h3', { text: entries.length + ' earned' }),
                el('p.muted', { text: 'Earn awards by playing a challenge or exploring different tools. Your progress stays in this browser.' }));
            for (const { title, time } of entries) list.append(el('div', {}, glyph('Explore'), el('strong', { text: title }),
                el('small', { text: new Date(time).toLocaleDateString() })));
            body.append(list);
        }
    });
}

function catalogView(api, body, state, keyboard) {
    const search = el('input', {
        type: 'search', 'aria-label': 'Find tools, games or sky objects', placeholder: 'Search tools, flybys, games or objects…',
        autocomplete: 'off', spellcheck: 'false', value: state.text
    });
    const results = el('div.discovery-results');
    const tabs = el('nav.discover-groups', { 'aria-label': 'Categories' });
    const count = el('span.sr-only', { role: 'status' });
    let matches = [];
    let active = -1;
    const highlight = next => {
        if (!matches.length) return;
        matches[active]?.classList.remove('highlight');
        active = (next + matches.length) % matches.length;
        const node = matches[active];
        node.classList.add('highlight');
        node.scrollIntoView?.({ block: 'nearest' });
        count.textContent = node.textContent;
    };
    const card = (tool, featured = false, entry = null) => {
        const { title, description } = entry ?? tool;
        const key = entry ? tool.id + '-' + tool.entries.indexOf(entry) : tool.id;
        const button = el('button.discover-card', {
            'data-group': tool.group, 'data-tool': tool.id, 'data-key': key,
            click: () => {
                state.scroll = results.scrollTop;
                state.featureScroll = results.querySelector('.featured')?.parentElement.scrollLeft;
                state.focus = key;
                api.open(tool.id, entry?.context);
            }
        }, glyph(tool.group), el('span', {}, el('strong', { text: title }), el('small', { text: description })));
        if (featured) button.classList.add('featured');
        return button;
    };
    const tools = [...api.tools.values()];
    const surprise = () => {
        const options = tools.filter(tool => tool.group === 'Explore' || tool.id === 'flyby');
        const fresh = options.filter(tool => tool.id !== state.lastPick);
        const pick = list => list[Math.floor(Math.random() * list.length)];
        const tool = pick(fresh.length ? fresh : options);
        state.lastPick = tool.id;
        state.focus = 'surprise';
        state.scroll = results.scrollTop;
        state.featureScroll = results.querySelector('.featured')?.parentElement.scrollLeft;
        api.open(tool.id, tool.entries?.length ? pick(tool.entries).context : {});
    };
    const render = () => {
        results.replaceChildren();
        active = -1;
        const query = normalize(state.text);
        const all = state.group === 'All' && !query;
        const heroes = FEATURED[state.picks].map(id => api.tools.get(id)).filter(Boolean);
        if (all && heroes.length) {
            const shuffle = svg('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': true },
                ['path', { d: 'M3 6h2q3 0 5 4l4 6q1 2 4 2h3m-3-3 3 3-3 3M3 18h2q2 0 4-3m5-6q2-3 4-3h3m-3-3 3 3-3 3' }]);
            results.append(el('div.discovery-picks', {}, el('h3', { text: 'Featured' }),
                el('button', { text: 'More picks', click: () => {
                    state.picks = (state.picks + 1) % FEATURED.length;
                    render();
                    results.querySelector('.featured')?.focus({ preventScroll: true });
                } }),
                el('button', { 'data-key': 'surprise', click: surprise }, shuffle, 'Surprise me')),
            el('div.discovery-grid', {}, ...heroes.map(tool => card(tool, true))));
        }
        const matchesWords = (item, term) => {
            const words = term.split(/\s+/);
            // Shared descriptions should not fill the list with every object in a tool.
            if (item.subject && !words.some(word => word.length > 1 && normalize(item.subject).includes(word))) return false;
            const haystack = normalize([item.title, item.id, item.description, item.keywords].join(' '));
            return words.every(word => haystack.includes(word));
        };
        const stripPrefix = names => {
            const prefix = names.map(title => normalize(title) + ' ').find(term => query.startsWith(term));
            return prefix ? query.slice(prefix.length) : query;
        };
        if (query.length > 1 && state.group === 'All') {
            const objects = api.map.search.search(state.text).slice(0, 4);
            if (objects.length) results.append(el('h3', { text: 'On the sky' }), el('div.discovery-grid', {},
                ...objects.map(object => el('button.discover-card', {
                    click: () => {
                        api.close();
                        foldOptions();
                        api.map.followObject(object);
                    }
                }, glyph('Observe'), el('span', {}, el('strong', { text: object.name }),
                    el('small', { text: object.constellation ?? KIND_NAMES[object.type] ?? object.type }))))));
        }
        // Open a named encounter or experiment directly, preserving the exact
        // search result for Back. The unfiltered catalog still lists tools once.
        if (query.length > 1) {
            for (const tool of tools) {
                if (!tool.entries) continue;
                const term = stripPrefix([tool.title, ...(tool.aliases ?? [])]);
                const entries = tool.entries.filter(entry => matchesWords(entry, term));
                if (entries?.length) results.append(el('h3', { text: tool.title }), el('div.discovery-grid', {},
                    ...entries.map(entry => card(tool, false, entry))));
            }
        }
        for (const group of GROUPS) {
            if (!['All', group].includes(state.group)) continue;
            const selected = tools.filter(tool => tool.group === group && !(all && heroes.includes(tool))
                && matchesWords(tool, tool.aliases ? stripPrefix(tool.aliases) : query));
            if (selected.length) results.append(el('h3', { text: group }), el('div.discovery-grid', {}, ...selected.map(tool => card(tool))));
        }
        for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.textContent === state.group));
        matches = [...results.querySelectorAll('.discover-card')];
        if (!matches.length) results.append(el('p.muted', { text: 'No matches. Try a name like Saturn, or a tool like Measure.' }));
        count.textContent = matches.length + ' results';
        results.scrollTop = 0;
    };
    for (const group of ['All', ...GROUPS]) tabs.append(el('button', { text: group, click: () => {
        state.group = group;
        state.text = search.value = '';
        render();
    } }));
    search.addEventListener('input', () => {
        state.text = search.value;
        state.group = 'All';
        render();
    });
    search.addEventListener('keydown', e => {
        if (e.isComposing) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            highlight(e.key === 'ArrowDown' ? active + 1 : active < 0 ? matches.length - 1 : active - 1);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const tool = matches.find(button => normalize(button.querySelector('strong').textContent) === normalize(search.value));
            (matches[active] ?? tool ?? matches[0])?.click();
        }
    });
    body.classList.add('discovery-home');
    body.append(el('div.discovery-filter', {}, search, tabs, count), results);
    render();
    if (keyboard) {
        search.focus();
        search.select();
    } else {
        results.scrollTop = state.scroll;
        const featured = results.querySelector('.featured');
        if (featured && state.featureScroll) featured.parentElement.scrollLeft = state.featureScroll;
        if (state.focus) [...results.querySelectorAll('[data-key]')].find(b => b.dataset.key === state.focus)?.focus({ preventScroll: true });
    }
}

/** Connect feature modules and all the ways of entering them to a single dialog. */
export function setupDiscover(map, explore, player, challenges, modules) {
    const dialog = el('dialog', { id: 'discovery', 'aria-labelledby': 'discoveryTitle' });
    const title = el('h2', { id: 'discoveryTitle' });
    const back = el('button.discovery-back');
    const exit = el('button.close', { text: '×', 'aria-label': 'Close Discover', click: () => close() });
    const heading = el('header.discovery-bar', {}, back, title, exit);
    const toast = el('div.sky-toast', { hidden: true, role: 'status' });
    document.body.append(dialog, toast);
    const tools = new Map();
    const visited = new Set();
    let dispose, page, timer, state;
    const notify = text => {
        clearTimeout(timer);
        (dialog.open ? dialog : document.body).append(toast);
        toast.textContent = text;
        toast.hidden = false;
        timer = setTimeout(() => { toast.hidden = true; }, 2800);
        const current = timer;
        return () => { if (timer === current) toast.hidden = true; };
    };
    const clean = () => {
        const callback = dispose;
        back.onclick = null;
        dispose = null;
        page = null;
        callback?.();
    };
    const close = () => {
        clean();
        if (dialog.open) dialog.close();
        dialog.replaceChildren();
    };
    function open(id, context = {}) {
        const tool = tools.get(id);
        if (id && !tool) return notify('This tool is unavailable.');
        if (!dialog.open) state = { group: 'All', text: '', scroll: 0, picks: 0 };
        clean();
        explore.close();
        foldOptions();
        map.stopKeys();
        const body = page = el('div.feature-body', { 'data-view': id || 'home' });
        title.textContent = tool?.title ?? 'Discover';
        back.hidden = !tool;
        const parent = context.returnTo;
        back.textContent = '‹ ' + (parent?.label ?? 'Discover');
        back.onclick = () => open(parent?.id, parent?.context);
        dialog.replaceChildren(heading, body);
        if (!dialog.open) dialog.showModal();
        exit.focus({ preventScroll: true });
        if (!tool) {
            catalogView(api, body, state, context.keyboard);
            return;
        }
        const fail = error => {
            console.warn('Could not open ' + id, error);
            if (page === body) body.replaceChildren(el('p', { text: 'This view could not load. Return to Discover and try again.' }));
        };
        const ready = fn => {
            if (typeof fn !== 'function') return;
            if (page === body) dispose = fn;
            else fn();
        };
        try {
            const result = tool.open(body, context);
            if (result?.then) result.then(ready).catch(fail);
            else ready(result);
            if (tool.group !== 'Tools' && page === body && tool.id !== 'awards') {
                visited.add(id);
                if (visited.size === 5) api.achieve('explorer', 'Explore five tools in one visit');
            }
        } catch (error) { fail(error); }
    }
    const api = map.discover = { map, explore, player, challenges, tools, open, close, notify, register: tool => tools.set(tool.id, tool) };
    rewards(api);
    for (const setup of modules) setup(api);
    setupNavigation(api);
    document.getElementById('discoverButton').addEventListener('click', () => open());
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
    document.addEventListener('keydown', e => {
        if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k' || e.repeat) return;
        if (map.help.isOpen || map.challenge || player.isOpen || document.body.matches('.travel-active, .cinema-playing') ||
            document.querySelector('dialog[open]:not(#discovery)')) return;
        e.preventDefault();
        if (dialog.open && page?.classList.contains('discovery-home')) close();
        else open(null, { keyboard: true });
    });
    return api;
}
