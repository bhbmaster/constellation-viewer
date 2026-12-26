// Weapons for playing with the sky. Nothing here is real, and "Restore the sky" undoes all of it.
// Damage is kept in three dimensions, so a hole in the sky looks right from the map and from space:
//   voids  - balls in space in which everything is gone. Most also swallow the light from behind them.
//   twists - cones of sky, seen from where the shot was fired, in which the stars are swirled
//   clouds - nebulae and clusters that a weapon left behind
//   eaten  - names of planets, moons, black holes, deep sky objects and clouds that are gone
import { CLOUDS, HOLES } from './SpaceView.js';
import { MOVING_STARS, findMovingStar, motionVectors, starPosition } from '../data/StarMotion.js';
import { LIGHT_YEAR, PARSEC, formatDistance } from '../utils/Units.js';
import {
    add, cross, direction, dot, length, normalize, rotate, rotation, scale, subtract, toSky
} from '../utils/Vector.js';

export const WEAPONS = {
    skyeater: {
        name: 'Skyeater', icon: '🕳️', duration: 4.4,
        note: 'Opens a black hole that eats everything around it, collapses, and leaves empty sky.'
    },
    supernova: {
        name: 'Supernova torpedo', icon: '💥', duration: 5,
        note: 'Blows up what it hits. A glowing nebula stays behind.'
    },
    slicer: {
        name: 'Gamma slicer', icon: '⚡', duration: 2.6, flight: 0.25,
        note: 'A beam that cuts a long slit into the sky.'
    },
    twister: {
        name: 'Star twister', icon: '🌀', duration: 4,
        note: 'Swirls stars and constellations around. Destroys nothing.'
    },
    genesis: {
        name: 'Genesis seed', icon: '🌱', duration: 4,
        note: 'Grows a new star cluster where it lands.'
    },
    breaker: { name: 'Rock breaker', duration: 2, flight: 0.3, isHidden: true, note: 'Only for saving Earth. See Challenges.js.' }
};

export const MAX_VOIDS = 40;
export const MAX_TWISTS = 4;
const MAX_SHOTS = 4;
const NEARBY = 1000; // AU: how far away things still move enough for a blast to travel with them
const FLIGHT = 1.1; // seconds until impact, however far away
const CUTS = 13; // balls that make up one slit of the slicer
/** Stars brighter than this from 10 parsecs away explode when they are hit. That is 340 times as bright as the Sun. */
const GIANT = -1.5;
const REACH = 70 * LIGHT_YEAR; // of such an explosion, which can set off more
const MAX_CHAIN = 24;
const SOLID = ['sun', 'moon', 'planet', 'star', 'blackhole'];

const clamp = x => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};

/** Whether a star is large enough to explode. Stars without a known distance are not. */
export const isGiant = ({ star: { mag, parallax } }) => parallax > 0.6 && mag + 5 * Math.log10(parallax / 100) < GIANT;

export class Arsenal {
    /** @param {StarMap} map */
    constructor(map) {
        this.map = map;
        this.weapon = 'skyeater';
        this.range = 100 * LIGHT_YEAR;
        this.size = 0.15; // radius of the blast as a share of the range
        this.lock = true; // hit the selected object instead of using the range
        this.chains = true; // giant stars explode when they are hit
        this.armed = false; // show the crosshair
        this.pointer = null; // {x, y} in the window to shoot at, or null for its middle
        this.guide = null; // function that finds the target near a point: {position, radius, name, type} or null
        this.shots = [];
        this.fired = 0;
        this.listeners = []; // called with 'fire', 'chain', 'hit' (once the result is known) or 'restore', and the shot
        this.made = 0; // clusters and nebulae so far, for their names
        this.version = 0; // changes with every bit of damage
        this.clear();
    }

    clear() {
        this.voids = [];
        this.twists = [];
        this.clouds = [];
        this.eaten = new Set();
        this.version++;
    }

    tell(event, shot = null) {
        for (const listener of this.listeners) listener(event, shot);
    }

    /** Undo all damage */
    restore() {
        this.tell('restore');
        this.shots = [];
        this.clear();
        this.map.showNotice('The sky is back.');
        this.map.updateDisplay();
    }

