// Builds the site into dist/. The app has no bundler, so this copies src/ and then:
//  1. puts all scripts, styles and data into a folder named after the build. A new release has new
//     addresses, so neither a visitor's browser nor the servers of GitHub Pages can mix it with files
//     of an older one, not even in the minutes while a release goes out
//  2. writes the version into the page, so you can see which release is live
//  3. lists all scripts in the page. Otherwise the browser finds them one import after the other, which takes
//     several round trips on a phone
// Pictures in textures/ keep their address, because they hardly ever change and are large.
import { execSync } from 'node:child_process';
import { copyFile, cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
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
// Public Web Analytics site token only. An unset variable keeps the site analytics-free.
const token = process.env.CF_WEB_ANALYTICS_TOKEN?.trim();
if (token && !/^[a-f0-9]{32}$/i.test(token)) {
    throw new Error('CF_WEB_ANALYTICS_TOKEN must be a 32-character hexadecimal Web Analytics site token');
}
const analytics = token
    ? `    <script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${token}"}'></script>\n`
    : '';

await rm(dist, { recursive: true, force: true });
await cp(src, dist, {
    recursive: true,
    filter: file => path.relative(src, file).split(path.sep)[0] !== 'tests'
});
await copyFile(path.join(root, 'THIRD_PARTY_NOTICES.md'), path.join(dist, 'THIRD_PARTY_NOTICES.md'));

// The worker, install manifest and icons belong at the Pages project root, even on a subpath.
const STAYS = ['index.html', 'textures', 'THIRD_PARTY_NOTICES.md', 'sw.js', 'manifest.webmanifest', 'app-icon-192.png', 'app-icon-512.png'];
await mkdir(path.join(dist, build));
for (const entry of await readdir(dist)) {
    if (entry !== build && !STAYS.includes(entry)) await rename(path.join(dist, entry), path.join(dist, build, entry));
}

/** The scripts that the page starts with, in the order in which they import each other */
async function listScripts(file, found = new Set()) {
    if (found.has(file)) return found;
    found.add(file);
    const code = await readFile(path.join(src, file), 'utf8');
    for (const [, target] of code.matchAll(/^(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/gm)) {
        await listScripts(path.join(path.dirname(file), target), found);
    }
    return found;
}
const preloads = [...await listScripts('main.js')]
    .map(file => `    <link rel="modulepreload" href="${build}/${file.split(path.sep).join('/')}">\n`).join('');

const page = path.join(dist, 'index.html');
const html = (await readFile(page, 'utf8'))
    .replace('href="styles/main.css"', `href="${build}/styles/main.css"`)
    // A page kept from before the last release asks for a folder that is gone, so it gets the new page once
    .replace('src="main.js"', `src="${build}/main.js" onerror="${"if (!/fresh/.test(location.search)) location.replace('?fresh=' + Date.now() + location.hash)"}"`)
    .replace('</head>', `${preloads}</head>`)
    .replace('</body>', `${analytics}</body>`)
    .replace('<div id="appVersion">development</div>', `<div id="appVersion">v${version} (${commit()})</div>`);
if (html.split(build).length !== 3 + preloads.split(build).length - 1 || !preloads || !html.includes(`v${version} (`)) {
    throw new Error('index.html no longer matches what scripts/build.mjs expects');
}
await writeFile(page, html);

// The optional download includes lazy modules and data as well as the preloaded scripts.
// Package the matching page with its inventory so a deployment during a download
// cannot mix two releases. Offline starts never need the online analytics script.
const pack = { build, shell: html.replace(analytics, ''), core: [], hd: [], coreBytes: 0, hdBytes: 0 };
pack.coreBytes = Buffer.byteLength(pack.shell);
async function inventory(dir = '') {
    for (const entry of await readdir(path.join(dist, dir), { withFileTypes: true })) {
        const name = path.posix.join(dir, entry.name);
        if (entry.isDirectory()) {
            await inventory(name);
        } else if (entry.isFile() && name !== 'sw.js' && name !== 'index.html') {
            const group = /^textures\/.*-(4096|8192)\.webp$/.test(name) ? 'hd' : 'core';
            pack[group].push(name);
            pack[group + 'Bytes'] += (await stat(path.join(dist, name))).size;
        }
    }
}
await inventory();
await writeFile(path.join(dist, build, 'offline.json'), JSON.stringify(pack));
console.log(`Built ${build} into dist/`);
