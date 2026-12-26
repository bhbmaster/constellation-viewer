// Photo maps of planets and moons, loaded when a body comes close enough to show detail.
// Until a map has arrived, and where there is none, the surface comes from formulas.

/** Sizes in src/textures/, by body. scripts/maps.mjs makes them. */
const SIZES = {
    sun: [2048], mercury: [2048, 4096], venus: [2048, 4096], earth: [2048, 4096, 8192], 'earth-night': [2048, 4096],
    'earth-clouds': [2048, 4096], moon: [2048, 4096, 8192], mars: [2048, 4096, 8192], jupiter: [2048, 4096],
    saturn: [2048, 4096], uranus: [2048], neptune: [2048], io: [2048, 4096], europa: [2048, 4096],
    ganymede: [2048, 4096], callisto: [2048, 4096], titan: [2048, 4096], triton: [2048, 4096],
    enceladus: [2048, 4096], tethys: [2048, 4096], dione: [2048, 4096], rhea: [2048, 4096], iapetus: [2048, 4096]
};
const RINGS = 'saturn-ring';
const NEEDED_FROM = 14; // px radius from which a map shows more than the formulas
const KEEP = 20000; // ms to keep a large map that is not in view
const FADE = 600; // ms for a map to appear
const RETRY = 30000; // ms until a map that did not load is asked for again

export class SurfaceMaps {
    /**
     * @param {WebGL2RenderingContext} gl
     * @param {Function} onLoad - Called when a map has arrived
     */
    constructor(gl, onLoad) {
        this.gl = gl;
        this.onLoad = onLoad;
        this.maps = new Map(); // name: {texture, width, arrived, seen, loading, waits: until when not to ask again}
        // Phones have less memory and smaller screens
        const isSmall = globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false;
        this.limit = Math.min(isSmall ? 4096 : 8192, gl.getParameter(gl.MAX_TEXTURE_SIZE));
        this.smooth = gl.getExtension('EXT_texture_filter_anisotropic');
    }

    /**
     * Get the best map there is right now, and ask for a better one if it would show
     * @param {string} name - As in SIZES
     * @param {number} pixels - Radius of the body on the screen
     * @returns {Object|null} {texture, strength: 0 to 1 while it appears}
     */
    get(name, pixels, now = performance.now()) {
        const sizes = name === RINGS ? [4096] : SIZES[name];
        if (!sizes || pixels < NEEDED_FROM) return null;
        const entry = this.maps.get(name) ?? { width: 0, loading: 0, waits: -Infinity };
        this.maps.set(name, entry);
        entry.seen = now;
        // Half the way around the body is spread over about pi times the radius
        const wanted = sizes.find(size => size >= pixels * 4) ?? sizes[sizes.length - 1];
        const allowed = sizes.filter(size => size <= Math.min(this.limit, wanted));
        // Start with the small one, which is there sooner
        const next = entry.width ? allowed[allowed.length - 1] : sizes[0];
        if (next > entry.width && !entry.loading && now > entry.waits) this.load(name, entry, next);
        this.forget(now);
        return entry.texture ? { texture: entry.texture, strength: Math.min(1, (now - entry.arrived) / FADE) } : null;
    }

    /** Whether any map is on its way */
    get isLoading() {
        return [...this.maps.values()].some(({ loading }) => loading);
    }

    async load(name, entry, width) {
        entry.loading = width;
        try {
            const file = name === RINGS ? `${RINGS}.png` : `${name}-${width}.webp`;
            const response = await fetch(new URL(`textures/${file}`, document.baseURI));
            if (!response.ok) throw new Error(`${file}: ${response.status}`);
            const image = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'none' });
            this.store(entry, image);
            image.close();
            this.onLoad();
        } catch (error) {
            entry.waits = performance.now() + RETRY; // the surface stays as it is until then
            console.warn('A surface map did not load:', error.message);
        }
        entry.loading = 0;
    }

    store(entry, image) {
        const { gl } = this;
        if (gl.isContextLost()) return;
        const texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (this.smooth) gl.texParameteri(gl.TEXTURE_2D, this.smooth.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        gl.deleteTexture(entry.texture ?? null);
        entry.arrived = entry.texture ? entry.arrived : performance.now();
        entry.texture = texture;
        entry.width = image.width;
    }

    /** Free the memory of large maps that have not been in view for a while */
    forget(now) {
        for (const [name, entry] of this.maps) {
            if (entry.width <= 2048 || entry.loading || now - entry.seen < KEEP) continue;
            this.gl.deleteTexture(entry.texture);
            this.maps.delete(name);
        }
    }
}
