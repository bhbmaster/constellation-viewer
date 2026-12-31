// Games use the same J2000 stars as the map. The player's clock and camera stay untouched.
import { FIGURES, MOVING_STARS, starPosition } from '../data/StarMotion.js';
import { el, svg } from '../utils/Dom.js';
import { MathUtils } from '../utils/MathUtils.js';
import { LIGHT_YEAR, PARSEC } from '../utils/Units.js';
import { cross, dot, length, normalize, scale, subtract } from '../utils/Vector.js';

const ink = '#91e6ff';
const gold = '#ffc771';
const mint = '#75efd0';

function chart(label) {
    const node = svg('svg', { class: 'games-chart', viewBox: '0 0 460 282', 'aria-label': label, role: 'img' });
    // Fixed, faint background specks keep the silhouettes easy to read at small sizes.
    for (let i = 1; i <= 110; i++) {
        const x = (i * 132.9) % 460;
        const y = (i * i * 1.359) % 282;
        node.append(svg('circle', { cx: x, cy: y, r: i % 7 ? .65 : 1, fill: '#ccdeff', opacity: .2 + (i % 4) / 10 }));
    }
    return node;
}

function starAt(x, y, radius, color) {
    return svg('g', { transform: `translate(${x} ${y})` },
        ['circle', { r: radius * 4, opacity: .06, fill: color }],
        ['circle', { r: radius * 2, opacity: .2, fill: color }],
        ['circle', { r: radius, fill: color }],
        ['circle', { r: radius / 2, fill: 'white' }]);
}

// Stand at the center of the pattern and project onto a tangent plane.
// Using vectors keeps figures that cross 0h or wrap a pole intact.
export function figureChart(figure) {
    const points = [...new Set(figure.lines.flat())];
    const forward = figure.center.start;
    const east = normalize(cross([0, 0, 1], forward));
    const north = cross(forward, east);
    const plane = points.map(({ start }) => {
        const k = -1 / (1 + dot(start, forward));
        return [dot(start, east) * k, dot(start, north) * k];
    });
    const bounds = [0, 1].map(i => {
        const values = plane.map(point => point[i]);
        const lo = Math.min(...values), hi = Math.max(...values);
        return { mid: (lo + hi) / 2, size: hi - lo };
    });
    const zoom = Math.min(390 / bounds[0].size, 217 / bounds[1].size);
    const at = new Map(points.map((point, i) => [point,
        [230 + (plane[i][0] - bounds[0].mid) * zoom, 141 + (plane[i][1] - bounds[1].mid) * zoom]]));
    const field = chart('Constellation outline with its stars at the catalog epoch');
    for (const line of figure.lines) {
        const path = line.map(point => at.get(point).join(',')).join(' ');
        field.append(svg('polyline', { points: path, fill: 'none', stroke: '#89b9ff', 'stroke-width': 1.5, opacity: .7 }));
    }
    for (const [point, xy] of at) {
        const radius = MathUtils.getStarSize(point.star?.mag ?? 4) * 1.45;
        field.append(starAt(...xy, Math.max(radius, 2.2), MathUtils.getStarColor(point.star?.bv)));
    }
    return field;
}

export const patterns = FIGURES.filter(({ lines }) => new Set(lines.flat()).size >= 4);

// Schematic station placement. Links and fuel costs use 3D catalog positions.
// Earth's orbit is negligible on this scale, so Earth and the Sun share one stop.
const layout = {
    Arcturus: [55, 37], Rutilicus: [130, 94], Vega: [47, 155], Altair: [116, 219],
    Fomalhaut: [237, 241], 'Beta Hydri': [360, 211], Sirius: [332, 124],
    Procyon: [237, 54], Pollux: [332, 25], Castor: [416, 76], Earth: [217, 145]
};
const nodes = Object.entries(layout).map(([name, [x, y]]) => {
    const entry = MOVING_STARS.find(({ star }) => star.name === name);
    const position = entry ? scale(starPosition(entry, 0), PARSEC / LIGHT_YEAR) : [0, 0, 0];
    return { name, x, y, position, color: entry ? MathUtils.getStarColor(entry.star.bv) : mint };
});
const ranges = new Map(nodes.map(from => [from.name, nodes.flatMap(to => {
    const distance = length(subtract(to.position, from.position));
    return distance > 0 && distance <= 24 ? [{ name: to.name, cost: Math.ceil(distance) }] : [];
})]));

/** Minimum fuel and route, with Earth off limits until the beacon is collected. */
export function bestRoute(start, goal) {
    const open = new Set(ranges.keys());
    if (goal !== 'Earth') open.delete('Earth');
    const routes = new Map([[start, { cost: 0, path: [] }]]);
    while (open.size) {
        const from = [...open].filter(name => routes.has(name)).sort((a, b) => routes.get(a).cost - routes.get(b).cost)[0];
        if (!from || from === goal) break;
        open.delete(from);
        const route = routes.get(from);
        for (const { name, cost } of ranges.get(from)) {
            const total = route.cost + cost;
            if (open.has(name) && total < (routes.get(name)?.cost ?? Infinity)) {
                routes.set(name, { cost: total, path: [...route.path, name] });
            }
        }
    }
    return routes.get(goal);
}