    /** Remember the damage and all settings. Returns a function that brings them back. */
    keep() {
        const { weapon, range, size, lock, chains, armed, voids, twists, clouds, eaten } = this;
        return () => {
            Object.assign(this, { weapon, range, size, lock, chains, armed, voids, twists, clouds, eaten, shots: [], pointer: null, guide: null });
            this.version++;
        };
    }

    get isDamaged() {
        return this.voids.length + this.twists.length + this.clouds.length + this.eaten.size > 0;
    }

    // ---------------------------------------------------------------- Firing

    /** Where the next shot goes: {origin, direction, range, radius, target} */
    aim() {
        const { map } = this;
        const { space } = map;
        const origin = this.eye();
        let forward = this.wayTo(this.pointer) ?? this.wayTo({ x: map.size.width / 2, y: map.size.height / 2 });
        let { range } = this;
        let radius = range * this.size;
        let target = this.guide ? this.guide(this.pointer) : this.lock ? map.selectedObject : null;
        if (target && !this.eaten.has(target.name)) {
            const place = target.position ? target : space.locate(target);
            const offset = subtract(place.position, origin);
            const seen = length(offset) > 0 && this.project(place.position, 0);
            if (seen && Math.abs(seen.x) < map.size.width / 2 && Math.abs(seen.y) < map.size.height / 2) {
                range = length(offset);
                forward = normalize(offset);
                radius = range * this.size;
                if (SOLID.includes(target.type)) radius = Math.max(radius, place.radius * 1.3);
            } else target = null;
        } else target = null;
        return { origin, direction: forward, range, radius, target };
    }

    /** Direction toward a point in the window, or null beside the map */
    wayTo(point) {
        if (!point) return null;
        const { space } = this.map;
        if (space.active) return space.wayTo(point.x, point.y);
        const { ra, dec, visible } = this.map.screenToSky(point.x, point.y);
        return visible ? direction(ra, dec) : null;
    }

    /** Where we look from: the camera, or Earth while the map is shown */
    eye() {
        const { space } = this.map;
        if (space.active) return space.camera.position;
        space.updateWorld();
        return space.body('Earth').position;
    }

    /** The first planet, moon or star in the way of a shot */
    findObstacle({ origin, direction: way, range }) {
        let first = null;
        for (const body of this.map.space.system) {
            if (this.eaten.has(body.name)) continue;
            const offset = subtract(body.position, origin);
            const along = dot(offset, way);
            if (length(offset) < body.radius * 1.02 || along <= 0 || along > (first?.along ?? range)) continue;
            if (along > body.radius * 500) continue; // too small to be hit by chance
            if (length(subtract(offset, scale(way, along))) < body.radius) first = { along, body };
        }
        return first;
    }

    fire() {
        if (this.shots.length >= MAX_SHOTS) return;
        const shot = this.aim();
        const obstacle = this.findObstacle(shot);
        if (obstacle) {
            shot.range = obstacle.along;
            shot.radius = Math.max(shot.range * this.size, obstacle.body.radius * 1.3);
            shot.center = obstacle.body.position;
        }
        shot.center ??= add(shot.origin, scale(shot.direction, shot.range));
        const { flight = FLIGHT } = WEAPONS[this.weapon];
        this.shots.push({
            ...shot, ...this.tie(shot.center, this.findCarrier(shot, obstacle?.body)),
            weapon: this.weapon, flight, start: null, landed: false, seed: Math.random() * 40, tilt: this.tilt,
            years: this.map.years(), tally: { names: [], stars: 0, taken: [] }, fuse: [], chain: []
        });
        this.fired++;
        this.tell('fire', this.shots.at(-1));
        this.map.requestRender();
        if (!this.map.animated) this.step(0);
    }

    /**
     * Name of the body that a blast travels with: the one that it hits, or for empty space nearby the one that
     * carries us. Nothing for the stars, and for the rocks of the challenges, which tell where they are.
     */
    findCarrier({ target, range }, obstacle) {
        const { space } = this.map;
        if (obstacle) return obstacle.name;
        if (target?.follow || range > NEARBY) return null;
        if (!target) return space.active ? space.anchor : 'Earth';
        return space.body(target.name)?.name ?? this.clouds.find(({ name }) => name === target.name)?.carrier;
    }

