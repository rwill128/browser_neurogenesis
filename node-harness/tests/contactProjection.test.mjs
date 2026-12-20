import assert from 'node:assert/strict';
import test from 'node:test';
import { contactDiagram } from '../../sim-server/public/observatory/contactDiagram.mjs';
import { considerSurface, exposed, strike, toothAxis } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { snapshotBiteFlow, startBiteFlow, validShellContact } from '../../sim-server/public/observatory/biteFlow.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} vs ${b}`);

// Set both the target displacement and the fang's relative motion in the
// drawing's coordinates. Rotate the encounter into the world before biting.
function bite({ x = 4.5, y = 0, vx = 0, vy = 0, angle = 0, drift = 0, seam = false, core = false } = {}) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  function point(radius, along, across, shift = 0) {
    const x = (seam ? 4799 : 20) + along * cos - across * sin - shift;
    const y = along * sin + across * cos;
    return { radius, pos: { x, y }, prevPos: { x: x - drift, y: y + drift } };
  }
  const shift = seam ? 4800 : 0;
  const fang = point(2, 0, 0), base = point(1, -5, 0), target = point(1.5, x, y, shift);
  fang.prevPos.x -= vx * cos - vy * sin;
  fang.prevPos.y -= vx * sin + vy * cos;
  target.shell = .5;
  const a = { id: 1, massPoints: core ? [fang] : [fang, base], springs: core ? [] : [{ p1: fang, p2: base }],
    creatureEnergy: 10, currentMaxEnergy: 50, energyGainedFromPredation: 0 };
  const b = { id: 2, massPoints: [target], creatureEnergy: 20, surfaceGenes: { hardness: .25 } };
  const grid = {}, w = { state: { spatialGrid: grid }, living: new Map([[1, a], [2, b]]), rules: 107, tick: 0 };
  assert.ok(startBiteFlow(w));
  const tooth = toothAxis(a, fang, .5);
  const dx = target.pos.x + shift - fang.pos.x, dy = target.pos.y - fang.pos.y;
  considerSurface(tooth, { bodyRef: b, pointRef: target, originalIndex: 0 }, dx, dy, dx * dx + dy * dy, target.radius);
  assert.ok(tooth.item && exposed(tooth, a, fang));
  grid.surfaceTick = ++w.tick;
  strike(tooth, a, fang, grid, 2);
  const { rows, since } = snapshotBiteFlow(w);
  assert.ok(validShellContact(rows[0], since));
  const { contact } = rows[0];
  assert.equal(contact.pose.fang, fang.radius);
  assert.equal(contact.pose.target, target.radius);
  assert.equal(contact.pose.first, tooth.first);
  assert.equal(Math.abs(contact.pose.signed), contact.lateral);
  return contact;
}

test('the measured tip and target meet on both circles, with signed motion along their common tangent', () => {
  for (const angle of [0, .36, Math.PI / 2, 4.7]) for (const y of [-1, 0, 1]) for (const vy of [-.5, .5]) {
    const vx = .3;
    const { pose: p, normal, tipRatio } = bite({ y, vx, vy, angle, drift: 3 });
    close(p.x, 4.5);
    close(p.y, y);
    const tip = p.fang * tipRatio, r = p.target + tip;
    const nx = (p.x - p.first) / r, ny = p.y / r;
    close(nx, normal);
    const cx = p.first + tip * nx, cy = tip * ny;
    close(Math.hypot(cx - p.first, cy), tip);
    close(Math.hypot(cx - p.x, cy - p.y), p.target);
    close(p.signed, vy * nx - vx * ny);
  }
});

test('the chosen periodic image and common drift leave the same local strike', () => {
  const opts = { y: 1, vx: .25, vy: -.5 };
  assert.deepEqual(bite({ ...opts, seam: true, drift: 3 }), bite(opts));
  close(bite({ y: 1, drift: 3 }).pose.signed, 0);
});

test('tangency and initial overlap preserve first entry, including a negative projection', () => {
  const tangent = bite({ x: 3, y: 2.48, vx: .75 });
  close(tangent.normal, 0);
  close(tangent.pose.first, 3);
  close(tangent.pose.signed, -.75);
  close(bite({ x: 2 }).pose.first, -.48);
});

test('a core hit uses the line of centers and coincident cores have no signed direction', () => {
  const hit = bite({ core: true, x: 3.25, angle: 2.6, vy: -.75 });
  assert.equal(hit.tipRatio, 0);
  close(hit.pose.x, 3.25);
  close(hit.pose.y, 0);
  close(hit.pose.first, 1.75);
  close(hit.pose.signed, -.75);
  const { pose } = bite({ core: true, x: 0, vy: .5 });
  close(pose.x, 0);
  close(pose.y, 0);
  close(pose.first, -pose.target);
  close(pose.signed, 0);
});

test('the drawing preserves signs, even on a seam, and distinguishes missing geometry', () => {
  const up = contactDiagram(bite({ vy: -1 }));
  assert.equal(up, contactDiagram(bite({ vy: -1, seam: true, drift: 1 })));
  assert.notEqual(up, contactDiagram(bite({ vy: 1 })));
  assert.match(up, /projected tip/);
  assert.match(up, /relative sliding/);
  assert.match(contactDiagram(bite({ vy: -1 }), 108), /sideways motion of the cell centers/);
  assert.match(contactDiagram(bite()), /No sideways motion/);
  assert.match(contactDiagram(bite({ x: 1 })), /overlapped/);
  assert.doesNotMatch(contactDiagram(bite({ x: 3, core: true })), /projected tip/);
  assert.doesNotMatch(contactDiagram(bite({ x: 0, core: true })), /<svg|NaN|Infinity/);
});
