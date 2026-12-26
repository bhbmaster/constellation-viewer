// Time calculation utilities
import { CONSTANTS } from './Constants.js';

const formatters = new Map();

/** Creating an Intl formatter is slow and playback needs one per frame, so keep them. */
function getPartsFormatter(timezone) {
    if (!formatters.has(timezone)) {
        formatters.set(timezone, new Intl.DateTimeFormat('en-US', {
            timeZone: timezone === 'local' ? undefined : timezone,
            hourCycle: 'h23',
            year: 'numeric', month: 'numeric', day: 'numeric',
            hour: 'numeric', minute: 'numeric', second: 'numeric'
        }));
    }
    return formatters.get(timezone);
}

const pad = (value, length = 2) => String(value).padStart(length, '0');

/** Like Date.UTC, which takes the years below 100 for those of the 20th century */
const toUTC = ({ year, month, day, hour, minute, second }) =>
    new Date(0).setUTCFullYear(year, month - 1, day) + ((hour * 60 + minute) * 60 + second) * 1000;

export class TimeUtils {
    /**
     * Calculate Julian Day Number. Depends only on the instant, not on the computer's timezone.
     * @param {Date} date - Date object
     * @returns {number} Julian Day Number
     */
    static getJulianDay(date) {
        return date.getTime() / CONSTANTS.TIME.MS_PER_DAY + CONSTANTS.TIME.UNIX_EPOCH_JD;
    }

    /**
     * Calculate days since J2000.0
     * @param {Date} date - Date object
     * @returns {number} Days since J2000.0
     */
    static getDaysSinceJ2000(date) {
        return this.getJulianDay(date) - CONSTANTS.TIME.J2000_JD;
    }

    /** Whether this browser knows a timezone. Older ones miss new names, such as Europe/Kyiv. */
    static knowsZone(timezone) {
        try {
            return Boolean(timezone && getPartsFormatter(timezone));
        } catch {
            return false;
        }
    }

    /**
     * Read the calendar date and clock time shown in a timezone
     * @param {Date} date - Date object
     * @param {string} timezone - 'local' or an IANA timezone such as 'Asia/Tokyo'
     * @returns {Object} {year, month (1-12), day, hour, minute, second}
     */
    static getZonedParts(date, timezone = 'local') {
        const parts = {};
        for (const { type, value } of getPartsFormatter(timezone).formatToParts(date)) {
            if (type !== 'literal') parts[type] = Number(value);
        }
        return parts;
    }

    /**
     * Find the instant at which clocks in a timezone show the given date and time
     * @param {Object} parts - {year, month (1-12), day, hour, minute, second}
     * @param {string} timezone - 'local' or an IANA timezone
     * @returns {Date} The matching instant
     */
    static fromZonedParts(parts, timezone = 'local') {
        const wanted = toUTC(parts);
        let guess = wanted;
        // The offset depends on the instant we are looking for, so correct the guess twice.
        // The second pass only matters close to a daylight saving change.
        for (let i = 0; i < 2; i++) {
            guess += wanted - toUTC(this.getZonedParts(new Date(guess), timezone));
        }
        return new Date(guess);
    }

    /**
     * Values for the date and time inputs
     * @param {Date} date - Date object
     * @param {string} timezone - 'local' or an IANA timezone
     * @returns {Object} {date: 'YYYY-MM-DD', time: 'HH:MM:SS'}
     */
    static toInputValues(date, timezone = 'local') {
        const p = this.getZonedParts(date, timezone);
        return {
            date: `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`,
            time: `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`
        };
    }

    /**
     * Read the date and time inputs back into an instant
     * @param {string} dateValue - 'YYYY-MM-DD'
     * @param {string} timeValue - 'HH:MM' or 'HH:MM:SS'
     * @param {string} timezone - 'local' or an IANA timezone
     * @returns {Date|null} The instant, or null when a field is empty or incomplete
     */
    static fromInputValues(dateValue, timeValue, timezone = 'local') {
        const d = /^(\d{4,6})-(\d{2})-(\d{2})$/.exec(dateValue);
        const t = /^(\d{2}):(\d{2})(?::(\d{2}))?/.exec(timeValue);
        if (!d || !t) return null;
        return this.clamp(this.fromZonedParts({
            year: Number(d[1]), month: Number(d[2]), day: Number(d[3]),
            hour: Number(t[1]), minute: Number(t[2]), second: Number(t[3] ?? 0)
        }, timezone));
    }

    /**
     * Step a date by a calendar unit. Jan 31 plus one month is the last day of February.
     * @param {Date} date - Starting date
     * @param {string} unit - 'second', 'minute', 'hour', 'day', 'month' or 'year'
     * @param {number} amount - How many units, negative to go back
     * @param {string} timezone - Timezone whose calendar is used
     * @returns {Date} New date
     */
    static shift(date, unit, amount, timezone = 'local') {
        const fixed = { second: 1000, minute: 60000, hour: 3600000 }[unit];
        if (fixed) return this.clamp(new Date(date.getTime() + amount * fixed));

        const parts = this.getZonedParts(date, timezone);
        if (unit === 'day') {
            parts.day += amount;
        } else {
            const months = parts.year * 12 + parts.month - 1 + amount * (unit === 'year' ? 12 : 1);
            parts.year = Math.floor(months / 12);
            parts.month = months - parts.year * 12 + 1;
            const daysInMonth = new Date(Date.UTC(parts.year, parts.month, 0)).getUTCDate();
            parts.day = Math.min(parts.day, daysInMonth);
        }
        return this.clamp(this.fromZonedParts(parts, timezone));
    }

    /**
     * Keep a date inside the supported range
     * @param {Date} date - Date object
     * @returns {Date} Date within range
     */
    static clamp(date) {
        return new Date(Math.max(CONSTANTS.TIME.MIN, Math.min(CONSTANTS.TIME.MAX, date.getTime())));
    }

    /**
     * Format time for display
     * @param {Date} date - Date object
     * @param {string} timezone - Timezone identifier
     * @returns {string} Formatted time string
     */
    static formatTime(date, timezone = 'local') {
        if (!this.isValidDate(date)) return 'Invalid date';
        if (timezone === 'UTC') {
            return date.toISOString().replace('T', ' ').split('.')[0] + ' UTC';
        }
        if (timezone === 'local') return date.toLocaleString();
        try {
            return `${date.toLocaleString(undefined, { timeZone: timezone })} (${timezone})`;
        } catch {
            // Unknown timezone name
            return date.toLocaleString();
        }
    }

    /**
     * Validate date object
     * @param {any} date - Date to validate
     * @returns {boolean} True if valid date
     */
    static isValidDate(date) {
        return date instanceof Date && !isNaN(date.getTime());
    }
}
