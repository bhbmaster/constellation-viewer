// Short, untimed sky puzzles. Scores stay on this device and the map keeps its place.
import { el, foldOptions } from '../utils/Dom.js';
import { figureChart, patterns, playLost } from './GamesCharts.js';
import { playCamera } from './GamesCamera.js';

const KEY = 'sky-puzzles-1';
const shuffle = (list, random) => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
};

// Day numbers from local calendar fields avoid 23 or 25 hour days at a clock change.
export function localDay(now) {
    return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
}

export function dailyRandom(day) {
    // Spread neighboring dates across the catalog before the first draw.
    let seed = Math.imul(day + 1, 0x9e3779b9);
    return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

const safeScore = n => Number.isInteger(n) && n >= 0 && n <= 100 ? n : 0;
export function streak(progress, today) {
    const gap = today - progress.day;
    return (gap === 0 || gap === 1) && Number.isSafeInteger(progress.run) && progress.run > 0 ? progress.run : 0;
}

export function creditDay(progress, today, score) {
    if (today === progress.day) return { ...progress, score: Math.max(score, safeScore(progress.score)) };
    if (today < progress.day) return progress;
    return { ...progress, day: today, score, run: streak(progress, today) + 1 };
}

const runLabel = days => days > 0 ? `${days}-day streak` : 'Start a streak';

function loadProgress() {
    try {
        const stored = JSON.parse(localStorage.getItem(KEY));
        if (stored && typeof stored === 'object' && !Array.isArray(stored)) return stored;
    } catch { /* Private browsing can disable storage. */ }
    return {};
}

function playGuess(body, { random, finish }) {
    const questions = shuffle(patterns, random).slice(0, 5);
    let score = 100;
    const ask = index => {
        const figure = questions[index];
        const { name, abbr } = figure.constellation;
        const distractors = shuffle(patterns.filter(pattern => pattern !== figure), random).slice(0, 3);
        const choices = shuffle([figure, ...distractors], random);
        const result = el('p.games-note', { role: 'status', text: 'Choose a name. Each miss costs 8 points.' });
        const points = el('strong', { text: `${score} pts` });
        const options = el('div.games-options');
        const hint = el('button', { text: 'Hint  −4', click: () => {
            hint.disabled = true;
            score -= 4;
            points.textContent = `${Math.max(1, score)} pts`;
            const bright = figure.lines.flat().map(p => p.star).filter(s => s?.name).sort((a, b) => a.mag - b.mag)[0];
            hint.textContent = bright ? `${abbr} · Includes ${bright.name}` : `Abbreviation ${abbr}`;
        } });
        const next = el('button.main-button', { hidden: true, text: index === questions.length - 1 ? 'See results' : 'Next pattern',
            click: () => {
                if (index + 1 === questions.length) finish(Math.max(1, score),
                    'You identified all five constellations. Open a pattern on the map.', questions.map(q => q.constellation.name));
                else ask(index + 1);
            } });
        for (const choice of choices) {
            const button = el('button', { text: choice.constellation.name, click: () => {
                if (choice !== figure) {
                    button.disabled = true;
                    score -= 8;
                    points.textContent = `${Math.max(1, score)} pts`;
                    result.textContent = `Try again. ${choice.constellation.name} has a different outline.`;
                    return;
                }
                for (const sibling of options.children) sibling.disabled = true;
                button.classList.add('games-correct');
                result.textContent = `Correct! ${name} · ${abbr}`;
                next.hidden = false;
                hint.hidden = true;
                next.focus({ preventScroll: true });
            } });
            options.append(button);
        }
        body.replaceChildren(el('p.games-readout', {}, `Pattern ${index + 1} of ${questions.length}`, points),
            figureChart(figure), options, result, el('div.games-actions', {}, hint, next));
        if (index) options.firstChild.focus({ preventScroll: true });
    };
    ask(0);
}

// Each clue has exactly one match in this small, browsable collection.
// Names match ObjectSearch so players can open their finds in the main sky.
const shelves = [
    ['Solar system', '◉', [
        ['Saturn', 'Wide, bright rings surround me. Titan is my largest moon.'],
        ['Jupiter', 'Io, Europa, Ganymede and Callisto all orbit me.'],
        ['Mars', 'I have two small moons called Phobos and Deimos.'],
        ['Neptune', 'Triton circles me. I am the eighth planet from the Sun.'],
        ['Uranus', 'William Herschel discovered me in 1781. Miranda and Ariel orbit me.'],
        ['Earth', 'The International Space Station travels around me.']
    ]],
    ['Stars', '✦', [
        ['Sirius', 'My white dwarf companion is hard to spot in my glare. Look for the Dog Star.'],
        ['Pollux', 'A planet called HD 62509 b orbits me. In Gemini my twin is Castor.'],
        ['Betelgeuse', 'I am the reddish star on the shoulder of Orion.'],
        ['Vega', 'I am the brightest star in Lyra, the harp.'],
        ['Altair', 'I am the brightest star of Aquila, the eagle.'],
        ['Castor', 'In Gemini, I am the blue-white twin of golden Pollux.']
    ]],
    ['Deep sky', '◌', [
        ['M45 (Pleiades)', 'My cluster takes its name from seven sisters in Greek myth.'],
        ['M1 (Crab Nebula)', 'A pulsar beats about 30 times a second inside me. I lead the Messier list.'],
        ['M42 (Orion Nebula)', 'Look below the belt of the hunter for a glowing cloud in his sword.'],
        ['M31 (Andromeda Galaxy)', 'I am a spiral galaxy named after the princess Andromeda.'],
        ['Centaurus A', 'I swallowed another galaxy. Two jets shoot out from my center.'],
        ['M57 (Ring Nebula)', 'I am a nebula named for a piece of jewelry worn on a finger.']
    ]],
    ['Extremes', '✺', [
        ['Sagittarius A*', 'I am the black hole at the heart of the Milky Way.'],
        ['M87*', 'I was the first black hole ever imaged. My mass is about 6.5 billion Suns.'],
        ['3C 273', 'I was the first recognized quasar. My name begins with a number.'],
        ['Vela Pulsar', 'I turn 11 times a second and send out two beams. Find me in the sails.'],
        ['HM Cancri', 'Two white dwarfs race around each other in just over five minutes.'],
        ['SS 433', 'My jets swing around in about 162 days at a quarter of light speed.']
    ]]
];

export function huntDeck(random) {
    return shuffle(shelves.map(([, , items], shelf) => {
        const [name, clue] = items[Math.floor(random() * items.length)];
        return { name, clue, shelf };
    }), random);
}

function playHunt(body, { random, finish }) {
    const deck = huntDeck(random);
    let index = 0, score = 100, shelf = 0;
    const ask = () => {
        const wanted = deck[index];
        const misses = new Set();
        const options = el('div.games-options');
        const filters = el('div.games-filters', { role: 'group', 'aria-label': 'Catalog section' });
        const points = el('strong', { text: `${score} pts` });
        const message = el('p.games-note', { role: 'status', text: 'Browse the four sections. Each wrong pick costs 5 points.' });
        const select = i => {
            shelf = i;
            [...filters.children].forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)));
            options.replaceChildren(...shelves[i][2].map(([name]) => el('button', {
                text: name, disabled: misses.has(name), click: event => {
                    if (name === wanted.name) {
                        index++;
                        if (index < deck.length) ask();
                        else finish(score, 'All four objects found. Revisit any discovery on the map.', deck.map(card => card.name));
                    } else {
                        misses.add(name);
                        event.currentTarget.disabled = true;
                        score = Math.max(1, score - 5);
                        points.textContent = `${score} pts`;
                        message.textContent = `Keep looking. ${name} does not match the clue.`;
                    }
                }
            })));
        };
        shelves.forEach(([label, icon], i) => filters.append(el('button', { click: () => select(i) },
            el('span', { 'aria-hidden': 'true', text: icon }), label)));
        const hint = el('button', { text: 'Reveal section  −4', click: () => {
            hint.disabled = true;
            score = Math.max(1, score - 4);
            points.textContent = `${score} pts`;
            select(wanted.shelf);
            message.textContent = `Look in ${shelves[wanted.shelf][0]}.`;
        } });
        select(shelf);
        const clue = el('h3.games-clue', { text: wanted.clue, tabindex: '-1' });
        body.replaceChildren(el('p.games-readout', {}, `Clue ${index + 1} of ${deck.length}`, points),
            el('div.games-trail', {}, ...deck.map((item, i) => el('span', { text: index > i ? '✓ ' + item.name : '◇' }))),
            clue, filters, options, message, el('div.games-actions', {}, hint));
        if (index) clue.focus({ preventScroll: true });
    };
    ask();
}

