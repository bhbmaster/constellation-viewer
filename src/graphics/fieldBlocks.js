// Blocks of cells full of stars that move along with the camera. See fieldStars in clusterShaders.js.

/**
 * The blocks of stars around a place in a thin disk, for the program of fieldStars
 * @param {Array} from - The place, in the unit of the sizes
 * @param {Object} field - {sizes: of the cells, cells: along each side, each: stars in a cell, height: of the disk above its middle}
 * @returns {Array} [{values: uniforms, count: points to draw}]
 */
export function fieldBlocks(from, { sizes, cells, each, height }) {
    return sizes.flatMap((size, level) => {
        if (Math.abs(from[2]) > height + size * cells / 2) return [];
        const exact = from.map(value => value / size);
        const cell = exact.map(Math.floor);
        const values = { u_cell: cell, u_part: exact.map((value, i) => value - cell[i]), u_block: [cells, cells, cells], u_size: size, u_level: level, u_each: each };
        return [{ values, count: cells ** 3 * each }];
    });
}

/** Draw these stars. Slow hardware and small screens get fewer of them. values: uniforms of the camera and the galaxy */
export function drawBlocks(sky, program, values, from, field) {
    const { gl } = sky;
    const isSmall = sky.scene.width * sky.scene.height < 5e5 * values.u_ratio ** 2; // phones
    const each = Math.max(2, Math.round(field.each * sky.quality * (isSmall ? 0.6 : 1)));
    for (const block of fieldBlocks(from, { ...field, each })) {
        sky.use(program, { ...values, ...block.values });
        gl.drawArrays(gl.POINTS, 0, block.count);
    }
}