    /** Fasten a place in space to a body: planets, moons and stations have moved on when a shot arrives */
    tie(center, carrier) {
        const body = carrier && this.map.space.body(carrier);
        return body ? { carrier, offset: subtract(center, body.position) } : {};
    }

    /** Take blasts, holes and clouds along with their bodies. SpaceView calls this when time has passed. */
    carry() {
        const { space } = this.map;
        const placeOf = ({ carrier, offset }) => {
            const body = carrier && space.body(carrier);
            return body ? add(body.position, offset) : null;
        };
        for (const thing of [...this.shots, ...this.voids]) thing.center = placeOf(thing) ?? thing.center;
        for (const cloud of this.clouds) {
            cloud.position = placeOf(cloud) ?? cloud.position;
            Object.assign(cloud, this.inSky(cloud.position));
        }
    }

    /** Vector to a place from Earth */
    fromEarth(position) {
        return subtract(position, this.map.space.body('Earth').position);
    }

    /** Where a place in space stands in the sky of Earth: {ra, dec} */
    inSky(position) {
        return toSky(this.fromEarth(position));
    }

    /** An explosion out of nowhere that does no damage */
    explode(center, radius) {
        this.shots.push({
            weapon: 'breaker', origin: this.eye(), direction: [1, 0, 0], range: 1, center, radius, flight: 0, start: null, landed: true, told: true, isCounted: true,
            seed: Math.random() * 40, voids: [], tally: { names: [], stars: 0, taken: [] }, fuse: [], chain: []
        });
    }

    /** Advance all shots. Returns whether something is going on. */
    step(now, animated = this.map.animated) {
        if (!this.shots.length) return this.armed && this.weapon === 'slicer' && animated; // its line turns
        this.map.space.updateWorld();
        for (const shot of this.shots) {
            if (!shot.landed) shot.center = shot.target?.follow?.() ?? shot.center;
            shot.start ??= now;
            // Without animation everything has happened at once
            shot.time = animated ? (now - shot.start) / 1000 - shot.flight : Infinity;
            if (shot.time < 0) continue;
            if (!shot.landed) {
                shot.landed = true;
                this.land(shot);
            }
            this.burn(shot);
            this.unfold(shot);
        }
        this.shots = this.shots.filter(({ weapon, time, chain, fuse }) =>
            fuse.length || time < Math.max(WEAPONS[weapon].duration, (chain.at(-1)?.hole.delay ?? 0) + 3));
        this.version++;
        return true;
    }

    /** Make the damage of a shot, still without size */
    land(shot) {
        const { center, radius, weapon, seed, years, carrier } = shot;
        const open = (at, full, blocks, delay = 0) => ({ center: at, full, radius: 0, blocks, delay, seed, years, ...this.tie(at, carrier) });
        shot.voids = [];
        if (weapon === 'breaker') return;
        if (weapon === 'skyeater') shot.voids = [open(center, radius, 1)];
        if (weapon === 'supernova') shot.voids = [open(center, radius * 0.8, 0)];
        if (weapon === 'slicer') {
            shot.voids = this.cuts(shot, shot.tilt).map(({ at, width }, i) => open(at, width, 1, i / (CUTS - 1) * 1.1));
        }
        const before = this.voids;
        this.voids = [...before, ...shot.voids].slice(-MAX_VOIDS);

        if (weapon === 'twister') {
            shot.twist = { from: shot.origin, axis: shot.direction, angle: Math.min(1.2, this.angleOf(shot) * 1.8), turn: 0 };
            this.twists = [...this.twists, shot.twist].slice(-MAX_TWISTS);
        }
        if (weapon === 'supernova' || weapon === 'genesis') {
            const isNebula = weapon === 'supernova';
            this.made++;
            shot.cloud = {
                name: isNebula ? `Your supernova ${this.made}` : `Your cluster ${this.made}`,
                type: isNebula ? 'nebula' : 'open', kind: isNebula ? 'shell' : 'open', note: 'Made by you', seed,
                ...this.inSky(center), position: center, ...this.tie(center, carrier), radius: radius * 0.85, mag: 3, fade: 0,
                size: this.sizeOnMap(center, radius * 0.85)
            };
            this.clouds.push(shot.cloud);
        }
        shot.voids.forEach((hole, i) => this.swallow(hole, shot, [...before, ...shot.voids.slice(0, i)]));
        this.forgetEaten();
    }

