import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Starts the app the way the page does, with the real page and all of its modules */
test('the app starts and offers all of its features', async () => {
    const page = readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    document.documentElement.innerHTML = page.replace(/<script[^]*?<\/script>/g, '');
    const complain = jest.spyOn(console, 'error').mockImplementation(() => {});
    await import('../main.js');
    expect(complain.mock.calls.filter(([text]) => /Failed/.test(String(text)))).toEqual([]);
    expect(document.querySelector('.error-message')).toBeNull();
    expect([...window.starMap.discover.tools.keys()]).toEqual(expect.arrayContaining([
        'worlds', 'depth', 'daily', 'birthday', 'comets', 'size', 'timeline', 'collision', 'supernova',
        'observatory', 'measure', 'telescope', 'pollution', 'travel', 'minimap', 'missions', 'cinema',
        'screensaver', 'guess', 'lost', 'photo-game', 'hunt', 'slingshot', 'builder', 'what-if', 'awards', 'offline',
        'launch', 'weather', 'flyby', 'eclipse-lab', 'orrery', 'closer-sky'
    ]));
    expect([...document.querySelectorAll('.explore button')].map(button => button.textContent)).toEqual(['Tonight', 'Events', 'Tours', 'Satellites', 'Point', 'Share', 'Help']);
    complain.mockRestore();
});

test('every import exists', async () => {
    // Babel lets a wrong name through as undefined, but browsers refuse to load the module
    const { readdirSync } = await import('node:fs');
    const root = path.join(__dirname, '..');
    const files = readdirSync(root, { recursive: true }).filter(file => file.endsWith('.js') && !file.startsWith('tests'));
    const wrong = [];
    for (const file of files) {
        const text = readFileSync(path.join(root, file), 'utf8');
        for (const [, names, from] of text.matchAll(/^import \{([^}]*)\} from '(\.[^']*)';/gm)) {
            const target = readFileSync(path.join(root, path.dirname(file), from), 'utf8');
            for (const name of names.split(',').map(entry => entry.trim().split(' as ')[0]).filter(Boolean)) {
                const isExported = new RegExp(`export (async )?(const|let|class|function\\*?) ${name}\\b|export \\{[^}]*\\b${name}\\b[^}]*\\}`).test(target);
                if (!isExported) wrong.push(`${file}: ${name} from ${from}`);
            }
        }
    }
    expect(files.length).toBeGreaterThan(30);
    expect(wrong).toEqual([]);
});