function routeChart(current, target, trail, available, jump) {
    const field = chart(`Jump network. You are at ${current}. Reach ${target}.`);
    const reachable = name => available.some(row => row.name === name);
    for (const from of nodes) {
        for (const { name } of ranges.get(from.name)) {
            if (from.name > name) continue;
            const to = nodes.find(node => node.name === name);
            const next = from.name === current && reachable(name) || name === current && reachable(from.name);
            const crossed = trail.some((step, i) => (step === from.name && trail[i - 1] === name) || (step === name && trail[i - 1] === from.name));
            field.append(svg('line', {
                x1: from.x, y1: from.y, x2: to.x, y2: to.y,
                stroke: next ? ink : crossed ? mint : '#516487', 'stroke-dasharray': next ? '5 3' : 'none', 'stroke-width': next ? 2.5 : 1.3
            }));
        }
    }
    for (const { name, x, y, color } of nodes) {
        const here = current === name;
        const goal = target === name;
        const active = reachable(name);
        const accent = here ? mint : goal ? gold : active ? ink : '#becee5';
        const group = svg('g', { cursor: active ? 'pointer' : 'default' });
        if (here || goal || active) group.append(svg('circle', { cx: x, cy: y, r: 13, fill: '#091630', stroke: accent, 'stroke-width': 2 }));
        if (goal) group.append(svg('circle', { cx: x, cy: y, r: 19, fill: 'none', stroke: gold, 'stroke-dasharray': '3 4' }));
        const label = svg('text', {
            x, y: y + 28, 'text-anchor': 'middle', fill: accent, 'font-size': 17, 'font-weight': 600,
            stroke: '#081029', 'stroke-width': 4, 'paint-order': 'stroke'
        });
        label.textContent = name;
        group.append(starAt(x, y, here || goal ? 5 : 3.5, color), label, svg('circle', { cx: x, cy: y, r: 27, fill: 'transparent' }));
        if (active) group.addEventListener('click', () => jump(name));
        field.append(group);
    }
    return field;
}

export function playLost(body, { random, finish }) {
    const pick = list => list[Math.floor(random() * list.length)];
    const stars = [...ranges.keys()].filter(name => name !== 'Earth');
    const start = pick(stars);
    const beacon = pick(stars.filter(name => bestRoute(start, name).path.length >= 2));
    const minimum = bestRoute(start, beacon).cost + bestRoute(beacon, 'Earth').cost;
    const capacity = minimum + 12;
    let trail = [start], fuel = capacity, restarts = 0, hints = 0;
    const draw = () => {
        const here = trail.at(-1);
        const found = trail.includes(beacon);
        const target = found ? 'Earth' : beacon;
        const optimum = bestRoute(here, target);
        const lost = fuel < optimum.cost + (found ? 0 : bestRoute(beacon, 'Earth').cost);
        const available = lost ? [] : ranges.get(here).filter(({ name, cost }) => cost <= fuel && (name !== 'Earth' || found));
        const jump = name => {
            const link = available.find(row => row.name === name);
            if (!link || trail.at(-1) !== here) return;
            fuel -= link.cost;
            trail.push(name);
            if (name === 'Earth') {
                const score = Math.max(1, 100 - (capacity - fuel - minimum) * 2 - restarts * 10 - hints * 5);
                finish(score, `Beacon recovered. You reached Earth in ${trail.length - 1} jumps using ${capacity - fuel} fuel. The best route uses ${minimum}.`);
            } else draw();
        };
        const banner = el('p.games-readout', { role: 'status' },
            el('span', { text: `At ${here}` }), el('strong', { text: `${fuel} fuel` }));
        const reset = el('button', { text: 'Restart route', click: () => {
            restarts++;
            trail = [start];
            fuel = capacity;
            draw();
        } });
        const hint = el('button', { text: 'Hint  −5', click: () => {
            hints++;
            hint.disabled = true;
            hint.textContent = `Try ${optimum.path[0]}`;
        } });
        const instructions = found ? 'Jump along the bright links to Earth.' : 'Follow the bright links to the gold beacon, then return to Earth.';
        body.replaceChildren(banner,
            el('h3', { text: lost ? 'Too little fuel to finish' : found ? 'Signal locked. Return to Earth.' : `Recover the beacon at ${beacon}.` }),
            routeChart(here, target, trail, available, jump),
            el('p', { text: lost ? 'Try the same route again with a full tank.' :
                instructions + ' Each jump costs one fuel per light-year, rounded up.' }),
            el('div.games-options', {}, ...available.map(({ name, cost }) =>
                el('button', { click: () => jump(name) }, name, el('small', { text: `${cost} fuel` })))),
            el('div.games-actions', {}, trail.length > 1 && reset, !lost && hint),
            el('p.games-note', { text: 'Schematic map · Jump limit 24 ly · Distances from Hipparcos positions at epoch 2000' }));
    };
    draw();
}
