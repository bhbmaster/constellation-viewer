// Rocks that fall on Earth, for the challenge "Save Earth". They come in waves over the horizon in front of us.
import { KM } from '../utils/Units.js';
import { add, cross, dot, length, lookRotation, mix, normalize, rotate, rotation, scale, subtract } from '../utils/Vector.js';

const HEIGHT = 1.75; // of the camera, in radii of Earth from its middle
const FAR = 26; // where rocks appear, in radii of Earth
const COLORS = ['#A89A88', '#8F8A84', '#B08D70', '#9A9AA6'];
/** Waves: {at: seconds, count, seconds: how long a rock takes to arrive, every: seconds between two rocks} */
const WAVES = [
    { at: 1, count: 3, seconds: 11, every: 2.2 },
    { at: 11, count: 5, seconds: 9.5, every: 1.5 },
    { at: 23, count: 6, seconds: 8, every: 1.1 },
    { at: 34, count: 8, seconds: 7, every: 0.8 }
];
export const ROCK_COUNT = WAVES.reduce((sum, { count }) => sum + count, 0);

export class Rocks {
    /** @param {StarMap} map - Goes to a place high above Earth */
    constructor(map, random = Math.random) {
        this.map = map;
        this.random = random;
        this.time = 0;
        this.list = [];
        this.planned = WAVES.flatMap(({ at, count, seconds, every }) =>
            Array.from({ length: count }, (_, i) => ({ at: at + i * every, seconds: seconds * (0.9 + random() * 0.2) })));
        this.count = 0;
        this.standBy();
    }

    /** Look over the edge of Earth, with the Sun behind us on one side: it lights the rocks and the ground below */
    standBy() {
        const { space } = this.map;
        space.enter();
        space.stopDrifting();
        space.updateWorld();
        const earth = space.body('Earth');
        const sun = normalize(scale(earth.position, -1));
        const pole = normalize(subtract(earth.axes[2], scale(sun, dot(earth.axes[2], sun))));
        const side = cross(sun, pole);
        const up = add(scale(sun, 0.55), scale(pole, 0.835));
        const ahead = normalize(add(add(scale(sun, -0.3), scale(pole, 0.198)), scale(side, 0.933)));
        this.camera = scale(up, earth.radius * HEIGHT);
        const horizon = Math.acos(1 / HEIGHT); // how far below level the edge of Earth is
        const right = normalize(cross(ahead, up));
        const rotationOfView = lookRotation(rotate(rotation(right, -(horizon - 0.13)), ahead), up);
        space.target = null;
        space.jumpTo({ position: this.camera, rotation: rotationOfView, anchor: 'Earth' }, null);
        space.guests = () => ({ bodies: this.bodies(), lines: this.tails() });
        space.isLocked = true;
    }

    leave() {
        const { space } = this.map;
        space.guests = null;
        space.isLocked = false;
    }

    get left() {
        return this.planned.length + this.list.length;
    }

    /** A new rock: from a point in the sky to one on the ground, both in view */
    launch({ seconds }) {
        const { random, map } = this;
        const { space, size } = map;
        const { radius } = space.body('Earth');
        const at = (x, y) => space.wayTo(size.width * x, size.height * y);
        const from = add(this.camera, scale(at(0.08 + random() * 0.84, 0.10 + random() * 0.30), radius * FAR));
        // The first point on the ground below a random one in the lower half of the picture
        const way = at(0.2 + random() * 0.6, 0.68 + random() * 0.12);
        const along = dot(way, this.camera);
        const square = along * along - dot(this.camera, this.camera) + radius * radius;
        const to = square > 0 ? add(this.camera, scale(way, -along - Math.sqrt(square))) : scale(normalize(this.camera), radius);
        this.count++;
        this.list.push({
            name: `Rock ${this.count}`, from, to, seconds, age: 0, radius: (420 + random() * 420) * KM,
            color: COLORS[Math.floor(random() * COLORS.length)], axis: normalize([random() - 0.5, random() - 0.5, random() - 0.5]), spin: 0.5 + random() * 1.4
        });
    }

    /** Move on. Returns the rocks that hit Earth. */
    step(seconds) {
        this.time += seconds;
        while (this.planned.length && this.planned[0].at <= this.time) this.launch(this.planned.shift());
        // Do not let the player wait when everything is gone
        if (!this.list.length && this.planned.length && this.planned[0].at - this.time > 1.5) {
            const early = this.planned[0].at - this.time - 1.5;
            for (const rock of this.planned) rock.at -= early;
        }
        for (const rock of this.list) rock.age += seconds;
        const fallen = this.list.filter(rock => rock.age >= rock.seconds);
        this.list = this.list.filter(rock => rock.age < rock.seconds);
        return fallen;
    }

    remove(rock) {
        this.list = this.list.filter(other => other !== rock);
    }

    /** Position of a rock (AU from the Sun) */
    place({ from, to, age, seconds }) {
        const t = Math.min(1, age / seconds);
        return add(this.map.space.body('Earth').position, mix(from, to, t * (0.75 + 0.25 * t)));
    }

    /** How far a rock still has to go, from 1 to 0 */
    static share({ age, seconds }) {
        return 1 - Math.min(1, age / seconds);
    }

    /** The rocks in the form of SolarSystem.getSystem */
    bodies() {
        return this.list.map((rock) => {
            const turn = rotation(rock.axis, rock.age * rock.spin);
            return {
                name: rock.name, look: 'Phobos', type: 'moon', parent: null, position: this.place(rock), radius: rock.radius, flat: 0.18,
                axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(axis => rotate(turn, axis)), color: rock.color
            };
        });
    }

    /** Glowing dust behind the rocks, in the form of SpaceView.describeOrbits */
    tails() {
        const back = [0, 0.03, 0.07, 0.12, 0.18, 0.26];
        return this.list.flatMap((rock) => {
            const near = 1 - Rocks.share(rock);
            const origin = this.place(rock);
            const points = back.filter(ago => rock.age >= ago * rock.seconds).map((ago, i) => ({
                at: subtract(this.place({ ...rock, age: rock.age - ago * rock.seconds }), origin), light: (0.35 + near) * (1 - i / (back.length - 1)) ** 2
            }));
            // A bright core in a wide, faint glow
            return [[1, 0.22], [0.6, 0.3], [0.25, 0.8]].map(([share, strength]) =>
                ({ origin, points, color: [1, 0.42, 0.14], strength, width: 0.6 + near * near * 11 * share }));
        });
    }

    /** The rock closest to a point in the window, and a target for the arsenal */
    find(point) {
        const { map } = this;
        let best = null;
        let closest = 34; // px beside the rock that still count
        for (const rock of this.list) {
            if (rock.isAimedAt) continue;
            const position = this.place(rock);
            const at = map.arsenal.project(position, rock.radius);
            if (!at) continue;
            const away = Math.hypot(at.x + map.size.width / 2 - point.x, map.size.height / 2 - at.y - point.y) - at.radius;
            if (away >= closest) continue;
            closest = away;
            best = { name: rock.name, type: 'rock', position, radius: rock.radius, rock, follow: () => (this.list.includes(rock) ? this.place(rock) : null) };
        }
        return best;
    }

    /** Distance of a rock from the ground (km) */
    heightOf(rock) {
        const earth = this.map.space.body('Earth');
        return Math.max(0, length(subtract(this.place(rock), earth.position)) - earth.radius) / KM;
    }
}
