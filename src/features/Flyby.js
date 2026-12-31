// Read actual encounter tracks as a pair of equally scaled instruments.
import { el, svg } from '../utils/Dom.js';
import { KM } from '../utils/Units.js';
import { dot, length, normalize, subtract } from '../utils/Vector.js';
import { EARTH_RADIUS, ENCOUNTERS, closest, stateAt } from './CometsOrbit.js';

const MINUTE = 60000;
const questions = [
    ['distance', false], ['speed', true], ['distance', true], ['speed', false], ['distance', false]
];
const pick = values => values[Math.floor(Math.random() * values.length)];

function measure(event) {
    const time = closest(event);
    const { position, velocity } = stateAt(event, time);
    return {
        event, time, position, velocity,
        distance: length(position) / KM, speed: length(velocity) / KM / 86400
    };
}

/** Pair objects of the same kind. Avoid nearly identical readings or a tiny speck beside a huge arc. */
export function flybyRounds() {
    const tracks = ENCOUNTERS.map(measure);
    const used = new Set();
    return questions.map(([metric, comet]) => {
        const pool = tracks.filter(item => item.event.comet === comet);
        const pairs = pool.flatMap((a, i) => pool.slice(i + 1).map(b => [a, b])).filter(([a, b]) => {
            const ratio = Math.max(a[metric], b[metric]) / Math.min(a[metric], b[metric]);
            return ratio > 1.12 && ratio < (metric === 'distance' ? 5 : 3);
        });
        const fresh = pairs.filter(pair => pair.every(track => !used.has(track)));
        const pair = pick(fresh.length ? fresh : pairs);
        pair.forEach(track => used.add(track));
        if (Math.random() < 0.5) pair.reverse();
        const [a, b] = pair;
        const answer = metric === 'speed' ? a.speed > b.speed : a.distance < b.distance;
        return { pair, metric, winner: answer ? a : b };
    });
}

const nameOf = ({ name, year }) => name.startsWith(year + ' ') ? name : name + ' · ' + year;
const reading = (track, speed) => speed ? track.speed.toFixed(2) + ' km/s' :
    Math.round(track.distance).toLocaleString('en-US') + ' km';

// In each encounter plane, put the radius at closest approach along the
// horizontal axis. For the speed puzzle center the chart on the passing body.
function diagram(track, speed, maximum) {
    const { position, velocity, event, time } = track;
    const radial = normalize(position), along = normalize(velocity);
    // Keep Earth's full disk visible even for the lowest two passes.
    const scale = speed ? 131 / (maximum * 120) : Math.min(194 / maximum, 65 * KM / EARTH_RADIUS);
    const radius = Math.max(5, EARTH_RADIUS / KM * scale);
    const x = speed ? 160 : Math.max(52, radius + 13);
    const point = offset => {
        const v = stateAt(event, time + offset).position;
        const delta = speed ? subtract(v, position) : v;
        const dx = dot(delta, speed ? along : radial) / KM;
        const dy = dot(delta, speed ? radial : along) / KM;
        return [x + dx * scale, 82 - dy * scale];
    };
    const span = speed ? 2 * MINUTE : Math.min(time - event.start, event.end - time, 103000 / (scale * track.speed));
    const curve = Array.from({ length: 49 }, (_, i) => point(span * (i / 24 - 1)).join(',')).join(' ');
    const chart = svg('svg', { viewBox: '0 0 320 164', 'aria-hidden': true });
    const circle = ([cx, cy], r, fill, opacity = 1) => svg('circle', { cx, cy, r, fill, opacity });
    const center = point(0);
    if (speed) {
        for (let i = -5; i <= 5; i++) {
            const at = x + i * 26;
            chart.append(svg('path', { d: 'M' + at + ' 44v76', stroke: '#9fbeec28' }));
        }
    } else {
        for (const r of [48.5, 97, 145.5, 194]) {
            chart.append(svg('circle', { cx: x, cy: 82, r, fill: 'none', stroke: '#9fbeec33' }));
        }
        const earth = [x, 82];
        chart.append(svg('line', { x1: x, y1: 82, x2: center[0], y2: 82, stroke: '#e6eeff', 'stroke-dasharray': '3 4' }),
            circle(earth, radius + 6, '#78bfff', 0.12), circle(earth, radius + 1, '#99ebff'),
            circle(earth, radius, '#337cca'), circle([x + radius / 4, 82 + radius / 7], radius * 0.8, '#162c61'));
    }
    chart.append(svg('polyline', { points: curve, fill: 'none', stroke: 'currentColor', 'stroke-width': 2 }));
    if (speed) {
        for (const minute of [-2, -1, 1, 2]) chart.append(circle(point(minute * MINUTE), 4, 'currentColor'));
    }
    chart.append(circle(center, 17, 'currentColor', 0.11), circle(center, 10, 'currentColor', 0.26),
        circle(center, 6, 'currentColor'), circle(center, 3, '#fff'));
    return chart;
}

