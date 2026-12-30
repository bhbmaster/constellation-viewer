// Tests for neutron stars, close pairs of stars, black holes with a companion, jets, and what is met inside a galaxy
import { addGraphics, closePage, openPage } from './page.js';
import { BLACK_HOLES, DEEP_SKY_OBJECTS } from '../data/ConstellationData.js';
import { CLOUD_JETS, HOLE_EXTRAS, SPINNING_STARS, WONDERS } from '../data/Wonders.js';
import { STARS } from '../data/ConstellationData.js';
import { describeView, openLink } from '../components/Share.js';
import { ObjectSearch } from '../components/ObjectSearch.js';
import { PLACES } from '../components/Places.js';
import { WonderRenderer, balancePoint, companionAt, potential } from '../graphics/WonderRenderer.js';
import { fieldBlocks } from '../graphics/fieldBlocks.js';
import { armAt, thingsNear } from '../graphics/galaxyThings.js';
import { CLOUDS, HOLES, roomIn } from '../space/SpaceView.js';
import { writeView } from '../utils/ViewLink.js';
import { LIGHT_YEAR } from '../utils/Units.js';
import { add, length, normalize, scale, subtract } from '../utils/Vector.js';

const cloud = name => CLOUDS.find(object => object.name.startsWith(name));
const hole = name => HOLES.find(object => object.name === name);
const axes = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, 1] };
const common = { u_focal: 800, u_resolution: [1000, 800], u_time: 20 };
const isFinite = values => Object.values(values).flat().every(Number.isFinite);

describe('neutron stars and doubles', () => {
    const renderer = new WonderRenderer({});

    test('each has a look that the programs can draw, from near and far', () => {
        expect(WONDERS.length).toBeGreaterThan(10);
        for (const { name } of WONDERS) {
            const object = cloud(name);
            for (const distance of [2, 30, 200]) {
                const [item] = renderer.describe({ object, center: [0, 0, object.radius * distance] }, common, axes, 1);
                expect(item.program).toBe(object.type === 'pulsar' ? 'pulsar' : 'pair');
                expect(isFinite(item.values)).toBe(true);
            }
            // Behind us, and so far away that not even a dot is left
            expect(renderer.describe({ object, center: [0, 0, -object.radius * 200] }, common, axes, 1)).toEqual([]);
            expect(renderer.describe({ object, center: [0, 0, 900 * LIGHT_YEAR] }, common, axes, 1)).toEqual([]);
            expect(renderer.describe({ object, center: [0, 0, 50 * LIGHT_YEAR] }, common, axes, 1)[0].dot.size).toBeGreaterThan(1);
        }
    });

    test('a pulsar never flashes more than twice a second', () => {
        for (const { type, look } of WONDERS) {
            if (type === 'pulsar') expect(look.pace * 2 / (2 * Math.PI)).toBeLessThan(2);
        }
    });

    test('the pull of two stars is in balance between them, closer to the lighter one', () => {
        expect(balancePoint(0.5)).toBeCloseTo(0.5);
        expect(balancePoint(0.05)).toBeGreaterThan(0.7);
        for (const mass of [0.02, 0.3, 0.66]) {
            const x = balancePoint(mass);
            expect(potential(x, mass)).toBeLessThan(potential(x + 0.01, mass));
            expect(potential(x, mass)).toBeLessThan(potential(x - 0.01, mass));
        }
    });

    test('they are found by what they are', () => {
        const search = new ObjectSearch();
        expect(search.search('neutron star').every(({ type }) => type === 'pulsar')).toBe(true);
        expect(search.search('pulsar').length).toBeGreaterThan(5);
        expect(search.search('double star').some(({ name }) => name === 'W Ursae Majoris')).toBe(true);
        expect(search.search('crab pulsar')[0]).toMatchObject({ type: 'pulsar', spaceOnly: true });
        for (const places of Object.values(PLACES)) expect(places.every(Boolean)).toBe(true);
    });
});

