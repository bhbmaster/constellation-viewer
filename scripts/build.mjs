// Builds the site into dist/. The app has no bundler, so this copies src/ and then:
//  1. adds ?v=<build> to every local script and style address, so that a visitor's browser
//     never mixes cached files from the previous release with new ones
//  2. writes the version into the page, so you can see which release is live
import { execSync } from 'node:child_process';
import { copyFile, cp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');

function commit() {
    if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
    try {
        return execSync('git rev-parse --short=7 HEAD', { cwd: root }).toString().trim();
    } catch {
        return 'local';
    }
}

const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const build = `${version}-${commit()}`;

await rm(dist, { recursive: true, force: true });
await cp(src, dist, {
    recursive: true,
    filter: file => path.relative(src, file).split(path.sep)[0] !== 'tests'
});
await copyFile(path.join(root, 'THIRD_PARTY_NOTICES.md'), path.join(dist, 'THIRD_PARTY_NOTICES.md'));

for (const entry of await readdir(dist, { recursive: true })) {
    if (!entry.endsWith('.js')) continue;
    const file = path.join(dist, entry);
    const code = await readFile(file, 'utf8');
    await writeFile(file, code
        .replace(/(from\s+')(\.{1,2}\/[^']+\.js)(')/g, `$1$2?v=${build}$3`)
        .replace(/(new URL\('[^']+)(', import\.meta\.url\))/g, `$1?v=${build}$2`));
}

const page = path.join(dist, 'index.html');
const html = (await readFile(page, 'utf8'))
    .replace('href="styles/main.css"', `href="styles/main.css?v=${build}"`)
    .replace('src="main.js"', `src="main.js?v=${build}"`)
    .replace('<div id="appVersion">development</div>', `<div id="appVersion">v${version} (${commit()})</div>`);
if (html.split(build).length !== 3 || !html.includes(`v${version} (`)) {
    throw new Error('index.html no longer matches what scripts/build.mjs expects');
}
await writeFile(page, html);
console.log(`Built ${build} into dist/`);
