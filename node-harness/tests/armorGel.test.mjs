import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

test('Natural view colors the outer gel only where coating survives, keeping the leaf core and diet map readable', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t => {
  const host = await startChrome({ seed: 17, scale: 1, habitat: 'basin', rules: 177 }, {
    async intervene(world) {
      const { makeRenderer } = await import('./observatory/renderer.mjs');
      const { packView, unpackView } = await import('./observatory/viewPacket.mjs');
      const { contactPatch, wearPatch, SECTOR_ANGLE } = await import('./full-sim/js/classes/shellRing.mjs');
      const { NodeType } = await import('./full-sim/js/classes/constants.js');
      const view = unpackView(packView(world).packet);
      // Isolate one leaf with a warm inherited color. No contact flash,
      // particles, joints or adjacent cells can account for blue pixels.
      const body = view.population[0];
      view.tick = 100;
      view.population.length = 1;
      view.rocks.length = view.tipOwners.length = view.state.particles.length = 0;
      body.formColorIndex = 1;
      const cell = { pos: body.center, radius: 2.5, nodeType: NodeType.PHOTOSYNTHETIC };
      body.massPoints = [cell];
      body.springs = [];
      const camera = { ...cell.pos, w: 101, h: 101 };
      const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const samples = {};
      for (const fallback of [false, true]) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 101;
        if (fallback) canvas.getContext('2d');
        const renderer = makeRenderer(canvas);
        function draw(layer = 0) {
          renderer.draw(view, camera, layer);
          probe.drawImage(canvas, 0, 0);
          const gel = 1.2 * cell.radius * camera.z;
          const rgb = dx => [...probe.getImageData(50 + dx, 50, 1, 1).data].slice(0, 3);
          return { left: rgb(-gel), core: rgb(0), right: rgb(gel) };
        }
        // Test both a 5 px and a 20 px core radius.
        for (const z of [2, 8]) {
          camera.z = z;
          cell.shell = 0;
          cell.ring = cell.shellHit = undefined;
          const bare = draw(), diet = draw(4);
          cell.shell = .75;
          const full = draw(), armoredDiet = draw(4);
          // At close zoom, a cut narrower than one averaged sector
          // requires the measured footprint to reveal the gap.
          const width = z === 8 ? cell.radius * SECTOR_ANGLE / 2 : cell.radius;
          const patch = contactPatch(cell, { nx: -1, ny: 0, width }, view.rules);
          wearPatch(cell, patch, 0, 0);
          samples[renderer.backend + ' at ' + z] = { bare, full, gap: draw(), diet, armoredDiet };
        }
      }
      return samples;
    },
  });
  t.after(() => host.dispose());
  const samples = await host.intervene();
  const blue = ([r, , b]) => b - r;
  assert.equal(Object.keys(samples).length, 4, 'both WebGL2 and Canvas 2D rendered at both zoom levels');
  for (const [backend, { bare, full, gap, diet, armoredDiet }] of Object.entries(samples)) {
    assert.deepEqual(armoredDiet, diet, backend);
    const [r, g, b] = full.core;
    assert.ok(g > Math.max(r, b), backend + ' leaf stays green');
    for (const side of ['left', 'right'])
      assert.ok(blue(full[side]) > Math.max(0, blue(bare[side])) + 40, backend + ' coats the ' + side);
    assert.ok(blue(gap.left) > blue(bare.left) + 40, backend + ' preserves opposite side');
    assert.ok(blue(gap.right) < blue(bare.right) + 30, backend + ' exposes worn side');
  }
});
