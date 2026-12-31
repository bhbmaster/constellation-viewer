import { jest } from '@jest/globals';
import { Explore } from '../components/Explore.js';
import { setupDiscover } from '../features/Discover.js';
import { flybyRounds, setupFlyby } from '../features/Flyby.js';
import { setupComets } from '../features/Comets.js';
import { setupObservatory } from '../features/Observatory.js';
import { pointAt } from '../features/CometsOrbit.js';
import { KM } from '../utils/Units.js';
import { closePage, openPage } from './page.js';

const find = selector => document.querySelector('#discovery ' + selector);
const choices = () => [...document.querySelectorAll('.flyby-pair button')];
let map, api, rounds;

beforeEach(() => {
    localStorage.clear();
    map = openPage();
    api = setupDiscover(map, new Explore(map), {}, {}, [setupObservatory, setupFlyby, setupComets]);
    const dialog = document.querySelector('#discovery');
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
    rounds = flybyRounds();
    api.open('flyby', { rounds });
});

afterEach(() => {
    api.close();
    localStorage.clear();
    closePage(map);
});

test('the two charts use the same metric and agree with the replay measurements', () => {
    for (const draw of [0, 0.42, 0.99]) {
        const random = jest.spyOn(Math, 'random').mockReturnValue(draw);
        const game = flybyRounds();
        random.mockRestore();
        expect(game).toHaveLength(5);
        expect(new Set(game.flatMap(r => r.pair.map(t => t.event.id))).size).toBe(10);
        for (const { pair, metric, winner } of game) {
            const speed = metric === 'speed';
            const [a, b] = pair;
            expect(a.event.comet).toBe(b.event.comet);
            const values = pair.map(({ event, time }) => {
                const point = pointAt(event, time);
                return speed ? point.speed : point.distance / KM;
            });
            expect(winner[metric]).toBeCloseTo(speed ? Math.max(...values) : Math.min(...values), 5);
            expect(Math.max(...values) / Math.min(...values)).toBeGreaterThan(1.12);
        }
    }
});

test('five correct answers reveal distances and speeds, earn an award and allow a fresh game', () => {
    for (const { pair, winner, metric } of rounds) {
        const cards = choices();
        const answer = pair.indexOf(winner);
        expect(cards).toHaveLength(2);
        expect(find('.flyby-pair').innerHTML).not.toMatch(/NaN|Infinity/);
        expect(find('.flyby-pair').querySelectorAll('polyline')).toHaveLength(2);
        const larger = metric === 'speed' ? answer : 1 - answer;
        expect(cards[larger].getAttribute('aria-label')).toContain('100 chart units');
        cards[answer].click();
        expect(cards.every(card => card.disabled)).toBe(true);
        expect(find('.winner')).toBe(cards[answer]);
        expect(find('.winner span').textContent).toMatch(metric === 'speed' ? /km\/s$/ : /km$/);
        const button = find('.flyby-result .main-button');
        if (button.textContent === 'Next round') button.click();
    }
    expect(find('.flyby-result').textContent).toContain('Final score · 5 / 5');
    expect(localStorage.getItem('constellation-viewer.achievements')).toContain('flyby-perfect');
    find('.flyby-result .main-button').click();
    expect(find('.flyby-progress').textContent).toContain('0 correct');
    expect(document.activeElement).toBe(choices()[0]);
});

test('a nested replay keeps the answered round and score, even after an incorrect answer', () => {
    for (const [i, { pair, winner }] of rounds.entries()) {
        const correct = pair.indexOf(winner);
        choices()[i === 1 ? 1 - correct : correct].click();
        const result = find('.flyby-result').textContent;
        find('.flyby-links button').click();
        expect(find('[aria-label="Choose an encounter"]').value).toBe(pair[0].event.id);
        expect(find('.discovery-back').textContent).toContain('Game');
        find('.discovery-back').click();
        expect(find('.flyby-result').textContent).toBe(result);
        expect(choices().every(card => card.disabled)).toBe(true);
        if (i < rounds.length - 1) find('.flyby-result .main-button').click();
    }
    expect(find('.flyby-result').textContent).toContain('Final score · 4 / 5');
    expect(localStorage.getItem('constellation-viewer.achievements')).toBeNull();
    find('.discovery-back').click();
    expect(find('.discovery-home')).not.toBeNull();
});
