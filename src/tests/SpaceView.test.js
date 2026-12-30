// Tests for what must hold while we fly: stars that are blown up, small black holes far away, and moving targets
import { addGraphics, closePage, openPage, pointer } from './page.js';
import { BLACK_HOLES } from '../data/ConstellationData.js';
import { findMovingStar } from '../data/StarMotion.js';
import { SpaceCamera } from '../space/SpaceCamera.js';
import { CLOUDS, HOLES } from '../space/SpaceView.js';
import { GALAXY_CENTER, GALAXY_POLE } from '../graphics/GalaxyRenderer.js';
import { companionAt } from '../graphics/WonderRenderer.js';
import { CoordinateUtils } from '../utils/CoordinateUtils.js';
import { LIGHT_YEAR } from '../utils/Units.js';
import { add, angleBetween, dot, length, normalize, scale, subtract } from '../utils/Vector.js';

const HOUR = 3600000;
const YEAR = 365.25 * 24 * HOUR;

let starMap;
let space;
let arsenal;
beforeEach(() => {
    starMap = openPage();
    addGraphics(starMap);
    ({ space, arsenal } = starMap);
});
afterEach(() => closePage(starMap));

/** Go somewhere at once */
function jump(object) {
    starMap.animated = false;
    starMap.visit(object);
    starMap.animated = true;
}
/** Fire, and let time pass on the clock while the shot is on its way */
function shoot(weapon, wait = 0) {
    arsenal.weapon = weapon;
    arsenal.fire();
    arsenal.step(1000);
    starMap.setDate(new Date(starMap.currentDate.getTime() + wait));
    arsenal.step(2500);
    arsenal.step(9000);
}
const passTime = (ms) => {
    starMap.setDate(new Date(starMap.currentDate.getTime() + ms));
    starMap.render();
};
const distanceTo = object => length(space.camera.toward(space.locate(object).position));
const find = name => starMap.findObject({ type: 'star', name });

test('a flight hint belongs only to its destination and cannot erase a later notice', () => {
    const notice = document.getElementById('notice');
    jump(find('Sirius'));
    jump(starMap.findObject({ name: 'SS 433', type: 'blackhole' }));
    expect(notice.textContent).toContain('SS 433');
    jump(starMap.findObject({ name: 'Crab Pulsar', type: 'pulsar' }));
    expect(notice.textContent).toBe('');
    jump(starMap.findObject({ name: 'SS 433', type: 'blackhole' }));
    starMap.showNotice('New message');
    space.leave();
    expect(notice.textContent).toBe('New message');
});

