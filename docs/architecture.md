# How Constellation Viewer works

[Open the viewer](https://bhbmaster.github.io/constellation-viewer/) · [Player guide](../README.md) · [API reference](../API.md) · [Deployments](https://github.com/bhbmaster/constellation-viewer/actions/workflows/deploy.yml)

Constellation Viewer combines a sky map, 3D flight, observing tools and games in one browser page. GitHub Pages serves static files. The visitor’s device computes the sky, animates the scene, plays sound and keeps scores. There is no application server, account system or shared game database.

## Screen and controls

![Portrait phone layouts for the map, space flight and object details](images/phone.jpg)

| Area | What the player can do | Where to change it |
| --- | --- | --- |
| Find & fly | Search by name, type or HIP/HD number, follow a target and switch between the map and space | [SearchBox](../src/components/SearchBox.js), [ObjectSearch](../src/components/ObjectSearch.js), [StarMap](../src/components/StarMap.js) |
| Discover | Search tools, games and sky objects with ⌘K or Ctrl+K. See the [field guide](field-guide.md) for worked examples | [Discover](../src/features/Discover.js), [Navigation](../src/features/Navigation.js) |
| Settings gear | Change sky layers, interaction and display preferences, including night mode and the FPS counter | [Settings](../src/components/Settings.js) |
| Sky and object readout | Drag to look around, zoom, select a target and check its direction from home | [StarMap](../src/components/StarMap.js), [Horizon](../src/utils/Horizon.js) |
| Details | Inspect the selection, follow references and open photographs where available | [Profile](../src/components/Profile.js) |
| Explore and playback | Plan tonight, watch an eclipse, take a tour, track satellites or share a view | [Explore](../src/components/Explore.js), [Player](../src/components/Player.js) |
| Sky weapons | Experiment with the sky, restore it or play a scored challenge | [WeaponPanel](../src/components/WeaponPanel.js), [Challenges](../src/components/Challenges.js) |
| Time controls | Choose **Date** to set the clock or step through time. Pause, reverse, change speed or return to live time with **Now** | [TimeUtils](../src/utils/TimeUtils.js), [StarMap](../src/components/StarMap.js), [Explore](../src/components/Explore.js) |
| Legend and Help | Identify symbols, find shortcuts and check the deployed version and commit | [Page markup](../src/index.html), [Help](../src/components/Help.js) |

Desktop players can use the mouse, trackpad or keyboard. Try **Z** to approach a selection, **Space** to pause time and **H** to hide the panels. On phones, drag with one finger and pinch with two. **Point** uses device orientation where available. [PanelRoom](../src/components/PanelRoom.js) and [the stylesheet](../src/styles/main.css) manage panel overlap, compact layouts and orientation changes.

## Game modes

- **Sky map.** Choose a home base and date. Turn on the horizon to see which objects are above it. Tonight and Events use this same observer and clock. [Tonight](../src/components/Tonight.js) moves the chart markers with the clock and asks [NightWorker](../src/components/NightWorker.js) to calculate new observing plans during fast playback. It can also calculate them on the main thread.
- **Space flight.** Leave Earth, orbit a planet, follow a station or fly through a nebula. The camera can move from planetary to galactic distances. Tours use scripted stops and captions in [Tours.js](../src/data/Tours.js).
- **Sandbox.** Skyeater removes objects, the supernova torpedo creates a nebula, the gamma slicer cuts across the sky, the twister bends star patterns and the genesis seed creates a cluster. Restore the sky clears these simulation effects. The catalog on disk stays intact.
- **Challenges.** Lights out in Orion and Slice the Big Dipper test aim. Chain reaction rewards finding groups of giant stars. Planet hunt is timed. Save Earth pits the player against falling rocks. Each challenge awards up to three stars.
- **Discover → Play.** Practice puzzles, try a gravity slingshot or build a streak in the [daily challenge](field-guide.md#play-a-round). [Games.js](../src/features/Games.js) uses the local calendar day.

## Runtime architecture

The app uses native JavaScript ES modules, HTML and CSS. WebGL 2 runs GLSL shaders on the GPU. Canvas 2D draws overlays and provides a simpler map on devices without WebGL 2, where space flight is unavailable. Web Audio generates sound. Node.js runs development tools and builds the site. The browser loads modules directly without a bundler or UI framework.

```mermaid
flowchart TD
    Page["index.html + main.js"] --> Map["StarMap · clock, selection and view"]
    Input["Touch, keyboard, panels and phone sensors"] --> Map
    Data["Catalogs and orbital data"] --> Model["Positions, time and horizon math"]
    Model --> Map
    Map --> Sky["SkyRenderer · sky projection"]
    Map --> Flight["SpaceView + SpaceCamera"]
    Flight --> Space["SpaceRenderer · 3D scene"]
    Flight --> HUD["FlightHud · camera speed"]
    Sky --> GPU["WebGL 2 · skyCanvas"]
    Space --> GPU
    Map --> Overlay["Canvas 2D · starCanvas"]
    Map --> UI["HTML panels and audio"]
    Map <--> Discover["Discover · tools, games and navigation"]
    Map --> Details["Details dialog"]
    Profiles["Star profile files · on demand"] --> Details
```

### Trace a selection from search to screen

1. [main.js](../src/main.js) creates one StarMap and connects the panels, audio, player and challenges. For debugging, the browser console exposes `window.starMap`, `window.player` and `window.challenges`.
2. SearchBox asks ObjectSearch to rank names and designations. Selecting Saturn supplies an identity. [SolarSystem](../src/components/SolarSystem.js) calculates Saturn’s position for the simulated date.
3. StarMap tracks selection, following and zoom. On the sky map, [CoordinateUtils](../src/utils/CoordinateUtils.js) projects right ascension and declination to pixels. In flight, [SpaceView](../src/space/SpaceView.js) uses [SpaceCamera](../src/space/SpaceCamera.js) and positions in astronomical units.
4. [SkyRenderer](../src/graphics/SkyRenderer.js) and [SpaceRenderer](../src/graphics/SpaceRenderer.js) draw the scene. [BodyRenderer](../src/graphics/BodyRenderer.js) handles planets and moons, [DeepSkyRenderer](../src/graphics/DeepSkyRenderer.js) nebulae and galaxies, and [WonderRenderer](../src/graphics/WonderRenderer.js) neutron stars, close pairs and jets. StarMap draws labels and selection marks over the scene. The HTML controls remain separate from both canvases.
5. **Details** reads the selection. For Saturn, it looks up the body in the modeled solar system. For a catalog star, it reads the matching profile row. The in-flight readout measures distance from the camera. The profile keeps the catalog distance from the Sun.

### Field of view

The field angle spans the shorter side of the view. [SkyAngle](../src/components/SkyAngle.js) converts the stereographic map zoom to degrees and back. [SpaceView](../src/space/SpaceView.js) uses a perspective projection. Its focal length also controls picking and dragging. Settings saves the preferred free-flight angle on the device. The telescope keeps its own lens.

[Closer night sky](../src/features/CloserSky.js) has independent controls. [CloserModel](../src/features/CloserModel.js) takes a snapshot of the solar system and combines it with stellar parallax, radii and catalog estimates for extended objects. [CloserView](../src/features/CloserView.js) projects each angular width into pixels. Separate Canvas 2D layers let the object move without redrawing the landscape on every frame.

### Flight speed and motion

[CruiseControl](../src/space/CruiseControl.js) keeps the camera moving forward or backward as the player steers. The [cruise slider](../README.md#fly-through-space), buttons and keyboard share a stepped scale from 0.2× to 100×, with finer control at low speeds.

- **Hold speed** (default) captures the measured speed when cruise starts. From rest, the initial clearance determines the starting speed. Steering changes direction while speed stays constant. Adjusting the multiplier scales the speed proportionally.
- **Adaptive** uses the same distance-dependent speed as manual flight. Above 4×, SpaceView divides each move into smaller steps and limits how quickly the clearance used to calculate speed can grow on departure. This gives the player time to steer as the camera accelerates away from a body.

Both modes stop at a body's safety boundary or the outer flight limit. Switching tabs or starting another flight also disengages cruise. Only the mode selected in **Settings → Flight → Cruise mode** persists between sessions.

[SpaceView](../src/space/SpaceView.js) measures the camera's displacement over each simulation step, including pinch and drag input between frames. It excludes the movement of the planet carrying the camera. [FlightHud](../src/components/FlightHud.js) samples the speed about ten times a second using the same [unit formatter](../src/utils/Units.js) as the info panel. The speed overlay stays out of exported pictures and shared links. The Journey planner shows the planned cruise speed even during an accelerated preview.

At high speeds, SpaceRenderer projects a short exposure of a simulated field of lights along the actual direction of travel. These trails give depth cues during fast, sideways and reverse flight. Turning off animated effects disables them. Free flight has an outer limit beyond the catalog so long boosts keep coordinates within the range supported by saved views and recordings.

On approach, a catalog star changes from a point of light to a sphere. [SpaceRenderer](../src/graphics/SpaceRenderer.js) keeps the glow until the surface fills it. Close to the star, the CPU computes its position relative to the camera before sending it to the GPU. This keeps the glow and surface centered together.

These frames follow Sirius from 40,000 AU to 0.2 AU. The pixel measurements show how wide the glow appears at a fixed brightness threshold in a 1280 × 800 window. In [the earlier build](images/sirius-before.png) that width fell from 90.6 to 17.6 pixels between the second and third frames.

![Sirius now holds a steady glow at 4,140 and 4,120 AU, then grows as its surface comes into view](images/sirius-approach.png)

For a new weapon, follow the event from WeaponPanel through [Arsenal](../src/space/Arsenal.js) to the [weapon shaders](../src/graphics/weaponShaders.js). Keep hit tests and drawing consistent so an object hidden by an effect cannot still be selected in its old position.

## Where data lives

| Data | Storage and update path |
| --- | --- |
| Bright stars and all 88 constellation figures | [SkyCatalog.js](../src/data/SkyCatalog.js) holds 1,627 bright stars. [ConstellationData.js](../src/data/ConstellationData.js) expands names and adds deep-sky objects and black holes. [Wonders.js](../src/data/Wonders.js) describes neutron stars, close pairs and jets. |
| Faint stars | [faint-stars.bin](../src/data/faint-stars.bin) holds 39,784 records of 12 bytes each. SkyRenderer fetches it separately. [StarMotion](../src/data/StarMotion.js) converts proper motion into position changes. |
| Stellar measurements and exoplanets | [star-profiles.json](../src/data/star-profiles.json) follows bright-star order. [faint-profiles.json](../src/data/faint-profiles.json) follows the binary catalog. Both are static snapshots generated by [build-profiles.py](../scripts/build-profiles.py). |
| Discover catalogs | [Exoplanets](../src/features/Worlds.js) and [Space missions](../src/features/Missions.js) load `WorldsData.js` and `MissionsData.js` on demand. [CometsOrbit](../src/features/CometsOrbit.js) imports the encounter windows in `CometsData.js`. See [refresh instructions](../scripts/README.md#discover-data). |
| Small bodies | [Comets & asteroids](../src/features/Comets.js) and [Flyby challenge](../src/features/Flyby.js) share 31 encounter windows. Cubic Hermite interpolation uses sampled positions and velocities relative to Earth. The challenge projects two passes into their own orbital planes at the same scale. |
| Simulations | [Solar system clock](../src/features/Orrery.js) uses the planetary model. [What if?](../src/features/GravitySystem.js) integrates simplified systems in a plane. [Eclipse lab](../src/features/EclipseLab.js) computes coverage from the apparent disks of the Moon and Sun. |
| Planets, moons and deep sky | [EphemerisTerms](../src/data/EphemerisTerms.js), [MoonOrbits](../src/data/MoonOrbits.js) and [Distances](../src/data/Distances.js) supply orbital terms and approximate sizes and distances. Surface images live in [textures](../src/textures/). |
| Satellite orbits | [Satellites](../src/space/Satellites.js) downloads orbital elements from CelesTrak and caches CSV data in browser Cache Storage. [Sgp4](../src/space/Sgp4.js) computes positions. Old orbital elements lose accuracy. |
| SpaceX missions | [LaunchFeed](../src/features/LaunchFeed.js) requests a launch list from Launch Library 2 at most once per five minutes and keeps a dated browser cache. [StarshipFeed](../src/features/StarshipFeed.js) checks SpaceX and a StarDash fallback on demand. The tracker accepts GPS fixes no older than 90 seconds and keeps its trail in the open view. |
| Earth clouds | [CloudWeather](../src/features/CloudWeather.js) converts the hourly GDPS forecast from GeoMet into a 2048 × 1024 coverage texture. [EarthWeather](../src/features/EarthWeather.js) controls its lifetime and the real-time clock limit. Fine details and lighting come from the Earth shader. |
| Personal data | Browser local storage keeps settings, home base, favorites, observation logs, saved tours, achievements and scores. Clearing site data can erase them. They do not sync across devices through the viewer. |
| Shared scenes | [ViewLink](../src/utils/ViewLink.js) encodes the time, camera and options after the URL’s `#`. The link includes the home base when the map horizon is shown or the observing location in a ground-based telescope view. |

The viewer has 41,411 catalog stars. Inside a galaxy, [fieldBlocks.js](../src/graphics/fieldBlocks.js) fills nearby space with simulated stars and [galaxyThings.js](../src/graphics/galaxyThings.js) places clusters and nebulae along the arms. These generated objects have no HIP records. For accuracy limits, see [How real is it?](../README.md#how-real-is-it). For catalog refreshes, see the [generator guide](../scripts/README.md#star-catalog-moons-and-planets) and [source credits](../THIRD_PARTY_NOTICES.md).

## Hosting and deployment

| Setting | Value |
| --- | --- |
| Source | [bhbmaster/constellation-viewer](https://github.com/bhbmaster/constellation-viewer) |
| Hosting | GitHub Pages, built and deployed by GitHub Actions |
| Production URL | https://bhbmaster.github.io/constellation-viewer/ |
| Publish trigger | Push or merge to `main`, or manual dispatch of [Deploy to GitHub Pages](../.github/workflows/deploy.yml) |
| Published files | Contents of `dist/` from the Pages artifact |
| Release identity | Version from [package.json](../package.json) and the first seven characters of the commit hash |

1. [Pull request checks](../.github/workflows/test.yml) install dependencies with Node 24 and run Jest and ESLint. Pushes to `develop` also run these checks.
2. On `main`, the deployment job runs `npm ci`, `npm test` and `npm run build`. A failed test stops publication.
3. [build.mjs](../scripts/build.mjs) recreates `dist/` from `src/`, excludes tests, includes third-party notices and adds module preload links. It puts code, styles and data in a version-and-commit directory. The entry page and textures keep stable paths.
4. Actions uploads the artifact and deploys it to the `github-pages` environment. Open Help or the legend and compare the displayed commit with the successful workflow run. A release tag labels a commit separately. See the [release checklist](../README.md#release-a-new-version).

Keep asset URLs relative. The viewer lives under `/constellation-viewer/`, so a root-relative URL such as `/data/faint-stars.bin` would point outside the project. If a cached entry page requests a missing main module, the build adds a one-time reload with a fresh query string.

## Offline access

The build keeps [sw.js](../src/sw.js), the install manifest and icons at the project root. Each release directory contains an `offline.json` inventory with the matching HTML, without the analytics script. The standard download includes the catalogs, tools and smaller maps. The 4096 and 8192 pixel textures are optional.

[Offline.js](../src/features/Offline.js) downloads into a new Cache Storage entry and switches to it only when the copy is complete. The service worker tries the network first for the entry page and matches saved assets by exact URL. Replacing or removing the copy leaves local storage intact. See [offline setup and testing](field-guide.md#prepare-for-offline-use).

## Visitor counts

Open [Cloudflare Web Analytics](https://dash.cloudflare.com/) and choose **Web Analytics → bhbmaster.github.io**. Select the date range and use the path filter for `/constellation-viewer/` if other projects use the same hostname. Page views count loads. Visits can include repeat visits by the same person. [GitHub repository traffic](https://github.com/bhbmaster/constellation-viewer/graphs/traffic) measures visits to the source repository.

The Pages workflow reads the public site token from the [Actions repository variable](https://github.com/bhbmaster/constellation-viewer/settings/variables/actions) `CF_WEB_ANALYTICS_TOKEN`. When set, the build inserts Cloudflare’s script into the generated page. The browser reports metrics directly to Cloudflare. GitHub still hosts the files. No GitHub access grant, DNS change or private Cloudflare API key is required. See [Cloudflare’s manual setup](https://developers.cloudflare.com/web-analytics/get-started/) and [data collection notes](https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/).

To turn analytics off, remove the variable and run the Pages workflow again on `main`. To re-enable it, restore the public site token and rebuild. A local development server serves unmodified source. Script blockers can prevent visits from appearing, and historical visits before setup cannot be recovered.

## Develop and troubleshoot

Use Node.js 24 to match CI. Run from the repository root.

```sh
npm ci
npm run dev
```

Open [localhost:8000](http://localhost:8000/). After editing, run these checks.

```sh
npm run lint
npm test
npm run build
npx http-server dist -p 8001
```

The second server previews the generated site on port 8001. Search for `HIP 32349`, open **Details** and check that the title is Sirius. Try `HD 62509` and check the planet list for Pollux. Visit the Crab Pulsar, return to the sky map and test time playback. Check the compact phone layout and the FPS display while moving the camera.

| Symptom | First check |
| --- | --- |
| Old version online | Compare the version in Help with the latest successful Pages run. Check the build and deploy jobs separately. |
| Map works but flight is unavailable | Check WebGL 2 support and browser hardware acceleration. |
| Missing faint stars or textures | Look for failed asset requests in the browser Network panel and check the project-relative URL. |
| Missing or incorrect star profile | Check the two profile URLs against the current build directory. Verify row order against the star catalog before rebuilding the data. |
| Satellite passes look wrong | Check home base, simulated time and the age of CelesTrak data. |
| Empty analytics dashboard | Verify the deployed HTML contains `data-cf-beacon`, then check that the script and reporting request succeed. Allow time for processing. |

For a production regression, revert the offending change through a pull request, let the workflow redeploy and verify the new commit in the viewer.