    /** Giant stars that were hit explode one after another, and set off others within reach */
    burn(shot) {
        const { fuse, chain, years } = shot;
        for (let next; (next = fuse.findIndex(({ at }) => at <= shot.time)) >= 0;) {
            const [{ position, name, link, at }] = fuse.splice(next, 1);
            if (chain.length >= MAX_CHAIN) continue;
            const hole = { center: position, full: REACH, radius: 0, blocks: 0, delay: at, seed: Math.random() * 40, years };
            const before = this.voids;
            this.voids = [...before, hole].slice(-MAX_VOIDS);
            chain.push({ hole, name, link });
            this.swallow(hole, shot, before, link);
            this.forgetEaten();
            this.tell('chain', shot);
        }
    }

    /** Angle of the slit that the slicer cuts. It turns, so that you can fire when it fits. */
    get tilt() {
        return this.map.animated ? performance.now() / 1000 * 0.75 % (Math.PI * 2) : this.fired * 0.75;
    }

    /** The places along the slit of the slicer: {at: middle, width: radius} */
    cuts({ center, origin, direction: way, radius, range }, tilt) {
        const { space } = this.map;
        const from = center ? subtract(center, scale(way, range)) : origin; // the target may have moved since the shot
        const up = space.active ? space.camera.axes.up : [0, 0, 1];
        const right = cross(way, up);
        const side = rotate(rotation(way, tilt), length(right) > 1e-6 ? normalize(right) : [1, 0, 0]);
        const angle = this.angleOf({ radius, range });
        return Array.from({ length: CUTS }, (_, i) => {
            const t = i / (CUTS - 1) * 2 - 1;
            return {
                at: add(from, scale(rotate(rotation(side, t * angle * 2.4), way), range)),
                width: angle * range * (0.40 - 0.22 * t * t)
            };
        });
    }

    angleOf({ radius, range }) {
        return Math.atan(radius / range);
    }

    /** Size of a new object in the units of the map's own objects, which are not to scale */
    sizeOnMap(center, radius) {
        const { space, zoom, size } = this.map;
        const pixels = space.active
            ? radius / length(this.fromEarth(center)) * Math.min(size.width, size.height) * 0.225
            : this.project(center, radius)?.radius ?? 20;
        return Math.min(120, Math.max(5, pixels / 1.5 / Math.pow(Math.max(0.7, zoom), 0.75)));
    }

    /**
     * Note what a void takes
     * @param {Object} hole - The void
     * @param {Object} shot - Whose tally to fill
     * @param {Array} before - Voids that were there first, so that nothing counts twice
     * @param {number} [link] - How many explosions led to this one
     */
    swallow({ center, full, years, delay }, { tally, fuse }, before, link = 0) {
        const { space, sky } = this.map;
        const takes = ({ position, radius = 0 }, soft) => length(subtract(position, center)) - radius * soft < full;
        const things = [
            ...space.system.map(body => [body, takes(body, 0.4)]),
            ...[...HOLES, ...CLOUDS].map(item => [item, takes(item, 0)])
        ];
        for (const [{ name, type }, isTaken] of things) {
            if (!isTaken || this.eaten.has(name)) continue;
            this.eaten.add(name);
            tally.names.push(name);
            tally.taken.push({ name, type });
        }
        for (const cloud of this.clouds) {
            if (takes(cloud, 0) && cloud.fade === 1) this.eaten.add(cloud.name);
        }
        const inside = entry => takes({ position: this.bend(scale(starPosition(entry, years), PARSEC)) }, 0);
        for (const entry of MOVING_STARS) {
            if (!inside(entry)) continue;
            const position = this.place(entry, years, true, before);
            if (!position) continue;
            const { name, mag } = entry.star;
            if (name) tally.names.push(name);
            else tally.stars++;
            tally.taken.push({ name, type: 'star', mag, position });
            if (this.chains && isGiant(entry)) fuse.push({ position, name, link: link + 1, at: delay + (link ? 0.3 : 0.5) + Math.random() * 0.35 });
        }
        for (const star of sky.faintStars ?? []) {
            const entry = motionVectors(star);
            if (inside(entry) && this.place(entry, years, true, before)) tally.stars++;
        }
    }

