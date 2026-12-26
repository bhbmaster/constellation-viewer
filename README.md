# 🌟 Interactive Star Map & Constellation Viewer

**NOTE:** This was vibe-coded with Claude for version 1, and with Cursor for the later versions; see what the hype is about.

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-Live-brightgreen)](https://bhbmaster.github.io/constellation-viewer)
[![GitHub](https://img.shields.io/badge/GitHub-Repository-blue)](https://github.com/bhbmaster/constellation-viewer)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-green)](https://nodejs.org/)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES6%2B-yellow)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)

A modern, high-performance web application for exploring the night sky with real-time astronomical calculations, constellation visualization, and solar system object tracking.

## 🌐 Live Demo

**[Visit the live application →](https://bhbmaster.github.io/constellation-viewer)**

## ✨ Features

### 🌟 Core Functionality
- **All 88 Constellations** and 1,627 stars down to magnitude 5, plus 39,784 fainter ones that appear as you zoom in, based on the Hipparcos catalog
- **Real-time Solar System** with planets within 0.2° of NASA JPL's positions (best between 1800 and 2050)
- **Deep Sky Objects** including galaxies, nebulae, and star clusters from the Messier catalog
- **Black Holes** that bend the light around them as in the film Interstellar. Search for "black hole" to visit one
- **Interactive Navigation** with smooth panning, zooming, and object following
- **Flight through Space** in every direction, from your home base on Earth past planets, 20 moons and black holes to the outside of our galaxy
- **Orbits** of the planets and their moons, on the map and in space
- **Moving Stars**: play thousands of years per second and watch the constellations change shape (proper motion)
- **Sky Weapons**: eat, blow up, slice, twist or seed parts of the sky, then restore it
- **Home Base**: choose a city, your location or any spot on Earth to take off from, and see its horizon
- **Time Controls** with playback speeds from 1 second/second to 10,000 years/second
- **Search Functionality** to quickly find stars, planets, and deep sky objects

### 🚀 Performance Optimizations
- **WebGL 2 Rendering** that lowers its resolution on slow graphics hardware, with a simple fallback where WebGL 2 is missing
- **Mobile Support** with touch gestures and responsive design
- **Accessibility** with keyboard navigation and high contrast support

### 🎨 User Experience
- **Rich Graphics** with a Milky Way, glowing stars, planets with real phases, galaxies and nebulae
- **Modern UI** with dark glass panels
- **Object Details** when you click a star, planet or deep sky object
- **Help System** with comprehensive keyboard shortcuts and navigation guide

## 🚀 Quick Start

### Prerequisites
- Modern web browser with ES6 module support
- Node.js 20+ (for development)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/bhbmaster/constellation-viewer.git
   cd constellation-viewer
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start development server**
   ```bash
   npm run dev
   # or
   ./scripts/dev.sh
   ```

4. **Open your browser**
   Navigate to http://localhost:8000

## 🛠 Development

### Available Scripts

```bash
# Development
npm run dev          # Start development server
npm run serve        # Alternative development server

# Building
npm run build        # Build for production
npm run clean        # Clean build directory

# Testing
npm test             # Run test suite
npm run test:watch   # Run tests in watch mode
npm run test:coverage # Run tests with coverage

# Code Quality
npm run lint         # Run ESLint
npm run lint:fix     # Fix ESLint issues
```

### Project Structure

```
constellation-viewer/
├── src/                    # Source code
│   ├── components/         # Map, solar system and search
│   │   ├── StarMap.js     # Main rendering engine
│   │   ├── SolarSystem.js # Solar system calculations
│   │   ├── ObjectSearch.js # Search functionality
│   │   ├── SearchBox.js   # Search box behavior
│   │   ├── Places.js      # Menu of places to visit
│   │   ├── WeaponPanel.js # Weapon controls
│   │   └── HomeBase.js    # Home base on Earth
│   ├── space/             # Flight through space
│   │   ├── SpaceView.js   # Controls, travel and labels
│   │   ├── Arsenal.js     # Weapons and their damage
│   │   └── SpaceCamera.js # Free camera
│   ├── data/              # Astronomical data
│   │   ├── ConstellationData.js # Stars and deep sky objects
│   │   ├── SkyCatalog.js  # Generated star catalog
│   │   ├── faint-stars.bin # Generated faint stars
│   │   ├── StarMotion.js  # Movement of the stars
│   │   ├── MoonOrbits.js  # Generated moon orbits
│   │   ├── Distances.js   # Distances of deep sky objects
│   │   └── Earth.js       # Coastlines and cities
│   ├── graphics/          # WebGL drawing
│   │   ├── SkyRenderer.js # Draws the sky
│   │   ├── SpaceRenderer.js # Draws the view in space
│   │   ├── BodyRenderer.js # Draws planets, moons and orbits
│   │   ├── shaders.js, bodyShaders.js, weaponShaders.js # GPU programs
│   │   ├── sizes.js       # Object sizes on screen
│   │   └── assets.js      # Addresses of fetched files
│   ├── utils/             # Utility functions
│   │   ├── Constants.js   # Configuration constants
│   │   ├── CoordinateUtils.js # Coordinate transformations
│   │   ├── MathUtils.js   # Mathematical utilities
│   │   └── TimeUtils.js   # Time manipulation
│   ├── tests/             # Test files
│   ├── styles/            # CSS styles
│   ├── index.html         # Main HTML file
│   └── main.js           # Application entry point
├── scripts/               # Development scripts
├── dist/                  # Build output
└── .github/workflows/     # CI/CD pipelines
```

## 🧪 Testing

The project includes a comprehensive test suite using Jest:

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Generate coverage report
npm run test:coverage
```

Solar system positions are checked against NASA JPL Horizons.

## 🚢 Releasing a New Version

Merging into `main` publishes the site. There is no separate release step.

1. Change `version` in `package.json` and add an entry to `CHANGELOG.md`.
2. Open a pull request. GitHub runs the tests but publishes nothing.
3. Merge it. `.github/workflows/deploy.yml` tests, builds `dist/` and sends it to GitHub Pages.
4. Watch the run in the [Actions tab](https://github.com/bhbmaster/constellation-viewer/actions).
5. Open the site and check the version at the bottom of the legend, for example `v2.2.0 (abc1234)`. The second part is the commit.

Browsers may keep the old page for up to 10 minutes. Reload to check for a newer one.

To publish `main` again without a change, open the "Deploy to GitHub Pages" workflow in the Actions tab and choose **Run workflow**. To undo a release, revert its pull request and merge the revert.

## 📚 Documentation

- **[API Documentation](API.md)** - Complete API reference
- **[Changelog](CHANGELOG.md)** - Version history and changes
- **[Project Summary](PROJECT_SUMMARY.md)** - Detailed feature overview
- **[Scripts Guide](scripts/README.md)** - Development script documentation

## 🔧 Configuration

### Customization
- **Constants**: Modify `src/utils/Constants.js` for configuration
- **Styling**: Update `src/styles/main.css` for visual changes
- **Data**: Add deep sky objects in `src/data/ConstellationData.js`. Change the star limit in `scripts/build-catalog.mjs` and run `node scripts/build-catalog.mjs`. `node scripts/build-moons.mjs` fits the moon orbits again

## 🌍 Browser Support

- **Chrome** and **Edge**: 108+
- **Firefox**: 101+
- **Safari**: 15.4+

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Guidelines
- Follow ES6+ standards
- Write tests for new features
- Update documentation
- Follow the existing code style

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- **[d3-celestial](https://github.com/ofrohn/d3-celestial)** by Olaf Frohn for star and constellation data based on the Hipparcos Catalog ([license](THIRD_PARTY_NOTICES.md))
- **ESA Hipparcos mission**, new reduction by Floor van Leeuwen (2007), for the motions and distances of the stars
- **NASA JPL** for planetary orbits, and Horizons for the moons
- **Messier Catalog** for deep sky object data
- **Astronomical Algorithms** by Jean Meeus
- **Open source community** for inspiration and tools

## 📞 Support

- **Issues**: [GitHub Issues](https://github.com/bhbmaster/constellation-viewer/issues)
- **Discussions**: [GitHub Discussions](https://github.com/bhbmaster/constellation-viewer/discussions)
- **Email**: [bhbmaster@gmail.com](mailto:bhbmaster@gmail.com)

## 🗺 Roadmap

- [ ] Offline support
- [ ] Plugin system
- [ ] Internationalization
- [ ] Advanced search filters

---

**Made with ❤️ and JavaScript by [bhbmaster](https://github.com/bhbmaster)**
