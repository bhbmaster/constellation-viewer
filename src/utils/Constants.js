// Legacy flight links and recordings used this lens before angles were adjustable.
export const DEFAULT_FLIGHT_FOV = 55.5;
export const validFlightFov = angle => Number.isFinite(angle) && angle >= 20 && angle <= 110 && Number.isInteger(angle * 2);

// Application constants
export const CONSTANTS = {
    CANVAS: {
        BACKGROUND_COLOR: '#000011',
        GRID_COLOR: 'rgba(110, 150, 230, 0.16)',
        GRID_LINE_WIDTH: 0.8,
        CURSOR: 'crosshair'
    },
    STARS: {
        // Faintest star that gets a name at zoom 1. Zooming in reveals fainter names.
        LABEL_MAGNITUDE: 2
    },
    PROJECTION: {
        // Radius of the visible hemisphere at zoom 1, as a fraction of the smaller screen side
        BASE_SCALE: 0.45
    },
    INTERACTION: {
        MAX_CLICK_DISTANCE: 25, // px
        DRAG_THRESHOLD: 5, // px of movement before a press counts as a drag
        TOUCH_THRESHOLD: 10, // px, because a finger rolls a little during a tap
        DOUBLE_CLICK_TIME: 350, // ms
        ZOOM_MIN: 0.5,
        ZOOM_MAX: 80,
        ZOOM_STEP: 1.1
    },
    TIME: {
        J2000_JD: 2451545.0,
        UNIX_EPOCH_JD: 2440587.5,
        MS_PER_DAY: 86400000,
        // The upper end is far enough to see the constellations change shape
        MIN: Date.UTC(1000, 0, 2),
        MAX: Date.UTC(200000, 11, 30)
    },
    COLORS: {
        DEEP_SKY: {
            GALAXY: '#FF6B6B',
            NEBULA: '#4ECDC4',
            GLOBULAR: '#FFE66D',
            OPEN: '#A8E6CF',
            DARK: '#8a7f78',
            BLACKHOLE: '#FFB060',
            PULSAR: '#8FB8FF',
            BINARY: '#FFD27A',
            SPINNER: '#9FD0FF'
        },
        UI: {
            CONSTELLATION_LINE: '#6f8fe8',
            CONSTELLATION_NAME: '#9fb2f5',
            STAR_NAME: '#dfe6fa',
            GRID_LABEL: '#5c7199'
        }
    }
};