    /** Whether an object of the map is gone */
    isGone(object) {
        const entry = object.type === 'star' && findMovingStar(object);
        return entry ? !this.place(entry, this.map.years(), true) : this.eaten.has(object.name);
    }

    /** Say why there is nothing to see where someone wants to go */
    tellIfGone(object) {
        if (this.isGone(object)) this.map.showNotice(`${object.name || 'This star'} is gone. Restore the sky to bring it back.`, 9000);
    }

    /** Do not follow or describe something that is gone */
    forgetEaten() {
        const { map } = this;
        for (const key of ['selectedObject', 'followingObject']) {
            if (map[key] && this.isGone(map[key])) map[key] = null;
        }
        map.updateObjectInfo();
    }

    /** Grow the damage while the blast plays */
    unfold(shot) {
        const { time, weapon, voids, twist, cloud, chain, fuse } = shot;
        for (const hole of voids) {
            hole.radius = hole.full * smooth(0, weapon === 'slicer' ? 0.3 : 1.2, time - hole.delay);
        }
        for (const { hole } of chain) hole.radius = hole.full * smooth(0, 0.9, time - hole.delay);
        if (twist) twist.turn = 3.4 * smooth(0, 3.4, time);
        if (cloud) cloud.fade = smooth(0.5, 3.2, time);
        if (!shot.told && time > 1.3 && !fuse.length && weapon !== 'breaker') {
            shot.told = true;
            this.map.showNotice(this.describe(shot), 9000);
            this.map.updateDisplay();
            this.tell('hit', shot);
        }
    }

    /** Tell what a shot did */
    describe({ weapon, range, flight, chain, tally: { names, stars } }) {
        const { name } = WEAPONS[weapon];
        const lightSpeeds = range / LIGHT_YEAR * 31557600 / flight;
        const speed = lightSpeeds > 100
            ? ` at ${Number(lightSpeeds.toPrecision(2)).toLocaleString('en-US', { notation: 'compact', compactDisplay: 'long' })} times the speed of light`
            : '';
        const flew = `${name}: ${formatDistance(range)}${speed}.`;
        if (weapon === 'twister') return `${flew} The stars will never line up again.`;
        if (weapon === 'genesis') return `${flew} New stars are born.`;
        const some = names.slice(0, 4);
        const rest = stars + names.length - some.length;
        if (rest) some.push(`${rest.toLocaleString('en-US')} ${some.length ? 'more' : rest === 1 ? 'star' : 'stars'}`);
        const list = some.length > 1 ? `${some.slice(0, -1).join(', ')} and ${some.at(-1)}` : some[0];
        const verb = weapon === 'supernova' ? 'Blew up' : 'Ate';
        const blasts = chain.length ? ` ${chain.length === 1 ? 'A giant star' : `A chain of ${chain.length} giant stars`} exploded.` : '';
        return `${flew} ${list ? `${verb} ${list}.` : 'Nothing was there but empty space.'}${blasts}`;
    }

    // ---------------------------------------------------------------- What is left of the sky

    /** Move a position (AU) by the twists in the sky */
    bend(position) {
        for (const { from, axis, angle, turn } of this.twists) {
            const offset = subtract(position, from);
            const away = Math.acos(Math.min(1, Math.max(-1, dot(normalize(offset), axis)))) / angle;
            if (away < 1) position = add(from, rotate(rotation(axis, turn * smooth(0, 1, 1 - away)), offset));
        }
        return position;
    }

    /**
     * Where a star is now (AU), or null when it was eaten
     * @param {boolean} [atOnce] - Count voids at their final size
     * @param {Array} [voids] - Only look at these
     */
    place(entry, years, atOnce = false, voids = this.voids) {
        const position = this.bend(scale(starPosition(entry, years), PARSEC));
        for (const { center, radius, full, years: then } of voids) {
            const at = Math.abs(years - then) < 50 ? position : this.bend(scale(starPosition(entry, then), PARSEC));
            if (length(subtract(at, center)) < (atOnce ? full : radius)) return null;
        }
        return position;
    }

    /** Whether a void lies in front of a position. The shaders do the same in WOUNDS. */
    hides(position, eye) {
        const offset = subtract(position, eye);
        const reach = length(offset);
        const way = scale(offset, 1 / reach);
        return this.voids.some(({ center, radius, blocks }) => {
            if (!blocks || !radius) return false;
            const toCenter = subtract(center, eye);
            const along = dot(toCenter, way);
            return along > 0 && along < reach && length(toCenter) > radius * 1.2 &&
                length(subtract(toCenter, scale(way, along))) < radius * 0.94;
        });
    }

