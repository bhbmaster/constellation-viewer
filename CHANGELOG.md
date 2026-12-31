# Changelog

All notable changes to the Constellation Viewer project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.18.0] - 2026-12-31

### Added
- **Discover → Closer night sky** brings 21 planets, moons, stars and deep sky objects over a mountain lake. Place Saturn at the Moon’s distance, animate an approach, drag an object across the sky and compare its angular width with the Moon.
- **Settings → Field of view** adjusts sky map zoom and the free-flight lens. Use **Preview** to see changes over the scene on desktop or phone. The browser remembers the flight setting.

### Changed
- **What if?** links directly to the new experiment. Search Discover for **what if night sky** or an object such as **Andromeda closer**.
- Shared flight links and cinematic recordings preserve the camera angle without replacing the recipient’s preference. Earlier links and recordings keep their original framing.

## [3.17.0] - 2026-12-31

### Added
- **What if?** adds 12 experiments for a total of 16. Give Earth two suns, deflect an asteroid or watch a passing star disturb the planets. Step through time and compare the original paths.
- **Comets & asteroids** adds 20 encounters for a total of 17 comet visits and 14 asteroid flybys. Filter by type, search by name, ID or year and replay tracks from JPL Horizons.
- **Eclipse lab** lets you move the Moon, change its distance and see how much of the Sun it covers.
- **Solar system clock** shows eight planets in motion. Reverse time, skip one orbit or jump to the next modeled close approach.
- **Flyby challenge** compares five pairs of real encounters. Replay a pass and return to your score with **‹ Game**.

### Changed
- Discover now searches individual encounters, experiments, eclipses and planetary orbits. Browse featured picks or choose **Surprise me**. The encounter viewer shows a sunlit Earth, shaded asteroids and two kinds of comet tails.

### Fixed
- **Tonight** follows the sky clock during playback, rewind and date jumps. Its night, time markers and viewing recommendations update while the panel stays open.

## [3.16.0] - 2026-12-30

### Added
- Adjust cruise speed from **0.2× to 100×** while flying forward or backward. Drag the slider, tap **−** or **+**, or use the arrow keys with the slider focused. The **4×** flight pad button still works as a quick preset.
- On phones, use one thumb for speed and the other to steer. The slider sits above **Stop** in both portrait and landscape.

### Changed
- **Hold speed** is the new default for cruise. It keeps your actual speed through turns and open space until you move the slider or brake. Choose **Settings → Flight → Cruise mode → Adaptive** for automatic acceleration on departure and slower approaches.
- High-speed flight checks for surfaces along the way. Star trails grow stronger as you increase the speed.
- Reversing cruise now cancels forward motion immediately.

## [3.15.0] - 2026-12-30

### Added
- Tap **Cruise** or press **C** to keep flying forward or backward without holding a button. Drag to steer and use **−** and **+** to adjust the pace from 0.2× to 4×. Flight still slows near objects.
- Tap **Stop** or press **C** or **Esc** to brake. Cruise also stops at a surface, when switching tabs or when starting another flight. The controls stay available with the speed display off.

### Fixed
- Sirius and other bright stars now grow smoothly on approach. The glow stays visible as the surface comes into view, and star names sit clear of the glare.
- Planets, moons, satellites, pulsars, binary stars and black holes now fade from distant points into detailed views without an abrupt size change.

## [3.14.0] - 2026-12-30

### Added
- A transparent speed display appears while you fly. **Settings → Flight** lets you choose metric or imperial units, move the reading to the info panel or turn it off. Even at billions of times light speed, the multiplier appears in full.
- Separate buttons toggle fullscreen and hide the controls. Tap the sky or press **H** to bring the controls back. Settings also offers themes and minimal controls.
- **Discover** brings tools, games and sky objects into one search. Press **⌘K** or **Ctrl+K** to open it. Right-click or touch and hold an object for shortcuts. Revisit destinations with `[` and `]`.
- Save favorites and observing notes in **My observatory**. Try telescope and light pollution previews, measure distances, rotate constellations in 3D or find light that left a star around your birthday.
- Explore 6,488 exoplanets in 4,877 systems. Trace spacecraft, comet and asteroid paths, plan a journey or pin a galaxy map during flight.
- Record and share a cinematic tour with captions, or let the screensaver take you sightseeing.
- Compare sizes, explore the universe timeline and simulate gravity, galaxy encounters and supernovae. Try the daily challenge and earn achievements in the new games. The [field guide](docs/field-guide.md) walks through the activities.
- **Launch Live** lists SpaceX launch windows and webcast links. The experimental tracker shows Starship and Super Heavy when public feeds provide positions. A separate simulated flight lets you practice anytime.
- **Offline access** saves a copy of the viewer with optional high-resolution maps. Live updates still need a connection.

