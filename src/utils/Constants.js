// Application constants
export const CONSTANTS = {
    CANVAS: {
        BACKGROUND_COLOR: '#000011',
        GRID_COLOR: '#334455',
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
        DOUBLE_CLICK_TIME: 350, // ms
        ZOOM_MIN: 0.5,
        ZOOM_MAX: 20,
        ZOOM_STEP: 1.1
    },
    TIME: {
        J2000_JD: 2451545.0,
        UNIX_EPOCH_JD: 2440587.5,
        MS_PER_DAY: 86400000,
        // Range that the date input can show
        MIN: Date.UTC(1000, 0, 2),
        MAX: Date.UTC(9999, 11, 30)
    },
    COLORS: {
        DEEP_SKY: {
            GALAXY: '#FF6B6B',
            NEBULA: '#4ECDC4',
            GLOBULAR: '#FFE66D',
            OPEN: '#A8E6CF',
            DARK: '#666666'
        },
        UI: {
            CONSTELLATION_LINE: '#444488',
            CONSTELLATION_NAME: '#8888CC',
            STAR_NAME: '#CCCCCC',
            GRID_LABEL: '#667788'
        }
    }
};
