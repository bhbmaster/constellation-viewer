// Meteors of a shower, drawn above the picture. They all seem to come from one point in the sky.
import { add, cross, dot, normalize, scale } from '../utils/Vector.js';

const FAR = 1000; // AU

export class Meteors {
    /**
     * @param {Array} radiant - Direction they come from
     * @param {number} pause - Average time between two of them in ms
     * @param {number} speed - Speed in km/s: slow ones glow yellow, fast ones greenish white
     * @param {Function} random - Source of random numbers, for tests
     */
    constructor(radiant, pause, speed, random = Math.random) {
        Object.assign(this, { radiant, pause, speed, random });
        this.list = [];
        this.nextTime = null;
    }

    /** Let new ones appear. Returns whether the picture has to be drawn again. */
    step(now) {
        this.nextTime ??= now + 300;
        while (now >= this.nextTime) {
            if (this.list.length < 12) this.list.push(this.create(now));
            // Sometimes several in a row, sometimes a gap
            this.nextTime = Math.max(this.nextTime, now - 500) - Math.log(1 - this.random()) * this.pause;
        }
        this.list = this.list.filter(({ start, duration, glow }) => now < start + duration + glow);
        return this.list.length > 0;
    }

    create(now) {
        const { radiant, random } = this;
        const side = normalize(cross(radiant, Math.abs(radiant[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
        const angle = random() * 2 * Math.PI;
        const across = add(scale(side, Math.cos(angle)), scale(cross(radiant, side), Math.sin(angle)));
        const away = 0.12 + 1.1 * random() ** 0.8; // radians from the radiant
        // Close to the radiant they come toward us and look short
        const length = (0.10 + 0.32 * random()) * Math.min(1, Math.sin(away) * 1.6);
        const at = turn => add(scale(radiant, Math.cos(turn)), scale(across, Math.sin(turn)));
        const power = 0.5 + 0.6 * random() ** 2 + (random() < 0.05 ? 0.8 : 0);
        return {
            start: now, duration: (420 + 1300 * length) * 60 / (this.speed + 20), glow: power > 0.85 ? 1500 : 350,
            power, from: at(away), to: at(away + length)
        };
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {Function} project - Screen position {x, y} of a point (AU), or null behind the camera
     * @param {Array} origin - Position of the camera (AU)
     * @param {Object} options - {now, up: direction away from the ground, light: brightness of the air}
     */
    draw(ctx, project, origin, { now, up, light }) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        const strength = Math.max(0, 1 - light * 1.3);
        for (const { start, duration, glow, power, from, to } of this.list) {
            const age = (now - start) / duration;
            const head = Math.min(1, age);
            const place = share => add(scale(from, 1 - share), scale(to, share));
            if (dot(place(head), up) < 0.02) continue;
            const a = project(add(origin, scale(place(Math.max(0, head - 0.55)), FAR)));
            const b = project(add(origin, scale(place(head), FAR)));
            if (!a || !b) continue;
            const fade = age <= 1 ? Math.min(1, age * 5) : Math.max(0, 1 - (now - start - duration) / glow);
            const tail = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
            const color = this.speed > 45 ? '190, 255, 225' : '255, 236, 190';
            tail.addColorStop(0, `rgba(${color}, 0)`);
            tail.addColorStop(age <= 1 ? 0.95 : 0.5, `rgba(${color}, ${Math.min(1, (age <= 1 ? 1.1 : 0.5) * power) * fade * strength})`);
            tail.addColorStop(1, `rgba(255, 255, 255, ${(age <= 1 ? 1 : 0) * Math.min(1, power * 1.3) * fade * strength})`);
            ctx.strokeStyle = tail;
            for (const [width, alpha] of [[1.6 + 2.2 * power, 1], [6 + 8 * power, 0.28], [18 + 16 * power, 0.07]]) {
                ctx.globalAlpha = alpha;
                ctx.lineWidth = width;
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
            }
        }
        ctx.restore();
    }
}
