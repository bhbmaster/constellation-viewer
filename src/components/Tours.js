// The panel with guided tours, and the camera work for them
import { TOURS } from '../data/Tours.js';
import { MILKY_WAY } from '../space/SpaceView.js';
import { named } from './Places.js';
import { el } from '../utils/Dom.js';
import { MINUTE } from '../utils/Horizon.js';
import { angleBetween, length, scale, subtract } from '../utils/Vector.js';

const READING = 2.9; // words per second, with a glance at the view in between
const TURN = 1.3; // degrees per second around each place

/** How long a caption stays after the arrival, in seconds */
export const readingTime = caption => 3.5 + caption.split(' ').length / READING;

/** The next moment at which a moon is out of the shadow of its planet */
export function findDaylight(solarSystem, { name, type }, time) {
    if (type !== 'moon') return time;
    for (let later = 0; later < 60; later++) {
        const at = time + later * 10 * MINUTE;
        const system = solarSystem.getSystem(new Date(at));
        const moon = system.find(body => body.name === name);
        const planet = system.find(body => body.name === moon?.parent);
        if (!planet) return time;
        const toPlanet = subtract(planet.position, moon.position);
        const away = angleBetween(toPlanet, scale(moon.position, -1));
        if (away > Math.asin(Math.min(1, planet.radius / length(toPlanet))) + 0.03) return at;
    }
    return time;
}

/**
 * Prepare a tour for the player
 * @param {StarMap} starMap
 * @param {Object} tour - One of TOURS
 * @returns {Object} See Player.playTour
 */
export function planTour(starMap, { title, stops }) {
    const { space, arsenal } = starMap;
    const find = ({ name, type }) => {
        if (name === MILKY_WAY.name) return MILKY_WAY;
        return type ? starMap.findObject({ name, type }) ?? { name, type } : named(name);
    };
    // Places that the user has blown up are left out
    const there = stops.map(stop => ({ ...stop, object: find(stop.at) })).filter(({ object }) => !arsenal.isGone(object));
    return {
        title,
        stops: there.map(({ at, object, caption, close = 1, rate = 0, turn = TURN, calm = false, whole = false }) => ({
            caption, name: at.name, seconds: readingTime(caption),
            go() {
                this.time = findDaylight(starMap.solarSystem, object, starMap.currentDate.getTime());
                starMap.setDate(new Date(this.time));
                space.visit(object, { close, calm, whole, lift: 0.08 }); // clear of the captions
                return space.camera.flight?.duration ?? 0;
            },
            act(share, seconds) {
                const { camera } = space;
                // Circle slowly after the arrival, unless the user has flown off
                if (!camera.flight && space.active && space.target?.name === object.name) {
                    camera.circle(space.locate(object).position, turn * seconds * Math.PI / 180, 0);
                    starMap.requestRender();
                }
                if (rate && !camera.flight) {
                    this.time += seconds * rate * 1000;
                    starMap.setDate(new Date(this.time));
                }
            }
        }))
    };
}

/**
 * Add the panel to the row of features
 * @param {StarMap} starMap
 * @param {Explore} explore
 * @param {Player} player
 */
export function setupTours(starMap, explore, player) {
    const render = (body) => {
        if (!starMap.sky.available) {
            body.append(el('p', { text: 'Tours fly through space, which needs WebGL 2. This browser does not offer it.' }));
            return;
        }
        body.append(el('p', { text: 'Sit back. The camera flies from place to place and tells you what you see. Pause any time to look around.' }));
        for (const tour of TOURS) {
            const seconds = tour.stops.reduce((sum, { caption }) => sum + readingTime(caption) + 5, 0);
            body.append(el('div.tour', {},
                el('div', {}, el('strong', { text: tour.title }), el('p', { text: tour.text }),
                    el('p.muted', { text: `${tour.stops.length} stops, about ${Math.round(seconds / 60)} minutes` })),
                el('button.main-button.small', {
                    text: 'Start', 'aria-label': `Start: ${tour.title}`, click: () => {
                        explore.close();
                        const plan = planTour(starMap, tour);
                        if (plan.stops.length) player.playTour(plan);
                        else starMap.showNotice('Every stop of this tour is gone. Restore the sky to bring them back.', 9000);
                    }
                })));
        }
        body.append(el('p.muted', { text: 'With the sound on (M) it is even better.' }));
    };
    explore.add({ id: 'tours', label: 'Tours', title: 'Guided tours', hint: 'Fly through space with captions', render });
}
