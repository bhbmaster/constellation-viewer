// A camera that can move and turn freely in space. Positions are in AU from the Sun, in J2000
// equatorial axes. JavaScript numbers keep them exact enough to stand next to a moon or a galaxy.
import {
    add, axesOf, length, lookRotation, mix, multiply, normalizeRotation, rotate, rotation, scale, slerp, subtract
} from '../utils/Vector.js';

const smooth = t => t * t * (3 - 2 * t);

export class SpaceCamera {
    constructor() {
        this.position = [0, 0, 0];
        this.rotation = [0, 0, 0, 1];
        this.flight = null;
    }

    get axes() {
        return axesOf(this.rotation);
    }

    /** Turn around the camera's own axes: to the left, up, and clockwise (radians) */
    turn(left, up, roll = 0) {
        let q = this.rotation;
        for (const [axis, angle] of [[[0, 1, 0], left], [[1, 0, 0], up], [[0, 0, 1], -roll]]) {
            if (angle) q = multiply(q, rotation(axis, angle));
        }
        this.rotation = normalizeRotation(q);
    }

    /** Move along the camera's own axes (AU) */
    move(right, up, forward) {
        const { axes } = this;
        this.position = [axes.right, axes.up, axes.forward].reduce(
            (sum, axis, i) => add(sum, scale(axis, [right, up, forward][i])), this.position
        );
    }

    /** Circle around a point, so that it seems to turn with the pointer */
    circle(center, left, up) {
        const { axes } = this;
        const q = multiply(rotation(axes.up, left), rotation(axes.right, up));
        this.position = add(center, rotate(q, subtract(this.position, center)));
        this.rotation = normalizeRotation(multiply(q, this.rotation));
    }

    /**
     * Fly to a place. The camera speeds up away from where it is and slows down near the goal, in
     * proportion to the space around it, so a trip to a moon and one to a galaxy feel alike.
     * @param {Object} trip - {getGoal: () => position to end at, getTarget: () => point to look at,
     *   up, room: free space at the start (AU), goalRoom: free space at the goal (AU),
     *   holdLook: share of the time to keep looking the same way before turning}
     * @returns {number} Duration in seconds
     */
    flyTo({ getGoal, getTarget, up, room, goalRoom, holdLook = 0 }) {
        const start = this.position;
        const distance = length(subtract(getGoal(), start));
        const first = Math.log1p(distance / 2 / room);
        const second = Math.log1p(distance / 2 / goalRoom);
        const duration = Math.min(9, 1.6 + 0.13 * (first + second));
        this.flight = {
            start, startRotation: this.rotation, getGoal, getTarget, up, room, goalRoom, first, second, duration, holdLook, time: 0
        };
        return duration;
    }

    /** Advance a running flight. Returns how fast it goes, from 0 to 1. */
    stepFlight(seconds) {
        const { flight } = this;
        if (!flight) return 0;
        flight.time += seconds;
        const t = Math.min(1, flight.time / flight.duration);
        const eased = smooth(t);
        const goal = flight.getGoal();
        const distance = length(subtract(goal, flight.start));
        const x = eased * (flight.first + flight.second);
        const travelled = x < flight.first
            ? flight.room * Math.expm1(x)
            : distance - flight.goalRoom * Math.expm1(flight.first + flight.second - x);
        this.position = distance > 0
            ? mix(flight.start, goal, Math.min(1, Math.max(0, travelled / distance)))
            : goal;

        const wanted = lookRotation(subtract(flight.getTarget(), this.position), flight.up);
        this.rotation = slerp(flight.startRotation, wanted, smooth(Math.min(1, Math.max(0, t - flight.holdLook) * 2.2)));
        if (t === 1) this.flight = null;
        return Math.sin(Math.PI * t);
    }
}
