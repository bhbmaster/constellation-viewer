// Games with the sky weapons: targets, points, chains and best results.
// A challenge puts away the damage that is there, and gives it back in the end.
import { MOVING_STARS, starPosition } from '../data/StarMotion.js';
import { isGiant } from '../space/Arsenal.js';
import { ROCK_COUNT, Rocks } from '../space/Rocks.js';
import { el, isSmall } from '../utils/Dom.js';
import { LIGHT_YEAR, PARSEC } from '../utils/Units.js';
import { cross, direction, dot, normalize, scale, subtract } from '../utils/Vector.js';

const STORAGE_KEY = 'challenges';
const FONT = '"Avenir Next", "Segoe UI", Inter, system-ui, sans-serif';
const OPTIONS = ['showConstellations', 'showPlanets', 'showMoon', 'showStarNames', 'showGrid', 'showDeepSky', 'showOrbits', 'showHorizon'];
const TARGET = 100; // points
const PER_SHOT = 150; // for each shot that is left
const LIVES = 3;

/**
 * What there is to play
 *   weapon, size: of the blast as a share of the distance, range: for shots at empty sky
 *   shots or seconds: what limits the challenge. haste: seconds that still give points for being quick
 *   stars, bodies: names of the targets
 *   view: {ra, dec, zoom, small: zoom on phones}
 *   hides: display options to switch off
 *   levels: points for one, two and three stars
 */
export const CHALLENGES = [
    {
        id: 'orion', title: 'Lights out in Orion', weapon: 'skyeater', size: 0.11, range: 5 * LIGHT_YEAR, shots: 5, haste: 60,
        text: 'Make the seven main stars of Orion disappear with five Skyeaters. Three are enough.',
        goal: 'Click between the stars, so that one hole swallows several.',
        stars: ['Betelgeuse', 'Bellatrix', 'Alnitak', 'Alnilam', 'Mintaka', 'Saiph', 'Rigel'],
        view: { ra: 5.6, dec: -1, zoom: 2.6, small: 4.6 }, levels: [400, 850, 1090]
    },
    {
        id: 'dipper', title: 'Slice the Big Dipper', weapon: 'slicer', size: 0.13, range: 5 * LIGHT_YEAR, shots: 5, haste: 60,
        text: 'Cut the seven stars of the Big Dipper out of the sky with five cuts. The cutting line turns, so timing is everything.',
        goal: 'Point, wait until the line fits, and click.',
        stars: ['Dubhe', 'Merak', 'Phecda', 'Megrez', 'Alioth', 'Mizar', 'Alkaid'],
        view: { ra: 12.4, dec: 55, zoom: 2.6, small: 3.6 }, levels: [400, 800, 1100]
    },
    {
        id: 'chain', title: 'Chain reaction', weapon: 'supernova', size: 0.04, range: 300 * LIGHT_YEAR, shots: 3,
        text: 'Giant stars explode and set off every other giant within 70 light years. Three torpedoes. How long is your longest chain?',
        goal: 'Orange rings mark the giants. Drag the sky, and look for crowds of them.',
        hunt: 'giants', view: { ra: 6.2, dec: -8, zoom: 1.5, small: 2 }, levels: [100, 350, 1500]
    },
    {
        id: 'planets', title: 'Planet hunt', weapon: 'skyeater', size: 0.02, range: 10, seconds: 60, perSecond: 10,
        text: 'Eat the Sun, the Moon and seven planets in one minute. First you have to find them.',
        goal: 'The arrows show the way. Drag the sky, and click what you find.',
        bodies: ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'],
        view: { opposite: 'Sun', zoom: 1.25, small: 1.5 }, levels: [500, 1000, 1350]
    },
    {
        id: 'earth', title: 'Save Earth', weapon: 'breaker', size: 0.02, range: 0.001, needsSpace: true,
        text: `${ROCK_COUNT} rocks as large as small moons fall toward Earth. It can take two hits, but not three.`,
        goal: 'Click the rocks before they arrive. Far ones give more points, and so do hits in a row.',
        rocks: true, hides: ['showConstellations', 'showStarNames', 'showDeepSky', 'showMoon', 'showPlanets'], levels: [2000, 3800, 5200]
    }
];

/** Stars for a score, from 0 to 3 */
export const starsFor = ({ levels }, score) => levels.filter(level => score >= level).length;
export const showStars = count => '★'.repeat(count) + '☆'.repeat(3 - count);
const format = points => points.toLocaleString('en-US');
/** Points for a star that is not a target: more for bright ones */
const worthOf = ({ type, mag = 5 }) => (type === 'star' ? Math.max(1, Math.round(20 * Math.pow(10, -0.2 * mag))) : 10);

