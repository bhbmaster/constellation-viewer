// Movement of the sky map that goes on by itself: held keys, the last bit of a drag, and soft zooming

const KEYS = {
    w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1],
    a: [1, 0], arrowleft: [1, 0], d: [-1, 0], arrowright: [-1, 0]
};
const SPEED = 700; // px per second while a key is held
const LONGEST_PAUSE = 60; // ms between the last move and letting go for a drag to run on

export class MapGlide {
    /** @param {StarMap} map */
    constructor(map) {
        this.map = map;
        this.pressed = new Set();
        this.pace = 1;
        this.stop();
    }

    stop() {
        this.velocity = [0, 0]; // px per second
        this.zoom = null; // {left: natural logarithm of the zoom still to do, x, y}
        this.lastMove = 0;
        this.pressed.clear();
    }

    /** Handle a key. Returns whether it moves the map. */
    press(key, { shift, option }) {
        if (!KEYS[key]) return false;
        this.pressed.add(key);
        this.pace = shift ? 3 : option ? 0.25 : 1;
        this.start();
        return true;
    }

    release(key) {
        this.pressed.delete(key);
    }

    /** Note a step of a drag, so that the map can run on when the pointer lets go */
    track(dx, dy, now) {
        const seconds = Math.max(now - this.lastMove, 8) / 1000;
        const share = Math.min(1, seconds * 20);
        this.velocity = [dx, dy].map((step, i) => this.velocity[i] + (step / seconds - this.velocity[i]) * share);
        this.lastMove = now;
    }

    /** The pointer let go of the map */
    letGo(now) {
        if (now - this.lastMove > LONGEST_PAUSE) this.velocity = [0, 0];
        else this.start();
    }

    /** Zoom by a factor, spread over a few frames */
    zoomBy(factor, x, y) {
        this.zoom = { left: (this.zoom?.left ?? 0) + Math.log(factor), x, y };
        this.start();
    }

    /** Zoom to a level, wherever a movement that still runs would end */
    zoomTo(zoom) {
        this.zoom = null;
        this.zoomBy(zoom / this.map.zoom);
    }

    start() {
        this.previous ??= performance.now();
        this.loop ??= requestAnimationFrame(now => this.step(now));
    }

    step(now) {
        const seconds = Math.min(0.05, Math.max(0, now - this.previous) / 1000);
        this.previous = now;
        this.loop = null;
        if (this.map.space.active) this.stop();

        if (this.pressed.size) {
            const wanted = [...this.pressed].reduce((sum, key) => sum.map((v, i) => v + KEYS[key][i] * SPEED * this.pace), [0, 0]);
            const follow = 1 - Math.exp(-seconds * 9);
            this.velocity = this.velocity.map((v, i) => v + (wanted[i] - v) * follow);
        } else if (!this.map.isDragging) {
            this.velocity = this.velocity.map(v => v * Math.exp(-seconds * 7));
        }
        const isMoving = !this.map.isDragging && Math.hypot(...this.velocity) > 8;
        if (isMoving || this.pressed.size) {
            if (this.map.followingObject) this.map.unfollowObject();
            this.map.panBy(...this.velocity.map(v => v * seconds));
        }

        if (this.zoom) {
            const { left, x, y } = this.zoom;
            const part = Math.abs(left) < 0.004 ? left : left * (1 - Math.exp(-seconds * 11));
            this.map.zoomAt(Math.exp(part), x, y);
            this.zoom.left -= part;
            if (!this.zoom.left) this.zoom = null;
        }
        if (isMoving || this.pressed.size || this.zoom) this.start();
        else this.previous = null;
    }
}
