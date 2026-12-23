import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { shoreTexture, paintShore } from '../../sim-server/public/observatory/shoreDraw.mjs';

test('the shore texture preserves fractional traction separately from relief and the fallback leaves deep water alone', () => {
  const plane = {
    size: 2,
    land: Float32Array.of(0, .25, .5, 1),
    elevation: Float32Array.of(-1.2, -.025, 0, 1.2),
  };
  assert.deepEqual([...shoreTexture(plane)], [0, 0, 64, 124, 128, 128, 255, 255]);
  const pixels = new Uint8ClampedArray(16).fill(20);
  paintShore(plane, pixels);
  assert.deepEqual([...pixels.slice(0,4)], [20,20,20,20]);
  assert.ok(pixels[5] > pixels[4], 'turquoise shallows');
  assert.ok(pixels[8] > pixels[10], 'ochre strand');
  assert.ok(pixels[8] > pixels[12], 'the beach is lighter than the summit');
});

test('Natural view follows the periodic beach, shows planted feet and leaves the depth map unchanged', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t => {
  const host = await startChrome({ seed: 1321, scale: 1, habitat: 'tidelands' }, {
    async intervene(world) {
      const { makeRenderer } = await import('./observatory/renderer.mjs');
      const { packView, unpackView } = await import('./observatory/viewPacket.mjs');
      const view = unpackView(packView(world).packet);
      const { fluid } = view;
      // Isolate the shoreline across the chart seam. Keep every diagnostic
      // texture identical when turning the stationary ground on and off.
      const land = fluid.land, elevation = fluid.elevation;
      for (let i = 0; i < land.length; i++) {
        land[i] = i % fluid.size < fluid.size / 2 ? 1 : 0;
        elevation[i] = land[i] ? .085 : -1;
      }
      const body = view.population[0];
      view.population.length = 1;
      view.rocks.length = view.tipOwners.length = view.state.particles.length = 0;
      const p = { pos: body.center, radius: 2.5, nodeType: 2, planted: false };
      body.massPoints = [p];
      body.springs = [];
      const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const samples = {};
      for (const fallback of [false,true]) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 101;
        if (fallback) canvas.getContext('2d');
        const renderer = makeRenderer(canvas);
        function draw(layer, camera, waterOnly = true) {
          renderer.draw(view, { ...camera, w:101, h:101 }, layer, null, null, null, 0, false, waterOnly);
          probe.drawImage(canvas, 0, 0);
        }
        const pixel = (x,y) => [...probe.getImageData(x,y,1,1).data].slice(0,3);
        const seam = { x:0, y:view.height/2, z:2 };
        draw(0, seam);
        const wet = pixel(12,50), soil = pixel(88,50);
        draw(6, seam);
        const depth = pixel(88,50);
        delete fluid.land;
        draw(0, seam);
        const ocean = pixel(88,50);
        draw(6, seam);
        const noLandDepth = pixel(88,50);
        fluid.land = land;
        body.center.x = view.width/4;
        body.center.y = view.height/2;
        Object.assign(body.bounds, {minX:body.center.x-3, maxX:body.center.x+3,
          minY:body.center.y-3, maxY:body.center.y+3, width:6, height:6});
        const camera = { ...body.center, z:8 };
        p.planted = true;
        draw(0, camera, false);
        const held = pixel(50,74);
        p.planted = false;
        draw(0, camera, false);
        const released = pixel(50,74);
        // A dedicated foot points along the push on the body. Effort
        // alone cannot light the arrow, and the bearing can wrap.
        Object.assign(p, { nodeType:10, currentExertionLevel:1, footActuation:{ angle:0, magnitude:0 } });
        draw(0, camera, false);
        const idle = pixel(82,50);
        p.footActuation.magnitude=1;
        draw(0, camera, false);
        const east = pixel(82,50);
        p.footActuation.angle=3*Math.PI;
        draw(0, camera, false);
        samples[renderer.backend] = { soil, wet, depth, noLandDepth, ocean, held, released,
          idle, east, west:pixel(18,50), after:pixel(82,50) };
      }
      return samples;
    },
  });
  t.after(() => host.dispose());
  const samples = await host.intervene();
  assert.equal(Object.keys(samples).length, 2);
  for (const [name, { soil, wet, depth, noLandDepth, ocean, held, released, idle, east, west, after }] of Object.entries(samples)) {
    assert.ok(wet[2] > wet[0] && ocean[2] > ocean[0], name+' clear water');
    assert.ok(soil[0] > soil[2], name+' exposed sand');
    assert.deepEqual(depth, noLandDepth, name+' unchanged depth');
    assert.ok(held[0] > 220 && held[0] > released[0] + 35, name+' ivory pad');
    assert.ok(east[0] > 215 && east[0] > idle[0] + 35, name+' east foot arrow');
    assert.ok(west[0] > 215 && west[0] > after[0] + 35, name+' west foot arrow');
  }
});
