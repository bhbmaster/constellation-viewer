// Hold up the phone, and the map shows the sky behind it and names what is there
import { BLACK_HOLES, DEEP_SKY_OBJECTS, STARS } from '../data/ConstellationData.js';
import { CONSTELLATIONS } from '../data/SkyCatalog.js';
import { el } from '../utils/Dom.js';
import { PhoneSensor } from '../utils/Compass.js';
import { nameOfWind } from '../utils/Horizon.js';
import { LIGHT_YEAR, formatDistance } from '../utils/Units.js';
import { angleBetween, direction, length, subtract } from '../utils/Vector.js';

const RAD = Math.PI / 180;
const FIELD = 62; // degrees, about what a phone camera sees
const REACH = 7; // how far from the middle something may be to be named, in degrees
const LIGHT_MINUTE = 1 / 8.3168; // AU
const SKY = [
    ...STARS.filter(({ name, mag }) => name && mag < 3).map(star => ({ ...star, type: 'star' })),
    ...DEEP_SKY_OBJECTS.filter(({ mag }) => mag < 6.6), ...BLACK_HOLES.slice(0, 1)
].map(object => ({ object, way: direction(object.ra, object.dec), lead: object.type === 'star' ? 1.5 - object.mag * 0.7 : -1.5 }));
const FIGURES = CONSTELLATIONS.map(({ name, ra, dec, lines }) => ({
    name, points: [[ra, dec], ...lines.flat()].map(([a, b]) => direction(a, b))
}));

/** How long light needs for a distance in AU, in words */
export function lightTime(distance) {
    const minutes = distance / LIGHT_MINUTE;
    const years = distance / LIGHT_YEAR;
    const say = (value, unit) => `${Number(value.toPrecision(2)).toLocaleString('en-US')} ${unit}${Number(value.toPrecision(2)) === 1 ? '' : 's'}`;
    if (minutes < 1) return say(minutes * 60, 'second');
    if (minutes < 90) return say(minutes, 'minute');
    if (years < 0.01) return say(minutes / 60, 'hour');
    return years < 1e6 ? say(years, 'year') : `${(years / 1e6).toPrecision(2)} million years`;
}

/**
 * What stands in a direction
 * @param {StarMap} starMap
 * @param {Array} way - Direction from the camera
 * @returns {Object} {name, text, object: null for a constellation}
 */
export function nameWhatIsThere(starMap, way) {
    const { space } = starMap;
    const { position } = space.camera;
    const bodies = space.system.filter(({ name, type, parent }) => name !== 'Earth' && (type !== 'moon' || parent === 'Earth'))
        .map(object => ({ object, way: subtract(object.position, position), lead: 3 }));
    let best = null;
    for (const { object, way: there, lead } of [...bodies, ...SKY]) {
        if (starMap.arsenal.isGone(object)) continue;
        const away = angleBetween(way, there) / RAD;
        // Bright things win over faint ones that are a little closer to the middle
        if (away < REACH && away - lead < (best?.score ?? Infinity)) best = { object, score: away - lead };
    }
    const figure = FIGURES.reduce((nearest, { name, points }) => {
        const away = Math.min(...points.map(point => angleBetween(way, point)));
        return away < nearest.away ? { name, away } : nearest;
    }, { away: Infinity });
    if (!best) return { name: figure.name, text: 'Constellation', object: null };
    const { object } = best;
    const kind = { sun: 'Our star', moon: 'Our Moon', planet: 'Planet', star: 'Star', blackhole: 'Black hole, too dark to see', galaxy: 'Galaxy', nebula: 'Nebula', dark: 'Dark nebula', open: 'Star cluster', globular: 'Globular star cluster', pulsar: 'Neutron star', binary: 'Double star', spinner: 'Spinning star' }[object.type];
    const distance = length(subtract(space.locate(object).position, position));
    if (object.type === 'satellite') return { name: object.name, object, text: `${object.note ?? 'Satellite'}. ${formatDistance(distance)} away.` };
    return { name: object.name, object, text: `${kind} in ${figure.name}. Its light took ${lightTime(distance)} to reach you.` };
}

export class PointPhone {
    /** @param {StarMap} starMap */
    constructor(starMap) {
        this.map = starMap;
        this.isOpen = false;
        this.name = el('h2', { 'aria-live': 'polite' });
        this.text = el('p');
        this.where = el('p.muted');
        this.panel = el('section.panel.finder', { hidden: true, 'aria-label': 'What you are pointing at' },
            el('header', {}, this.name, el('button.small', { text: 'Done', click: () => this.close() })), this.text, this.where);
        this.ring = el('div.finder-ring', { hidden: true, 'aria-hidden': 'true' });
        document.body.append(this.ring, this.panel);
        starMap.onKeys.push((key) => {
            if (!this.isOpen || key !== 'escape') return false;
            this.close();
            return true;
        });
    }

