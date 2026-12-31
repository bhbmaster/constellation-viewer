# Third-party notices

## d3-celestial

`src/data/SkyCatalog.js` and `src/data/faint-stars.bin` contain data derived from [d3-celestial](https://github.com/ofrohn/d3-celestial).

Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Object profiles

The two profile tables use Hipparcos IDs ordered by d3-celestial as credited above. The data snapshot was retrieved on 2026-12-26.

- Stellar measurements and classifications from Anderson & Francis (2012), [XHIP, An Extended Hipparcos Compilation](https://arxiv.org/abs/1108.4971), via [VizieR V/137D](https://cdsarc.cds.unistra.fr/viz-bin/cat/V/137D), CDS, Strasbourg, France.
- Planet discoveries and host parameters from the [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/docs/API_PS_columns.html), Planetary Systems Composite Parameters table. The archive is operated by Caltech under contract with NASA through the Exoplanet Exploration Program.
- Color temperatures use the relation in [Ballesteros (2012)](https://arxiv.org/abs/1201.1809). Derived radii use the Stefan–Boltzmann law with a solar effective temperature of 5,772 K.
- Sirius A parameters from [Bond et al. (2017), section 9](https://arxiv.org/abs/1703.10625). Moon discovery credits from [JPL](https://ssd.jpl.nasa.gov/sats/discovery.html).

## Hipparcos

Motions and parallaxes of the stars in `src/data/SkyCatalog.js` and `src/data/faint-stars.bin` come from the Hipparcos mission of the European Space Agency, in the new reduction by F. van Leeuwen (2007, A&A 474, 653), read from the ESA Gaia archive.

## NASA JPL Horizons

`src/data/MoonOrbits.js` and `src/data/EphemerisTerms.js` are fitted to positions from [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/). The orbits of the planets in `src/utils/Orbits.js` come from [Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html) by E. M. Standish and J. G. Williams, tables 1 and 2.

## Discover

- The Closer night sky illustration of the Pleiades in `CloserDeepSky.js` uses relative positions and magnitudes from the bundled `SkyCatalog.js` and `faint-stars.bin` star catalogs. The other extended objects and mountain landscape are procedural illustrations. The planets and moons use the maps credited below.
- Launch schedules and webcast links use [The Space Devs’ Launch Library 2](https://thespacedevs.com/llapi). The experimental Starship tracker checks the [SpaceX public feed](https://content.spacex.com/cms-assets/starship_tracker_public.json) and [StarDash](https://stardash.live/). Practice flight is fictional.
- Satellite orbital elements come from [CelesTrak](https://celestrak.org/NORAD/elements/). Dimensions for the illustrative models use [NASA’s Aqua description](https://science.nasa.gov/mission/aqua/about-aqua-spacecraft-and-instruments/) and [ESA’s Envisat facts](https://www.esa.int/articles/about-us/directorates/earth-observation-programmes/envisat-fast-facts).
- Cloud coverage is adapted from [GDPS global forecasts](https://eccc-msc.github.io/open-data/en/msc-data/nwp_gdps/readme_gdps-geomet/). Contains information licenced under the [Data Server End-use Licence of Environment and Climate Change Canada](https://eccc-msc.github.io/open-data/en/licence/).
- `WorldsData.js` uses the [NASA Exoplanet Archive composite parameters](https://exoplanetarchive.ipac.caltech.edu/docs/pscp_about.html) snapshot dated 2026-12-31. Habitable zone estimates use the one-Earth-mass model in [Kopparapu et al. (2014), Table 1](https://arxiv.org/abs/1404.5292). Planet surfaces are illustrations.
- `CometsData.js` and the spacecraft tracks in `MissionsData.js` use [JPL Horizons vectors](https://ssd-api.jpl.nasa.gov/doc/horizons.html). The Mars tracks use NASA waypoint records for [Perseverance](https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json) and [Curiosity](https://mars.nasa.gov/mmgis-maps/MSL/Layers/json/MSL_waypoints.json).
- The Apollo diagrams illustrate milestones from NASA’s [Apollo 11](https://www.nasa.gov/mission/apollo-11/), [Apollo 13](https://www.nasa.gov/mission/apollo-13/) and [Apollo 17](https://www.nasa.gov/mission/apollo-17/) missions. Size comparisons use [JPL planetary parameters](https://ssd.jpl.nasa.gov/planets/phys_par.html), the Sirius A reference above and the [Betelgeuse radius estimate](https://arxiv.org/abs/2006.09837).

## Time zones

The places in `src/data/Zones.js` come from `zone.tab` in the [IANA time zone database](https://www.iana.org/time-zones), which is in the public domain.

## Maps of the Sun, planets and moons

The pictures in `src/textures/` are smaller copies of the maps below. They were changed: colors and contrast were corrected, some maps were turned so that longitude 0 is in the middle, parts that no spacecraft has seen were filled in, and all were made smaller and saved as WebP. `scripts/maps.mjs` does this.

### Solar System Scope

Sun, Mercury, Venus, Earth (day, night and clouds), our Moon, Mars, Jupiter, Saturn, its rings, Uranus and Neptune: textures by [Solar System Scope](https://www.solarsystemscope.com/textures/) (INOVE), based on NASA data, licensed under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). The originals were taken from [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Solar_System_Scope), where their names start with `Solarsystemscope_texture`.

### NASA

Enceladus, Tethys, Dione, Rhea and Iapetus: global color maps from the Cassini mission, credit NASA / JPL-Caltech / Space Science Institute / Lunar and Planetary Institute, in the public domain. The originals were taken from Wikimedia Commons (`Enceladus_Color_Map.jpg` and so on).

### US Geological Survey

These maps come from the USGS Astrogeology Science Center, which lists them without restrictions on use:

- Io: [Galileo SSI / Voyager Color Merged Global Mosaic 1km](https://astrogeology.usgs.gov/search/map/io_galileo_ssi_voyager_color_merged_global_mosaic_1km)
- Europa: [Voyager - Galileo SSI Global Mosaic 500m](https://astrogeology.usgs.gov/search/map/europa_voyager_galileo_ssi_global_mosaic_500m)
- Ganymede: [Voyager - Galileo SSI Color Global Mosaic 1.4km](https://astrogeology.usgs.gov/search/map/ganymede_voyager_galileo_ssi_color_global_mosaic_1_4km)
- Callisto: [Galileo/Voyager Global Mosaic 1km](https://astrogeology.usgs.gov/search/map/callisto_galileo_voyager_global_mosaic_1km)
- Titan: [Cassini ISS Global Mosaic 4005m](https://astrogeology.usgs.gov/search/map/titan_cassini_iss_global_mosaic_4005m), PIA19658, NASA / JPL-Caltech / Space Science Institute / USGS
- Triton: [Voyager 2 Global Color Mosaic 600m](https://astrogeology.usgs.gov/search/map/triton_voyager_2_global_color_mosaic_600m), PIA18668, NASA / JPL-Caltech / Lunar and Planetary Institute

NASA and the USGS do not endorse this project.