describe('what belongs to black holes, galaxies and stars', () => {
    test('all of it has an owner', () => {
        for (const name of Object.keys(HOLE_EXTRAS)) expect(BLACK_HOLES.some(object => object.name === name)).toBe(true);
        for (const name of Object.keys(CLOUD_JETS)) expect(DEEP_SKY_OBJECTS.some(object => object.name === name)).toBe(true);
        for (const name of Object.keys(SPINNING_STARS)) expect(STARS.some(star => star.name === name)).toBe(true);
    });

    test('stars next to black holes and jets can be drawn', () => {
        const renderer = new WonderRenderer({});
        for (const { star, jets, ...object } of HOLES) {
            if (star) {
                const [item] = renderer.companion({ ...object, star }, [0, 0, star.distance * 3], common, axes);
                expect(isFinite(item.values)).toBe(true);
                expect(renderer.companion({ ...object, star }, [0, 0, star.distance * 1e5], common, axes)).toEqual([]);
            }
            for (const axis of jets ? [[1, 0, 0], [0, 0, 1], normalize([1, 2, 3])] : []) {
                const [item] = renderer.jets(jets, { center: [0, 0, object.radius * 24], axis, radius: object.radius, seed: 1 }, common);
                expect(isFinite(item.values)).toBe(true);
                expect(length(item.values.u_axisX)).toBeCloseTo(1);
            }
        }
    });
});

describe('visits', () => {
    let starMap;
    let space;
    beforeEach(() => {
        starMap = openPage();
        addGraphics(starMap);
        ({ space } = starMap);
        starMap.animated = false;
    });
    afterEach(() => closePage(starMap));
    const distanceTo = object => length(space.camera.toward(object.position));

    test('the first visit to a black hole shows its star too, the next one goes to the hole', () => {
        const target = BLACK_HOLES.find(({ name }) => name === 'Cygnus X-1');
        const { radius, star } = hole('Cygnus X-1');
        starMap.visit(target);
        expect(distanceTo(hole('Cygnus X-1')) / star.distance).toBeCloseTo(star.share, 5);
        starMap.visit(target);
        expect(distanceTo(hole('Cygnus X-1')) / radius).toBeCloseTo(24, 5);
        starMap.visit(target);
        expect(distanceTo(hole('Cygnus X-1')) / star.distance).toBeCloseTo(star.share, 5);
        space.visit(target, { whole: false });
        expect(distanceTo(hole('Cygnus X-1')) / radius).toBeCloseTo(24, 5);
    });

    test('someone who flew closer to the pair still gets to the hole', () => {
        const { radius, star } = hole('Cygnus X-1');
        space.visit(hole('Cygnus X-1'));
        for (let i = 0; distanceTo(hole('Cygnus X-1')) > star.distance * 0.4 && i < 99; i++) space.dolly(0.9);
        space.release();
        space.visit(hole('Cygnus X-1'));
        expect(distanceTo(hole('Cygnus X-1')) / radius).toBeCloseTo(24, 5);
    });

    test('nobody gets into the star next to a black hole', () => {
        const pair = hole('Cygnus X-1');
        const { way, radius } = companionAt(pair, 20);
        space.enter();
        space.camera.standAt(pair.position, add(way, [radius * 0.2, 0, 0]));
        space.nearest = space.findNearest();
        space.avoidCollision();
        expect(length(space.camera.toward(add(pair.position, way)))).toBeGreaterThan(radius);
    });

    test('something that was eaten is not advertised', () => {
        space.enter();
        starMap.arsenal.eaten.add('Cygnus X-1');
        const notices = [];
        starMap.showNotice = text => notices.push(text);
        space.visit(hole('Cygnus X-1'));
        expect(notices.at(-1)).toContain('gone');
    });

    test('a neutron star thousands of light years away is met exactly, and nobody gets into it', () => {
        const pulsar = cloud('SGR 1806-20');
        space.visit(pulsar);
        expect(distanceTo(pulsar) / pulsar.radius).toBeCloseTo(pulsar.look.share, 5);
        expect(space.findNearest()).toMatchObject({ name: pulsar.name });
        for (let i = 0; i < 40; i++) space.dolly(0.5);
        expect(distanceTo(pulsar) / pulsar.radius).toBeGreaterThan(1.3);
        expect(distanceTo(pulsar) / pulsar.radius).toBeLessThan(1.5);
    });

    test.each(['PSR J1748', 'Crab Pulsar', '3C 273', 'Achernar'])('a link leads back to exactly the same place next to %s', (name) => {
        space.enter();
        const star = STARS.find(item => item.name === name);
        const pulsar = cloud(name) ?? hole(name) ?? { ...star, type: 'star', ...space.locate({ ...star, type: 'star' }) };
        space.visit(pulsar);
        starMap.selectObject(pulsar);
        const before = space.camera.toward(pulsar.position);
        const link = `#${writeView(describeView(starMap))}`;
        space.leave();
        openLink(starMap, link);
        expect(length(subtract(space.camera.toward(pulsar.position), before)) / pulsar.radius).toBeLessThan(0.001);
        expect(space.target.name).toBe(pulsar.name);
    });

    test('what stands in the same place as something else is left out on the map', () => {
        expect(starMap.objects.deepSky.some(({ name }) => name === 'Crab Pulsar')).toBe(false);
        expect(starMap.objects.deepSky.some(({ name }) => name === 'Vela Pulsar')).toBe(true);
        starMap.followObject(cloud('Crab Pulsar'));
        expect(space.active).toBe(true);
        space.leave();
        expect(starMap.selectedObject).toBeNull();
    });
});

