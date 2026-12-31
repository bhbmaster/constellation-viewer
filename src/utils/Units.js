// Distances in space. The space view measures everything in astronomical units (AU).
export const KM = 1 / 149597870.7; // one kilometre in AU
export const LIGHT_YEAR = 63241.077;
export const PARSEC = 206264.806;
export const LIGHT_KM_S = 299792.458;
export const KM_PER_MILE = 1.609344;
const LIGHT_SPEED = LIGHT_KM_S * KM; // AU per second

const rounded = (value) => {
    const digits = value < 10 ? 1 : 0;
    return value.toLocaleString('en-US', { maximumFractionDigits: digits });
};

/** Write a distance in AU with the unit that suits its size */
export function formatDistance(au) {
    const km = au / KM;
    const years = au / LIGHT_YEAR;
    if (km < 1) return `${Math.round(km * 1000)} m`;
    if (km < 1e6) return `${rounded(km)} km`;
    if (au < 1) return `${rounded(km / 1e6)} million km`;
    if (years < 0.1) return `${rounded(au)} AU`;
    if (years < 1e6) return `${rounded(years)} light years`;
    if (years < 1e9) return `${rounded(years / 1e6)} million light years`;
    return `${rounded(years / 1e9)} billion light years`;
}

// Cache the formatters for animation frames. Their standard notation keeps
// large light-speed multiples in full even beyond Number.toString's cutoff.
const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** HUD strings for camera speed in AU/s. `light` is a unitless multiple of c. */
export function flightSpeed(speed, units = 'metric') {
    if (!Number.isFinite(speed) || speed < 0) return { value: '—', unit: '', light: '' };
    const times = speed / LIGHT_SPEED;
    const light = times < 0.001 || !Number.isFinite(times) ? '' : (times < 1000 ? decimal : integer).format(times);
    const reading = (amount, unit) => ({
        value: amount > 0 && amount < 0.001 ? '<0.001' : decimal.format(amount),
        unit, light
    });

    const years = speed / LIGHT_YEAR;
    if (years >= 1e9) return reading(years / 1e9, 'Gly/s');
    if (years >= 1e6) return reading(years / 1e6, 'Mly/s');
    if (years >= 0.1) return reading(years, 'ly/s');
    if (speed >= 0.01) return reading(speed, 'AU/s');

    const km = speed / KM;
    const imperial = units === 'imperial';
    if (km < 0.01) return imperial ? reading(km * 1000 / 0.3048, 'ft/s') : reading(km * 1000, 'm/s');
    const distance = imperial ? km / KM_PER_MILE : km;
    if (km < 1) return reading(distance * 3600, imperial ? 'mph' : 'km/h');
    return reading(distance, imperial ? 'mi/s' : 'km/s');
}

/** The space status panel gives the same reading with the light-speed comparison spelled out. */
export function formatSpeed(speed, units) {
    const { value, unit, light } = flightSpeed(speed, units);
    const text = unit ? `${value} ${unit}` : value;
    if (!light) return text;
    const comparison = light === '1' ? 'The speed of light' : `${light} times the speed of light`;
    return `${text}\n${comparison}`;
}
