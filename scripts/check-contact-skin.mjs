// Runs inside the nested Pages build. Isolate two touching cells so a
// change in their colors cannot be explained by motion or different light.
export async function checkContactSkin() {
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 144;
  const { makeRenderer } = await import(new URL('renderer.mjs', location.href).href);
  const { createBasin } = await import(new URL('world.mjs', location.href).href);
  const renderer = makeRenderer(canvas);
  if (renderer.backend !== 'WebGL2') return renderer.backend;
  const gl = canvas.getContext('webgl2');
  const world = await createBasin({ seed: 1321, gpu: false });
  try {
    const cell = (id, x, nodeType) => ({
      id,
      observation: { lastMeal: -20 },
      massPoints: [{ pos: { x, y: 220 }, radius: 2, nodeType }],
      springs: [],
      getBoundingBox: () => ({ minX: x - 2, minY: 218, maxX: x + 2, maxY: 222, width: 4, height: 4 }),
    });
    const a = cell(0, 298, 2),
      b = cell(1, 302, 6);
    const scene = {
      ...world,
      reefs: { visible: () => [] },
      drift: { motes: [], particles: [] },
      ripples: [],
    };
    function frame(population, layer = 0) {
      scene.population = population;
      const { width: w, height: h } = canvas;
      renderer.draw(scene, { x: 300, y: 220, w, h, z: 24 }, layer);
      const row = new Uint8Array(4 * w);
      gl.readPixels(0, h / 2, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
      if (gl.getError() !== gl.NO_ERROR) throw new Error('WebGL error drawing contact');
      return row;
    }
    function check(u, v, start, end, tolerance = 0) {
      for (let x = start; x < end; x++)
        for (let c = 0; c < 3; c++) {
          const i = 4 * (x + canvas.width / 2) + c;
          if (Math.abs(u[i] - v[i]) > tolerance)
            throw new Error('Contact pixel ' + x + ' changed from ' + u[i] + ' to ' + v[i]);
        }
    }
    const left = frame([a]),
      right = frame([b]),
      pair = frame([a, b]);
    const blank = frame([]);
    for (const [row, offset] of [
      [left, -28],
      [right, 28],
    ]) {
      const i = 4 * (offset + canvas.width / 2);
      if (![0, 1, 2].some((c) => Math.abs(row[i + c] - blank[i + c]) > 15))
        throw new Error('Missing cell in WebGL contact fixture');
    }
    // At ±0.55 radii from the seam the old outer skin could hide the
    // neighbor. Compare actual interior colors in either traversal order.
    for (const row of [pair, frame([b, a])]) {
      check(left, row, -42, -13, 6);
      check(right, row, 13, 42, 6);
    }
    // Move the second cell into the next GPU batch. The padding cells
    // are outside the viewport, inside the renderer's conservative cull.
    const filler = cell(2, 321, 3);
    check(pair, frame([a, ...Array(2047).fill(filler), b]), -68, 68);
    frame([b], 4);
    check(left, frame([a]), -70, 70);
    canvas.width = 320;
    check(frame([a]), frame([a, b]), -42, -13, 6);
    return 'WebGL2';
  } finally {
    world.dispose();
  }
}
