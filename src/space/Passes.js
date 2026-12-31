// When a satellite passes over a place on Earth, and whether it can be seen
import { frameOfDate } from '../components/SolarSystem.js';
import { MINUTE, altitudeOf, azimuthOf, crossings, sightLine, standOn } from '../utils/Horizon.js';
import { TimeUtils } from '../utils/TimeUtils.js';
import { angleBetween, length, normalize, scale, subtract } from '../utils/Vector.js';
import { placeOf, sunlightAt } from './Satellites.js';

const LOWEST = 10; // degrees: lower passes hide behind houses and trees
const DARK = -6; // height of the Sun below which bright satellites show

/** Magnitude from a distance in km and the angle between the Sun and us, as seen from the satellite */
export function magnitudeOf(bright, distance, angle) {
    const lit = Math.sin(angle) + (Math.PI - angle) * Math.cos(angle);
    return bright + 5 * Math.log10(distance / 1000) - 2.5 * Math.log10(Math.max(lit, 0.01));
}

/** Words for a magnitude */
export function nameOfBrightness(magnitude) {
    if (magnitude < -3) return 'as bright as Venus';
    if (magnitude < -1.5) return 'brighter than every star';
    if (magnitude < 0.8) return 'like the brightest stars';
    if (magnitude < 2.6) return 'like the stars of the Big Dipper';
    return 'faint';
}

/** Follows one satellite from one place */
export class Lookout {
    constructor(solarSystem, orbit, place, bright) {
        Object.assign(this, { solarSystem, orbit, place, bright });
    }

    /** What can be seen at a moment: {altitude, azimuth, distance, lit, sun (altitude), magnitude, way: [east, north, up]} */
    look(time) {
        const date = new Date(time);
        const stand = standOn(this.place, date);
        const state = placeOf(this.orbit, time, this.frameAt(time));
        if (!state) return null;
        const way = subtract(state.position, stand.position);
        const sun = sightLine(this.solarSystem, 'Sun', date, stand);
        const distance = length(way);
        const altitude = altitudeOf(way, stand);
        const azimuth = azimuthOf(way, stand);
        return {
            time, altitude, azimuth, distance, lit: sunlightAt(state.position, normalize(sun)), sun: altitudeOf(sun, stand),
            magnitude: magnitudeOf(this.bright, distance, angleBetween(scale(way, -1), sun)), stand
        };
    }

    /** Height above the horizon alone, for the search */
    altitude(time) {
        const stand = standOn(this.place, new Date(time));
        const state = placeOf(this.orbit, time, this.frameAt(time));
        return state ? altitudeOf(subtract(state.position, stand.position), stand) : -90;
    }

    /** The axes of the day turn so slowly that one set serves for hours */
    frameAt(time) {
        if (!this.frame || Math.abs(time - this.frame.time) > 6 * 3600000) this.frame = { time, axes: frameOfDate(TimeUtils.getDaysSinceJ2000(new Date(time))) };
        return this.frame.axes;
    }

    /**
     * All passes in a stretch of time
     * @param {number} from - ms
     * @param {number} to - ms
     * @returns {Array} {start, top, end: from look() at 10 degrees, at the highest point and at 10 degrees again,
     *   seen: {from, to, top}: the part in which it shines in a dark sky, or null}
     */
    find(from, to) {
        const passes = [];
        const step = Math.min(MINUTE, this.orbit.period * 600);
        const samples = [this.altitude(from - step), this.altitude(from)];
        for (let time = from + step; time <= to; time += step) {
            samples.push(this.altitude(time));
            const [before, middle, after] = samples.slice(-3);
            if (middle < before || middle <= after || middle < LOWEST - 12) continue;
            // Close in on the highest point
            let [low, high] = [time - 2 * step, time];
            while (high - low > 200) {
                const [a, b] = [low + (high - low) / 3, high - (high - low) / 3];
                if (this.altitude(a) < this.altitude(b)) low = a;
                else high = b;
            }
            const top = (low + high) / 2;
            if (this.altitude(top) < LOWEST) continue;
            const edges = crossings(at => this.altitude(at), top - 15 * MINUTE, top + 15 * MINUTE, MINUTE / 2, LOWEST);
            const start = edges.filter(({ time: at, rising }) => rising && at < top).at(-1)?.time;
            const end = edges.find(({ time: at, rising }) => !rising && at > top)?.time;
            if (!start || !end) continue; // it stays up for hours, so it does not pass
            // Expired elements or a decaying orbit can look like a horizon
            // crossing. A replay also needs a short lead-in and follow-through.
            const first = this.look(start), peak = this.look(top), last = this.look(end);
            if (!first || !peak || !last || !this.look(start - 2 * MINUTE) || !this.look(end + 2 * MINUTE)) continue;
            passes.push({ start: first, top: peak, end: last, seen: this.findSeen(start, end) });
        }
        return passes;
    }

    findSeen(start, end) {
        const steps = Math.ceil((end - start) / 4000);
        const spots = [];
        for (let i = 0; i <= steps; i++) {
            const spot = this.look(start + (end - start) * i / steps);
            if (!spot) return null;
            if (spot.lit > 0.5 && spot.sun < DARK) spots.push(spot);
        }
        if (spots.length < 8) return null;
        return {
            from: spots[0], to: spots.at(-1), top: spots.reduce((a, b) => (b.altitude > a.altitude ? b : a)),
            magnitude: Math.min(...spots.map(({ magnitude }) => magnitude))
        };
    }
}