function loadResults() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
    } catch {
        return {};
    }
}

export class Challenges {
    /**
     * @param {StarMap} starMap
     * @param {Explore} explore - Shows the list
     */
    constructor(starMap, explore) {
        this.map = starMap;
        this.explore = explore;
        this.results = loadResults(); // {id: best score}
        this.challenge = null;
        this.feature = { id: 'challenges', title: 'Challenges', render: body => this.renderList(body) };
        this.title = el('strong');
        this.score = el('span.score');
        this.facts = el('span.facts');
        this.message = el('p', { 'aria-live': 'polite' });
        this.again = el('button.main-button', { text: 'Play again', click: () => this.start(this.challenge) });
        this.next = el('button', { text: 'Next challenge', click: () => this.start(this.following()) });
        this.actions = el('div.game-actions', { hidden: true }, this.again, this.next);
        this.panel = el('section.panel.player.game', { hidden: true, 'aria-label': 'Challenge' },
            el('header', {}, this.title, this.facts, this.score, el('button.small', { text: 'Done', title: 'Back to where you were (Escape)', click: () => this.stop() })),
            this.message, this.actions);
        document.body.append(this.panel);
        starMap.arsenal.listeners.push((event, shot) => this.hear(event, shot));
        starMap.onKeys.unshift(key => this.handleKey(key));
        const { canvas } = starMap;
        const point = ({ clientX, clientY }) => ({ x: clientX, y: clientY });
        canvas.addEventListener('pointermove', (event) => {
            if (this.isPlaying) starMap.arsenal.pointer = point(event);
        });
        canvas.addEventListener('pointerdown', (event) => {
            if (this.isPlaying && starMap.space.isLocked && event.button === 0) this.shootAt(point(event));
        });
    }

    /** Add a button in front of Done */
    addButton(button) {
        this.score.after(button);
    }

    get list() {
        return CHALLENGES.filter(({ needsSpace }) => !needsSpace || this.map.sky.available);
    }

    following() {
        const { list } = this;
        return list[(list.indexOf(this.challenge) + 1) % list.length];
    }

    // ---------------------------------------------------------------- The list

    open() {
        this.explore.open(this.feature);
    }

    renderList(body) {
        const won = this.list.reduce((sum, challenge) => sum + starsFor(challenge, this.results[challenge.id] ?? 0), 0);
        body.append(el('p', { text: `Five games with the sky weapons. You have ${won} of ${this.list.length * 3} stars. The sky comes back when you are done.` }));
        for (const challenge of this.list) {
            const best = this.results[challenge.id];
            const stars = starsFor(challenge, best ?? 0);
            body.append(el('div.event', {},
                el('h3', { text: challenge.title }),
                el('p', { text: challenge.text }),
                el('p.stars', { 'aria-label': `${stars} of 3 stars` }, showStars(stars), best ? el('span', { text: `Best: ${format(best)}` }) : null),
                el('button.main-button', { text: 'Play', 'aria-label': `Play ${challenge.title}`, click: () => this.start(challenge) })));
        }
    }

    // ---------------------------------------------------------------- Beginning and end

    start(challenge) {
        const { map } = this;
        this.explore.close();
        if (!this.challenge) {
            // One can follow another without going back in between
            const [view, damage] = [map.keepView(), map.arsenal.keep()];
            const options = OPTIONS.map(option => [option, map[option]]);
            const { animated } = map;
            this.restore = () => {
                damage();
                for (const [option, value] of options) map.setOption(option, value);
                map.animated = animated;
                view();
            };
        }
        this.rocks?.leave();
        this.rocks = null;
        const { arsenal } = map;
        // First of all, because the panel of the weapons asks for the target whenever something changes
        Object.assign(this, {
            challenge, isPlaying: true, targets: [], points: 0, shots: challenge.shots ?? Infinity, time: 0, streak: 0, lives: LIVES, longest: 0, saved: 0,
            pops: [], leaving: null, previous: null
        });
        arsenal.shots = [];
        arsenal.clear();
        Object.assign(arsenal, {
            weapon: challenge.weapon, size: challenge.size, range: challenge.range, lock: false, chains: true, armed: true, pointer: null,
            guide: point => this.findTarget(point ?? { x: map.size.width / 2, y: map.size.height / 2 })
        });
        map.stopPlayback();
        map.setDate(new Date(), true);
        map.selectObject(null);
        map.followingObject = null;
        for (const option of OPTIONS) map.setOption(option, !['showHorizon', 'showOrbits', 'showGrid', ...challenge.hides ?? []].includes(option));
        map.challenge = this;
        map.onTap = point => this.shootAt(point);
        document.body.classList.add('has-player', 'has-game');
        this.panel.hidden = false;
        this.actions.hidden = true;
        this.title.textContent = challenge.title;
        this.message.textContent = challenge.goal;
        if (challenge.rocks) this.rocks = new Rocks(map); // also looks at Earth
        else this.showSky(challenge.view);
        this.targets = this.findTargets(challenge);
        this.updateFacts();
        cancelAnimationFrame(this.loop);
        this.loop = requestAnimationFrame(now => this.animate(now));
    }

