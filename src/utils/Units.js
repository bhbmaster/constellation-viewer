// Distances in space. The space view measures everything in astronomical units (AU).
export const KM = 1 / 149597870.7; // one kilometre in AU
export const LIGHT_YEAR = 63241.077;
export const PARSEC = 206264.806;
const LIGHT_SPEED = 299792.458 * KM; // AU per second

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

/** Write a speed in AU per second */
export function formatSpeed(speed) {
    const times = speed / LIGHT_SPEED;
    const text = `${formatDistance(speed)} per second`;
    if (times < 1.5) return text;
    const factor = times < 1e6 ? rounded(times) : times.toExponential(0).replace('e+', ' × 10^');
    return `${text}\n${factor} times the speed of light`;
}
