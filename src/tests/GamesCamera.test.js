import { jest } from '@jest/globals';
import { playCamera, cameraMatch } from '../features/GamesCamera.js';

const goal = { x: -18, y: -18, zoom: 115 };

test('the ideal composition scores 100, with separate penalties for position and scale', () => {
    expect(cameraMatch(goal, goal)).toBe(100);
    expect(cameraMatch(goal, { ...goal, x: -8 })).toBe(90);
    expect(cameraMatch(goal, { ...goal, y: -28 })).toBe(90);
    expect(cameraMatch(goal, { ...goal, zoom: 110 })).toBe(95);
    expect(cameraMatch(goal, { x: 90, y: 90, zoom: 140 })).toBe(0);
});

function play(random = () => 0) {
    const finish = jest.fn();
    const panel = document.createElement('div');
    playCamera(panel, { random, finish });
    const find = selector => panel.querySelector(selector);
    return { panel, finish, view: find('[tabindex]'), submit: find('.main-button'), zoom: find('input'), find };
}

test('a failed shot gives directions and a perfect keyboard match finishes only once', () => {
    const { view, finish, find, zoom, submit } = play();
    submit.click();
    expect(finish).not.toHaveBeenCalled();
    expect(find('[role="status"]').textContent).toMatch(/left and up.+Zoom in/);
    for (let i = 0; i < 3; i++) {
        view.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
        find('[aria-label="Move planet left"]').click();
    }
    zoom.value = 115;
    zoom.dispatchEvent(new Event('input'));
    expect(find('progress').value).toBe(100);
    submit.click();
    submit.click();
    expect(finish).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledWith(100, expect.stringMatching(/Saturn and Titan/));
});

test('the target and controls stay reproducible and every target can be reached by tapping', () => {
    for (const number of [0, 0.4, 0.5, 0.8, 0.999]) {
        const { panel, finish, zoom, submit, find } = play(() => number);
        const goalTransform = find('use').getAttribute('transform');
        expect(play(() => number).find('use').getAttribute('transform')).toBe(goalTransform);
        const [x, y, k] = goalTransform.match(/[\d.]+/g).map(Number);
        for (const [offset, before, after] of [[x - 150, 'left', 'right'], [y - 120, 'up', 'down']]) {
            for (let i = 0; i < Math.abs(offset) / 6; i++) {
                find('[aria-label="Move planet ' + (offset < 0 ? before : after) + '"]').click();
            }
        }
        zoom.value = Math.round(k * 100);
        zoom.dispatchEvent(new Event('input'));
        expect(panel.querySelectorAll('use')[1].getAttribute('transform')).toBe(goalTransform);
        submit.click();
        expect(finish).toHaveBeenCalledWith(100, expect.any(String));
    }
});
