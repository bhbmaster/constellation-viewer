# Scripts

Run these from the root of the project. Use Node.js 20 or newer for the app. Some data generators also use Python 3.

| Script | What it does |
| --- | --- |
| `dev.sh` | Serves `src/` at http://localhost:8000 with `npx http-server`, like `npm run dev` |
| `test.sh` | Runs the tests. Same as `npm test` |
| `build.mjs` | Builds the site into `dist/`. Same as `npm run build` |
| `deploy.sh` | Builds, stages all changes, commits on the current branch and pushes local `main`. Use the [release checklist](../README.md#release-a-new-version) for reviewed releases |
| `build-profiles.py` | Joins Hipparcos IDs to XHIP and NASA planetary systems for the Details window |
| `Worlds.py` | Builds the full Exoplanets catalog and links host stars to their profile rows |
| `Missions.py` | Samples spacecraft tracks and Mars rover waypoints |
| `Comets.mjs` | Samples comet and asteroid encounters from JPL Horizons |
| `build-catalog.mjs` | Makes the star catalog: `src/data/SkyCatalog.js` and `src/data/faint-stars.bin` |
| `build-moons.mjs` | Fits the orbits of the moons to NASA's positions: `src/data/MoonOrbits.js` |
| `build-planets.mjs` | Fits the Moon and planets to NASA's positions: `src/data/EphemerisTerms.js` |
| `maps.mjs` | Makes the maps of planets and moons in `src/textures/` |

## The build

`build.mjs` recreates `dist/` and copies the app without tests. The generated `index.html` points to code, styles and data under a versioned path such as `3.0.0-abc1234/`. Textures and third-party notices keep stable paths. Use `npx http-server dist -p 8001` to check this build separately from the source server.

Test [offline access](../docs/architecture.md#offline-access) on localhost or HTTPS using this build. The source server lacks the generated `offline.json` inventory.

## Optional visitor analytics

The public Pages site uses [Cloudflare Web Analytics](../docs/architecture.md#visitor-counts). Local builds omit the beacon unless `CF_WEB_ANALYTICS_TOKEN` is set. For another deployment, register its hostname using [manual setup](https://developers.cloudflare.com/web-analytics/get-started/) and copy the public 32-character hexadecimal site token from the snippet. Never use a private API key or account token here.

Set the GitHub Actions repository variable `CF_WEB_ANALYTICS_TOKEN` to that value. Run **Deploy to GitHub Pages** on `main`. To disable analytics, remove the variable and redeploy.

## Star catalog, moons and planets

Normal builds use checked-in snapshots. To refresh a snapshot, run its generator with network access. Rebuild the profiles whenever you change the star catalog. The moon and planet generators can run independently.

```bash
node scripts/build-catalog.mjs
python3 scripts/build-profiles.py
node scripts/build-moons.mjs
node scripts/build-planets.mjs
```

The profile generator uses the Python 3 standard library and downloads data from GitHub, VizieR and the NASA Exoplanet Archive. It checks the order of both catalogs against their coordinates and rejects duplicate HIP identifiers before writing either profile file. Preserve the order because shared links can refer to a row by index. When refreshing the data, update the snapshot date in [the source credits](../THIRD_PARTY_NOTICES.md#object-profiles).

### Profile row format

Each row in [star-profiles.json](../src/data/star-profiles.json) or [faint-profiles.json](../src/data/faint-profiles.json) uses this order. Missing numeric measurements are `null`. The spectral type and HD number are strings and may be empty.

```text
[HIP, spectralType, distancePc, errorPercent, B−V, luminositySolar, ageGyr, HD, system?]
system = [temperatureK, radiusSolar, massSolar, ageGyr, planets]
planets = [[name, discoveryYear, method], ...]
```

Only HIP matches with the exoplanet archive have a `system` field. One HIP entry may represent more than one star. The generator retains the planet records while leaving host measurements empty when the archive identifies a companion or multiple components.

## Discover data

Run each generator separately. Refresh Exoplanets after updating the star profiles so its host links point to the correct rows. The mission generator also requires `curl`.

```bash
python3 scripts/Worlds.py     # src/data/WorldsData.js
python3 scripts/Missions.py   # src/data/MissionsData.js
node scripts/Comets.mjs       # src/features/CometsData.js
```

`Worlds.py` accepts an optional CSV matching its NASA archive query. It checks planet names against the two profile tables. The other two scripts accept an optional directory for reusing downloaded responses. Omit that argument for fresh data. Review the generated changes, update any snapshot dates and counts in the [credits](../THIRD_PARTY_NOTICES.md#discover) and [field guide](../docs/field-guide.md), then run `npm test`.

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