### Changed
- High-speed light trails follow your direction of travel, including sideways and backward flight. The 4× boost produces longer streaks.
- **Satellites** now covers 18 CelesTrak groups, including recent launches. Search a group by name or NORAD number.
- Earth’s clouds use an optional hourly forecast with fine detail and shadows. Built-in clouds cover other dates and gaps in the forecast.

### Fixed
- The speed display accounts for pinches, slides and orbit gestures. A sustained boost keeps the camera within the range of saved views and tours.
- Expired satellite data no longer sends the camera to an invalid position. The Starship tracker keeps the selected mission and updates the watch prompt as the window approaches.
- Shared tours get distinct names when a saved recording already has that title. Rover maps reopen on the selected Martian day.

## [3.13.0] - 2026-12-30

### Added
- Select an object and open **Details** or press **I**. Explore measurements, discovery notes, scientific references and links to photographs where available.
- All 41,411 catalog stars have a Hipparcos ID. Profiles load on demand and label estimates separately. The planet lists include 595 records from the NASA Exoplanet Archive.
- Search for a HIP or HD number, such as `HIP 32349` or `HD 62509`. On the WebGL 2 map, zoom to 4× or closer to pick faint stars directly.

### Changed
- **Find & fly** shows context for each result and supports keyboard navigation. Exact catalog names such as M1 come first.
- The calendar and time steps fold behind **Date**. On small screens, the selected object's story moves into **Details** to leave more room for the sky.
- Jets render within their projected area. Free flight slows among the stars in the Milky Way's disk.

### Fixed
- Shared views preserve faint stars, unnamed stars and stars with duplicate names, including close-up camera positions.
- Fixed jumps near pulsars, collisions with orbiting companions, zooming at a galaxy's center and flight hints that lingered after a change of destination.
- Kept selection controls within reach on short screens. Corrected binary separation labels and excluded companion measurements from primary-star profiles.

## [3.12.0] - 2026-12-30

### Added
- **Fly into a galaxy.** The fog of its disk opens into single stars as you get close. Red, violet and dark nebulae and star clusters come up ahead, and close behind you. This works in every spiral galaxy, and in the Milky Way
- **Neutron stars:** the Crab Pulsar inside its nebula, the Vela Pulsar, the first pulsar ever found, the fastest one, a magnetar, two pulsars around each other and the Black Widow, which burns its companion away
- **Stars that race and spin:** pairs so close that they touch, two white dwarfs with an orbit of five minutes, and VFTS 102, one of the fastest spinning stars known. Achernar, Regulus, Altair and Vega are flattened by their spin
- **Black holes at dinner:** Cygnus X-1, V404 Cygni, SS 433 and MAXI J1820+070 pull gas off a star next to them. AT2019qiz tears one apart. The first double-click shows the pair, the next one dives down to the hole
- **Jets** from M87*, the quasar 3C 273, Centaurus A, SS 433 and a newborn star
- Eta Carinae and its two bubbles, the spiral of WR 104, the rings of supernova 1987A, Cassiopeia A and the Cat's Eye Nebula
- A tour with 12 stops, **The wild side of space**
- Search for "neutron star", "pulsar" or "double star", or look under **Places to visit**

### Changed
- You fly slower inside a galaxy, so there is time to look around

### Fixed
- A link to a place right next to a small object far away brings you back to exactly that place

The new objects follow measurements and models. Fast ones turn in slow motion, and nobody has seen most of them up close.

## [3.11.0] - 2026-12-26

### Added
- Open **Settings** with the gear beside **Find & fly** or the comma key. Manage sky layers, animated effects, scrolling, time zone and sound in one window. The browser remembers your choices.
- Turn on **Show FPS** to see how many frames the sky draws each second, on the map and in flight.
- Press **L** or choose **Night mode** for a dim red screen. Exported photos keep their colors.
- Select a target on the map to see its compass bearing and height above or below the horizon at your home base.

### Changed
- The map reuses calculated planetary positions when you pan, zoom or select at the same moment.
- Small screens show fewer crowded labels and keep playback controls on one line. Object details scroll when needed to keep the action buttons in reach.

