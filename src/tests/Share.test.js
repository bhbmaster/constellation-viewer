import { describeView, openLink } from '../components/Share.js';
import { STARS } from '../data/ConstellationData.js';
import { writeView } from '../utils/ViewLink.js';
import { $, addGraphics, closePage, openPage } from './page.js';

describe('sharing catalog stars', () => {
    let map;
    beforeEach(() => {
        map = openPage();
        addGraphics(map);
        map.animated = false;
    });
    afterEach(() => closePage(map));

    const faint = { ra: 4.2, dec: 10, motionRa: 1, motionDec: 2, parallax: 20, mag: 6, bv: 0.5 };

    test('a shared flight temporarily restores its framing without replacing the saved lens', () => {
        const key = 'constellation-viewer.flightFov';
        const input = $('flightFov');
        const slide = degrees => {
            input.value = degrees;
            input.dispatchEvent(new Event('input'));
            input.dispatchEvent(new Event('change'));
        };
        const settings = $('settings');
        settings.showModal = () => { settings.open = true; };
        settings.close = () => { settings.open = false; };
        slide(20);
        map.visit(map.findObject({ type: 'planet', name: 'Jupiter' }));
        const lens = map.space.focal();
        const link = writeView(describeView(map));
        map.space.leave();
        slide(110);
        expect(openLink(map, link)).toBe(true);
        expect(map.space.focal()).toBeCloseTo(lens);
        expect(describeView(map).space.fov).toBe(20);
        $('settingsButton').click();
        expect(input.value).toBe('20');
        expect($('flightFovValue').value).toBe('20°');
        $('closeSettings').click();
        expect(localStorage.getItem(key)).toBe('110');
        map.space.leave();
        $('settingsButton').click();
        expect(input.value).toBe('110');
        $('closeSettings').click();
        openLink(map, '#at=1,2,3&turn=0,0,0,1');
        expect(map.space.flightFov).toBe(55.5);
        expect(localStorage.getItem(key)).toBe('110');
        slide(60);
        expect(map.space.flightFov).toBe(60);
        expect(localStorage.getItem(key)).toBe('60');
        localStorage.removeItem(key);
    });

    test('a shared link waits for its faint star on first load', async () => {
        map.sky.faintReady = Promise.resolve().then(() => { map.sky.faintStars = [faint]; });
        expect(openLink(map, '#map=4.2,10,10&object=star:faint:0')).toBe(true);
        await map.sky.faintReady;
        await Promise.resolve();
        expect(map.selectedObject).toMatchObject({ ...faint, type: 'star', faintIndex: 0 });
        expect(map.zoom).toBe(10);
    });

    test('an older link cannot take over after loading', async () => {
        map.sky.faintReady = Promise.resolve().then(() => { map.sky.faintStars = [faint]; });
        openLink(map, '#map=4.2,10,10&object=star:faint:0');
        openLink(map, '#map=1,1,2&object=star:Sirius');
        await map.sky.faintReady;
        await Promise.resolve();
        expect(map.selectedObject.name).toBe('Sirius');
        expect(map.zoom).toBe(2);
    });

    test('close-ups keep the same star and camera offset, even with no unique name', () => {
        map.sky.faintStars = [faint];
        const second = STARS.filter(s => s.name === 'Alnair')[1];
        for (const key of [{ faintIndex: 0 }, { id: STARS.find(s => !s.name).id }, { id: second.id }]) {
            const star = map.findObject({ type: 'star', ...key });
            map.visit(star);
            const view = describeView(map);
            expect(view.space.anchor).toBe(key.id != null ? `bright:${key.id}` : 'faint:0');
            map.space.leave();
            openLink(map, writeView(view));
            expect(map.selectedObject).toMatchObject(key);
            expect(map.space.target).toMatchObject(key);
            const restored = describeView(map).space;
            expect(restored.anchor).toBe(view.space.anchor);
            restored.position.forEach((coordinate, i) => expect(coordinate).toBeCloseTo(view.space.position[i], 6));
        }
    });

    test('a missing catalog cannot turn a star-relative camera offset into Sun coordinates', async () => {
        map.sky.faintReady = Promise.resolve();
        openLink(map, '#at=1,2,3&turn=0,0,0,1&by=faint:0');
        await map.sky.faintReady;
        await Promise.resolve();
        expect(map.space.active).toBe(false);
        expect($('notice').textContent).toContain('unavailable');
    });

    test('out-of-range selections leave a usable sky map', () => {
        map.sky.faintStars = [faint];
        for (const key of ['faint:3', 'bright:999999']) {
            openLink(map, `#map=4.2,10,10&object=star:${key}`);
            expect(map.selectedObject).toBeNull();
            expect(map.zoom).toBe(10);
        }
    });
});