    /** Whether a point in space was spared and can be seen */
    seesPoint(position, eye) {
        return !this.hides(position, eye) &&
            !this.voids.some(({ center, radius }) => length(subtract(position, center)) < radius);
    }

    /** Whether an object with a name can still be seen from somewhere */
    shows({ name }, position, eye) {
        return !this.eaten.has(name) && !this.hides(position, eye);
    }

    /** The damage for the shaders. eye: where the camera is (AU). */
    uniforms(eye) {
        const parsecs = vector => scale(vector, 1 / PARSEC);
        const values = { u_voidCount: this.voids.length, u_twistCount: this.twists.length, u_eye: parsecs(eye) };
        if (this.voids.length) {
            values['u_voids[0]'] = this.voids.flatMap(({ center, radius }) => [...parsecs(subtract(center, eye)), radius / PARSEC]);
            values['u_voidInfo[0]'] = this.voids.flatMap(({ years, blocks, seed, radius, full }) => [years, blocks, seed, radius / full]);
        }
        if (this.twists.length) {
            values['u_twists[0]'] = this.twists.flatMap(({ axis, angle }) => [...axis, angle]);
            values['u_twistFrom[0]'] = this.twists.flatMap(({ from, turn }) => [...parsecs(from), turn]);
        }
        return values;
    }

    // ---------------------------------------------------------------- Pictures

    /** Pixels from the middle of the window (y up) and radius in pixels of a ball, or null behind us */
    project(position, radius) {
        const { space, viewCenter, size } = this.map;
        if (space.active) {
            const { axes } = space.camera;
            const offset = space.camera.toward(position);
            const z = dot(offset, axes.forward);
            if (z <= 0) return null;
            const focal = space.focal() / z;
            return { x: dot(offset, axes.right) * focal, y: dot(offset, axes.up) * focal, radius: radius * focal };
        }
        const offset = subtract(position, this.eye());
        const { ra, dec } = toSky(offset);
        const at = this.map.skyToScreen(ra, dec);
        if (!at) return null;
        const facing = dot(normalize(offset), direction(viewCenter.ra, viewCenter.dec));
        const perRadian = this.map.mapScale() / (1 + facing);
        return {
            x: at.x - size.width / 2, y: size.height / 2 - at.y, radius: Math.atan(radius / length(offset)) * perRadian
        };
    }