### Fixed
- Tapping to bring hidden controls back preserves your selection.
- Searching for Earth without WebGL leaves the map usable. Shots finish even when effects are disabled mid-flight or WebGL is unavailable.
- Closing Share while a picture loads no longer interrupts the next panel.
- UTC keeps seconds visible for years beyond 9999. A pinch with both fingers at the same point no longer gives an infinite zoom step.

## [3.10.0] - 2026-12-26

### Added
- Details of real galaxies: the dust ring of the Sombrero, the red gas that streams out of the Cigar, and the small companion of the Whirlpool
- The Pleiades glow in blue veils, the Double Cluster is two clusters, and the clusters of a genesis seed are born in gas

### Changed
- Galaxies are real disks with depth. Seen from the edge they are thin, from above their arms open up, and dust hides the far side of their middle. They used to be flat pictures that turned with the camera
- Star clusters are made of single stars that move past each other as you circle them. Globular clusters have 9,000, packed closer toward the middle, and you can fly between them

### Fixed
- Galaxies point the right way in space when the camera is tilted

## [3.9.0] - 2026-12-26

### Changed
- Nebulae are real clouds with depth. They look different from every side when you circle them, dust hides what is behind it, and you can fly through them. They used to be flat pictures that turned with the camera
- Each kind has its own build: glowing gas lit by young stars, shells of dying stars, torn threads of exploded stars, and dark dust. The Rosette Nebula has its hole and the Crab Nebula its blue glow
- The nebula that a supernova torpedo leaves behind is made of such threads too
- Young stars stand at their own depths inside the gas

### Fixed
- The nebula of a supernova torpedo no longer changes its pattern while the planet it hit moves on

## [3.8.0] - 2026-12-26

### Added
- A layout made for phones: the time controls take one line and leave the whole sky in view. **Date** opens the steps, the date and the time
- Larger buttons, boxes and menus wherever you use your fingers
- The 4× button for flights is a switch, so that one thumb can fly fast and steer

### Changed
- On phones, View Options uses the full width and folds after you search, pick a place or take off, so that you see what you chose
- Tonight, Events and the other lists stand above the row of buttons on phones, so that one tap leads from one to the next
- Panels fold when they would cover each other in a window that gets smaller, and open again when it grows
- The page fills the screen around the camera of a phone held sideways, with every button clear of it
- The page starts a little sooner on slow connections

### Fixed
- Panels no longer cover each other when a window gets narrower or lower, when the page is zoomed in, or on tablets
- In low windows, Sky weapons no longer covers View Options or reaches beyond the top of the window
- Quick taps on a button no longer zoom the page on an iPhone, and neither do menus and the date
- A tap counts as a tap when the finger rolls a little
- Open panels no longer flash up while the page loads on a phone

## [3.7.0] - 2026-12-26

### Added
- **Help** with four pages: all keys and gestures, the four game modes with a button to start each, a guide to every feature, and who made this, with links to GitHub. It opens with the last button at the top, with ?, and next to the legend on phones
- A layout for phones held on their side, with more sky and every button in reach
- The first home base is a city in your own time zone, for every time zone. It used to be London for most countries

### Changed
- Planets keep to their orbits before 1800 and after 2100. Uranus was up to 26 degrees off in some centuries, now all planets are within about half a degree until the year 3000
- Pinching on a trackpad zooms as far as your fingers move, not four times as far
- Panels make room for each other in narrow windows
- Tonight follows the hour you pick: heights, times and marks no longer stay at the old time

### Fixed
- Blowing up the star you circle, or one you are flying to, no longer throws you to another star
- Stars keep their identity when time runs for thousands of years, and when two share a name
- Weapons hit moons, planets and space stations that move while the shot is on its way
- The view next to small black holes no longer shakes
- Keys work after a click on a slider or a button, one press of G or X counts once, and Space on a focused button no longer pauses and plays at the same time
- Small moons next to a planet can be clicked, and stars in front of a nebula too
- A pinch on an iPhone no longer counts twice
- Tours and films no longer run at double speed when one follows another
- The sky no longer stutters while time runs with Tonight or Events open
- The horizon stands right in every century, and its letters no longer vanish when you look straight up
- "Try again" for satellites works right after the connection is back
- On phones held on their side the list of weapons reached beyond the top of the screen, and the flight buttons stood under the info panel
- Letting go of the mouse or a key while you enter or leave space no longer keeps the view moving, and the finger that is left after a pinch moves the map as usual