describe('stars', () => {
    test('a faint star stays visible and selectable up close, even after releasing the camera', () => {
        const faint = { type: 'star', name: 'Faint star', faintIndex: 0, ra: 0.1, dec: 46, bv: 0.41,
            mag: 5.02, parallax: 2.66, motionRa: 5, motionDec: 0 };
        jump(faint);
        const distance = distanceTo(faint);
        passTime(300 * YEAR);
        expect(distanceTo(faint) / distance).toBeCloseTo(1, 5);
        space.release();
        starMap.selectObject(null);
        space.render();
        const [view] = starMap.sky.drawSpace.mock.calls.at(-1);
        expect(view.bodies.some(body => body.star?.faintIndex === 0)).toBe(true);
        expect(space.findObjectAt(800, 600)).toMatchObject({ type: 'star', faintIndex: 0 });
        expect(space.nearest.star).toMatchObject({ faintIndex: 0 });
        expect(space.describePlace().anchor).toBe('faint:0');
    });

    test('blowing up the star we circle leaves the view where it is', () => {
        const star = find('Betelgeuse');
        jump(star);
        const before = distanceTo(star);
        shoot('supernova');
        expect(starMap.selectedObject).toBeNull();
        expect(distanceTo(star)).toBeCloseTo(before, 6);
        space.drag(20, 0);
        space.dolly(0.1);
        expect(distanceTo(star)).toBeLessThan(before);
        expect(distanceTo(star)).toBeGreaterThan(before / 2);
    });

    test('a flight to a star that is destroyed on the way ends where it was', () => {
        const star = find('Betelgeuse');
        starMap.visit(star);
        space.camera.stepFlight(4); // it looks there before it arrives
        expect(distanceTo(star)).toBeGreaterThan(1000);
        shoot('supernova');
        expect(arsenal.isGone(star)).toBe(true);
        space.camera.stepFlight(20);
        expect(space.camera.flight).toBeNull();
        expect(distanceTo(star)).toBeLessThan(10); // AU
    });

    test('a click on the star we visit selects it with all it is known for', () => {
        jump(find('Betelgeuse'));
        starMap.selectObject(null);
        space.render();
        expect(space.findObjectAt(800, 600)).toMatchObject({ name: 'Betelgeuse', type: 'star', constellation: 'Orion' });
        pointer('pointerdown', 800, 600);
        pointer('pointerup', 800, 600);
        space.render();
        expect(document.getElementById('spaceStatus').textContent).toMatch(/^Distance: [\d.]+ AU/);
    });

    test('time carries us along with a star, and with one that is followed on the map', () => {
        const star = find('Arcturus');
        jump(star);
        const before = distanceTo(star);
        passTime(20000 * YEAR);
        expect(distanceTo(star) / before).toBeCloseTo(1, 3);

        space.leave();
        starMap.sky.available = false; // jumps instead of flying
        starMap.followObject(star);
        const position = { ...starMap.viewCenter };
        passTime(20000 * YEAR);
        expect(CoordinateUtils.angularSeparation(position, starMap.viewCenter)).toBeGreaterThan(5);
        const entry = findMovingStar(star);
        expect(CoordinateUtils.angularSeparation(entry.star, starMap.viewCenter)).toBeLessThan(0.01);
    });

    test('a star that is gone is not selected any more, whatever the year', () => {
        passTime(500 * YEAR);
        const star = find('Arcturus');
        starMap.selectObject(star);
        starMap.viewCenter = starMap.locate(star);
        shoot('skyeater');
        expect(arsenal.isGone(star)).toBe(true);
        expect(starMap.selectedObject).toBeNull();
        starMap.followObject(star);
        expect(document.getElementById('notice').textContent).toBe('Arcturus is gone. Restore the sky to bring it back.');
    });
});

describe('small black holes far away', () => {
    test('a short flight between two positions that round to the same coordinate keeps its precision', () => {
        const camera = new SpaceCamera();
        const place = [2 ** 31, 0, 0];
        const unit = 1e-7;
        camera.standAt(place, [unit, 0, 0]);
        const duration = camera.flyTo({
            getPlace: () => place, getOffset: () => [2 * unit, 0, 0], getWay: () => camera.toward(place),
            up: [0, 1, 0], room: unit, goalRoom: unit
        });
        camera.stepFlight(duration / 2);
        expect(length(camera.toward(place)) / unit).toBeCloseTo(1.5, 9);
        camera.stepFlight(duration / 2);
        expect(length(camera.toward(place)) / unit).toBeCloseTo(2, 9);
    });

    test('a companion that sweeps over a stationary observer keeps the camera outside its surface', () => {
        const pair = HOLES.find(({ name }) => name === 'Cygnus X-1');
        const time = 15;
        const { way, radius } = companionAt(pair, time);
        space.enter();
        space.camera.standAt(pair.position, add(way, [radius * 0.1, 0, 0]));
        space.render(time * 1000);
        expect(length(space.camera.toward(add(pair.position, way)))).toBeGreaterThan(radius);
    });

    test.each(['V404 Cygni', 'Cygnus X-1', 'Gaia BH1'])('the camera circles %s smoothly', (name) => {
        const hole = HOLES.find(item => item.name === name);
        const camera = new SpaceCamera();
        const distance = hole.radius * 24;
        camera.standAt(hole.position, [distance, 0, 0]);
        camera.rotation = [0, 0, 0, 1];
        const start = camera.toward(hole.position);
        // Steps that are much smaller than the space between two numbers there
        for (let i = 0; i < 1000; i++) camera.circle(hole.position, 1e-4, 0);
        expect(angleBetween(start, camera.toward(hole.position))).toBeCloseTo(0.1, 6);
        expect(length(camera.toward(hole.position)) / distance).toBeCloseTo(1, 9);
        const { forward } = camera.axes;
        const before = camera.toward(hole.position);
        for (let i = 0; i < 1000; i++) camera.move(0, 0, distance * 1e-5);
        const moved = subtract(before, camera.toward(hole.position));
        expect(length(subtract(moved, scale(forward, distance * 0.01))) / distance).toBeLessThan(1e-9);
    });

    test('a flight ends exactly in front of it', () => {
        const hole = BLACK_HOLES.find(({ name }) => name === 'Gaia BH1');
        starMap.visit(hole);
        space.camera.stepFlight(20);
        const way = space.camera.toward(space.locate(hole).position);
        expect(length(way) / space.locate(hole).radius).toBeCloseTo(24, 6);
        expect(dot(normalize(way), space.camera.axes.forward)).toBeCloseTo(1, 9);
    });
});