    showSky({ ra, dec, zoom, small, opposite }) {
        const { map } = this;
        map.space.leave();
        const away = opposite ? map.locate({ name: opposite, type: 'sun' }) : null;
        map.flight = null;
        map.viewCenter = away ? { ra: (away.ra + 12) % 24, dec: -away.dec } : { ra, dec };
        map.zoom = isSmall() ? small : zoom;
        map.updateDisplay();
    }

    /** What has to go: {name, position(): in AU, isGone()} */
    findTargets({ stars = [], bodies = [] }) {
        const { map } = this;
        const { arsenal } = map;
        return [
            ...stars.map((name) => {
                const entry = MOVING_STARS.find(({ star }) => star.name === name);
                const years = map.years();
                return {
                    name, position: () => scale(starPosition(entry, years), PARSEC),
                    isGone() {
                        const at = arsenal.place(entry, years);
                        return !at || arsenal.hides(at, arsenal.eye());
                    }
                };
            }),
            ...bodies.map(name => ({
                name, type: name === 'Sun' ? 'sun' : name === 'Moon' ? 'moon' : 'planet',
                position: () => map.system().find(body => body.name === name).position, isGone: () => arsenal.eaten.has(name)
            }))
        ];
    }

    /** Leave the challenge and go back to where we were */
    stop() {
        if (!this.challenge) return;
        const { map } = this;
        cancelAnimationFrame(this.loop);
        this.rocks?.leave();
        Object.assign(this, { challenge: null, isPlaying: false, rocks: null });
        map.challenge = null;
        map.onTap = null;
        this.panel.hidden = true;
        document.body.classList.remove('has-player', 'has-game');
        this.restore();
        this.open();
    }

