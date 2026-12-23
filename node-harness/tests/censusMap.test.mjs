import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASELINE,
  LOCAL,
  EXTERNAL,
  INCOMPLETE,
  PRIMARY,
} from '../../sim-server/public/observatory/ancestralRegions.mjs';
import { censusGroup, censusTotals, censusGrid } from '../../sim-server/public/observatory/censusMap.mjs';
import { censusDetail, censusKey } from '../../sim-server/public/observatory/censusPanel.mjs';
import {
  applyViewDetail,
  geometryBytes,
  inspectView,
  packView,
  unpackView,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('one body, one map color even when parental paths disagree', () => {
  assert.equal(censusGroup(BASELINE), 'original');
  assert.equal(censusGroup(EXTERNAL | LOCAL | PRIMARY), 'outside');
  assert.equal(censusGroup(EXTERNAL | INCOMPLETE), 'outside');
  assert.equal(censusGroup(LOCAL | INCOMPLETE), 'unknown');
  assert.equal(censusGroup(INCOMPLETE), 'unknown');
  assert.equal(censusGroup(LOCAL), 'local');
  assert.match(censusKey(0), /Since tick 0/);
  assert.match(censusKey(null), /data-pin-census/);
});

test('census counts current residents, retains empty areas and cycles through long paths', () => {
  const body = (id, r, ancestryStatus) => ({ id, observation: { regionId: r }, ancestryStatus });
  const longer = EXTERNAL | (3 << 6);
  const world = {
    population: [
      body(10, 1, longer),
      body(5, 0, BASELINE),
      body(11, 1, LOCAL | EXTERNAL | (2 << 6)),
      body(22, 0, LOCAL),
      body(17, 0, longer | INCOMPLETE),
      body(9, 0, LOCAL | INCOMPLETE),
      body(0, 1, longer),
    ],
    regions: { areas: [{}, {}, {}] },
  };
  const { rows, all, example } = censusTotals(world);
  assert.deepEqual(all, { outside: 4, local: 1, original: 1, unknown: 1, established: 3, total: 7 });
  assert.deepEqual(rows[1], { outside: 3, local: 0, original: 0, unknown: 0, established: 2, total: 3 });
  assert.equal(rows[2].total, 0);
  assert.equal(example, 0);
  assert.equal(censusTotals(world, 0).next, 10);
  assert.equal(censusTotals(world, 10).next, 17);
  assert.equal(censusTotals(world, 17).next, 0);
  world.population.reverse();
  assert.equal(censusTotals(world, 10).example, 10);
  world.population.pop();
  assert.equal(censusTotals(world, 10).example, 17);
});

test('an optional byte per body survives selection-only updates and clears on buffer reuse or an older host', async () => {
  const world = await createBasin({ seed: 1321, gpu: false });
  const legacy = packView(world, 0).packet;
  delete legacy.meta.ancestryTick;
  assert.equal(legacy.counts.ancestry, undefined);
  world.pinAncestry();
  const packet = packView(world, 0).packet;
  assert.equal(geometryBytes(packet.counts) - geometryBytes(legacy.counts), world.population.length);
  // Revisit the pinned frame below after recycling the live buffers with
  // a shorter layout. Its bytes and counts must stay paired.
  const view = unpackView(structuredClone(packet));
  const b = view.living.get(0);
  assert.equal(view.ancestryTick, 0);
  assert.deepEqual(censusTotals(world), censusTotals(view));
  assert.equal(censusTotals(view).all.original, world.population.length);
  assert.equal(b.ancestryStatus, BASELINE);
  assert.match(censusDetail(view, b), /Lived in/);
  assert.equal(censusDetail(view, view.living.get(1)), '');
  applyViewDetail(view, inspectView(world, 1));
  assert.equal(censusDetail(view, b), '');
  assert.match(censusDetail(view, view.living.get(1)), /Lived in/);
  world.clearAncestry();
  unpackView(packView(world, 0, view.buffers).packet, view);
  assert.equal(view.living.get(0), b);
  assert.equal(b.ancestryStatus, undefined);
  assert.equal(view.censusDetail, null);
  applyViewDetail(view, packet.detail);
  assert.equal(censusDetail(view, b), '');
  unpackView(packet, view);
  unpackView(legacy, view);
  assert.equal(view.ancestryTick, null);
  assert.equal(b.ancestryStatus, undefined);
  assert.equal(censusDetail(view, b), '');
});

test('a selected resident can have both an outside source and a missing parental path', () => {
  const body = { id: 0, ancestryStatus: EXTERNAL | INCOMPLETE | (3 << 6), observation: { regionId: 1 } };
  const world = {
    buffers: [],
    selectedId: 0,
    ancestryTick: 11,
    censusDetail: { tick: 11, original: false, incomplete: true, sources: [0] },
    regions: { areas: [{ name: 'A <B> & C' }, { name: 'D' }] },
  };
  const text = censusDetail(world, body);
  assert.match(text, /Outside link/);
  assert.match(text, /A &lt;B&gt; &amp; C/);
  assert.match(text, /Now in D/);
  assert.match(text, /absent/);
  assert.match(text, /three successive/);
  world.ancestryTick = 12;
  assert.equal(censusDetail(world, body), '');
});

test('grid uses exact rectangular cell boundaries, reuses contours and frees inactive canvas', (t) => {
  const edges = [];
  class Path {
    rect(...p) {
      edges.push(p);
    }
    moveTo(...p) {
      this.start = p;
    }
    lineTo(...p) {
      edges.push([...this.start, ...p]);
    }
  }
  globalThis.Path2D = Path;
  globalThis.devicePixelRatio = 1;
  t.after(() => {
    delete globalThis.Path2D;
    delete globalThis.devicePixelRatio;
  });
  const noop = () => {};
  let strokes = 0;
  const canvas = {
    hidden: true,
    getContext: () => ({
      setTransform: noop,
      clearRect: noop,
      save: noop,
      translate: noop,
      scale: noop,
      stroke() {
        strokes++;
      },
      restore: noop,
    }),
  };
  const draw = censusGrid(canvas),
    view = { x: 0, y: 0, w: 550, h: 320, z: 4 };
  const world = {
    width: 15,
    height: 12,
    fluid: { size: 3, scaleX: 5, scaleY: 4 },
    regions: { labels: [0, 0, 0, 1, 1, 0, 1, 1, 0], areas: [] },
  };
  draw(world, view, true);
  draw(world, view, true);
  assert.equal(canvas.hidden, false);
  assert.equal(strokes, 1);
  draw(world, { ...view, x: 2 }, true);
  assert.equal(strokes, 2);
  assert.deepEqual(edges, [
    [0, 0, 15, 12],
    [0, 4, 10, 4],
    [10, 4, 10, 12],
  ]);
  draw(world, view, false);
  assert.equal(canvas.width, 0);
  assert.equal(canvas.hidden, true);
});