function play(body, api, { rounds = flybyRounds(), index = 0, score = 0, answer } = {}) {
    const game = el('section.flyby-game');
    body.append(game);
    function show(focus = false) {
        const { pair, winner, metric } = rounds[index];
        const speed = metric === 'speed';
        const maximum = Math.max(...pair.map(track => track[metric]));
        const result = el('div.flyby-result', { role: 'status' });
        const count = el('strong', { text: score + ' correct' });
        const cards = el('div.flyby-pair');
        const choices = pair.map((track, i) => {
            const label = nameOf(track.event);
            const value = el('span', { text: 'Choose ' + (i ? 'B' : 'A') });
            const equivalent = Math.round(100 * track[metric] / maximum);
            const choice = el('button', {
                'aria-label': label + ', ' + (speed ? 'track length ' : 'gap from Earth ') + equivalent + ' chart units',
                click: () => reveal(i)
            }, el('strong', { text: label }), diagram(track, speed, maximum), value);
            return choice;
        });
        function reveal(chosen) {
            const correct = pair[chosen] === winner;
            const total = score + Number(correct);
            count.textContent = total + ' correct';
            choices.forEach((card, j) => {
                card.disabled = true;
                card.classList.toggle('winner', pair[j] === winner);
                card.removeAttribute('aria-label');
                card.lastChild.textContent = reading(pair[j], speed);
            });
            const other = pair.find(item => item !== winner);
            const difference = speed ? (winner.speed - other.speed).toFixed(2) + ' km/s faster' :
                Math.round(other.distance - winner.distance).toLocaleString('en-US') + ' km closer';
            const last = index === rounds.length - 1;
            const next = el('button.main-button', {
                text: last ? 'Play again' : 'Next round',
                click: () => {
                    if (last) rounds = flybyRounds();
                    score = last ? 0 : total;
                    index = last ? 0 : index + 1;
                    show(true);
                }
            });
            result.append(el('strong', { text: (correct ? 'Correct! ' : '') + nameOf(winner.event) + ' passes ' + difference + '.' }));
            if (last) {
                result.append(el('strong', { text: 'Final score · ' + total + ' / ' + rounds.length }));
                if (total === rounds.length) api.achieve('flyby-perfect', 'Flyby expert');
            }
            result.append(el('div.flyby-links', {}, ...pair.map(item => el('button', {
                text: 'Replay ' + nameOf(item.event),
                click: () => api.open('comets', {
                    encounter: item.event.id,
                    returnTo: { id: 'flyby', label: 'Game', context: { rounds, index, score, answer: chosen } }
                })
            }))), next);
            next.focus({ preventScroll: true });
            next.scrollIntoView?.({ block: 'nearest' });
        }
        cards.append(...choices);
        game.replaceChildren(el('div.flyby-progress', {}, el('span', { text: 'Round ' + (index + 1) + ' of ' + rounds.length }), count),
            el('h3', { text: speed ? 'Which flies faster past Earth?' : 'Which passes closer to Earth?' }),
            el('p', { text: speed ? 'Each dot is one minute apart. Look for the longer track.' :
                'Look for the smaller gap between Earth and the glowing point at closest approach.' }),
            cards, result,
            el('p.flyby-note', {}, 'Both views use the same scale. ' + (speed
                ? 'Speed is relative to Earth at closest approach.'
                : 'Distances start at Earth’s center. Small symbols are enlarged.') +
                ' Each pass is shown in its own plane. Future visits are predictions. ',
            el('a', { text: 'JPL Horizons ↗', href: 'https://ssd.jpl.nasa.gov/horizons/', target: '_blank', rel: 'noopener noreferrer' })));
        body.scrollTop = 0;
        if (focus) choices[0].focus({ preventScroll: true });
        else if (answer !== undefined) reveal(answer);
    }
    show();
}

export function setupFlyby(api) {
    api.register({
        id: 'flyby', title: 'Flyby challenge', group: 'Play',
        description: 'Read the tracks of real comets and asteroids. Which flies faster or passes closer?',
        open: (body, context) => play(body, api, context)
    });
}