    /** Count what is left, and show the result */
    finish() {
        const { challenge, targets, map } = this;
        const isDone = targets.length > 0 && targets.every(({ isCounted }) => isCounted);
        const notes = [];
        const bonus = (points, text) => {
            if (points <= 0) return;
            this.points += points;
            notes.push(`${text}: +${format(points)}`);
        };
        if (isDone && Number.isFinite(this.shots)) bonus(this.shots * PER_SHOT, `${this.shots} ${this.shots === 1 ? 'shot' : 'shots'} left`);
        if (isDone && challenge.haste) bonus(Math.round(Math.max(0, challenge.haste - this.time) * 3), 'Quick');
        if (isDone && challenge.seconds) bonus(Math.round((challenge.seconds - this.time) * challenge.perSecond), `${Math.round(challenge.seconds - this.time)} seconds left`);
        if (challenge.rocks && this.lives > 0) bonus(this.lives * 200, 'Earth is safe');
        this.isPlaying = false;
        map.arsenal.armed = false;
        const stars = challenge.rocks && this.lives <= 0 ? 0 : starsFor(challenge, this.points);
        if (stars === 3) map.discover?.achieve('challenge-' + challenge.id, challenge.title + ' · Three stars');
        const best = this.results[challenge.id] ?? 0;
        const isRecord = this.points > best;
        if (isRecord && (stars || !challenge.rocks)) {
            this.results[challenge.id] = this.points;
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(this.results));
            } catch {
                // Then the result lasts for this visit only
            }
        }
        const next = challenge.levels[stars];
        this.message.replaceChildren(
            el('span.stars', { 'aria-label': `${stars} of 3 stars`, text: showStars(stars) }),
            ` ${this.describeResult(isDone)} ${notes.length ? `${notes.join('. ')}. ` : ''}` +
            `${isRecord && best ? 'A new record!' : best ? `Your best: ${format(Math.max(best, this.results[challenge.id] ?? 0))}.` : ''}` +
            `${next && !(challenge.rocks && this.lives <= 0) ? ` ${format(next)} points give ${stars + 1} ${stars ? 'stars' : 'star'}.` : ''}`);
        this.actions.hidden = false;
        this.updateFacts();
        map.sound?.play('finale', 0, stars);
        map.requestRender();
    }

    describeResult(isDone) {
        const { challenge, targets, longest, saved } = this;
        if (challenge.rocks) return this.lives > 0 ? `Earth is still there. You stopped ${saved} of ${ROCK_COUNT} rocks.` : 'Earth is lost. There are others.';
        if (challenge.hunt) return longest > 1 ? `Your longest chain: ${longest} giant stars.` : longest ? 'One giant went off alone.' : 'No giant exploded.';
        const left = targets.filter(({ isCounted }) => !isCounted);
        return isDone ? 'All of them are gone.' : `${left.length === 1 ? `${left[0].name} is` : `${left.length} of ${targets.length} are`} still there.`;
    }

    // ---------------------------------------------------------------- Playing

    handleKey(key) {
        if (!this.challenge) return false;
        if (key === 'escape') this.stop();
        else if (key === 'x' || key === ' ') {
            if (this.isPlaying) this.shootAt(this.map.arsenal.pointer);
            else if (!this.actions.hidden) this.start(this.challenge);
        } else return key !== 'm' && !['+', '=', '-', '0'].includes(key); // sound and zoom still work
        return true;
    }

    shootAt(point) {
        const { arsenal } = this.map;
        if (!this.isPlaying) return true;
        arsenal.pointer = point;
        if (this.shots <= 0 || this.leaving) return true;
        const before = arsenal.fired;
        arsenal.fire();
        if (arsenal.fired === before) return true; // too many on their way
        this.shots--;
        const { target } = arsenal.shots.at(-1) ?? {};
        if (target?.rock) target.rock.isAimedAt = true;
        this.updateFacts();
        return true;
    }

    /** What a shot at a point of the window would hit */
    findTarget(point) {
        const { map, rocks, challenge } = this;
        if (rocks) return rocks.find(point);
        const near = (list, reach) => {
            let best = null;
            for (const item of list) {
                const at = map.arsenal.project(item.position(), 0);
                if (!at) continue;
                const away = Math.hypot(at.x + map.size.width / 2 - point.x, map.size.height / 2 - at.y - point.y);
                if (away < reach) [best, reach] = [item, away];
            }
            return best;
        };
        if (challenge.hunt) {
            const giant = near(this.giants(), 26);
            return giant && { name: giant.name, type: 'star', position: giant.position(), radius: 0 };
        }
        if (!challenge.bodies) return null; // where exactly these shots go is up to the player
        const target = near(this.targets.filter(({ isCounted }) => !isCounted), 34);
        return target && map.system().find(({ name }) => name === target.name);
    }

    /** Giant stars that are still there */
    giants() {
        const { map } = this;
        const { arsenal } = map;
        if (this.giantsVersion !== arsenal.version || !this.giantList) {
            this.giantsVersion = arsenal.version;
            const years = map.years();
            this.giantList = MOVING_STARS.filter(isGiant).flatMap((entry) => {
                const at = arsenal.place(entry, years, true);
                return at ? [{ name: entry.star.name, position: () => at }] : [];
            });
        }
        return this.giantList;
    }

    award(points, position, text = '') {
        this.points += points;
        const lift = this.pops.filter(({ age }) => age < 0.35).length * 24; // so that they do not cover each other
        this.pops.push({ position, text: `+${format(points)}${text ? ` ${text}` : ''}`, age: 0, points, lift });
        this.updateFacts();
    }

    /** Something happened in the arsenal */
    hear(event, shot) {
        if (!this.isPlaying) return;
        const { sound } = this.map;
        if (event === 'chain') {
            const { hole, link } = shot.chain.at(-1);
            const count = shot.chain.length;
            this.longest = Math.max(this.longest, count);
            if (this.challenge.hunt) this.award(count * 10, hole.center, count > 1 ? `×${count}` : '');
            else sound?.play('point', 0, link);
        }
        if (event === 'hit' && !this.challenge.rocks) {
            // A little for everything else that is gone
            const extra = shot.tally.taken.filter(({ name }) => !this.targets.some(target => target.name === name));
            const points = extra.reduce((sum, thing) => sum + worthOf(thing), 0);
            if (points) this.award(points, shot.center, `for ${extra.length} more`);
        }
    }

    animate(now) {
        if (!this.challenge) return;
        this.loop = requestAnimationFrame(next => this.animate(next));
        const seconds = Math.min(0.1, (now - (this.previous ?? now)) / 1000);
        this.previous = now;
        this.step(seconds);
    }

    /** Move the challenge on */
    step(seconds) {
        const { map, challenge, targets, rocks } = this;
        const { arsenal } = map;
        for (const pop of this.pops) pop.age += seconds;
        this.pops = this.pops.filter(({ age }) => age < 1.8);
        if (this.isPlaying) {
            if (!this.leaving) this.time += seconds;
            for (const target of targets) {
                if (target.isCounted || !target.isGone()) continue;
                target.isCounted = true;
                this.streak++;
                this.award(TARGET, target.position(), target.name);
                map.sound?.play('point', 0, this.streak);
            }
            if (rocks) this.stepRocks(seconds);
            if (this.leaving !== null) {
                this.leaving -= seconds;
                if (this.leaving <= 0) this.finish();
            } else if (this.isOver()) this.leaving = arsenal.shots.length ? 1.6 : 0.6;
            if (challenge.seconds) this.updateFacts();
        }
        if (rocks || this.pops.length || arsenal.armed) map.requestRender();
    }

    isOver() {
        const { challenge, targets, rocks, lives } = this;
        const { shots } = this.map.arsenal;
        if (rocks) return lives <= 0 || !rocks.left;
        if (targets.length && targets.every(({ isCounted }) => isCounted)) return true;
        if (challenge.seconds && this.time >= challenge.seconds) return true;
        return this.shots <= 0 && shots.every(({ told }) => told);
    }

    stepRocks(seconds) {
        const { map, rocks } = this;
        const { arsenal } = map;
        for (const shot of arsenal.shots) {
            const rock = shot.target?.rock;
            if (!shot.landed || shot.isCounted) continue;
            shot.isCounted = true;
            if (!rock || !rocks.list.includes(rock)) {
                this.streak = 0;
                continue;
            }
            const far = Math.round(Rocks.share(rock) * 10) * 10;
            this.streak++;
            this.saved++;
            this.award(TARGET + far + Math.min(this.streak - 1, 10) * 10, rocks.place(rock), this.streak > 1 ? `×${this.streak}` : '');
            rocks.remove(rock);
        }
        for (const rock of this.lives > 0 ? rocks.step(seconds) : []) {
            this.lives--;
            this.streak = 0;
            const position = rocks.place(rock);
            arsenal.explode(position, rock.radius * 1.15);
            this.pops.push({ position, text: 'Hit!', age: 0, isBad: true });
            map.sound?.play('impact');
            if (this.lives <= 0) this.loseEarth();
            this.updateFacts();
        }
    }

    /** The third rock was one too many */
    loseEarth() {
        const { map } = this;
        const { position, radius } = map.space.body('Earth');
        map.arsenal.explode(position, radius * 1.6);
        map.arsenal.eaten.add('Earth');
        map.arsenal.version++;
        this.rocks.list = [];
    }

    updateFacts() {
        const { challenge, targets, shots, lives, rocks } = this;
        const facts = [];
        if (Number.isFinite(shots)) facts.push(`${shots} ${shots === 1 ? 'shot' : 'shots'} left`);
        if (targets?.length) facts.push(`${targets.filter(({ isCounted }) => isCounted).length} of ${targets.length}`);
        if (challenge.seconds) facts.push(`${Math.max(0, Math.ceil(challenge.seconds - this.time))} s`);
        if (rocks) facts.push(`${rocks.left} ${rocks.left === 1 ? 'rock' : 'rocks'}`, lives > 1 ? `Earth can take ${lives - 1} more` : lives ? 'No more hits!' : 'Earth is lost');
        this.facts.textContent = facts.join(' · ');
        this.score.textContent = format(this.points);
    }

    // ---------------------------------------------------------------- Drawing

    /** Rings around targets, arrows to those outside the window, and points */
    draw(ctx, now = performance.now()) {
        const { map, challenge } = this;
        const { width, height } = map.size;
        const pulse = map.animated ? 1 + 0.12 * Math.sin(now / 260) : 1;
        const ring = (at, radius, color) => {
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.arc(width / 2 + at.x, height / 2 - at.y, radius, 0, Math.PI * 2);
            ctx.stroke();
        };
        ctx.save();
        ctx.lineWidth = 1.5;
        const arrows = [];
        if (this.isPlaying) {
            for (const target of this.targets) {
                if (target.isCounted) continue;
                const position = target.position();
                const at = map.arsenal.project(position, 0);
                const isInside = at && Math.abs(at.x) < width / 2 - 14 && Math.abs(at.y) < height / 2 - 14;
                if (isInside) ring(at, 15 * pulse, 'rgba(120, 230, 255, 0.9)');
                else if (challenge.bodies) this.drawArrow(ctx, position, target.name, arrows);
            }
            if (challenge.hunt) {
                for (const { position } of this.giants()) {
                    const at = map.arsenal.project(position(), 0);
                    if (at && Math.abs(at.x) < width / 2 && Math.abs(at.y) < height / 2) ring(at, 7, 'rgba(255, 165, 85, 0.75)');
                }
            }
            for (const rock of this.rocks?.list ?? []) {
                const at = map.arsenal.project(this.rocks.place(rock), rock.radius);
                if (!at) continue;
                const isClose = Rocks.share(rock) < 0.35;
                ring(at, Math.max(13, at.radius * 1.5) * (isClose ? pulse : 1), isClose ? 'rgba(255, 95, 70, 0.95)' : 'rgba(255, 205, 120, 0.7)');
                ctx.font = `600 11px ${FONT}`;
                ctx.fillStyle = isClose ? '#ff9a80' : '#e8d2a8';
                ctx.textAlign = 'left';
                ctx.fillText(`${format(Math.round(this.rocks.heightOf(rock) / 1000) * 1000)} km`, width / 2 + at.x + Math.max(13, at.radius * 1.5) + 5, height / 2 - at.y + 4);
            }
        }
        for (const { position, text, age, points = 0, lift = 0, isBad } of this.pops) {
            const at = map.arsenal.project(position, 0);
            if (!at) continue;
            ctx.globalAlpha = Math.min(1, (1.8 - age) * 1.6);
            ctx.font = `700 ${Math.min(30, 17 + points / 14)}px ${FONT}`;
            ctx.textAlign = 'center';
            ctx.lineWidth = 4;
            ctx.strokeStyle = 'rgba(5, 8, 25, 0.75)';
            ctx.fillStyle = isBad ? '#ff8a70' : '#ffe9a8';
            const [x, y] = [width / 2 + at.x, height / 2 - at.y - 24 - age * 26 - lift];
            ctx.strokeText(text, x, y);
            ctx.fillText(text, x, y);
        }
        ctx.restore();
    }

    /** An arrow at the edge of the window toward something outside of it. others: where arrows are already */
    drawArrow(ctx, position, name, others) {
        const { map } = this;
        const { width, height } = map.size;
        const way = normalize(subtract(position, map.arsenal.eye()));
        const forward = direction(map.viewCenter.ra, map.viewCenter.dec);
        const right = normalize(cross(forward, [0, 0, 1]));
        const [x, y] = [dot(way, right), dot(way, cross(right, forward))];
        const long = Math.hypot(x, y) || 1;
        const room = this.panel.offsetHeight + 40;
        const [reachX, reachY] = [width / 2 - 34, (height - room) / 2 - 24];
        const share = Math.min(reachX / Math.max(1e-6, Math.abs(x / long)), reachY / Math.max(1e-6, Math.abs(y / long)));
        const atX = width / 2 + x / long * share;
        let atY = (height - room) / 2 - y / long * share;
        while (others.some(other => Math.abs(other.x - atX) < 90 && Math.abs(other.y - atY) < 22)) atY += atY < height / 2 ? 22 : -22;
        others.push({ x: atX, y: atY });
        ctx.save();
        ctx.translate(atX, atY);
        ctx.fillStyle = 'rgba(120, 230, 255, 0.95)';
        ctx.font = `600 13px ${FONT}`;
        ctx.textAlign = atX > width - 90 ? 'right' : atX < 90 ? 'left' : 'center';
        ctx.fillText(name, atX > width - 90 ? -16 : atX < 90 ? 16 : 0, atY < 50 ? 26 : atX > width - 90 || atX < 90 ? 5 : -16);
        ctx.rotate(Math.atan2(-y, x));
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-6, -8);
        ctx.lineTo(-6, 8);
        ctx.fill();
        ctx.restore();
    }
}

/** Add the challenges to the panel of the weapons */
export function setupChallenges(starMap, explore) {
    const challenges = new Challenges(starMap, explore);
    document.getElementById('openChallenges')?.addEventListener('click', () => challenges.open());
    return challenges;
}