## [3.6.0] - 2026-12-26

### Added
- **Challenges** for the sky weapons: Lights out in Orion, Slice the Big Dipper, Chain reaction, Planet hunt and Save Earth. With points, up to three stars each, and best results that are kept in the browser
- **Chain reactions**: giant stars explode when they are hit, and set off other giants within 70 light years. A switch in the weapons panel turns them off
- Sounds for points, chains, hits on Earth and the end of a challenge

### Changed
- The Gamma slicer shows its cut before you fire. The line turns, so you choose the direction with your timing

### Fixed
- Stars that an earlier shot had already eaten no longer count again

## [3.5.0] - 2026-12-26

### Added
- **Satellites**: the International Space Station, Tiangong and Hubble at their real positions, as 3D models with shadows, and solar wings that follow the Sun
- **Passes over your home base** for the next ten days, with time, height, direction and brightness. Watch them in the sky with their path, or through a telescope
- **Swarms** around Earth: the brightest satellites, Starlink, GPS, and those that stand still in the sky. Click one for its name and orbit
- The stations in the search, under Places to visit, in links and on the sky map while they are above the horizon

### Changed
- Names of stars no longer show through a station close by

## [3.4.0] - 2026-12-26

### Added
- **Tours**: five flights with captions, from Earth to the center of the galaxy, to all planets, nine moons, through the life of a star, and out to TON 618. With pause, next and previous stop
- **Point**: hold up a phone, and the map follows it and names what you face. Corrected for magnetic north with the IGRF-14 model
- A sound button in the player
- Tests that start the whole app and check every import

### Changed
- Stars seen up close have the color of their temperature: Betelgeuse and Antares glow orange, and giants boil in huge bubbles
- Constellation lines fade out between 60 and 300 light years from the Sun, where the figures fall apart
- The row of features fits on phones, with labels below the icons

### Fixed
- A dot of a black hole no longer shines through the ground in views from Earth

## [3.3.0] - 2026-12-26

### Added
- **Sound**, off until you turn it on with the Sound button or M: an uneasy drone with distant calls, wind while you fly fast, and the roar of the Sun
- **Black holes** throb, with tones that fall without end and a distant clock that ticks faster as your own time slows down
- A sound for each weapon, timed to the picture, and for Restore the sky
- Volume, and separate switches for space and weapons, under View Options

### Fixed
- View Options scrolls when the window is too low for it

## [3.2.0] - 2026-12-26

### Added
- **Events**: solar and lunar eclipses, transits of Mercury and Venus, nine meteor showers, planets that meet, and evenings or mornings with four or five planets, for any year. Each one says what your home base will see
- **Watch them happen**: a telescope on the ground shows the Moon cover the Sun, the diamond ring, the corona, the darkening sky, the red Moon in the shadow of Earth, and meteors falling from their radiant. A player with a timeline and captions runs through it
- **From space**: the shadow of the Moon crosses Earth, with its path as a line
- Famous events to jump to, among them April 8, 2024 from Dallas, the 2012 transit of Venus and the 1919 eclipse that confirmed Einstein's theory
- Share links work for telescope views too

### Changed
- Planets and their moons are shown where they are seen from Earth, which takes the travel time of light into account
- The shadow of Earth on the Moon has its real size, a red core and a bluish edge

## [3.1.0] - 2026-12-26

### Added
- **Tonight's sky**: what you can see from your home base, when each planet, bright star, cluster and galaxy rises, sets and stands highest, and the best hour of the night. One click shows where to look
- **Share**: a link to exactly what you see, and pictures up to 7680 × 4320 with or without names and lines
- **H** hides all panels
- The pole of the sky moves over the centuries, so Polaris is only the pole star of our time

### Changed
- The Moon is within a few arcseconds of NASA's position, the planets within half an arcminute (before: up to 0.2°). Two eclipses checked against published times start and end within 10 seconds
- The Sun and the Moon also run on the clock of the slowing Earth in past and future centuries

### Fixed
- Zooming in on the Sun no longer draws planets as if they were its moons
- On phones, the flight buttons no longer cover the time controls

## [3.0.0] - 2026-12-26

