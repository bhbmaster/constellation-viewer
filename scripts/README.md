# Scripts

Run these from the root of the project. You need Node.js 20 or newer.

| Script | What it does |
| --- | --- |
| `dev.sh` | Installs what is missing and starts a server for `src/` at http://localhost:8000. Same as `npm run dev` |
| `test.sh` | Runs the tests. Same as `npm test` |
| `build.mjs` | Builds the site into `dist/`. Same as `npm run build` |
| `deploy.sh` | Builds, commits everything and pushes it to `main`, which publishes it without a review. A pull request is the safer way |
| `build-catalog.mjs` | Makes the star catalog: `src/data/SkyCatalog.js` and `src/data/faint-stars.bin` |
| `build-moons.mjs` | Fits the orbits of the moons to NASA's positions: `src/data/MoonOrbits.js` |
| `build-planets.mjs` | Fits the Moon and planets to NASA's positions: `src/data/EphemerisTerms.js` |
| `maps.mjs` | Makes the maps of planets and moons in `src/textures/` |

## The build

`build.mjs` puts the code of each version into a folder of its own, such as `dist/3.0.0-abc1234/`, and `index.html` points to it. A browser or server that still holds files of the previous version can therefore never mix them with new ones. Maps keep their addresses, so visitors download them only once.

## Star catalog, moons and planets

These scripts download their sources and write a file. Change the script, not the generated file.

```bash
node scripts/build-catalog.mjs
node scripts/build-moons.mjs
node scripts/build-planets.mjs
```

## Maps

The originals take about 1.1 GB and are not in the repository. [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) says where to get them. Name each file after its map, for example `mars.jpg` or `io.tif`, put them into one folder and run:

```bash
node scripts/maps.mjs ~/Downloads/maps            # all maps
node scripts/maps.mjs ~/Downloads/maps mars io    # only these
```

This needs `ffmpeg` and `cwebp`. The TIFF files also need `sips`, which comes with macOS. If you add a map or a size, list it in `src/graphics/SurfaceMaps.js` too.

## Problems

**Permission denied:** run `chmod +x scripts/*.sh`.

**Port 8000 is in use:** choose another one with `npx http-server src -p 8080 -o --cors`.
