# API Documentation

The app is a set of ES6 modules without a framework or bundler. `src/main.js` creates one `StarMap` and connects the search box to it. In the browser console the map is available as `starMap`.

Positions are J2000: right ascension (`ra`) in hours, declination (`dec`) in degrees.

## StarMap (`src/components/StarMap.js`)

`new StarMap()` takes over the page: it needs `<canvas id="starCanvas">`, draws the sky on `<canvas id="skyCanvas">` below it and uses the controls in `index.html` when they exist.

| Member | Purpose |
| --- | --- |
| `setDate(date, live = false)` | Show a moment. `live` keeps following the real clock |
| `startPlayback()`, `stopPlayback()`, `togglePlayback()` | Run time at `playbackSpeed` (seconds per second) times `playbackDirection` (1 or -1) |
| `followObject(object)`, `unfollowObject()` | Keep an object centered |
| `zoomToObject()` | Fly up close to the selected object and follow it |
| `flyTo({ ra, dec }, zoom)` | Glide to a view. Jumps when animation is off |
| `visit(object)` | Fly to an object through space |
| `lookFromHome(object, time, zoom)` | Show an object above the horizon of the home base |
| `toggleSpace()` | Take off from the home base, or return to the map |
| `setHomeBase({ name, latitude, longitude })` | Change where we are on Earth, in degrees |
| `selectObject(object)` | Update the readout and show the Details button. Pass `null` to clear the selection |
| `findObjectAt(x, y)` | Pick an object at a screen point, or return `null`. The WebGL map also checks nearby faint stars at 4× zoom and above |
| `panBy(dx, dy)`, `zoomAt(factor, x, y)` | Move the view, in pixels |
| `skyToScreen(ra, dec)`, `screenToSky(x, y)` | Convert between sky and screen |
| `requestRender()` | Draw on the next frame. Use this after changing state |
| `render()` | Draw immediately |

`setupSettings(starMap)` in `src/components/Settings.js` connects the modal window and loads browser preferences. Only explicit changes in the controls persist. Use `setOption(name, value)` for temporary layer changes. Night mode and Show FPS are local display choices and stay out of shared URLs. The optional `recordFrame` callback counts distinct render frames, skipping picture exports.

Display options are the boolean properties `showConstellations`, `showPlanets`, `showMoon`, `showStarNames`, `showGrid`, `showDeepSky` (also black holes), `showOrbits`, `showHorizon` and `animated`.

The sky map’s field of view tracks its zoom. [SkyAngle.js](src/components/SkyAngle.js) exports `mapAngle(starMap)` and `setMapAngle(starMap, degrees)`. The flight preference `starMap.flightFov` ranges from 20° to 110° in 0.5° steps. The current `starMap.space.flightFov` also accounts for a temporary lens from a shared view.

Speed preferences are `speedUnits` (`metric` or `imperial`) and `speedDisplay` (`hud`, `panel` or `off`). Both stay local to the browser. [Units.js](src/utils/Units.js) exports `flightSpeed(starMap.space.speed, starMap.speedUnits)`, which converts AU/s into three strings. `value` and `unit` form the primary reading. `light` is the grouped multiple of light speed, blank below 0.001 c. `formatSpeed` takes the same arguments and returns plain text for panels.

```javascript
// Where was Mars on 1 July 2018?
starMap.setDate(new Date('2018-07-01T00:00:00Z'));
starMap.followObject({ name: 'Mars', type: 'planet' });
```

## Object profiles ([Profile.js](src/components/Profile.js))

| Function | Purpose |
| --- | --- |
| `setupProfile(starMap)` | Connect the Details dialog to the current selection. Pressing **I** triggers the same button. Closing and reopening ignores stale responses. |
| `catalog(faint)` | Return a promise for the bright (`false`) or faint (`true`) profile rows. Concurrent callers share a request and failed requests can be retried. |
| `profile(object, map, row)` | Build display data including title, facts, notes, references and optional planet records. The optional `row` supplies star measurements. |