### Added
- **Maps from space probes** on the Sun, all planets and 12 moons, up to 8,192 pixels wide. They load in steps, only for what you look at. Clouds cast shadows on Earth, and craters and mountains catch the light
- **Movement for every device**: a mouse, a trackpad or the keyboard is enough on its own, on the map and in space. Swipe, pinch, or hold keys to glide. Shift goes faster, Option (Alt) slower or looks around, and Command (Control) moves closer. "Scrolling" under View Options decides what a wheel does
- A short hint on the first takeoff, and a table of all controls in the help

### Changed
- **The Milky Way is a real volume** with dust lanes, glowing clouds, a bulge and 45,000 stars. It looks right from the side and from inside, and flying in and out has no visible switch any more
- In space, W A S D fly and the arrow keys turn. Rolling stays on Q and E
- The map keeps moving briefly after you let go, and zooms smoothly
- Each release has its own folder on the server, so old and new files never mix
- The README was rewritten and has pictures

### Fixed
- Names no longer float over the hole while the Skyeater is eating
- On a Mac, one step of a mouse wheel moves as far as it does elsewhere

## [2.4.0] - 2026-12-25

### Added
- **Sky weapons**, on the map and in space, with a crosshair, a distance from a stone's throw to 100,000 light years, and a blast size
- **Skyeater**: opens a black hole that bends light, eats everything around it, collapses, and leaves empty sky
- **Supernova torpedo**, **gamma slicer**, **star twister** and **genesis seed**
- **Restore the sky** undoes all damage

## [2.3.0] - 2026-12-25

### Added
- **Flight through space**: press "Fly into space" or G to take off from Earth and move freely in all directions, with mouse, keyboard or touch. Speed adapts to what is near, from skimming a moon to crossing galaxies
- **Places to visit**: a menu that flies to black holes, planets, moons, nebulae, galaxies, clusters and stars
- **Moons**: 19 moons of Mars, Jupiter, Saturn, Uranus and Neptune besides our own, placed from NASA JPL data. They also appear on the map when you zoom in on a planet
- **Orbits** of planets and moons, on the map and in space, with an option to hide them
- **Moving stars**: stars and constellations drift with their real proper motion. New speeds of 100, 1,000 and 10,000 years per second, and dates up to the year 200,000
- **Home base**: take off from a city, your location, or any spot you click on Earth. "Horizon at home base" shows which part of the sky is up there
- **Earth** with continents, clouds and city lights, and our galaxy seen from outside
- Eclipses and shadows, thin air around planets, sunlit rings, a solar corona and lens reflections
- Black holes in space bend the real stars behind them, from any side

### Changed
- Planets and moons are real spheres with the right tilt, rotation and flattening
- The catalog includes the motion and distance of each star

## [2.2.1] - 2026-12-25

### Fixed
- Saturn's cloud bands line up with its rings
- The thin ring of light around black holes looks smoother

## [2.2.0] - 2026-12-25

### Added
- **New graphics**: the sky is drawn with WebGL 2, with a Milky Way with dust lanes, glowing stars in their real colors, bloom, and shooting stars now and then
- **39,784 more stars**, down to magnitude 8. Zooming in reveals them
- **Black holes**: eight real ones, such as Sagittarius A* and Gaia BH27. Up close, light bends around them as in the film Interstellar. Search for "black hole" to visit one
- **Planets, Sun and Moon up close**, with surface detail, Saturn's rings, and phases that follow the real direction of the Sun
- **Galaxies, nebulae and star clusters** each look like what they are
- **Zoom in** button and Z key fly up close to the selected object, and the camera glides instead of jumping
- **Animated effects** option. It starts switched off when the system asks for reduced motion

### Changed
- Panels look like dark glass, with a new typeface
- The highest zoom level is 80 instead of 20
- Browsers without WebGL 2 keep the simple symbols of 2.1.0

## [2.1.0] - 2026-12-25

### Fixed
- **Planet positions**: planets were drawn 22 to 156 degrees away from their real place. They now use NASA JPL's orbital elements and agree with JPL Horizons to within 0.2 degrees
- **Sun and Moon positions** no longer depend on the timezone of the computer, and the Moon is accurate to about 0.1 degrees
- **Mirrored sky**: constellations were drawn flipped left to right. East is now on the left, as when you look up
- **Star positions**: more than 20 named stars were misplaced, such as Mebsuta, Lesath and Rastaban
- **Coordinates under the mouse** were wrong away from the center of the map
- **Search**: choosing a deep sky object did nothing, planets could not be found, and typing "u" or a space triggered shortcuts
- **Timezone menu** only changed the label. It now converts the clock and the date and time boxes
- **Date box** showed the UTC date next to the local time
- **Month and year steps** no longer skip a month from the 31st
- **Dragging** no longer sticks when the mouse is released outside the window, and stops following instead of snapping back
- **Last change not drawn**: fast updates could be skipped, leaving an outdated picture
- **Deployment** ran on pull requests as well as on main

