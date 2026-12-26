// Plays the challenges on the real page, without WebGL
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CHALLENGES, setupChallenges, showStars, starsFor } from '../components/Challenges.js';
import { Explore } from '../components/Explore.js';
import { StarMap } from '../components/StarMap.js';
import { setupWeapons } from '../components/WeaponPanel.js';
import { MOVING_STARS } from '../data/StarMotion.js';
import { MAX_VOIDS, isGiant } from '../space/Arsenal.js';
import { ROCK_COUNT, Rocks } from '../space/Rocks.js';
import { KM } from '../utils/Units.js';
import { length, subtract } from '../utils/Vector.js';

const page = readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const body = page.slice(page.indexOf('<body>') + 6, page.indexOf('<script type="module"'));

let starMap;
let challenges;
const middle = names => names
    .map(name => starMap.arsenal.project(challenges.targets.find(target => target.name === name).position(), 0))
    .reduce((sum, { x, y }) => ({ x: sum.x + x / names.length, y: sum.y - y / names.length }), { x: starMap.size.width / 2, y: starMap.size.height / 2 });
const shoot = (...names) => {
    challenges.shootAt(middle(names));
    challenges.step(0.1);
};
const wait = (seconds) => {
    for (let time = 0; time < seconds; time += 0.1) challenges.step(0.1);
};
const play = id => challenges.start(CHALLENGES.find(challenge => challenge.id === id));

beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = body;
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    starMap = new StarMap();
    starMap.animated = false; // shots arrive at once
    setupWeapons(starMap);
    challenges = setupChallenges(starMap, new Explore(starMap));
    starMap.render();
});
afterEach(() => {
    challenges.explore.close(); // it listens for Escape
    jest.restoreAllMocks();
});

test('the list shows every challenge that works here, with the best result', () => {
    localStorage.setItem('challenges', '{"orion":1200}');
    challenges = setupChallenges(starMap, new Explore(starMap));
    challenges.open();
    const text = document.querySelector('.sheet:not([hidden])').textContent;
    expect(text).toContain('Lights out in Orion');
    expect(text).toContain('Best: 1,200');
    expect(text).toContain('You have 3 of 12 stars');
    expect(text).not.toContain('Save Earth'); // needs WebGL
});

test('Orion: three holes are enough, and the sky comes back', () => {
    starMap.setOption('showGrid', false);
    starMap.arsenal.weapon = 'twister';
    const before = { ...starMap.viewCenter };
    document.getElementById('weaponPanel').open = true;
    play('orion');
    shoot('Betelgeuse', 'Bellatrix');
    expect(challenges.points).toBe(200);
    shoot('Alnitak', 'Alnilam', 'Mintaka');
    shoot('Saiph', 'Rigel');
    expect(challenges.targets.every(({ isCounted }) => isCounted)).toBe(true);
    wait(2);
    expect(challenges.isPlaying).toBe(false);
    expect(challenges.points).toBeGreaterThan(1090);
    expect(challenges.panel.textContent).toContain('★★★');
    expect(JSON.parse(localStorage.getItem('challenges')).orion).toBe(challenges.points);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(challenges.challenge).toBeNull();
    expect(starMap.arsenal.isDamaged).toBe(false);
    expect(starMap.arsenal.weapon).toBe('twister');
    expect(starMap.showGrid).toBe(false);
    expect(starMap.viewCenter).toEqual(before);
    expect(document.body.classList.contains('has-player')).toBe(false);
});

test('without shots left it is over', () => {
    play('dipper');
    for (let i = 0; i < 6; i++) challenges.shootAt({ x: 5 + i, y: 300 });
    expect(challenges.shots).toBe(0);
    wait(2);
    expect(challenges.panel.textContent).toContain('7 of 7 are still there');
    expect(challenges.panel.textContent).toContain('☆☆☆');
});

test('chain reaction: one giant sets off sixteen others', () => {
    play('chain');
    const hadar = challenges.giants().find(({ name }) => name === 'Hadar');
    const { ra, dec } = MOVING_STARS.find(({ star }) => star.name === 'Hadar').star;
    starMap.viewCenter = { ra, dec };
    const at = starMap.arsenal.project(hadar.position(), 0);
    challenges.shootAt({ x: starMap.size.width / 2 + at.x + 5, y: starMap.size.height / 2 - at.y });
    expect(challenges.longest).toBe(17);
    expect(challenges.points).toBeGreaterThan(17 * 18 / 2 * 10);
    expect(starMap.arsenal.voids.length).toBeLessThanOrEqual(MAX_VOIDS);
    expect(document.getElementById('notice').textContent).toContain('A chain of 17 giant stars exploded.');
    // Nothing can explode twice
    const left = challenges.giants().length;
    challenges.shootAt({ x: starMap.size.width / 2 + at.x, y: starMap.size.height / 2 - at.y });
    expect(challenges.giants().length).toBeGreaterThanOrEqual(left - 1);
});

test('chains can be switched off', () => {
    const { arsenal } = starMap;
    const count = MOVING_STARS.filter(isGiant).length;
    expect(count).toBeGreaterThan(300);
    document.getElementById('weaponChains').click();
    expect(arsenal.chains).toBe(false);
    const { star } = MOVING_STARS.find(entry => entry.star.name === 'Hadar');
    starMap.viewCenter = { ra: star.ra, dec: star.dec };
    starMap.selectObject({ ...star, type: 'star' });
    arsenal.fire();
    expect(arsenal.isDamaged).toBe(true);
    expect(document.getElementById('notice').textContent).not.toContain('exploded');
});

test('planet hunt: time runs out', () => {
    play('planets');
    const { ra, dec } = starMap.solarSystem.getPosition('Saturn', starMap.currentDate);
    starMap.viewCenter = { ra, dec };
    shoot('Saturn');
    expect(challenges.targets.find(({ name }) => name === 'Saturn').isCounted).toBe(true);
    wait(62);
    expect(challenges.isPlaying).toBe(false);
    expect(challenges.panel.textContent).toContain('8 of 9 are still there');
});

test('rocks fall from the sky to the ground in view', () => {
    const space = starMap.space;
    space.updateWorld();
    space.enter = () => {};
    space.jumpTo = ({ position, rotation }) => {
        space.camera.position = position.map((value, i) => value + space.body('Earth').position[i]);
        space.camera.rotation = rotation;
    };
    const rocks = new Rocks(starMap);
    const earth = space.body('Earth');
    const fallen = [];
    let most = 0;
    for (let time = 0; time < 60; time += 0.1) {
        fallen.push(...rocks.step(0.1));
        most = Math.max(most, rocks.list.length);
    }
    expect(fallen).toHaveLength(ROCK_COUNT);
    expect(rocks.left).toBe(0);
    expect(most).toBeGreaterThan(4);
    for (const { from, to } of fallen) {
        expect(length(to)).toBeCloseTo(earth.radius, 8);
        expect(length(from) / KM).toBeGreaterThan(100000);
        expect(length(subtract(from, to))).toBeGreaterThan(0);
    }
    rocks.leave();
    expect(space.isLocked).toBe(false);
});

test('stars for a score', () => {
    const [challenge] = CHALLENGES;
    expect([0, ...challenge.levels].map(score => starsFor(challenge, score))).toEqual([0, 1, 2, 3]);
    expect(showStars(2)).toBe('★★☆');
});