Keep the row index separate from the public identifier. For example, Sirius is row `0` in the bright table and has Hipparcos number `32349`. Index the bright table by `star.id` and the faint table by `star.faintIndex`. Either index can be zero. See the [profile row format](scripts/README.md#profile-row-format).

## SolarSystem (`src/components/SolarSystem.js`)

| Method | Returns |
| --- | --- |
| `getPosition(name, date)` | `{ ra, dec, name }` for `'Sun'`, a planet or a moon. `null` if unknown or the date is invalid |
| `getLightDirection(name, date)` | Unit vector from the Moon or a planet toward the Sun, `[x, y, z]` |
| `getAllObjects(date)` | All nine bodies with position, `light`, `type`, `color`, `size` and `symbol` |
| `getSystem(date)` | Sun, planets and moons in 3D: `{ name, type, parent, position, radius, flat, axes, color }`, in AU from the Sun |
| `getOrbit(name, date)` | Points of an orbit in AU, around the Sun or the planet of a moon |

Between 1800 and 2100 the Moon is within a few arcseconds of NASA's positions and the planets within half an arcminute. In other centuries the planets are within about half a degree, until the year 3000.

`getMoonVector(days)` and `getEarth(days)` give positions as vectors, for days since J2000. `src/utils/Ephemeris.js` calculates them: an ellipse for each planet (`Orbits.js`) plus corrections from `src/data/EphemerisTerms.js`, which `scripts/build-planets.mjs` fits to NASA JPL Horizons for 1800 to 2100. Outside those years it changes over to `LONG_ORBITS`, JPL's own table for 3000 BC to 3000 AD. `deltaT(year)` is the difference between uniform time and the clocks of the turning Earth.

## The sky above a place (`src/utils/Horizon.js`)

`standOn(place, date)` gives the directions up, north and east for a `{ latitude, longitude }`, and `sightLine(solarSystem, name, date, stand)` the way from there to a body. `altitudeOf`, `azimuthOf`, `crossings` (rise and set times) and `litPart` work with them. `planNight(solarSystem, place, date)` in `src/components/NightPlan.js` puts them together for a whole night.

## Sky events

`src/components/Eclipses.js` finds eclipses (`findSolarEclipses`, `findLunarEclipses`, `findTransits`) between two times in ms, and tells what they look like from a place (`seeFrom`, `seeMoonFrom`). `pathOfShadow` gives the line along which the middle of the Moon's shadow runs. `findEvents(solarSystem, place, from, to, family)` in `src/components/SkyEvents.js` adds meteor showers, meetings and lineups.

## Sound (`src/audio/`)

`starMap.sound` is a `Sound`, or `null` where the browser has none. `set({ on, volume, ambience, effects })` changes and stores settings, `play(name, flight)` plays one of `EFFECTS`. `describeMood(starMap)` turns the view into `{ hole, clock, sun, speed }`, which `Ambience.follow` makes audible.

`starMap.arsenal.listeners` holds functions that are called with `'fire'`, `'chain'`, `'hit'` or `'restore'`, and the shot.

## Satellites

`starMap.satellites.browse('last-30-days')` opens the catalog in the Satellites panel. Search results match names or NORAD IDs in the selected group. `starMap.discover.open('launch')` opens Launch Live. The Starship tracker checks for new positions only when the user enables monitoring in the visible tracker.

`starMap.discover.open('weather')` displays the cloud map. `starMap.sky.setCloudCover({width, height, data})` accepts an immutable, single-channel `Uint8Array` with north at the top and 180° W on the left. Pass `null` to restore built-in clouds. EarthWeather manages this automatically during flight.

`starMap.satellites` is a `Satellites` (`src/space/Satellites.js`). `start()` loads the orbits of the stations, `show(group)` one of `GROUPS`. Both ask CelesTrak at most once in some hours and keep a copy in the browser's cache. `bodies(date, earth)` returns the stations in the form of `SolarSystem.getSystem`, and `seenFrom(name, place, date)` where one stands in the sky.

`Orbit` in `src/space/Sgp4.js` is the SGP4 model: `at(time)` gives position (km) and velocity (km/s). It leaves out the pull of the Moon and Sun, which matters for orbits longer than 225 minutes. `Lookout.find(from, to)` in `src/space/Passes.js` returns the passes over a place, and `watchPass` in `src/components/SatellitePanel.js` plays one.

`StationRenderer` draws the models from `src/graphics/StationModels.js`.

## Weapons and challenges

`starMap.arsenal` is the `Arsenal` (`src/space/Arsenal.js`). `fire()` shoots at `pointer` (a point in the window), at what `guide(point)` returns, at the selected object, or at the middle of the window. A shot collects what it destroys in `tally` and the stars it sets off in `chain`. `keep()` returns a function that brings back the damage and all settings.

`CHALLENGES` in `src/components/Challenges.js` describes each game: weapon, shots or seconds, targets, view and the points for one, two and three stars. `challenges.start(challenge)` plays one. `Rocks` (`src/space/Rocks.js`) moves the rocks of Save Earth. `starMap.space.guests` can return more bodies and lines to draw in space.

## Tours and pointing

A tour in `src/data/Tours.js` is `{ id, title, text, stops }`, and a stop `{ at: { name, type }, caption, close, rate, turn }`. `planTour(starMap, tour)` prepares it for the player.

`PhoneSensor` in `src/utils/Compass.js` reads the motion sensors and reports `{ forward, up }` as `[east, north, up]`. `declination({ latitude, longitude })` is the angle between magnetic and true north. `nameWhatIsThere(starMap, way)` finds what stands in a direction.

## Telescope (`src/space/Telescope.js`)

`starMap.space.watch(place, object, field)` looks at something from a place on Earth, with a view that is `field` degrees wide. Air, ground and eclipses are drawn by `SpaceRenderer.drawGround`. With `place = null` the telescope floats above the air.

## Player (`src/components/Player.js`)

`player.playEvent({ title, from, to, rate(time), caption(time), marks, onClose })` runs time from start to end, and `player.playTour({ title, stops, onClose })` goes from stop to stop. Closing it brings back the view from before.

## Panels (`src/components/Explore.js`)

`explore.add({ id, label, title, hint, render(body), onClose })` adds a button and its panel. `render` fills the panel each time it opens and on `explore.refresh()`. `explore.refreshLater()` does the same once time stands still, for lists that take long to make. `starMap.onChange(listener)` is called when the time or the home base changes.

`main.css` has three layouts: one for large windows, one for phones held upright and one for phones on their side. `SMALL` and `UPRIGHT` in `src/utils/Dom.js` name the same window sizes for the code. `keepPanelsApart()` in `src/components/PanelRoom.js` folds panels that would cover each other when the window changes, and opens them again once they fit. Sizes under `(pointer: coarse)` are for fingers. `--top`, `--right`, `--bottom` and `--left` keep panels clear of the camera and the round corners of a phone.

## Discover ([Discover.js](src/features/Discover.js))

`starMap.discover.open()` opens the catalog. Use `starMap.discover.open('worlds')` for Exoplanets or `starMap.discover.close()` to dismiss the dialog. See the [field guide](docs/field-guide.md) for the tools available.

To add a tool, include its setup function in the `setupDiscover` list in [main.js](src/main.js) and import its CSS in [main.css](src/styles/main.css). Setup receives an API with `map`, `explore`, `player` and `challenges`.

- Call `api.register({ id, title, description, group, open })` with a unique ID and a group of `Explore`, `Observe`, `Fly`, `Play` or `Tools`.
- Use optional tool `aliases` for search prefixes. An entry can provide a `subject` to require an object name match, so common words in the shared description do not return the entire catalog.
- To make individual activities searchable, include an `entries` array on the tool. Each entry supplies `title`, `description`, optional `keywords` and a `context` passed to the tool. For example, `starMap.discover.open('what-if', { scenario: 'binary' })` opens the two-sun experiment.
- For a round trip to another tool, pass `returnTo: { id, label, context }` in its context. The back button reopens the parent with the supplied state. [Flyby challenge](src/features/Flyby.js) uses this to retain the score and round across encounter replays.
- `open(body, context)` receives a fresh container and the optional context passed to `api.open(id, context)`. Return a cleanup function to stop animation and remove listeners. Async tools can resolve to that function. Discover runs it immediately if the user has already left.
- `api.notify(text)` shows a temporary message. `api.achieve(id, title)` records an award once per ID.

## Help (`src/components/Help.js`)

The text of the four pages is in `index.html`. `starMap.help.toggle(show)` opens or closes the window and `turnTo(index)` turns to a page. A button with `data-open` leads to a part of the app; `setupHelp` lists the names it knows. Please keep the pages up to date when you add a key, a weapon or a challenge. A test checks the last two.

## Home base (`src/components/HomeBase.js`)

The first home base is one of `CITIES` in `src/data/Earth.js`, in the visitor's own time zone. For zones without such a city, `placeInZone(timeZone, cities)` in `src/data/Zones.js` has a place. `nearestCity(timeZone)` returns the result.

## Links and pictures (`src/components/Share.js`)

`describeView(starMap)` collects what is on the screen, `writeView` and `readView` in `src/utils/ViewLink.js` turn it into the end of an address and back, and `openLink(starMap, hash)` shows it. Star links use a name when it identifies a single star, or a catalog row such as `bright:123` or `faint:0`. Preserve row order and append new `LINK_OPTIONS` to keep older links working. `await starMap.takePicture({ width, height, names, lines })` returns a canvas.

## ObjectSearch (`src/components/ObjectSearch.js`)

| Method | Returns |
| --- | --- |
| `search(query)` | Matching objects, best match first. Needs at least 2 characters |
| `findByName(name)` | The object with exactly this name, or `null` |

Results can be passed to `starMap.followObject()`. The name index recognizes common names, designations, object kinds and catalog aliases such as `M1` and `Messier 1`. The search box also accepts HIP and HD numbers using the profile tables.

## SkyRenderer (`src/graphics/SkyRenderer.js`)

`new SkyRenderer(canvas, onChange)` draws everything except lines and labels with WebGL 2. `available` is `false` when that is not possible, and `StarMap` then draws simple symbols. `draw(view, time)` draws one picture. The GPU programs are in `shaders.js`; `sizes.js` sets how large objects are at each zoom level.

## Surface maps (`src/graphics/SurfaceMaps.js`)

`new SurfaceMaps(gl, onLoad)` loads the maps in `src/textures/`. `get(name, pixels)` returns `{ texture, strength }` for a body with that radius on the screen, or `null`, and asks for a sharper map when it would show. `BodyRenderer` falls back to surfaces made by formulas until a map is there. `scripts/maps.mjs` makes the maps.

## Our galaxy (`src/graphics/GalaxyRenderer.js`)

`GalaxyRenderer` draws the Milky Way from outside and from within. `insideGalaxy(position)` is 1 in the disk near the Sun and 0 outside, and `inGalaxy(position)` gives the place in the galaxy in thousands of light years from its center.

## Nebulae, galaxies and clusters (`src/graphics/DeepSkyRenderer.js`)

`DeepSkyRenderer` draws deep sky objects in space with real depth, in axes that stay with the object (`axesOf(object, angle, flat)`), so every side looks different. It follows each line of sight through the gas of nebulae and the disks of galaxies at half resolution, and adds single stars on top. `boxOf(center, radius, focal)` limits the work to the part of the screen that an object covers. How each one looks is set in `lookOf(object)` in `src/graphics/deepSkyShapes.js`: its form (`gas`, `shell`, `remnant`, `dark`, `disk`, `globular`, `open` or `veiled`), colors, dust, arms and more. The sky map still shows flat pictures, because it only ever shows these objects from Earth.

Around a camera inside a galaxy, `thingsNear(from, galaxy)` in `galaxyThings.js` places nebulae and clusters along the arms, always in the same places, and `fieldBlocks(from, field)` in `fieldBlocks.js` fills cells around the camera with single stars. Both fade with distance, so nothing pops up.

## Neutron stars, close pairs and jets (`src/graphics/WonderRenderer.js`)

`WonderRenderer` draws pulsars, binaries and fast-spinning stars from [Wonders.js](src/data/Wonders.js). Add an entry to `WONDERS` for a new system. Its `km` field sets the model's length scale, converted to light-years in `span`. For a binary, this describes the separation of its components. `spaceOnly` keeps an object off the sky map while retaining it as a flight destination.

For a binary, `potential(x, mass)` evaluates the effective potential along the line between the stars. `balancePoint(mass)` finds the stationary point between them. The stars sit at `x = 0` and `x = 1`, and `mass` is the second star’s fraction of the total mass.

`HOLE_EXTRAS` adds companions and jets to black holes. `CLOUD_JETS` adds jets to galaxies and nebulae. `SPINNING_STARS` supplies the flattening and orientation of rapidly rotating bright stars. The display animation can run in slow motion. Keep the observed period in the object's notes separate from the animation speed.

## Space (`src/space/`)

`starMap.space` is a `SpaceView`. `visit(object, options)`, `takeOff()` and `leave()` travel (`whole` picks the pair or the hole for a black hole with a companion); `camera` is a `SpaceCamera` with `position` (AU from the Sun, J2000 equatorial axes) and `rotation` (quaternion), and `move`, `turn`, `circle` and `flyTo`. `SpaceRenderer` and `BodyRenderer` in `src/graphics/` draw the picture.

`starMap.space.cruise` is a [CruiseControl](src/space/CruiseControl.js). In free flight, `toggle()` engages or disengages cruise and `stop()` brakes. While `active` is true, `direction` is `1` for forward or `-1` for reverse. Use `adjust(1)` or `adjust(-1)` to move one step along the slider’s nonlinear scale. The selected `pace` ranges from 0.2 to 100.

Hold speed (default) captures the measured speed on engagement or chooses a starting speed from the available clearance at rest. Changing `pace` scales that speed by the ratio of new to previous pace. Adaptive mode applies `pace` to the distance-dependent local speed. Read `starMap.space.speed` for the measured speed in AU/s in either mode.

`starMap.arsenal` is an `Arsenal`. Set `weapon` (a key of `WEAPONS`), `range` (AU), `size` (blast radius as a share of the range) and `lock` (hit the selected object), then call `fire()`. `restore()` undoes all damage. `hides(position, eye)`, `bend(position)` and `eaten` tell what is left.

## Utilities (`src/utils/`)

- **Pointing**: `readWheel(event, mode)` tells a mouse wheel, a swipe and a pinch apart. `readKey(event)` names a key by its place on the keyboard, and `readModifiers(event)` gives `{ shift, option, command }`
- **Vector**: vectors and rotations. **Units**: distances in space as text
- **CoordinateUtils**: `createProjector`, `skyToScreen`, `screenToSky`, `angularSeparation`, `interpolate`, `distance`, `normalizeRA`, `clampDec`, `format`
- **TimeUtils**: `getJulianDay`, `getDaysSinceJ2000`, `getZonedParts`, `fromZonedParts`, `toInputValues`, `fromInputValues`, `shift`, `clamp`, `formatTime`, `isValidDate`. Timezones are `'local'` or IANA names such as `'Asia/Tokyo'`
- **MathUtils**: `getStarSize`, `getStarColor`, `clamp`, `degToRad`, `radToDeg`
- **Constants**: colors, zoom limits and other settings

## Data (`src/data/`)

`ConstellationData.js` exports:

```javascript
STARS            // { id, name, designation, constellation, ra, dec, mag, bv, motionRa, motionDec, parallax }, brightest first
CONSTELLATIONS   // { abbr, name, genitive, ra, dec, lines }; each line is a list of [ra, dec]
DEEP_SKY_OBJECTS // { name, ra, dec, type, size, mag?, note?, spaceOnly?, ... }, includes WONDERS
BLACK_HOLES      // { name, ra, dec, type, size, note, lightYears, suns }
```

`moveStars(years)` in `StarMotion.js` moves `STARS` and `CONSTELLATIONS` to their places a number of years after 2000. Motions are in thousandths of an arcsecond per year.

The [catalog generator](scripts/build-catalog.mjs) writes `SkyCatalog.js` and `faint-stars.bin`. After regenerating them, run [build-profiles.py](scripts/build-profiles.py) to validate the order and refresh the matching profile tables.
