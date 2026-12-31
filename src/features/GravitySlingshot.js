// Illustrative flybys in a 100 × 72 field. X increases right, Y down.
// The massive planet translates uniformly. Only the probe accelerates.
export const LEVELS = [
    {
        name: 'First pass', start: { x: 8, y: 36 },
        planet: { x: 48, y: 27, vx: 0, vy: 4, radius: 6, mu: 1300 },
        gate: { x: 90, y: 37.6, radius: 6 }, hint: { angle: 16, speed: 20 }
    },
    {
        name: 'Undercut', start: { x: 8, y: 36 },
        planet: { x: 44, y: 49, vx: 3, vy: -4, radius: 5, mu: 1700 },
        gate: { x: 87, y: 26.6, radius: 4.5 }, hint: { angle: -19, speed: 18 }
    },
    {
        name: 'Deep bend', start: { x: 8, y: 36 },
        planet: { x: 55, y: 13, vx: -1, vy: 5, radius: 7, mu: 3500 },
        gate: { x: 90, y: 43.6, radius: 3.2 }, hint: { angle: 30, speed: 16 }
    },
    {
        name: 'Needle’s eye', start: { x: 8, y: 36 },
        planet: { x: 58, y: 48, vx: -3, vy: -3, radius: 4, mu: 3800 },
        gate: { x: 80, y: 13, radius: 2.5 }, hint: { angle: -24, speed: 16 }
    }
];

export const STEP = 1 / 120;
const STEPS = 10 / STEP;

// Fraction along a step at which (x, y) + fraction * (dx, dy) passes nearest the origin.
function nearest(x, y, dx, dy) {
    return Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
}

/**
 * Solve once for the preview and the replay. Positive angles aim up.
 * Coordinates, speed and gravity are in game units. Sample times are in seconds.
 * The last sample stops precisely at the surface, field edge, or closest point
 * inside the gate. Score rewards accuracy from 500 at the rim to 1000 at center.
 */
export function simulate({ start, planet, gate }, angle = 0, speed = 20) {
    const radians = angle * Math.PI / 180;
    const path = [{ ...start, t: 0, speed }];
    // Velocity Verlet in the planet's frame avoids drift between drawn and simulated positions.
    let x = start.x - planet.x, y = start.y - planet.y;
    let vx = speed * Math.cos(radians) - planet.vx, vy = -speed * Math.sin(radians) - planet.vy;
    let gravity = -planet.mu / (x * x + y * y) ** 1.5;
    let closest = Infinity;
    let outcome = 'miss';
    for (let i = 0; i < STEPS; i++) {
        const prev = path[i];
        const dx = (vx + x * gravity * STEP / 2) * STEP;
        const dy = (vy + y * gravity * STEP / 2) * STEP;
        const sx = dx + planet.vx * STEP, sy = dy + planet.vy * STEP;
        const approach = nearest(x, y, dx, dy);
        const separation = Math.hypot(x + approach * dx, y + approach * dy);
        let fraction = 1;
        if (separation <= planet.radius) {
            // First intersection with the moving disk, even on a grazing pass.
            const length2 = dx * dx + dy * dy;
            const dot = x * dx + y * dy;
            const c = x * x + y * y - planet.radius ** 2;
            fraction = (-dot - Math.sqrt(Math.max(0, dot * dot - length2 * c))) / length2;
            outcome = 'crash';
        }
        if (prev.x + sx < 0 || prev.x + sx > 100) fraction = Math.min(fraction, ((sx < 0 ? 0 : 100) - prev.x) / sx);
        if (prev.y + sy < 0 || prev.y + sy > 72) fraction = Math.min(fraction, ((sy < 0 ? 0 : 72) - prev.y) / sy);

        const gx = prev.x - gate.x, gy = prev.y - gate.y;
        const aim = Math.min(fraction, nearest(gx, gy, sx, sy));
        closest = Math.min(closest, Math.hypot(gx + aim * sx, gy + aim * sy));
        // Keep flying up to the nearest point inside the gate for a fair score.
        if (closest <= gate.radius && (aim < 1 || i === STEPS - 1)) {
            fraction = aim;
            outcome = 'hit';
        }
        const next = -planet.mu / ((x + dx) ** 2 + (y + dy) ** 2) ** 1.5;
        vx += (gravity * x + next * (x + dx)) * STEP * fraction / 2;
        vy += (gravity * y + next * (y + dy)) * STEP * fraction / 2;
        gravity = next;
        x += dx;
        y += dy;
        path.push({
            x: prev.x + fraction * sx, y: prev.y + fraction * sy,
            t: (i + fraction) * STEP, speed: Math.hypot(vx + planet.vx, vy + planet.vy)
        });
        if (fraction < 1 || outcome !== 'miss') break;
    }
    const score = outcome === 'hit' ? 1000 - Math.round(500 * (closest / gate.radius) ** 2) : 0;
    return { path, outcome, closest, score };
}
