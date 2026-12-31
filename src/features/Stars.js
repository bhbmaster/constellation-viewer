// Three ways to explore distances in the same catalogs as the Details window.
import { catalog } from '../components/Profile.js';
import { STARS } from '../data/ConstellationData.js';
import { el, foldOptions } from '../utils/Dom.js';
import { LIGHT_YEAR, PARSEC } from '../utils/Units.js';
import { depth } from './StarsDepth.js';
import { measure } from './StarsMeasure.js';

const DAY = 86400000;
const YEAR = 365.25 * DAY;
const card = (...items) => el('section.stars-card', {}, ...items);
const note = text => el('p.stars-note', { text });
const number = (n, digits = 3) => n.toLocaleString('en-US', { maximumSignificantDigits: digits });

/** Find nearby emission dates, preserving the row identity even when columns are missing. */
export function birthdayMatches(tables, birth, today) {
    if (!Number.isFinite(today - birth) || birth > today) return [];
    const target = (today - birth) / YEAR;
    const best = [];
    tables.forEach((rows, table) => rows.forEach(([hip, spectral, pc, error], index) => {
        if (!(pc > 0)) return;
        const ly = pc * PARSEC / LIGHT_YEAR;
        const offset = target - ly;
        const difference = Math.abs(offset);
        if (best.length === 6 && best[5].difference <= difference) return;
        best.push({ hip, spectral, index, faint: !!table, ly, difference, offset, uncertainty: error > 0 ? ly * error / 100 : null });
        best.sort((a, b) => a.difference - b.difference);
        if (best.length > 6) best.pop();
    }));
    return best;
}

const span = years => years < 1 / 365 ? '<1 d' : years < 1 ? `${Math.round(years * 365.25)} d` : `${number(years)} yr`;

function birthday(body, { map, close }) {
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const input = el('input', { type: 'date', autocomplete: 'off', required: true,
        min: '1000-01-01', max: new Date(today).toISOString().slice(0, 10) });
    const bright = el('input', { type: 'checkbox', checked: !map.sky.available, disabled: !map.sky.available });
    const results = el('div.stars-results', { 'aria-live': 'polite' });
    const hint = el('section.stars-example', {},
        el('div.stars-rays', { 'aria-hidden': true }, el('i'), el('i'), el('i')),
        el('h3', { text: 'A journey through time' }),
        note('One light-year is the distance light travels in a year. For a 25th birthday, look for a star about 25 light-years away.'),
        el('button', { text: 'Try January 1, 2000', click: () => { input.value = '2000-01-01'; find(); } }));
    results.append(hint);
    let sequence = 0;
    async function find() {
        const token = ++sequence;
        const birth = input.valueAsNumber;
        if (!input.checkValidity() || !Number.isFinite(birth)) {
            results.textContent = 'Choose a date between the year 1000 and today.';
            return;
        }
        results.textContent = 'Checking light travel times…';
        const tables = [await catalog(false).catch(() => [])];
        if (!bright.checked) {
            await map.sky.faintReady;
            if (map.sky.faintStars) tables.push(await catalog(true).catch(() => []));
        }
        if (sequence !== token) return;
        const matches = birthdayMatches(tables, birth, today);
        const limited = tables.filter(rows => rows.length).length < (bright.checked ? 1 : 2);
        results.replaceChildren();
        if (limited) results.append(note('Some catalogs could not load. Try again to include those stars.'));
        if (!matches.length) return;
        results.append(el('h3', { text: `Light arriving today · target ${number((today - birth) / YEAR, 4)} ly` }));
        for (const { hip, spectral, ly, faint, index, difference, offset, uncertainty } of matches) {
            const name = (!faint && STARS[index]?.name) || `HIP ${hip}`;
            const detail = [name.startsWith('HIP ') ? '' : `HIP ${hip}`, spectral].filter(Boolean).join(' · ');
            const delta = difference < 1 / 365 ? 'Within a day' : `${span(difference)} ${offset > 0 ? 'later' : 'earlier'}`;
            const uncertaintyText = uncertainty ? `± ${span(uncertainty)}` : 'Uncertainty unknown';
            const show = () => {
                const star = map.findObject({ type: 'star', [faint ? 'faintIndex' : 'id']: index });
                if (!star) return;
                close();
                foldOptions();
                if (map.space.active) map.space.leave();
                map.followObject({ ...star, name });
                if (faint && map.zoom < 8) map.zoomToObject();
            };
            results.append(el('button.stars-match', { click: show, title: 'Show on sky map' },
                el('span', {}, el('strong', { text: name }), el('small', { text: detail })),
                el('span', {}, el('strong', { text: `${number(ly, 4)} ly` }), el('small', { text: `${delta} · ${uncertaintyText}` })), '↗'));
        }
    }
    const form = el('form.stars-form', { submit: e => { e.preventDefault(); find(); }, autocomplete: 'off' },
        el('label', {}, 'Birthday or other date', input),
        el('label.stars-check', {}, bright, ' Bright stars only'),
        el('button.main-button', { type: 'submit', text: 'Find my stars' }));
    form.addEventListener('input', () => { sequence++; results.replaceChildren(hint); });
    body.append(el('div.stars-layout', {}, card(el('h3', { text: 'When did this light leave?' }),
        note('Find stars whose light left around a special date and reaches Earth today. The date stays in this window.'),
        form, note('Earlier and later refer to your date. XHIP distance errors become timing uncertainties. Even the closest matches are estimates.'),
        !map.sky.available && note('The 2D map supports the bright star catalog.')), results));
    return () => { sequence++; input.value = ''; };
}

export function setupStars(api) {
    api.register({ id: 'birthday', title: 'Birthday stars', group: 'Explore',
        description: 'Find starlight that left around a special date.', open: body => birthday(body, api) });
    api.register({ id: 'depth', title: '3D constellations', group: 'Explore',
        description: 'Rotate a familiar pattern to see how far apart its stars lie.', open: (body, context) => depth(body, api, context) });
    api.register({ id: 'measure', title: 'Measure', group: 'Observe',
        description: 'Compare two objects by distance, angle, size and brightness.', open: (body, context) => measure(body, api, context) });
}
