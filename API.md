# API Documentation

The app is a set of ES6 modules without a framework or bundler. `src/main.js` creates one `StarMap` and connects the search box to it. In the browser console the map is available as `starMap`.

Positions are J2000: right ascension (`ra`) in hours, declination (`dec`) in degrees.

## StarMap (`src/components/StarMap.js`)

`new StarMap()` takes over the page: it needs `<canvas id="starCanvas">` and uses the controls in `index.html` when they exist.

| Member | Purpose |
| --- | --- |
| `setDate(date, live = false)` | Show a moment. `live` keeps following the real clock |
| `startPlayback()`, `stopPlayback()`, `togglePlayback()` | Run time at `playbackSpeed` (seconds per second) times `playbackDirection` (1 or -1) |
| `followObject(object)`, `unfollowObject()` | Keep an object centered |
| `selectObject(object)` | Show details of an object, or clear them with `null` |
| `findObjectAt(x, y)` | Closest object to a screen point, or `null` |
| `panBy(dx, dy)`, `zoomAt(factor, x, y)` | Move the view, in pixels |
| `skyToScreen(ra, dec)`, `screenToSky(x, y)` | Convert between sky and screen |
| `requestRender()` | Draw on the next frame. Use this after changing state |
| `render()` | Draw immediately |

Display options are the boolean properties `showConstellations`, `showPlanets`, `showMoon`, `showStarNames`, `showGrid` and `showDeepSky`.

```javascript
// Where was Mars on 1 July 2018?
starMap.setDate(new Date('2018-07-01T00:00:00Z'));
starMap.followObject({ name: 'Mars', type: 'planet' });
```

## SolarSystem (`src/components/SolarSystem.js`)

| Method | Returns |
| --- | --- |
| `getPosition(name, date)` | `{ ra, dec, name }` for `'Sun'`, `'Moon'` or a planet. `null` if unknown or the date is invalid |
| `getAllObjects(date)` | All nine bodies with position, `type`, `color`, `size` and `symbol` |

Planets use the JPL elements for 1800 to 2050. Accuracy drops outside those years.

## ObjectSearch (`src/components/ObjectSearch.js`)

| Method | Returns |
| --- | --- |
| `search(query)` | Matching objects, best match first. Needs at least 2 characters |
| `findByName(name)` | The object with exactly this name, or `null` |

Results can be passed to `starMap.followObject()`.

## Utilities (`src/utils/`)

- **CoordinateUtils**: `createProjector`, `skyToScreen`, `screenToSky`, `angularSeparation`, `distance`, `normalizeRA`, `clampDec`, `format`
- **TimeUtils**: `getJulianDay`, `getDaysSinceJ2000`, `getZonedParts`, `fromZonedParts`, `toInputValues`, `fromInputValues`, `shift`, `clamp`, `formatTime`, `isValidDate`. Timezones are `'local'` or IANA names such as `'Asia/Tokyo'`
- **MathUtils**: `getStarSize`, `getStarColor`, `clamp`, `degToRad`, `radToDeg`
- **Constants**: colors, zoom limits and other settings

## Data (`src/data/`)

`ConstellationData.js` exports:

```javascript
STARS            // { name, designation, constellation, ra, dec, mag, bv }, brightest first
CONSTELLATIONS   // { abbr, name, genitive, ra, dec, lines }; each line is a list of [ra, dec]
DEEP_SKY_OBJECTS // { name, ra, dec, type, mag, size }
```

Stars and constellations come from `SkyCatalog.js`, which is generated. Change `scripts/build-catalog.mjs` instead of editing it.
