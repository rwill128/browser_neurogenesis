import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionPass } from '../../sim-server/public/full-sim/js/engine/collisions.mjs';

test('updated grid coordinates preserve ordered impacts and adhesion across topology changes and both seams', () => {
  const passes = [new CollisionPass(), new CollisionPass()];
  const populations = passes.map(() => Array.from({ length: 6 }, (_, id) => ({ id })));
  const config = { WORLD_WIDTH: 256, WORLD_HEIGHT: 256, GRID_CELL_SIZE: 24,
    IS_WORLD_WRAPPING: true, EVOLUTION_RULES: 168 };
  let seed = 423, disks = 0, struts = 0, shifted = 0;
  function draw() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let tick = 0; tick < 48; tick++) {
    const scratch = { points: [], starts: [] };
    const boxes = [];
    for (const b of populations[0]) {
      const x = b.id % 3 ? 1 : 255;
      const y = b.id % 2 ? 1 : 255;
      function point() {
        const pos = { x: x + 6 * draw() - 3, y: y + 6 * draw() - 3 };
        const prevPos = { x: pos.x + 4 * draw() - 2, y: pos.y + 4 * draw() - 2 };
        return { pos, prevPos, radius: .25 + draw(), mass: 1, invMass: 1 };
      }
      const pts = b.massPoints = Array.from({length: 6}, point);
      scratch.starts.push(scratch.points.length);
      for (const [i,p] of pts.entries()) {
        scratch.points.push({pointRef:p,originalIndex:i,x:p.pos.x,y:p.pos.y,radius:p.radius,
          x0:p.prevPos.x+.01,y0:p.prevPos.y-.05});
      }
      if (tick % 3 === 0) pts.reverse();
      if (tick % 2) pts[1] = point();
      if (tick % 5 === 0) pts.push(point());
      if (tick % 7 === 0) pts.splice(3,1);
      b.springs = pts.slice(1).map((p,i) => ({p1:pts[i],p2:p}));
      if (tick % 4 === 0) b.springs.unshift({p1:pts[0],p2:pts[0]});
      if (tick % 6 === 0) b.springs.reverse();
      boxes.push(x-7,x+7,y-7,y+7);
    }
    scratch.starts.push(scratch.points.length);
    const copy = structuredClone({scratch,population:populations[0]});
    for (const b of copy.population) Object.assign(populations[1][b.id], b);
    const results = passes.map((pass, arm) => {
      const grid = arm ? copy.scratch : scratch, population = populations[arm];
      // Each reusable solver alternates between refreshed and stale grids.
      const updated = (tick % 2 === arm);
      grid.contactGrid = { contactBounds: new Float64Array(1) };
      if (!updated) for (const p of grid.points) {
        p.x += 40;
        p.y -= 40;
        p.radius *= 4;
      }
      if (updated) pass.begin(population, grid, true);
      else pass.begin(population, grid);
      pass.boxes.set(boxes);
      const pairs = [], grips = [];
      pass.finish(population,config,(a,b)=>pairs.push([a.id,b.id]),{
        consider(a,p,b,q) { grips.push([a.id,a.massPoints.indexOf(p),b.id,b.massPoints.indexOf(q)]); }
      });
      const contacts = pass.contacts.slice(0,pass.hits).map(c=>[c.nx,c.ny,c.t,c.shiftX,c.shiftY,c.remaining,c.reach]);
      return { population, pairs, grips, contacts };
    });
    assert.deepEqual(results[1],results[0]);
    disks += results[0].grips.length;
    struts += results[0].contacts.length-results[0].grips.length;
    shifted += results[0].contacts.filter(x=>x[3]&&x[4]).length;
  }
  assert.ok(disks > 0 && struts > 0 && shifted > 0);
});
