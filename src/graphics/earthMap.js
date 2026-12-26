// Paints the simple map of Earth into an image for the planet shader.
// Red: land, green: dry land, blue: city lights.
import { CITIES, DESERTS, LAKES, LAND } from '../data/Earth.js';

const WIDTH = 2048;
const HEIGHT = 1024;
// Crowded regions beyond the listed cities: [longitude, latitude, spread in degrees, number of lights]
const CROWDS = [
    [8, 49, 9, 260], [-1.5, 52.5, 2, 50], [12.5, 43, 4, 60], [30, 53, 13, 120], [-80, 39, 9, 260], [-95, 36, 9, 120], [-119, 36, 3, 50],
    [78, 23, 9, 260], [90, 24, 3, 60], [115, 32, 8, 260], [137, 35.5, 3, 80], [127.5, 36.5, 1.5, 40], [110, -7, 4, 60], [31, 29, 2, 50],
    [-46, -22, 5, 90], [-99, 20, 4, 50], [5, 8, 5, 60], [28, -27, 3, 30], [50, 29, 7, 60], [102, 12, 6, 60], [-60, -34, 4, 30], [146, -36, 5, 30]
];

export function paintEarth() {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d');
    const x = longitude => (longitude + 180) / 360 * WIDTH;
    const y = latitude => (90 - latitude) / 180 * HEIGHT;
    const fill = (outline, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        outline.forEach(([longitude, latitude]) => ctx.lineTo(x(longitude), y(latitude)));
        ctx.fill();
    };
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    LAND.forEach(outline => fill(outline, '#f00'));
    LAKES.forEach(outline => fill(outline, '#000'));

    // From here on add to one colour channel at a time
    ctx.globalCompositeOperation = 'lighter';
    const spot = (longitude, latitude, width, height, color) => {
        ctx.save();
        ctx.translate(x(longitude), y(latitude));
        ctx.scale(width / 360 * WIDTH, height / 180 * HEIGHT);
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        glow.addColorStop(0, color);
        glow.addColorStop(0.5, color.replace(/[\d.]+\)$/, '0.6)'));
        glow.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
        ctx.fillStyle = glow;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
    };
    for (const [longitude, latitude, width, height] of DESERTS) {
        spot(longitude, latitude, width * 1.25, height * 1.25, 'rgba(0, 255, 0, 1)');
    }
    for (const { longitude, latitude } of CITIES) spot(longitude, latitude, 0.9, 0.7, 'rgba(0, 0, 255, 1)');
    // The same towns every time: a fixed row of numbers instead of random ones
    let seed = 7;
    const random = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    for (const [longitude, latitude, spread, count] of CROWDS) {
        for (let i = 0; i < count; i++) {
            const distance = spread * Math.sqrt(random()) * (0.4 + 0.6 * random());
            const angle = random() * Math.PI * 2;
            const size = 0.25 + 0.5 * random() ** 3;
            spot(longitude + Math.cos(angle) * distance * 1.3, latitude + Math.sin(angle) * distance, size, size * 0.8, 'rgba(0, 0, 255, 1)');
        }
    }
    return canvas;
}