    /** Start. Call this from a click. Returns a message when it does not work. */
    async open() {
        const { map } = this;
        if (!map.sky.available) return 'This needs WebGL 2, which this browser does not offer.';
        const sensor = new PhoneSensor(map.homeBase, pose => this.point(pose));
        if (!await sensor.start()) return 'The phone did not allow it. On an iPhone, close this tab, open the page again and choose Allow.';
        clearTimeout(this.wait);
        this.sensor?.stop(); // when Start was pressed twice
        this.sensor = sensor;
        this.pose = null;
        this.wait = setTimeout(() => {
            this.close();
            map.showNotice('This device does not say where it points. Try a phone.', 9000);
        }, 3000);
        return null;
    }

    /** A new reading from the sensors */
    point(pose) {
        const { map } = this;
        if (!this.isOpen) {
            clearTimeout(this.wait);
            this.begin();
        }
        this.pose = pose;
        if (map.space.telescope !== this.telescope) { // the user has taken off
            this.close(false);
            return;
        }
        this.telescope.hold(pose);
        map.requestRender();
        const now = performance.now();
        if (now - this.told > 250) {
            this.told = now;
            this.tell();
        }
    }

    begin() {
        const { map } = this;
        this.isOpen = true;
        this.told = 0;
        this.restore = map.keepView();
        map.stopPlayback();
        map.setDate(new Date(), true);
        map.space.watch(map.homeBase, null, FIELD, { azimuth: 0, altitude: 30 });
        this.telescope = map.space.telescope;
        this.telescope.isClear = true;
        this.panel.hidden = false;
        this.ring.hidden = false;
        document.body.classList.add('has-player');
        navigator.wakeLock?.request('screen').then((lock) => {
            if (this.isOpen) this.lock = lock;
            else lock.release();
        }).catch(() => {});
    }

    tell() {
        const { map, telescope } = this;
        if (!telescope.stand) return;
        const found = nameWhatIsThere(map, map.space.camera.axes.forward);
        if (this.name.textContent !== found.name) this.name.textContent = found.name;
        const height = telescope.altitude < -1 ? `under your feet, ${Math.round(-telescope.altitude)}° below the horizon` : `${Math.round(Math.max(0, telescope.altitude))}° high`;
        this.text.textContent = found.text;
        this.where.textContent = `${nameOfWind(telescope.azimuth).replace(/^./, letter => letter.toUpperCase())}, ${height}. ${
            this.sensor.hasCompass ? 'If the sky is off, drag it into place.' : 'No compass here: drag the sky until it fits.'}`;
    }

    close(goBack = true) {
        clearTimeout(this.wait);
        this.sensor?.stop();
        if (!this.isOpen) return;
        this.isOpen = false;
        this.panel.hidden = true;
        this.ring.hidden = true;
        document.body.classList.remove('has-player');
        this.lock?.release();
        this.lock = null;
        if (goBack) this.restore();
    }
}

/**
 * Add the panel to the row of features
 * @param {StarMap} starMap
 * @param {Explore} explore
 */
export function setupPointing(starMap, explore) {
    const pointer = new PointPhone(starMap);
    let message = null;
    const render = (body) => {
        if (!PhoneSensor.isPossible) {
            body.append(
                el('p', { text: 'Hold your phone up to the sky. The map turns with it and names what you are facing: planets, stars, constellations, even the Sun under your feet at night.' }),
                el('p', { text: 'This works on phones and tablets. Open this page there and press Point:' }),
                el('input', { type: 'text', readonly: '', value: location.href.split('#')[0], 'aria-label': 'Address of this page', click: ({ target }) => target.select() })
            );
            return;
        }
        body.append(
            el('p', { text: 'Hold the phone up to the sky. The map turns with it and names what you are facing.' }),
            el('p', { text: `The sky is that of your home base, ${starMap.homeBase.name}. Choose your own city under Find & fly if you are somewhere else.` }),
            el('button.main-button', {
                text: 'Start', click: async () => {
                    message = await pointer.open();
                    if (message) explore.refresh();
                    else explore.close();
                }
            }),
            el('p.muted', { text: 'Compasses in phones are often off by 5 to 10 degrees, more near metal or a magnetic case. Drag the sky to correct it.' })
        );
        if (message) body.prepend(el('p.warning', { role: 'alert', text: message }));
    };
    explore.add({ id: 'point', label: 'Point', title: 'Point your phone at the sky', hint: 'The map follows your phone and names what you face', render, onClose: () => { message = null; } });
    return pointer;
}