    /** Glow, beams and bent light for SkyRenderer.drawEffects, in CSS pixels */
    effects() {
        const list = [];
        const { height } = this.map.size;
        const gun = { x: 0, y: -height * 0.56 };
        for (const shot of this.shots) {
            const { weapon, center, radius, time = -shot.flight, seed, voids } = shot;
            for (const { hole } of shot.chain) {
                const age = time - hole.delay;
                const blast = age < 3 && this.project(hole.center, hole.full);
                if (!blast) continue;
                list.push({
                    type: 'burst', weapon: 'supernova', x: blast.x, y: blast.y, radius: Math.min(Math.max(blast.radius * 0.55, 12), height), seed: hole.seed,
                    power: 0.42 * (1 - smooth(1, 2.9, age)), flash: 0.8 * Math.exp(-age * 3.5), shell: 1.7 * (1 - Math.exp(-age * 1.6))
                });
            }
            const at = this.project(center, radius);
            if (!at) continue;
            const { x, y } = at;
            const size = Math.min(Math.max(at.radius, 14), height * 2);

            if (time < 0 && weapon !== 'slicer') {
                // The shot shrinks toward the point it flies to
                const near = t => 1 / (1 + 40 * t * t);
                const t = clamp(1 + time / shot.flight);
                const spot = share => ({ x: x + (gun.x - x) * share, y: y + (gun.y - y) * share });
                list.push({ type: 'bolt', weapon, from: spot(near(Math.max(0, t - 0.13))), to: spot(near(t)), width: 3 + 26 * near(t), power: 1 });
            } else if (weapon === 'slicer') {
                const sweep = Math.min(1, Math.max(0, time) / 1.1) * (CUTS - 1);
                const cuts = voids?.map(hole => this.project(hole.center, hole.full)) ?? [];
                const [a, b] = [cuts[Math.floor(sweep)], cuts[Math.ceil(sweep)]];
                const mixed = a && b && { x: a.x + (b.x - a.x) * (sweep % 1), y: a.y + (b.y - a.y) * (sweep % 1) };
                if (mixed && time < 1.25) {
                    list.push({ type: 'bolt', weapon, from: gun, to: mixed, width: 9, power: 1 - smooth(1.05, 1.25, time) });
                }
                cuts.forEach((cut, i) => {
                    const age = time - voids[i].delay;
                    if (cut && age > 0) {
                        list.push({
                            type: 'burst', weapon, x: cut.x, y: cut.y, radius: Math.max(cut.radius, 4) * 1.5,
                            power: 0.6 * Math.exp(-age * 2.2), flash: 0.3 * Math.exp(-age * 9), shell: 0, seed: seed + i
                        });
                    }
                });
            } else if (weapon === 'skyeater') {
                const core = smooth(0, 1.2, time) * (1 - smooth(2.4, 3.2, time));
                list.push({
                    type: 'lens', x, y, radius: size, core, power: smooth(0, 0.5, time) * (1 - smooth(2.9, 3.3, time)), seed,
                    flash: 1.5 * Math.exp(-time * 7) + (time > 3.1 ? 3 * Math.exp(-(time - 3.1) * 5.5) : 0),
                    ring: time > 3.1 ? (time - 3.1) * 3 : 0
                });
            } else {
                const power = weapon === 'supernova' ? 1 - smooth(2, 4.8, time) : weapon === 'breaker' ? 1 - smooth(0.4, 1.9, time) : smooth(0, 0.4, time) * (1 - smooth(2.6, 3.9, time));
                list.push({
                    type: 'burst', weapon, x, y, radius: size, power, seed,
                    flash: weapon === 'twister' ? 0 : weapon === 'breaker' ? 2 * Math.exp(-time * 6) : 3 * Math.exp(-Math.abs(time - (weapon === 'genesis' ? 1.1 : 0)) * (weapon === 'genesis' ? 5 : 2)),
                    shell: weapon === 'supernova' ? 1.25 * (1 - Math.exp(-time * 1.3)) : weapon === 'breaker' ? 1.8 * (1 - Math.exp(-time * 3)) : Math.max(0, 1.9 - time * 1.7)
                });
            }
        }
        return list;
    }

    /** Crosshair with the size of the blast */
    drawCrosshair(ctx) {
        if (!this.armed) return;
        const { size } = this.map;
        const aim = this.aim();
        const at = this.project(add(aim.origin, scale(aim.direction, aim.range)), aim.radius);
        if (!at) return;
        const x = size.width / 2 + at.x;
        const y = size.height / 2 - at.y;
        ctx.save();
        ctx.strokeStyle = aim.target ? 'rgba(255, 120, 90, 0.9)' : 'rgba(255, 190, 120, 0.7)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            ctx.moveTo(x + dx * 7, y + dy * 7);
            ctx.lineTo(x + dx * 18, y + dy * 18);
        }
        ctx.stroke();
        ctx.setLineDash([5, 7]);
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        if (this.weapon === 'slicer') {
            const edge = this.cuts(aim, this.tilt).map(cut => this.project(cut.at, cut.width)).filter(Boolean);
            const [first, last] = [edge[0], edge.at(-1)];
            const reach = first && last ? Math.hypot(last.x - first.x, last.y - first.y) || 1 : 1;
            const [dx, dy] = first && last ? [(first.y - last.y) / reach, (last.x - first.x) / reach] : [0, 1]; // across the slit
            const rim = side => cut => [size.width / 2 + cut.x + dx * cut.radius * side, size.height / 2 - cut.y - dy * cut.radius * side];
            for (const [px, py] of [...edge.map(rim(1)), ...edge.reverse().map(rim(-1))]) ctx.lineTo(px, py);
            ctx.closePath();
            ctx.setLineDash([]);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = 'rgba(120, 225, 255, 0.85)';
            ctx.fillStyle = 'rgba(90, 200, 255, 0.13)';
            ctx.fill();
        } else ctx.arc(x, y, Math.min(Math.max(at.radius, 24), 4000), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
}