describe('galaxy interiors', () => {
    test('free flight slows among the stars on the far side of the Milky Way', () => {
        space.enter();
        const disk = scale(GALAXY_CENTER, 2);
        const above = add(disk, scale(GALAXY_POLE, 8000 * LIGHT_YEAR));
        const step = position => {
            space.camera.position = position;
            space.nearest = space.findNearest();
            space.dolly(0.1);
            return length(space.camera.toward(position));
        };
        const inDisk = step(disk);
        expect(inDisk).toBeGreaterThan(0);
        expect(inDisk).toBeLessThan(step(above) / 2);
    });

    test('zooming away from the exact center of a galaxy leaves the camera usable', () => {
        const m31 = CLOUDS.find(cloud => cloud.name.startsWith('M31 '));
        jump(m31);
        space.camera.position = m31.position;
        space.dolly(-0.8);
        const offset = space.camera.toward(m31.position);
        expect(length(offset)).toBeGreaterThan(0);
        expect(dot(normalize(offset), space.camera.axes.forward)).toBeCloseTo(1, 8);
    });
});

describe('weapons and things that move', () => {
    const gap = (a, b) => length(subtract(a, b));

    test.each([['Phobos', 'moon'], ['Io', 'moon'], ['Moon', 'moon'], ['Mars', 'planet']])('a shot at %s arrives, and what is left travels on with it', (name, type) => {
        jump({ name, type });
        shoot('supernova', HOUR);
        expect(arsenal.eaten.has(name)).toBe(true);
        passTime(24 * HOUR);
        const { position, radius } = space.body(name);
        expect(gap(arsenal.voids[0].center, position)).toBeLessThan(radius);
        expect(gap(arsenal.clouds[0].position, position)).toBeLessThan(radius);
    });

    test('a shot at empty sky stays in front of us when a planet carries us', () => {
        jump({ name: 'Mars', type: 'planet' });
        space.render();
        Object.assign(arsenal, { lock: false, range: space.body('Mars').radius, size: 0.1 });
        const aim = arsenal.aim();
        const before = subtract(aim.origin, space.body('Mars').position);
        shoot('skyeater', 24 * HOUR);
        const after = subtract(space.camera.position, space.body('Mars').position);
        expect(gap(before, after)).toBeLessThan(1e-9);
        expect(gap(arsenal.voids[0].center, space.camera.position) / aim.range).toBeCloseTo(1, 5);
    });

    test('the nebula stands where the planet was in the sky of Earth, on every day', () => {
        starMap.selectObject({ name: 'Mars', type: 'planet' });
        starMap.viewCenter = starMap.locate(starMap.selectedObject);
        shoot('supernova');
        for (const wait of [0, 30 * 24 * HOUR]) {
            passTime(wait);
            const [cloud] = starMap.objects.deepSky.filter(({ note }) => note === 'Made by you');
            expect(CoordinateUtils.angularSeparation(cloud, starMap.locate({ name: 'Mars', type: 'planet' }))).toBeLessThan(0.1);
        }
    });

    test('a cloud that was blown up is gone, and the view around it stays', () => {
        jump({ name: 'Mars', type: 'planet' });
        shoot('supernova');
        const cloud = { ...arsenal.clouds[0] };
        jump(cloud);
        const before = distanceTo(cloud);
        shoot('skyeater');
        expect(arsenal.isGone(cloud)).toBe(true);
        expect(starMap.selectedObject).toBeNull();
        expect(distanceTo(cloud)).toBeCloseTo(before, 9);
    });
});
