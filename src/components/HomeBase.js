// The spot on Earth that the sky is seen from and that flights start from
import { CITIES } from '../data/Earth.js';

const STORAGE_KEY = 'homeBase';
const HERE = 'here';
const CUSTOM = 'custom';

const isPlace = place => Number.isFinite(place?.latitude) && Math.abs(place.latitude) <= 90 &&
    Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180 && typeof place.name === 'string';

/** Write a position like 40.7° N, 74.0° W */
export function formatPlace({ latitude, longitude }) {
    return `${Math.abs(latitude).toFixed(1)}° ${latitude < 0 ? 'S' : 'N'}, ${Math.abs(longitude).toFixed(1)}° ${longitude < 0 ? 'W' : 'E'}`;
}

/** The last chosen place, otherwise a city in the time zone of this device */
export function loadHomeBase() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        if (isPlace(saved)) return saved;
    } catch {
        // Storage can be blocked or hold something else
    }
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    return CITIES.find(city => city.zone === timeZone) ?? CITIES.find(city => city.name === 'London');
}

/**
 * Connect the home base menu to the map
 * @param {StarMap} starMap - Map with setHomeBase
 */
export function setupHomeBase(starMap) {
    const menu = document.getElementById('homeSelect');
    if (!menu) return;
    const addOption = (value, text) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = text;
        menu.append(option);
        return option;
    };
    const custom = addOption(CUSTOM, '');
    addOption(HERE, 'Use my location');
    for (const { name } of CITIES) addOption(name, name);

    const show = (place) => {
        const listed = CITIES.some(city => city.name === place.name);
        custom.hidden = listed;
        custom.textContent = listed ? '' : place.name;
        menu.value = listed ? place.name : CUSTOM;
    };
    starMap.onHomeBase = (place, isKept = true) => {
        show(place);
        if (!isKept) return;
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(place));
        } catch {
            // The choice then lasts until the page closes
        }
    };
    show(starMap.homeBase);

    menu.addEventListener('change', () => {
        const { value } = menu;
        menu.blur();
        if (value !== HERE) {
            const city = CITIES.find(({ name }) => name === value);
            if (city) starMap.setHomeBase(city);
            return;
        }
        show(starMap.homeBase); // until the browser answers
        navigator.geolocation?.getCurrentPosition(({ coords }) => {
            starMap.setHomeBase({ name: 'My location', latitude: coords.latitude, longitude: coords.longitude });
        }, () => starMap.showNotice('Your location is not available. Pick a city instead.'));
    });
}
