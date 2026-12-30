// A camera that can move and turn freely in space. Positions are in AU from the Sun, in J2000
// equatorial axes. JavaScript numbers keep them exact enough to stand next to a moon or a galaxy.
// Only next to a small black hole 1,500 light years away they are too coarse: there, one step is 2 km.
// So the camera also keeps what is lost in rounding, and `toward` counts with it.
import {
    add, axesOf, length, lookRotation, multiply, normalizeRotation, rotate, rotation, scale, slerp, subtract
} from '../utils/Vector.js';

const smooth = t => t * t * (3 - 2 * t);

export class SpaceCamera {
    constructor() {
        this.position = [0, 0, 0];
        this.rotation = [0, 0, 0, 1];
        this.flight = null;
    }

    get position() {
        return this.rounded;
    }

    set position(position) {
        this.rounded = position;
        this.rest = [0, 0, 0]; // what is missing to the exact position
    }

    /** Stand next to a point. offset: from the point to the camera */
    standAt(point, offset) {
        this.position = add(point, offset);
        this.rest = add(subtract(point, this.position), offset);
    }

    /** Vector from the camera to a point, as exact as the distance between them allows */
    toward(point) {
        return subtract(subtract(point, this.position), this.rest);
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
        this.standAt(this.position, [axes.right, axes.up, axes.forward].reduce(
            (sum, axis, i) => add(sum, scale(axis, [right, up, forward][i])), this.rest
        ));
    }

    /** Circle around a point, so that it seems to turn with the pointer */
    circle(center, left, up) {
        const { axes } = this;
        const q = multiply(rotation(axes.up, left), rotation(axes.right, up));
        this.standAt(center, rotate(q, scale(this.toward(center), -1)));
        this.rotation = normalizeRotation(multiply(q, this.rotation));
    }

    /**
     * Fly to a place. The camera speeds up away from where it is and slows down near the goal, in
     * proportion to the space around it, so a trip to a moon and one to a galaxy feel alike.
     * @param {Object} trip - {getPlace: () => position of the object to fly to, getOffset: () => way from there to where
     *   the camera stops, getWay: () => vector from the camera to what it looks at,
     *   up, room: free space at the start (AU), goalRoom: free space at the goal (AU),
     *   holdLook: share of the time to keep looking the same way before turning}
     * @returns {number} Duration in seconds
     */
    flyTo({ getPlace, getOffset, getWay, up, room, goalRoom, holdLook = 0 }) {
        const start = this.position;
        const distance = length(add(this.toward(getPlace()), getOffset()));
        const first = Math.log1p(distance / 2 / room);
        const second = Math.log1p(distance / 2 / goalRoom);
        const duration = Math.min(9, 1.6 + 0.13 * (first + second));
        this.flight = {
            start, rest: this.rest, startRotation: this.rotation, getPlace, getOffset, getWay, up, holdLook,
            room, goalRoom, distance, first, second, duration, time: 0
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
        const [place, offset] = [flight.getPlace(), flight.getOffset()];
        // The two rounded positions can be identical near a distant pulsar.
        // Include both offsets before interpolating across the midpoint.
        const back = add(subtract(flight.start, place), subtract(flight.rest, offset));
        // Shares of the way, because the goal may move while we fly
        const share = (room, value) => scale(back, Math.min(1, room * Math.expm1(value) / (flight.distance || 1)));
        const x = eased * (flight.first + flight.second);
        // Measured from the nearer end, so that both are exact
        if (x < flight.first) this.standAt(flight.start, subtract(flight.rest, share(flight.room, x)));
        else this.standAt(place, add(offset, share(flight.goalRoom, flight.first + flight.second - x)));

        const wanted = lookRotation(flight.getWay(), flight.up);
        this.rotation = slerp(flight.startRotation, wanted, smooth(Math.min(1, Math.max(0, t - flight.holdLook) * 2.2)));
        if (t === 1) this.flight = null;
        return Math.sin(Math.PI * t);
    }
}
