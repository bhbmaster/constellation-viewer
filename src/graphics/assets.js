// Addresses of files that are fetched while the map runs. The build adds the version to them.
export const FAINT_STARS_URL = new URL('../data/faint-stars.bin', import.meta.url);
export const PROFILE_URLS = ['star', 'faint'].map(kind => new URL(`../data/${kind}-profiles.json`, import.meta.url));