### Added
- All 88 constellations and 1,627 stars down to magnitude 5, tinted by their real color
- Click an object for its name, brightness and position
- A live clock, zoom around the pointer, zoom keys, double-tap to follow, and search by Greek letter name
- Sharp drawing on high density screens, and a layout that fits phones
- The version in the legend, and versioned file addresses so that browsers never mix two releases

### Changed
- Labels no longer overlap; zooming in shows more of them
- Star data is generated by `scripts/build-catalog.mjs` from d3-celestial (see THIRD_PARTY_NOTICES.md)
- Tests check positions against reference data and use the real page

### Removed
- The FPS and memory display, the artificial one second loading delay, and the position cache, which is no longer needed

## [2.0.0] - 2025-09-21

### Added
- **Modular Architecture**: Complete refactor from monolithic to modular ES6 structure
- **GitHub Actions CI/CD**: Automated testing and deployment pipeline
- **GitHub Pages Deployment**: Live hosting at https://bhbmaster.github.io/constellation-viewer
- **Comprehensive Testing**: Jest test suite with 100% coverage for core utilities
- **Development Scripts**: Automated development, testing, and deployment scripts
- **Performance Optimizations**: 60 FPS rendering with throttled updates and caching
- **Mobile Support**: Touch gestures and responsive design
- **Accessibility**: Keyboard navigation and high contrast support
- **Search Functionality**: Real-time search for stars, planets, and deep sky objects
- **Time Controls**: Advanced time manipulation with multiple playback speeds
- **Error Handling**: Comprehensive error handling and user feedback
- **Loading States**: Smooth loading indicators and progress feedback
- **Documentation**: Complete README, API documentation, and development guides

### Changed
- **Code Structure**: Refactored from single-file to modular component architecture
- **Build Process**: Simplified build process using file copying instead of webpack
- **Git Configuration**: Updated to use proper author attribution (bhbmaster)
- **Repository URLs**: Updated all references to correct GitHub repository
- **Dependencies**: Cleaned up unused dependencies and optimized package.json

### Fixed
- **Star Map Dragging**: Fixed mouse dragging interaction issues
- **Coordinate Transformations**: Corrected sky-to-screen coordinate calculations
- **Constellation Data**: Fixed Andromeda constellation line drawing bug
- **ES Module Conflicts**: Resolved Jest and Babel configuration issues
- **GitHub Pages Deployment**: Fixed 404 errors and deployment workflow
- **Performance Issues**: Optimized rendering and memory management

### Removed
- **Legacy Files**: Removed old monolithic JavaScript files
- **Unused Dependencies**: Cleaned up webpack and other unused packages
- **Backup Files**: Removed temporary and backup files

### Technical Details
- **ES6 Modules**: Full ES6 module implementation with proper imports/exports
- **Canvas Rendering**: Optimized HTML5 Canvas rendering with 60 FPS target
- **Astronomical Calculations**: Accurate Julian day and coordinate transformations
- **Memory Management**: Automatic cache cleanup and garbage collection
- **Cross-browser Compatibility**: Support for modern browsers with ES6 support

## [1.0.0] - 2025-09-21

### Added
- Initial release of Interactive Star Map & Constellation Viewer
- Basic constellation visualization
- Solar system object tracking
- Interactive navigation controls
- Time manipulation features

---

## Development Notes

### Version 2.0.0 represents a complete rewrite and modernization of the project:
- **Architecture**: Moved from monolithic to modular design
- **Performance**: Significant performance improvements and optimizations
- **Maintainability**: Much improved code organization and documentation
- **Deployment**: Professional CI/CD pipeline with automated testing
- **User Experience**: Enhanced UI/UX with better error handling and feedback

### Future Roadmap
- [ ] Additional constellation data and deep sky objects
- [ ] Enhanced mobile touch interactions
- [ ] Offline support with service workers
- [ ] Advanced astronomical calculations
- [ ] Plugin system for custom visualizations
- [ ] Internationalization support
- [ ] Advanced search and filtering options
