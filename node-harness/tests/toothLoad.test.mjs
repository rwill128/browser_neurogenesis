import assert from 'node:assert/strict';
import test from 'node:test';
import { considerSurface, exposed, toothAxis } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { toothLoad } from '../../sim-server/public/full-sim/js/engine/toothLoad.mjs';

const close = (a, b, tolerance = 1e-10) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} vs ${b}`);
function point(x, y, mass = 1, radius = 1) {
  return { pos: { x, y }, prevPos: { x, y }, mass, invMass: 1 / mass, radius };
}
function move(p, x, y) {
  p.prevPos.x = p.pos.x - x;
  p.prevPos.y = p.pos.y - y;
}
function body(id, center, offsets) {
  const massPoints = [center, ...offsets.map(([x, y]) => point(center.pos.x + x, center.pos.y + y))];
  return { id, massPoints, springs: massPoints.slice(1).map((p, i) =>
    i % 2 ? { p1: p, p2: center } : { p1: center, p2: p }) };
}

// The target can be stored on the opposite edge. All moment arms below
// are measured in the image where the two surfaces actually met.
function pose({ x = 4.5, y = 0, shift = 0, roots = [[-4, 0]], limbs = [[3, 0], [0, 4]] } = {}) {
  const fang = point(599, 0, 2, 2), target = point(599 + x - shift, y, 3, 1.5);
  const a = body(1, fang, roots), b = body(2, target, limbs);
  const tooth = toothAxis(a, fang, .5);
  considerSurface(tooth, { pointRef: target, bodyRef: b, originalIndex: 0 }, x, y, x*x + y*y, target.radius);
  assert.ok(tooth.item && exposed(tooth, a, fang));
  return { a, b, fang, target, tooth, shift };
}

function totals({ a, b, shift }) {
  let x = 0, y = 0, angular = 0, ke = 0;
  for (const side of [a, b]) for (const p of side.massPoints) {
    if (p.isFixed || !p.invMass) continue;
    const vx = p.pos.x - p.prevPos.x, vy = p.pos.y - p.prevPos.y;
    x += p.mass * vx;
    y += p.mass * vy;
    angular += p.mass * ((p.pos.x + (side === b ? shift : 0) - 599) * vy - p.pos.y * vx);
    ke += .5 * p.mass * (vx*vx + vy*vy);
  }
  return { x, y, angular, ke };
}

function react(p, free = true) {
  const { a, b, tooth, fang } = p;
  const original = structuredClone(p), before = totals(p);
  const preview = toothLoad(tooth, a, fang, false);
  assert.deepEqual(p, original);
  const result = toothLoad(tooth, a, fang);
  assert.ok(result && result.closing > 0 && result.impulse > 0);
  assert.deepEqual(result, preview);
  assert.ok(result.friction >= 0 && result.friction <= .45 * result.impulse + 1e-12);
  assert.ok(result.work >= result.normalWork && result.normalWork > 0);
  // Tangential friction can also change the final normal impulse.
  if (!result.friction) close(result.normalWork, .5 * result.closing * result.impulse);
  const after = totals(p);
  if (free) for (const key of ['x', 'y', 'angular']) close(after[key], before[key]);
  close(before.ke - after.ke, result.work);
  // This late pass may change only implicit velocity, never pose or tissue.
  for (const [side, copy] of [[a, original.a], [b, original.b]]) {
    side.massPoints.forEach((cell, i) => { copy.massPoints[i].prevPos = { ...cell.prevPos }; });
  }
  assert.deepEqual(p, original);
  return result;
}

test('a direct hit equalizes normal velocity, with no kick from resting or separating overlap', () => {
  const p = pose({ limbs: [] });
  move(p.fang, .5, 0);
  const load = react(p);
  close(load.width, 1.96);
  close(load.normal, 1);
  close(load.impulse, .6);
  close(load.normalWork, .15);
  for (const q of [p.fang, p.target]) close(q.pos.x - q.prevPos.x, .2);
  for (const speed of [0, -.5]) {
    const q = pose();
    move(q.fang, speed, 0);
    const original = structuredClone(q);
    assert.equal(toothLoad(q.tooth, q.a, q.fang), null);
    assert.deepEqual(q, original);
  }
});

test('turning supports close the tooth at the finite-difference rate of the rounded surfaces', () => {
  const p = pose({ y: 1, roots: [[-4, -3], [-8, 6]] });
  const { a, fang, target, tooth } = p;
  move(a.massPoints[1], .2, -1.5);
  move(a.massPoints[2], .1, -.3);
  // Freeze the extension, not the direction. Measure the gap itself,
  // independently of any angular gradients used to distribute the recoil.
  function gap(dt) {
    const shifted = structuredClone(a);
    for (const q of shifted.massPoints) {
      q.pos.x += dt * (q.pos.x - q.prevPos.x);
      q.pos.y += dt * (q.pos.y - q.prevPos.y);
    }
    const axis = toothAxis(shifted, shifted.massPoints[0], .5);
    return Math.hypot(target.pos.x - fang.pos.x - tooth.first * axis.ux,
      target.pos.y - fang.pos.y - tooth.first * axis.uy) - target.radius - tooth.tip;
  }
  const approaching = (gap(-1e-4) - gap(1e-4)) / 2e-4;
  assert.ok(approaching > .05);
  close(react(p).closing, approaching, 1e-8);
});

test('tangential slip sees the target’s linked tissue after the normal impulse', () => {
  const p = pose();
  move(p.fang, .5, 0);
  // After normal impact the target moves at (.2, 0). Its two arms
  // estimate angular speed from their transverse displacements.
  move(p.b.massPoints[1], .2, .5);
  move(p.b.massPoints[2], -.2, 0);
  const load = react(p);
  close(load.signed, 1.5 * (3 * .5 + 4 * .4) / (3**2 + 4**2));
  close(load.normalWork, .15);
  assert.ok(load.friction > 0 && load.work > load.normalWork);
  const free = pose({ limbs: [] });
  move(free.fang, .5, 1);
  close(react(free).friction, 0);
});

test('a rigid spin and drift across a seam add no contact speed or work', () => {
  function hit(shift, omega) {
    const p = pose({ y: .75, shift, roots: [[-4, -3], [-8, 6]] });
    for (const side of [p.a, p.b]) for (const q of side.massPoints) {
      const x = q.pos.x + (side === p.b ? shift : 0) - 599;
      move(q, (side === p.a ? .625 : 0) + omega * (2 - q.pos.y),
        (side === p.a ? -1 : 0) + omega * (x - 1));
    }
    return react(p);
  }
  const reference = hit(0, 0), moved = hit(600, .125);
  assert.ok(reference.friction > 0);
  for (const key of ['closing', 'signed', 'normal', 'impulse', 'friction', 'work'])
    close(moved[key], reference[key]);
});

test('a fixed target absorbs momentum without supplying energy, and zero mobility cannot react', () => {
  const p = pose({ limbs: [] });
  p.target.isFixed = true;
  move(p.target, -1, 0); // stale history must not propel an immobile point
  move(p.fang, .5, 0);
  const old = structuredClone(p.target);
  close(react(p, false).impulse, 1);
  assert.deepEqual(p.target, old);
  for (const q of p.a.massPoints) q.invMass = 0;
  move(p.fang, .5, 0);
  assert.equal(toothLoad(p.tooth, p.a, p.fang), null);
});

test('parallel links to one point do not create extra mass or duplicate the reaction', () => {
  function hit(duplicate) {
    const p = pose({ y: 1 });
    if (duplicate) p.a.springs.push({ p1: p.a.massPoints[1], p2: p.fang });
    move(p.fang, .75, .125);
    return react(p);
  }
  const single = hit(false), repeated = hit(true);
  for (const key of ['impulse', 'friction', 'closing', 'work']) close(single[key], repeated[key]);
});

test('a near-cancelled axis cannot turn a small joint motion into free work', () => {
  const right = 4 - 1e-7;
  const p = pose({ roots: [[-4, -4], [-4, 4], [right, -4], [right, 4]], y: .75 });
  move(p.fang, .5, 0);
  move(p.a.massPoints[1], 0, -.375);
  // The axis has very large derivatives. Its effective mass must shrink
  // with them, even if the support point moves only a fraction of a unit.
  const energy = totals(p).ke, hit = react(p);
  assert.ok(hit.work <= energy && hit.impulse < 1e-5);
});

test('a core transmits only a central impulse and a degenerate surface has no reaction', () => {
  const p = pose({ roots: [], x: 3.25 });
  move(p.fang, .5, 1);
  const hit = react(p);
  close(hit.width, 2 * p.fang.radius);
  close(hit.friction, 0);
  close(hit.impulse, .6);
  close(p.fang.pos.y - p.fang.prevPos.y, 1);
  for (const invalid of [pose({ x: 0, roots: [] }), pose({ x: 2 })]) {
    move(invalid.fang, .5, 0);
    const before = structuredClone(invalid);
    assert.equal(toothLoad(invalid.tooth, invalid.a, invalid.fang), null);
    assert.deepEqual(invalid, before);
  }
});

test('angled insertion rotates the lever but keeps the root derivative, even beyond a right angle', async()=>{
  const { applyExtension }=await import('../../sim-server/public/full-sim/js/engine/fangMechanics.mjs');
  for(const angle of [0,.8,-Math.PI/2,Math.PI/2,2.48,-2.6,Math.PI]) for(const thorn of [false,true]){
    const fang=point(599,0,2,2), a=body(1,fang,[[-5,-2],[-5,2]]);
    Object.assign(fang,{fangAngle:angle,thorn});
    const tooth=applyExtension(toothAxis(a,fang,.5,true),fang);
    const {ux,uy}=tooth;
    close(ux,Math.cos(angle));close(uy,Math.sin(angle));
    const x=4*ux-.45*uy,y=4*uy+.45*ux;
    const target=point(599+x,y,3,1.5), b=body(2,target,[[3,0],[0,4]]);
    considerSurface(tooth,{bodyRef:b,pointRef:target,originalIndex:0},x,y,x*x+y*y,target.radius);
    move(fang,.13*ux-.03*uy,.13*uy+.03*ux);
    move(a.massPoints[1],-.02,.07);
    move(a.massPoints[2],.01,-.04);
    react({a,b,fang,target,tooth,shift:0});
  }
});
