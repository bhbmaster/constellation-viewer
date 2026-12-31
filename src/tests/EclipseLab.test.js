import { jest } from '@jest/globals';
import { eclipseAt, setupEclipseLab } from '../features/EclipseLab.js';

test('a larger lunar disk hides the photosphere, while a smaller one covers its area ratio', () => {
    const close = eclipseAt(355000, 0, 0);
    expect(close.kind).toBe('Total');
    expect(close.covered).toBe(1);
    expect(close.sun * 2).toBeCloseTo(31.97, 2);
    expect(close.moon * 2).toBeCloseTo(33.65, 2);
    const far = eclipseAt(405000, 0, 0);
    expect(far.kind).toBe('Annular');
    expect(far.covered).toBeCloseTo((far.moon / far.sun) ** 2, 10);
    expect(far.covered).toBeCloseTo(0.851, 3);
});

test('coverage changes symmetrically and monotonically from midpass to clear sky', () => {
    for (const distance of [350000, 373600, 410000]) {
        let previous = 1;
        for (let x = 0; x <= 36; x++) {
            const model = eclipseAt(distance, x, 0);
            expect(model.covered).toBeGreaterThanOrEqual(0);
            expect(model.covered).toBeLessThanOrEqual(previous);
            expect(eclipseAt(distance, 0, -x)).toEqual(model);
            previous = model.covered;
        }
        expect(eclipseAt(distance, 0, 14).kind).toBe('Partial');
        expect(eclipseAt(distance, 36, 0)).toMatchObject({ kind: 'Clear', covered: 0 });
    }
});

function open(preset) {
    const body = document.createElement('div');
    const register = jest.fn();
    setupEclipseLab({ register });
    const tool = register.mock.calls[0][0];
    const context = tool.entries.find(item => item.context.preset === preset)?.context;
    const close = tool.open(body, context);
    const button = label => Array.from(body.querySelectorAll('button')).find(item => item.textContent === label);
    const slider = label => body.querySelector('input[aria-label="' + label + '"]');
    const set = (label, value) => {
        slider(label).value = value;
        slider(label).dispatchEvent(new Event('input'));
    };
    return { close, button, slider, set, view: body.querySelector('canvas') };
}

test('a search preset, alignment and distance all update the accessible view', () => {
    const { button, close, set, slider, view } = open('annular');
    expect(view.getAttribute('aria-label')).toBe('Annular eclipse, 85.1% covered');
    set('Moon distance', 355000);
    expect(button('Total').getAttribute('aria-pressed')).toBe('true');
    expect(view.getAttribute('aria-label')).toBe('Total eclipse, 100% covered');
    set('Path offset', -14);
    expect(slider('Path offset').getAttribute('aria-valuetext')).toContain('below');
    expect(view.getAttribute('aria-label')).toMatch(/Partial eclipse/);
    set('Pass position', 36);
    expect(view.getAttribute('aria-label')).toBe('No eclipse, 0% covered');
    button('Partial').click();
    expect(slider('Pass position').valueAsNumber).toBe(0);
    expect(view.getAttribute('aria-label')).toBe('Partial eclipse, 46.8% covered');
    close();
});

test('the pass pauses and resumes, a manual change stops it, and closing cancels animation', () => {
    jest.useFakeTimers();
    try {
        const { button, close, slider, view } = open();
        button('Play pass').click();
        jest.advanceTimersByTime(700);
        button('Pause').click();
        expect(view.getAttribute('aria-label')).toMatch(/Partial eclipse/);
        const position = slider('Pass position');
        const pausedAt = position.valueAsNumber;
        jest.advanceTimersByTime(300);
        expect(position.valueAsNumber).toBe(pausedAt);
        button('Resume').click();
        jest.advanceTimersByTime(200);
        expect(position.valueAsNumber).toBeGreaterThan(pausedAt);
        button('Midpass').click();
        expect(position.valueAsNumber).toBe(0);
        expect(jest.getTimerCount()).toBe(0);
        button('Play pass').click();
        close();
        expect(jest.getTimerCount()).toBe(0);
    } finally {
        jest.useRealTimers();
    }
});
