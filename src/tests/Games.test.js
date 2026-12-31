import { jest } from '@jest/globals';
import { creditDay, dailyRandom, huntDeck, localDay, setupGames, streak } from '../features/Games.js';
import { bestRoute, figureChart, patterns, playLost } from '../features/GamesCharts.js';
import { ObjectSearch } from '../components/ObjectSearch.js';

function host() {
    const body = document.createElement('div');
    const features = new Map();
    const api = {
        map: { search: new ObjectSearch(), followObject: jest.fn() },
        achieve: jest.fn(), close: jest.fn(), register: game => features.set(game.id, game),
        open: id => features.get(id).open(body)
    };
    setupGames(api);
    const find = selector => body.querySelector(selector);
    const list = selector => [...body.querySelectorAll(selector)];
    return { body, features, api, find, list };
}

afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
    jest.useRealTimers();
});

test('local calendar days survive seasonal clock changes, replays and gaps', () => {
    const today = localDay(new Date(2026, 2, 8, 0, 10));
    const next = localDay(new Date(2026, 2, 9, 23, 30));
    expect(next - today).toBe(1);
    const first = creditDay({}, today, 92);
    expect(creditDay(first, today, 90)).toMatchObject({ run: 1, score: 92 });
    const second = creditDay(first, next, 80);
    expect(creditDay(second, next, 100)).toMatchObject({ run: 2, score: 100 });
    expect(creditDay(second, today, 99)).toEqual(second);
    expect(streak(second, next + 1)).toBe(2);
    expect(streak(second, next + 2)).toBe(0);
    expect(creditDay(second, next + 2, 77).run).toBe(1);
});

test('all four games and the daily challenge start from the launcher without moving the main sky', () => {
    const { api, body, features } = host();
    expect([...features.keys()]).toEqual(['daily', 'guess', 'lost', 'photo-game', 'hunt']);
    for (const id of features.keys()) {
        api.open(id);
        expect(body.querySelector('button')).toBeTruthy();
        expect(body.innerHTML).not.toMatch(/NaN|undefined|Infinity/);
    }
    expect(api.map.followObject).not.toHaveBeenCalled();
});

test('each constellation has a finite fit and no answer label on the chart', () => {
    expect(patterns.length).toBeGreaterThan(60);
    for (const figure of patterns) {
        const chart = figureChart(figure);
        expect(chart.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
        expect(chart.textContent).toBe('');
        expect(chart.querySelectorAll('polyline').length).toBe(figure.lines.length);
    }
});

test('unlabeled constellation guesses give feedback and finish after five rounds', () => {
    const { api, find, list } = host();
    api.open('guess');
    for (let i = 0; i < 5; i++) {
        const answers = list('.games-options button');
        expect(new Set(answers.map(b => b.textContent)).size).toBe(4);
        for (const answer of answers) answer.click();
        expect(find('.games-correct')).toBeTruthy();
        expect(find('.main-button').hidden).toBe(false);
        find('.main-button').click();
    }
    expect(find('.games-result strong').textContent).toMatch(/\d+\/100/);
    expect(api.achieve).toHaveBeenCalledWith('games-guess', expect.any(String));
    expect(JSON.parse(localStorage.getItem('sky-puzzles-1')).day).toBeUndefined();
});

test('the same daily hunt is replayable, counts once, and opens found objects on the map', () => {
    const date = new Date(2026, 6, 7, 22);
    while (localDay(date) % 4 !== 3) date.setDate(date.getDate() + 1);
    jest.useFakeTimers({ now: date });
    const { api, find, list } = host();
    const answers = huntDeck(dailyRandom(localDay(date)));
    expect(new Set(answers.map(a => a.shelf)).size).toBe(4);
    for (let i = 0; i < 2; i++) {
        api.open('daily');
        for (const { name, clue, shelf } of answers) {
            expect(find('.games-clue').textContent).toBe(clue);
            list('.games-filters button')[shelf].click();
            list('.games-options button').find(b => b.textContent === name).click();
        }
        expect(find('.games-result').textContent).toContain('1-day streak');
        expect(find('.games-result strong').textContent).toBe('100/100');
    }
    find('.games-options button').click();
    expect(api.close).toHaveBeenCalled();
    expect(api.map.followObject).toHaveBeenCalledWith(expect.objectContaining({ name: answers[0].name }));
    const restored = host();
    restored.api.open('daily');
    expect(restored.find('.games-readout').textContent).toContain('Best 100/100');
});

test('all scavenger hunt finds map to exact objects', () => {
    const search = new ObjectSearch();
    for (let i = 0; i < 6; i++) {
        for (const { name } of huntDeck(() => (i + 0.1) / 6)) expect(search.findByName(name)?.name).toBe(name);
    }
});

function playRoute(start, end) {
    const board = document.createElement('div');
    const random = jest.fn().mockReturnValueOnce(start).mockReturnValueOnce(end);
    const finish = jest.fn();
    playLost(board, { random, finish });
    const jump = name => [...board.querySelectorAll('.games-options button')].find(b => b.firstChild.textContent === name).click();
    const position = () => board.querySelector('.games-readout span').textContent.slice(3);
    const goal = () => board.querySelector('h3').textContent.match(/at (.+)\.$/)[1];
    return { board, finish, jump, position, goal };
}

test('every starting system has a playable shortest route via the beacon, never through locked Earth', () => {
    for (let i = 0; i < 10; i++) {
        const { finish, position, goal, jump } = playRoute((i + 0.5) / 10, 0.63);
        const outward = bestRoute(position(), goal()).path;
        expect(outward).not.toContain('Earth');
        expect(outward.length).toBeGreaterThanOrEqual(2);
        outward.forEach(jump);
        expect(finish).not.toHaveBeenCalled();
        bestRoute(position(), 'Earth').path.forEach(jump);
        expect(finish).toHaveBeenCalledWith(100, expect.any(String));
    }
});

test('running short of fuel allows a restart on the same route', () => {
    const { board, finish, jump, position, goal } = playRoute(0, 0);
    const original = [position(), goal()];
    jump('Rutilicus');
    jump('Arcturus');
    expect(board.textContent).toContain('Too little fuel');
    board.querySelector('.games-actions button').click();
    expect([position(), goal()]).toEqual(original);
    expect(finish).not.toHaveBeenCalled();
});

test('a blocked local store keeps scores in memory and explains why', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Private'); });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Private'); });
    const { api, find, list } = host();
    api.open('lost');
    const start = find('.games-board span').textContent.slice(3);
    const target = find('h3').textContent.match(/at (.+)\.$/)[1];
    for (const name of [...bestRoute(start, target).path, ...bestRoute(target, 'Earth').path]) {
        list('.games-options button').find(b => b.firstChild.textContent === name).click();
    }
    expect(find('.games-result').textContent).toContain('Storage unavailable');
    api.open('lost');
    expect(find('.games-readout').textContent).toContain('Best 100/100');
});
