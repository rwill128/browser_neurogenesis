import { terrainEpoch } from './terrainEpoch.mjs';

// Labels and contours survive changes in depth. Refresh only the small
// background raster when an open panel crosses an epoch in either direction.
const epochs = new WeakMap();
export function geography(world, areas) {
  const canvas = document.createElement('canvas');
  canvas.width = 810;
  canvas.height = Math.round((canvas.width * world.height) / world.width);
  refreshGeography(world, canvas, areas);
  return canvas;
}

export function refreshGeography(world, canvas, areas) {
  const epoch = terrainEpoch(world);
  if (epochs.get(canvas) === epoch) return false;
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(w, h);
  const field = world.textures.chemistry,
    n = world.fluid.size;
  for (let j = 0; j < h; j++) {
    const start = Math.floor(((j + 0.5) * n) / h) * n;
    let first = 0;
    for (let i = 0; i < w; i++) {
      const cell = start + Math.floor(((i + 0.5) * n) / w);
      // Retain runs of the actual survey labels at map resolution.
      // Recoloring a pair then takes just two cached fills.
      if (areas) {
        const id = world.regions.labels[cell];
        const end = i + 1 === w || id !== world.regions.labels[start + Math.floor(((i + 1.5) * n) / w)];
        if (end) {
          areas[id].rect(first, j, i + 1 - first, 1);
          first = i + 1;
        }
      }
      const level = 1 - field[cell * 4 + 3] / 255;
      const offset = (j * w + i) * 4;
      pixels.data[offset] = 8 + level * 13;
      pixels.data[offset + 1] = 24 + level * 30;
      pixels.data[offset + 2] = 39 + level * 29;
      pixels.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  epochs.set(canvas, epoch);
  return true;
}