const games = [
    { id: 'guess', title: 'Guess the constellation', description: 'Recognize five unlabeled patterns from the sky map.', play: playGuess },
    { id: 'lost', title: 'Lost in space', description: 'Jump between nearby stars, recover a signal and find Earth.', play: playLost },
    { id: 'photo-game', title: 'Space photographer', description: 'Pan and zoom to reproduce a planetary portrait.', play: playCamera },
    { id: 'hunt', title: 'Cosmic scavenger hunt', description: 'Decode four clues and collect the matching objects.', play: playHunt }
];
const daily = { id: 'daily', title: 'Daily challenge', description: 'A new sky puzzle every local day. Keep a streak going.' };

export function setupGames(api) {
    let progress = loadProgress();
    let temporary = false;
    for (const feature of [daily, ...games]) {
        const { id, title, description } = feature;
        api.register({ id, title, group: 'Play', description, open(body) {
            window.dispatchEvent(new CustomEvent('viewer:mode', { detail: 'games' }));
            const run = () => {
                if (!temporary) progress = loadProgress();
                const now = new Date();
                const day = localDay(now);
                const isDaily = feature === daily;
                const game = isDaily ? games[day % games.length] : feature;
                const wrapper = el('div.games-shell', { 'data-game': game.id });
                const board = el('div.games-board');
                const date = now.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                const best = isDaily ? day === progress.day && safeScore(progress.score) : safeScore(progress[game.id]);
                if (isDaily || best) wrapper.append(el('p.games-readout', {},
                    isDaily ? `${date} · ${runLabel(streak(progress, day))}` : 'Practice',
                    el('span', { text: best ? `Best ${best}/100` : 'New today' })));
                if (isDaily) wrapper.append(el('h2', { text: game.title }));
                wrapper.append(board);
                const finish = (score, message, finds = []) => {
                    if (!wrapper.contains(board) || !body.contains(wrapper)) return;
                    if (!temporary) progress = loadProgress();
                    progress[game.id] = Math.max(safeScore(progress[game.id]), score);
                    if (isDaily) progress = creditDay(progress, day, score);
                    try {
                        localStorage.setItem(KEY, JSON.stringify(progress));
                    } catch { temporary = true; }
                    const days = streak(progress, day);
                    api.achieve('games-' + game.id, game.title);
                    if (score === 100) api.achieve('games-perfect', 'Perfect score');
                    if (isDaily && days >= 3) api.achieve('games-three', 'Three days under the stars');
                    const results = el('div.games-result', { tabindex: '-1' },
                        el('p', { text: isDaily ? `Daily challenge completed · ${runLabel(days)}` : game.title }),
                        el('strong', { text: `${score}/100` }),
                        el('p', { text: message }),
                        temporary && el('p.games-note', { text: 'Storage unavailable. Scores last for this visit.' }),
                        el('button.main-button', { text: isDaily ? 'Replay today’s puzzle' : 'Play again', click: run }),
                        !isDaily && el('button', { text: 'Daily challenge', click: () => api.open('daily') }));
                    if (finds.length) results.append(el('div.games-options', {}, ...finds.map(name => el('button', {
                        text: name, click: () => {
                            const target = api.map.search.findByName(name);
                            if (target) {
                                api.close();
                                foldOptions();
                                api.map.followObject(target);
                            }
                        }
                    }))));
                    wrapper.replaceChildren(results);
                    results.focus();
                };
                body.replaceChildren(wrapper);
                body.scrollTop = 0;
                game.play(board, { random: isDaily ? dailyRandom(day) : Math.random, finish });
            };
            run();
        } });
    }
}
