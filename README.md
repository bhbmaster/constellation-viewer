# Constellation Viewer

A map of the night sky that you can leave. Look up from your own spot on Earth, then take off and fly past planets, moons and black holes until the whole Milky Way fits on your screen.

**[Open it in your browser](https://bhbmaster.github.io/constellation-viewer)**. There is nothing to install, and it works on phones too.

[Discover field guide](docs/field-guide.md) · [How it works — game layout, architecture, hosting and analytics](docs/architecture.md)

![The Milky Way seen from above, with the Sun marked in one of its arms](docs/images/milky-way.jpg)

|  |  |
| --- | --- |
| ![Saturn with its rings](docs/images/saturn.jpg) | ![A black hole bending the light of its glowing disk](docs/images/black-hole.jpg) |
| ![Earth with the lights of Europe at dusk](docs/images/earth.jpg) | ![Io in front of Jupiter](docs/images/io.jpg) |

## What you can do

### Discover

Open **Discover** or press **⌘K** on Mac or **Ctrl+K** on Windows and Linux. Try **Surprise me**, swipe through the featured cards on a phone, or type a destination straight into search.

- Search **two suns** to give Earth a pair of stars in **What if?**. Compare 16 gravity experiments with their original paths.
- Open **Closer night sky** to see Saturn at the Moon’s distance over a mountain lake. Pick from 21 objects, drag one across the sky and use **Approach** to watch it grow.
- Search **2020 VT4** to replay a low asteroid flyby. **Comets & asteroids** has 31 encounters, including three visits from Halley. Try the five-round **Flyby challenge** under **Play**.
- In **Eclipse lab**, slide the Moon farther away until a ring of sunlight appears. Open **Solar system clock** to run the eight planets forward or backward.

The [field guide](docs/field-guide.md) walks through the observing tools, flights, games and physics experiments. It also explains which views use measured data, how to record a tour and what to save before going offline.

![Discover search, categories and featured cards for What if?, Comets and asteroids, and Eclipse lab](docs/images/discover.jpg)

### Read the sky

![The sky map around Orion](docs/images/sky-map.jpg)

- See all 88 constellations and 41,411 stars. Faint stars and more names appear as you zoom in.
- Find the Sun, the Moon and the planets for any moment from the year 1000 to 200,000. Between 1800 and 2100 the Moon is within a few arcseconds of NASA's positions, and eclipses start and end within seconds of the published times. In other centuries the planets are within about half a degree, until the year 3000. After that they are only a guess.
- Look up an object by name or search for a group such as **pulsar**, **double star** or **black hole**.
- Run time forward or backward, from real time to 10,000 years per second. Stars move according to their cataloged proper motions, so the constellations slowly change shape.
- Set a home base anywhere on Earth and see which part of the sky is above its horizon.

Select an object on the map to see where to look from home. The dial points relative to true north. The angle below the dial's bearing tells you how far above or below the horizon the object is at the time shown.

### Object details

Select an object, then tap **Details** or press **I**. In **Find & fly**, try one of these searches.

| Search | What to look for |
| --- | --- |
| `Sirius` or `HIP 32349` | Follow the Hubble photograph link and spot the tiny white dwarf beside Sirius A. |
| `Pollux` or `HD 62509` | Find the planet’s discovery year and the method used to detect it. |
| `M45` | Read how the Pleiades got the nickname Seven Sisters. |

HIP and HD are numbers from the Hipparcos and Henry Draper catalogs. On the WebGL 2 sky map, zoom to 4× or closer to tap faint stars directly.

The viewer loads star profiles on demand from the same site. Catalog measurements stay fixed when you move through time. Look for labels marking temperature estimates from color and radii calculated from luminosity and temperature. Dust and unresolved companions can affect both.

**Details** lists planets from the NASA Exoplanet Archive that match the selected star’s HIP number. In a multiple-star system, a planet may orbit a companion. Open **Discover → Exoplanets** to explore the larger collection, including systems without a HIP number.

### Settings

Open the gear beside **Find & fly**, or press **,** on a keyboard. Changes take effect immediately. Most preferences stay in this browser when storage is available.

- **Show FPS** counts the frames the sky draws each second. A still sky can read zero. The app draws fewer frames when only the stars are twinkling.
- **Field of view → Preview** puts the angle slider over the current view. A smaller angle zooms in. **Sky map** follows the current zoom (about 3.2° to 180°). **Space flight** remembers your angle from 20° to 110°. Use **Reset** to restore either view.
- **Night mode** turns the screen dim red. Photos keep their original colors.
- **Flight** lets you choose metric or imperial speed units and show speed over the sky, move it to the info panel or turn it off. The viewer remembers both preferences.
- Under **Appearance**, pick a theme or select **Minimal controls**. Reopen Settings from **Discover** to restore the panels. **Immersive mode** hides all controls until you tap the sky or press **H**.
- **Sky layers** lets you show or hide names, constellations, orbits, the horizon and more. Reset sky layers restores the defaults without changing sound or navigation.

### Plan a night outside

![Tonight's sky for Denver, with the best hour and height curves](docs/images/tonight.jpg)

**Tonight** helps you choose what to look for from your home base. Each suggested target has a curve showing how high it stands from sunset to sunrise, with rise, set and peak viewing times. The best hour balances darkness, moonlight and how many targets are up.

### Fly through space

Visit **Earth** or the **Sun** and fly backward to watch it recede. Hold **S** until you reach a speed you like, press **C**, then let go. On a phone, tap **Cruise**, then the down arrow on the flight pad.

<img src="docs/images/flight-speed.jpg" alt="Cruising past the Milky Way with the speed in light-years per second" width="75%"> <img src="docs/images/flight-phone.jpg" alt="Cruise controls beside the flight pad on a phone" width="22%">

**Hold speed** is the default. Cruise holds your current speed through turns and keeps you flying forward or backward. From rest, you start forward at a speed based on the space around you.

For long trips between stars, choose **Settings → Flight → Cruise mode → Adaptive**. You'll speed up as you reach open space and slow down near objects. Only your choice of mode carries over to the next session.

- Drag to steer. Tap **W** or **S** to fly forward or backward, or use the up and down arrows on the flight pad.
- Adjust the slider from **0.2×** to **100×** as you fly. With **Hold speed**, going from **1×** to **2×** doubles your speed. The steps are finer at low speeds.
- Use **−** and **+** to move one step at a time. With the slider focused, arrow keys step through speeds and **Home** and **End** jump to the minimum and maximum.
- Tap **4×** on the flight pad to jump to **4×** from any other speed. Tap it again to return to **1×**.
- Tap **Stop** or press **C** or **Esc** to brake. Cruise stops automatically near a surface or at the edge of the flight area. Starting another flight or switching tabs also ends cruise.

#### Places to explore

- Take off from your home base and move freely in every direction. Fly at a few kilometers per second above a moon or thousands of light-years per second between galaxies.
- Visit eight planets and 20 moons, wrapped in maps made from photos of space probes. Moons cast shadows on their planets, clouds cast shadows on Earth, and cities light up at night.
- Get close to a black hole. Its gravity bends the light of everything behind it, so you see the far side of its disk above and below it, as in the film *Interstellar*.
- Circle a nebula and fly right through it. Nebulae are clouds with real depth, lit by the young stars inside them, so each side looks different.
- See the galaxies next door from any side, from the thin edge of the Sombrero to the arms of Andromeda, and fly between the thousands of stars of a globular cluster.
- Fly into another galaxy. From far away it is a glowing fog. Inside, the fog opens into single stars, and nebulae and clusters come up ahead and fall behind you.
- Meet the wild ones: neutron stars that sweep beams of light around, stars so close that they share one skin, black holes that eat their neighbor or tear a star apart, and jets longer than a galaxy.
- Dive through the Milky Way. Its disk has real depth, with dust lanes, glowing clouds and 45,000 single stars.

![The Orion Nebula from three sides](docs/images/nebula.jpg)

![The Andromeda Galaxy from three sides](docs/images/galaxy.jpg)

![Flying into the Andromeda Galaxy: above its disk, past a red nebula, and between its stars](docs/images/inside-galaxy.jpg)

![The Crab Pulsar, Cygnus X-1 next to its blue star, a black hole tearing a star apart, two stars that touch, the jets of SS 433, and two white dwarfs that send out ripples in space](docs/images/wild-space.jpg)

Try **Cygnus X-1** to see a black hole with a companion. The first double-click shows the pair. Double-click again to dive toward the black hole.

### Break the sky, then fix it

![The Skyeater swallowing stars in Orion](docs/images/skyeater.jpg)

Five weapons fire across any number of light years and hit whatever you aim at.

| Weapon | What it leaves behind |
| --- | --- |
| Skyeater | A black hole eats everything in its circle and collapses. That part of the sky stays empty. |
| Supernova torpedo | A nebula that you can visit |
| Gamma slicer | A long slit in the sky. The line turns, so fire when it fits. |
| Star twister | Swirled constellations |
| Genesis seed | A new star cluster |

Giant stars explode when they are hit, and set off every other giant within 70 light years. In Centaurus, one torpedo can start a chain of 17. **Restore the sky** brings everything back.

### Play for points

![Rocks falling toward Earth in the challenge Save Earth](docs/images/challenge.jpg)

**Challenges** in the weapons panel turns the arsenal into five short games. Each gives up to three stars, and your best results are kept in your browser.

| Challenge | Goal |
| --- | --- |
| Lights out in Orion | Seven stars, five Skyeaters. Three are enough. |
| Slice the Big Dipper | Cut out seven stars with a line that keeps turning |
| Chain reaction | Find the crowd of giant stars that makes the longest chain |
| Planet hunt | Find and eat the Sun, the Moon and seven planets in one minute |
| Save Earth | Shoot 22 falling rocks before three of them hit |

### Watch eclipses and other events

![The total eclipse of April 8, 2024, seen from Dallas](docs/images/eclipse.jpg)

**Events** finds eclipses, meteor showers, planets that meet and evenings full of planets, in any year. It tells you what your home base will see and lets you watch: the Moon covers the Sun, the sky darkens, the diamond ring flashes and the corona appears. A player with captions runs through hours in about a minute.

You can also jump to famous ones, such as the 2024 eclipse over Texas, the 2012 transit of Venus or the 1919 eclipse that made Einstein famous. Lunar and solar eclipses match NASA's published times to within about 10 seconds in the cases tested.

### Hear it

Press **Sound** or M. A low, uneasy drone fills space, with something groaning far away now and then. Every weapon has its own voice, from the pull and collapse of the Skyeater to the bells of new stars.

Fly close to a black hole and the abyss begins to throb. Tones fall without end, and a distant clock ticks faster the closer you get, because your own time slows down there. The drone is tuned to B flat, the note of the [sound waves around the black hole in the Perseus cluster](https://chandra.si.edu/sound/perseus.html), 55 octaves higher.

Sound is off until you turn it on. All of it is computed in the browser, there are no recordings.

### Take a tour

![Close to the black hole at the center of the galaxy, with a caption](docs/images/tour.jpg)

**Tours** flies you from place to place with short captions. Start with *Earth to the center of the galaxy*: past the Moon, the Sun and Neptune, through two nebulae, down to the black hole that everything turns around, and back out until the whole Milky Way fits on the screen. Pause whenever you want to look around, or skip ahead.

| Tour | Stops |
| --- | --- |
| Earth to the center of the galaxy | 10 |
| Grand tour of the planets | 9 |
| Worlds of ice and fire | 9 moons |
| The life of a star | 8, from a birthplace of stars to a black hole |
| The wild side of space | 12, from a pulsar to the first quasar |
| How far is far? | 8, from Earth to a black hole of 40 billion Suns |

### Visit the Space Station

![The International Space Station above the clouds](docs/images/station.jpg)

**Discover → Launch Live** shows SpaceX launch windows in local time and links to webcasts when listed. Try **Practice flight** for a simulated ascent. During a Starship launch, choose **Starship tracker → Start monitoring**. The tracker marks fresh vehicle positions as live and labels old readings.

**Discover → Earth weather** shows the current global cloud forecast. Choose **View Earth now** to see it in 3D. In **Settings → Earth in 3D**, you can switch back to the built-in clouds.

**Satellites** has shortcuts to the International Space Station, Tiangong, Hubble, Aqua and Envisat. Fly there and circle around them with Earth racing past below.

It also lists **when they pass over your home base** in the next ten days: at what time, how bright, and from where to where. Press *Watch* to see the whole pass in advance, or *Through a telescope* to follow the station up close.

![Thousands of Starlink satellites around Earth](docs/images/satellites.jpg)

Choose from 18 groups, including recent launches, weather satellites, Starlink, Amazon Leo, GPS and Galileo. Search within a group by name or NORAD number to follow one satellite. [See the field guide for launch, weather and satellite controls.](docs/field-guide.md#follow-a-launch)

### Point your phone at the sky

<img src="docs/images/point.jpg" alt="A phone that faces south, with Sirius in the middle" width="260">

Open the page on a phone, press **Point** and hold it up. The map turns with the phone and names what you face, by day too, and even through the ground. It corrects the compass for the magnetic field at your home base. If the sky is still off, drag it into place.

### Keep and share it

**Share** copies a link to the view and moment. Check your location before sharing. A map link with the horizon enabled includes your home base, and a telescope link from Earth includes the observing location. You can also export pictures up to 7680 × 4320 on supported devices, with or without names and lines.

The public GitHub Pages site uses [Cloudflare Web Analytics](docs/architecture.md#visitor-counts) for visits, page views and performance. Preferences and challenge scores stay in your browser.

## Getting around

The **corners** button beside Discover enters or exits fullscreen. The **crossed-out eye** hides the controls, including the speed display. Tap the sky or press **H** to bring them back. On phones without browser fullscreen, the corners button hides the controls and suggests adding the viewer to your home screen.

A mouse, a trackpad or the keyboard is enough on its own. Hold Shift to go faster and Option (Alt) to go slower. On a phone, drag with one finger and pinch with two. Tap **Date** next to the play button to set the date and time. For individual steps from seconds to years, use the sky map with your phone upright.

<img src="docs/images/phone.jpg" alt="The sky map, Saturn in flight and the star profile for Pollux on a phone" width="720">

| | On the map | In space |
| --- | --- | --- |
| Drag, or swipe with two fingers | Move the sky | Circle around a place, or look around |
| Mouse wheel or pinch | Zoom | Closer or farther |
| Shift + drag or swipe | | Slide sideways |
| Option + drag or swipe, right button | | Look around |
| Command + drag or swipe | Zoom (swipe) | Closer or farther |
| Double-click | Follow an object, or zoom in | Fly to an object |
| Right-click or touch and hold | Open shortcuts for the object or sky | Open shortcuts for the object or sky |
| W A S D | Move the sky | Fly |
| Arrow keys | Move the sky | Turn, or adjust speed when the cruise slider has focus |
| Home and End | | Select 0.2× or 100× when the cruise slider has focus |
| C | | Start or stop cruise |
| + and − | Zoom | Move closer or farther. During cruise, adjust speed. |
| R F and Q E | | Rise and sink, roll |

| Key | Action |
| --- | --- |
| ⌘K or Ctrl+K | Search Discover for tools, games or objects |
| `[` and `]` | Previous and next destination |
| G | Take off or land |
| Z | Fly up close to the selected object |
| Space | Play or pause time |
| X, and 1 to 5 | Fire and choose a weapon |
| I | Open Details for the selection |
| , | Open Settings |
| L | Toggle night mode |
| M | Sound on or off |
| N and B | Next and previous stop of a tour |
| H | Hide or show the panels |
| ? | Open or close Help |

On Windows and Linux, use Control in place of Command. If a wheel moves the view when it should zoom, change **Scrolling** in Settings.

### Help in the app

![The page about the game modes in the Help window](docs/images/help.jpg)

Press **?** or choose **Discover → Help** for keys and gestures, game modes, things to try and credits. The [field guide](docs/field-guide.md) has step-by-step examples for the Discover tools.

## Things to try

1. **Plan tonight.** Choose your city under *Home base on Earth*, open *Tonight* and click *Best hour*. Then click a planet to see where to look.
2. **Watch the Big Dipper bend.** Search for Ursa Major, choose *1,000 years/sec* and press play.
3. **See moon shadows on Jupiter.** Fly to Jupiter, choose *1 hr/sec* and press play.
4. **Listen to a black hole.** Turn the sound on, pick *Sagittarius A\** under *Places to visit* and move closer.
5. **Leave the galaxy.** Pick *Milky Way* under *Places to visit*, then move closer until you are inside it.
6. **Turn off the Sun.** Fly to it, press X, then look at what is left of Earth.
7. **Wave at the Space Station.** Open *Satellites*, watch the next pass, then go outside at that time.

## How real is it?

The star map uses Hipparcos positions, parallaxes and proper motions. It extrapolates motion in a straight line, so the distant future is approximate. Profiles use published distance estimates where available. A star’s position in flight can differ from the profile distance, especially when the parallax is uncertain or missing. The Moon, planets and their moons use orbits fitted to the Horizons system of NASA's Jet Propulsion Laboratory.

The viewer estimates satellite positions from [CelesTrak](https://celestrak.org) orbital elements and caches each group for a few hours. Accuracy falls as the elements age. High orbits and unfamiliar spacecraft shapes are approximate.

Some things are drawn for beauty. The map shows planets, galaxies and nebulae much larger than they look from Earth. The outside of the Milky Way, the smaller moons and places no probe has photographed come from formulas. So do neutron stars, close pairs of stars and jets: their sizes, distances and shapes follow measurements and models, but nobody has seen most of them up close. Fast ones turn in slow motion, because a pulsar that spins 716 times a second would only be a blur. The nebulae and clusters inside other galaxies are made up. Distances of many faint stars are only roughly known.

## Run it yourself

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
git clone https://github.com/bhbmaster/constellation-viewer.git
cd constellation-viewer
npm ci
npm run dev
```

Then open http://localhost:8000.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts a local server |
| `npm test` | Runs the tests |
| `npm run lint` | Checks the code style |
| `npm run build` | Builds the site into `dist/` |

It is plain JavaScript with WebGL 2, without a framework or a bundler. The [API reference](API.md) describes the code, and [scripts/README.md](scripts/README.md) explains how the star catalog, the moon orbits and the maps are made. It runs in Chrome and Edge 108, Firefox 101 and Safari 15.4 or newer. Without WebGL 2 you get a simpler map and no flight.

| Folder | Contents |
| --- | --- |
| `src/audio/` | The sound of space and of the weapons |
| `src/components/` | The sky map, its panels and the solar system |
| `src/features/` | Discover tools, games and simulations |
| `src/utils/` | Astronomy, time, vectors and input |
| `src/space/` | Flight, camera and weapons |
| `src/graphics/` | Drawing with WebGL |
| `src/data/` | Stars, orbits, distances and coastlines |
| `src/textures/` | Maps of planets and moons |

## Release a new version

Merging into `main` publishes the site.

1. Update `package.json` and `package-lock.json` together with `npm version --no-git-tag-version` followed by the new version number. Add an entry to [CHANGELOG.md](CHANGELOG.md).
2. Open a pull request. GitHub runs the tests and publishes nothing yet.
3. Merge it. The [deploy workflow](.github/workflows/deploy.yml) tests, builds and publishes the site. The [Actions tab](https://github.com/bhbmaster/constellation-viewer/actions) shows its progress.
4. Open the site and check the version at the bottom of the legend or in Help, for example `v3.0.0 (abc1234)`. The second part is the commit.
5. Tag the verified commit and publish the notes. Replace the example version and commit below.

   ```bash
   git fetch origin
   git tag -a v3.0.0 abc1234 -m "Constellation Viewer 3.0.0"
   git push origin v3.0.0
   gh release create v3.0.0 --verify-tag --title "3.0.0" --generate-notes
   ```

To undo a release, revert its pull request and merge the revert.

## Credits

- Stars and constellations: [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn, and the Hipparcos mission of ESA in the new reduction by Floor van Leeuwen
- Stellar profiles and planet discoveries from [XHIP](https://arxiv.org/abs/1108.4971) and the [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/docs/API_PS_columns.html)
- Orbits: NASA JPL
- Maps of the Sun and planets: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0
- Maps of the moons: NASA, JPL, Space Science Institute, Lunar and Planetary Institute, and the US Geological Survey
- Formulas: *Astronomical Algorithms* by Jean Meeus

[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) has the details. The code is under the [MIT License](LICENSE).

Questions and ideas are welcome in the [issues](https://github.com/bhbmaster/constellation-viewer/issues) or at [bhbmaster@gmail.com](mailto:bhbmaster@gmail.com). To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md).

Made by Kostia ([bhbmaster](https://github.com/bhbmaster)), vibe-coded with Claude and Cursor.
