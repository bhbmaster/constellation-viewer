// Search box: shows matches while typing and follows the chosen object
import { foldOptions } from '../utils/Dom.js';
import { ObjectSearch } from './ObjectSearch.js';

const MAX_RESULTS = 50;
const TYPE_ICONS = {
    star: '★', constellation: '✦', sun: '☉', moon: '☽', planet: '●',
    galaxy: '◯', nebula: '◯', globular: '●', open: '∴', dark: '◯', blackhole: '◉', satellite: '◇',
    pulsar: '✺', binary: '⚭', spinner: '★'
};

/**
 * Connect the search box to the map
 * @param {StarMap} starMap - Map that shows the chosen object
 */
export function setupSearch(starMap) {
    const input = document.getElementById('searchInput');
    const list = document.getElementById('searchResults');
    const search = new ObjectSearch();
    let results = [];
    let selected = -1;

    const close = () => {
        list.hidden = true;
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
            if (i === selected) item.scrollIntoView?.({ block: 'nearest' });
        });
    };

    const show = () => {
        const query = input.value.trim();
        if (query.length < 2) {
            close();
            return;
        }
        results = search.search(query).slice(0, MAX_RESULTS);
        selected = -1;
        list.replaceChildren(...results.map((object) => {
            const item = document.createElement('div');
            item.className = 'search-result-item';
            const magnitude = object.magnitude === undefined || !('ra' in object)
                ? '' : ` (mag ${object.magnitude.toFixed(1)})`;
            const place = object.constellation ? ` - ${object.constellation}` : '';
            item.textContent = `${TYPE_ICONS[object.type]} ${object.name}${magnitude}${place}`;
            item.addEventListener('click', () => choose(object));
            return item;
        }));
        if (results.length === 0) list.textContent = 'No objects found';
        list.hidden = false;
    };

    input.addEventListener('input', show);
    input.addEventListener('focus', show);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            close();
            input.blur();
        } else if (e.key === 'ArrowDown' && results.length) {
            e.preventDefault();
            highlight(Math.min(selected + 1, results.length - 1));
        } else if (e.key === 'ArrowUp' && results.length) {
            e.preventDefault();
            highlight(Math.max(selected - 1, 0));
        } else if (e.key === 'Enter' && results.length) {
            e.preventDefault();
            choose(results[Math.max(selected, 0)]);
        }
    });
    document.addEventListener('pointerdown', (e) => {
        if (!input.contains(e.target) && !list.contains(e.target)) close();
    });
}