describe('inside a galaxy', () => {
    const galaxy = { wind: 15, turn: 1, arms: 1, young: 0.5 };

    test('nebulae and clusters stay where they are, and fade in and out', () => {
        const from = [0.5, 0.1, 0.01];
        const things = thingsNear(from, galaxy);
        expect(things.length).toBeGreaterThan(0);
        expect(things.length).toBeLessThan(8);
        expect(thingsNear(from, galaxy)).toEqual(things);
        expect(thingsNear([5, 5, 5], galaxy)).toEqual([]);
    });

    test.each([
        ['through the disk', i => [0.5 + i * 0.0005, 0.1, 0.01]], ['above the disk', i => [0.2 + i * 0.0005, 0.1, 0.2]],
        ['from far away', i => [1.7 - i * 0.0005 * 2, 0.2, 0.3]]
    ])('nothing pops up or vanishes at once on the way %s', (name, place) => {
        let before = new Map();
        for (let i = 0; i < 600; i++) {
            const now = new Map(thingsNear(place(i), galaxy).map(({ seed, fade }) => [seed, fade]));
            for (const seed of i ? new Set([...before.keys(), ...now.keys()]) : []) {
                expect(Math.abs((before.get(seed) ?? 0) - (now.get(seed) ?? 0))).toBeLessThan(0.12);
            }
            before = now;
        }
    });

    test('arms wind around the middle', () => {
        for (const angle of [0, 1, 2]) {
            const [x, y] = [0.5 * Math.cos(angle), 0.5 * Math.sin(angle)];
            expect(armAt(x, y, galaxy)).toBeCloseTo(armAt(-x, -y, galaxy));
        }
    });

    test('single stars are only drawn around a camera in the disk', () => {
        const field = { sizes: [0.1, 0.05], cells: 14, each: 10, height: 0.16 };
        expect(fieldBlocks([0.5, 0, 0], field).length).toBeGreaterThan(0);
        expect(fieldBlocks([0.5, 0, 30], field)).toEqual([]);
    });

    test('flights get slower in the disk, but not above it', () => {
        const m31 = cloud('M31');
        const inside = roomIn(m31, add(m31.position, scale([1, 0, 0], 1)));
        expect(inside).toBeGreaterThan(0);
        expect(inside).toBeLessThan(m31.radius * 0.1);
        expect(roomIn(m31, add(m31.position, scale(normalize(m31.position), -m31.radius * 5)))).toBeCloseTo(m31.radius * 4.5, -3);
    });
});
