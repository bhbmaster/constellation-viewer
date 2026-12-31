// Main entry point for the Interactive Star Map
import { StarMap } from './components/StarMap.js';
import { setupChallenges } from './components/Challenges.js';
import { setupHomeBase } from './components/HomeBase.js';
import { Explore } from './components/Explore.js';
import { setupEvents } from './components/Events.js';
import { keepPanelsApart } from './components/PanelRoom.js';
import { Player } from './components/Player.js';
import { setupPointing } from './components/PointPhone.js';
import { setupHelp } from './components/Help.js';
import { setupPlaces } from './components/Places.js';
import { setupSatellites } from './components/SatellitePanel.js';
import { setupProfile } from './components/Profile.js';
import { setupSearch } from './components/SearchBox.js';
import { setupShare } from './components/Share.js';
import { setupSound } from './audio/Sound.js';
import { setupTonight } from './components/Tonight.js';
import { setupTours } from './components/Tours.js';
import { setupWeapons } from './components/WeaponPanel.js';
import { setupDiscover } from './features/Discover.js';
import { setupStars } from './features/Stars.js';
import { setupScale } from './features/Scale.js';
import { setupWorlds } from './features/Worlds.js';
import { setupComets } from './features/Comets.js';
import { setupFlyby } from './features/Flyby.js';
import { setupEclipseLab } from './features/EclipseLab.js';
import { setupOrrery } from './features/Orrery.js';
import { setupCloserSky } from './features/CloserSky.js';
import { setupMissions } from './features/Missions.js';
import { setupLaunchLive } from './features/LaunchLive.js';
import { setupWeather } from './features/EarthWeather.js';
import { setupGravity } from './features/Gravity.js';
import { setupTravel } from './features/Travel.js';
import { setupObservatory } from './features/Observatory.js';
import { setupOptics } from './features/Optics.js';
import { setupCinema } from './features/Cinema.js';
import { setupGames } from './features/Games.js';
import { setupOffline } from './features/Offline.js';

function showError(message) {
    const box = document.createElement('div');
    box.className = 'error-message';
    box.setAttribute('role', 'alert');
    box.textContent = message;
    document.body.appendChild(box);
}

// The page reloads itself this way when it was older than the files on the server (see scripts/build.mjs)
if (/fresh/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);

try {
    keepPanelsApart(); // first, because panels cover most of a small screen
    const starMap = new StarMap();
    setupProfile(starMap);
    setupSearch(starMap);
    setupPlaces(starMap);
    setupHomeBase(starMap);
    setupWeapons(starMap);
    const explore = new Explore(starMap);
    const player = new Player(starMap, () => explore.openById('photo'));
    setupTonight(starMap, explore);
    setupEvents(starMap, explore, player);
    setupTours(starMap, explore, player);
    setupSatellites(starMap, explore, player);
    setupPointing(starMap, explore);
    const challenges = setupChallenges(starMap, explore);
    setupShare(starMap, explore);
    starMap.sound = setupSound(starMap, explore, player, challenges);
    setupHelp(starMap, explore, player, challenges);
    setupDiscover(starMap, explore, player, challenges, [
        setupCloserSky, setupOrrery, setupEclipseLab, setupFlyby, setupObservatory, setupStars, setupWorlds, setupComets, setupScale, setupOptics,
        setupTravel, setupLaunchLive, setupMissions, setupWeather, setupGames, setupGravity, setupOffline, setupCinema
    ]);
    Object.assign(window, { starMap, player, challenges }); // handy in the browser console
} catch (error) {
    console.error('Failed to initialize star map:', error);
    showError('Failed to load star map. Please refresh the page.');
}
