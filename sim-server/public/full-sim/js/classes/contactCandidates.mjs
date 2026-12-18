import config from '../config.js';

// During this force pass only forces and energy change. Reject distant
// endpoints once per body, using the live coordinates in each original
// bucket. Keep only numeric indices in the grid's reusable scratch. Large
// searches fall back to the original scan, so no candidate is ever dropped.
export function contactCandidates(body, grid, bounds, split, size, cols, rows) {
    const points = body.massPoints;
    const factor = config.BODY_REPULSION_RADIUS_FACTOR;
    if (!bounds || !split || points.length < 3 || !(factor >= 0 && size > 0)) return null;
    if (!(cols > 0 && rows > 0 && cols * rows <= grid.length)) return null;
    let loX = Infinity, hiX = -Infinity, loY = Infinity, hiY = -Infinity, radius = 0;
    for (const p of points) {
        const { x, y } = p.pos;
        if (!(p.radius >= 0)) return null;
        loX = Math.min(loX, x);
        hiX = Math.max(hiX, x);
        loY = Math.min(loY, y);
        hiY = Math.max(hiY, y);
        radius = Math.max(radius, p.radius);
    }
    // Cover all original three-by-three neighborhoods, including bodies
    // that straddle a wall. Long, sparse bodies use the point scan.
    const x0 = Math.max(0, Math.min(cols - 1, Math.floor(loX / size)) - 1);
    const x1 = Math.min(cols - 1, Math.max(0, Math.floor(hiX / size)) + 1);
    const y0 = Math.max(0, Math.min(rows - 1, Math.floor(loY / size)) - 1);
    const y1 = Math.min(rows - 1, Math.max(0, Math.floor(hiY / size)) + 1);
    const area = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (!(area <= 32)) return null;
    // Any larger predation radius is handled in the original point pass.
    // Match the subtraction and multiplication order of the point scan.
    const list = bounds.candidates ??= {
        cells: new Uint32Array(129), slots: new Uint32Array(128), limit: 0
    };
    const limit = list.limit = radius * factor;
    let count = 0;
    for (let row = y0 * cols; row <= y1 * cols; row += cols) {
        for (let cell = row + x0; cell <= row + x1; cell++) {
            const end = split[cell];
            if (!end) continue;
            const k = cell * 5;
            const reach = Math.max(limit, (radius + bounds[k + 4]) * factor);
            if (bounds[k] - hiX > reach || loX - bounds[k + 1] > reach ||
                bounds[k + 2] - hiY > reach || loY - bounds[k + 3] > reach) continue;
            const bucket = grid[cell];
            if (bucket[0].bodyRef === body && bucket[end - 1].bodyRef === body) continue;
            for (let j = 0; j < end; j++) {
                const item = bucket[j];
                if (item.bodyRef === body) continue;
                if (!(item.radius >= 0)) return null;
                const r = Math.max(limit, (radius + item.radius) * factor);
                if (item.x - hiX > r || loX - item.x > r ||
                    item.y - hiY > r || loY - item.y > r) continue;
                if (count === list.slots.length) return null;
                list.cells[count] = cell;
                list.slots[count++] = j;
            }
        }
    }
    list.cells[count] = 0xffffffff; // Outside any JS array.
    return list;
}
