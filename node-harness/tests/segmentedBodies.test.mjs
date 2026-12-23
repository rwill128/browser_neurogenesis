import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { clearGeometry } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { LINK_FIELDS, MOUTH_LINK_RULES } from '../../sim-server/public/full-sim/js/engine/linkGenes.mjs';
import { rowOf, sameOrgan } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { decodeBody, decodeGamete, encodeBody, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { repeatedChanges, tissueName } from '../../sim-server/public/observatory/tissues.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const rules = 186;
const segmented = b => b.blueprintPoints.some(p => p.segmentSite !== undefined);
const section = p => Math.abs(p.segmentSite) >> 3;
const depth = p => Math.abs(p.segmentSite) & 7;
const spine = b => b.blueprintPoints.filter(p => p.segmentSite && !depth(p)).sort((a,b) => section(a) - section(b));
const anatomy = b => b.blueprintPoints.map(p => [p.policyLocus, p.segmentSite, p.segmentGroup,
  p.organRepeat, tissueName(p), p.fangAngle, p.venom, p.eyeTargetType, p.canBeGrabber]);
async function basin(t, revision = rules, seed = 1321) {
  const w = await createBasin({ rules: revision, scale: 4, seed, controller: 'adaptive', habitat: 'tidelands', gpu: false });
  t.after(() => w.dispose());
  return w;
}

async function digest(w) {
  const hash = createHash('sha256');
  for await (const block of checkpointFrames(w)) hash.update(block);
  return hash.digest('hex');
}

function checkAddressing(body) {
  const sites = new Set(), groups = new Map(), shared = new Map(), rows = new Map();
  for (const p of body.blueprintPoints) {
    assert.equal(p.frameSite, undefined);
    if (p.segmentSite === undefined) continue;
    assert.ok(Number.isInteger(p.segmentSite) && section(p) >= 1 && section(p) <= 24 && depth(p) <= 2);
    assert.ok(depth(p) || p.segmentSite > 0);
    assert.ok(!sites.has(p.segmentSite));
    sites.add(p.segmentSite);
    assert.ok(Number.isInteger(p.segmentGroup) && p.segmentGroup >= 1 && p.segmentGroup <= 24);
    if (!groups.has(section(p))) groups.set(section(p), p.segmentGroup);
    assert.equal(p.segmentGroup, groups.get(section(p)));
    if (!p.organRepeat) continue;
    const key = p.segmentGroup + '/' + depth(p);
    if (!shared.has(key)) shared.set(key, p);
    const template = shared.get(key);
    assert.equal(rowOf(p), rowOf(template));
    if (!rows.has(rowOf(p))) rows.set(rowOf(p), key);
    assert.equal(rows.get(rowOf(p)), key, 'different regions must not share organ instructions');
    assert.ok(sameOrgan(p, template));
    const mirrored = Math.sign(p.segmentSite) !== Math.sign(template.segmentSite);
    assert.ok(p.fangAngle === (mirrored ? -template.fangAngle : template.fangAngle));
  }
}

function checkReflection(body, centers) {
  // Founders are rotated, so compare axial and transverse displacements
  // relative to the actual spine instead of the map's axes.
  const dx = centers.at(-1).relX - centers[0].relX;
  const dy = centers.at(-1).relY - centers[0].relY;
  const bySite = new Map(body.blueprintPoints.map(p => [p.segmentSite, p]));
  for (const p of body.blueprintPoints) {
    if (p.segmentSite < 0 || !depth(p)) continue;
    const q = bySite.get(-p.segmentSite), c = bySite.get(section(p) * 8);
    assert.equal(p.radius, q.radius);
    assert.ok(Math.abs(dx*(p.relX-q.relX) + dy*(p.relY-q.relY)) < 1e-8);
    assert.ok(Math.abs(dx*(p.relY+q.relY-2*c.relY) - dy*(p.relX+q.relX-2*c.relX)) < 1e-8);
  }
  const links = new Map();
  for (const s of body.blueprintSprings) {
    const a = body.blueprintPoints[s.p1Index], b = body.blueprintPoints[s.p2Index];
    if (!depth(a) && !depth(b)) continue;
    const key = [Math.abs(a.segmentSite), Math.abs(b.segmentSite)].sort().join('/');
    const material = [...LINK_FIELDS, 'stiffness', 'contractility', 'isRigid'].map(k => s[k]);
    if (!links.has(key)) links.set(key, material);
    else {
      assert.deepEqual(material, links.get(key));
      links.delete(key);
    }
  }
  assert.equal(links.size, 0, 'unpaired link');
}

function bentSpine(b) {
  const axis = spine(b).map(p => b.massPoints.find(q => q.policyOrigin === p.policyLocus));
  const linked = (a,c) => a && c && b.springs.some(s => (s.p1 === a && s.p2 === c) || (s.p1 === c && s.p2 === a));
  for (let i = 1; i < axis.length - 1; i++) {
    const a = axis[i-1], c = axis[i], d = axis[i+1];
    if (!linked(a,c) || !linked(c,d)) continue;
    const ux = c.pos.x - a.pos.x, uy = c.pos.y - a.pos.y;
    const vx = d.pos.x - c.pos.x, vy = d.pos.y - c.pos.y;
    const angle = Math.atan2(ux*vy - uy*vx, ux*vx + uy*vy);
    if (Math.abs(angle) > Math.PI / 18) return true;
  }
  return false;
}

test('Tidelands starts with articulated spines, paired appendages and independently specialized ends alongside radial and loose bodies', async t => {
  const old = await basin(t, rules - 1);
  assert.ok(!old.population.some(segmented));
  const w = await basin(t);
  const axial = w.population.filter(segmented);
  assert.ok(w.population.some(b => b.blueprintPoints.some(p => p.frameSite === 0)));
  assert.ok(w.population.some(b => !segmented(b) && b.blueprintPoints.every(p => p.frameSite === undefined)));
  const lengths = new Set();
  let paired = 0, distinct = 0;
  for (const b of axial) {
    checkAddressing(b);
    assert.ok(clearGeometry(b.blueprintPoints, b.blueprintSprings));
    const cells = new Map(b.massPoints.map(p => [p.policyOrigin, p]));
    const bySite = new Map(b.blueprintPoints.map(p => [p.segmentSite, p]));
    const centers = spine(b);
    lengths.add(centers.length);
    assert.ok(centers.length >= 3);
    checkReflection(b, centers);
    if (tissueName(centers[0]) !== tissueName(centers.at(-1))) distinct++;
    for (let i = 1; i < centers.length; ++i) {
      const a = cells.get(centers[i-1].policyLocus), c = cells.get(centers[i].policyLocus);
      assert.ok(b.springs.some(s => (s.p1 === a && s.p2 === c) || (s.p1 === c && s.p2 === a)));
    }
    const pairs = new Set();
    for (const p of b.blueprintPoints) {
      assert.equal(tissueName(cells.get(p.policyLocus)), tissueName(p));
      const other = bySite.get(-p.segmentSite);
      if (p.segmentSite > 0 && p.organRepeat && other?.organRepeat && sameOrgan(p, other))
        pairs.add(section(p));
    }
    if (pairs.size > 1) paired++;
  }
  assert.ok(lengths.size > 1 && paired && distinct, JSON.stringify({ count: axial.length, lengths: [...lengths], paired, distinct }));
  assert.ok(!axial.some(bentSpine));
  for (let i = 0; i < 24; ++i) w.step();
  assert.equal(w.state.instabilityTelemetry.totalPhysicsRemoved, 0);
  assert.ok(axial.some(b => w.living.has(b.id) && bentSpine(b)), 'no intact spinal joint bent by 10 degrees');
  for (const b of w.population.filter(segmented)) {
    for (const p of b.massPoints) assert.ok(Number.isFinite(p.pos.x + p.pos.y));
  }
});

function breed(w, mutation) {
  w.controls.mutation = mutation;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.step();
}

test('a whole axial scaffold survives direct reproduction and a running checkpoint', async t => {
  const w = await basin(t);
  breed(w, 0);
  let copies = 0;
  for (const child of w.population) {
    if (!child.generation || child.pollenParentId != null) continue;
    const parent = w.living.get(child.parentBodyId);
    if (!parent || !segmented(parent)) continue;
    assert.deepEqual(anatomy(child), anatomy(parent));
    checkAddressing(child);
    copies++;
  }
  assert.ok(copies > 0);
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu:false });
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  w.step();
  copy.step();
  assert.equal(await digest(copy), await digest(w));
});

test('one inherited tissue change can reach multiple sections while each working organ keeps a separate locus', async t => {
  // A nearly collinear spine here used to fail the strut crossing check.
  const w = await basin(t, rules, 1326);
  for (const b of w.population.filter(segmented)) assert.ok(clearGeometry(b.blueprintPoints, b.blueprintSprings));
  breed(w, 200);
  let changed = 0;
  for (const child of w.population.filter(segmented)) {
    if (!child.generation) continue;
    checkAddressing(child);
    assert.deepEqual(anatomy(decodeBody(encodeBody(child), w.state, rules)), anatomy(child));
    const loci = child.blueprintPoints.map(p => p.policyLocus);
    assert.equal(loci.length, new Set(loci).size);
    const parent = w.living.get(child.parentBodyId);
    if (!parent) continue;
    for (const change of repeatedChanges(parent, child)) {
      const retained = p => p.organRepeat && rowOf(p) === change.row;
      const original = new Map(parent.blueprintPoints.filter(retained).map(p => [p.policyLocus, p]));
      const copies = child.blueprintPoints.filter(p => retained(p) && original.has(p.policyLocus));
      assert.equal(copies.length, change.copies);
      for (const p of copies) {
        const live = child.massPoints.find(q => q.policyOrigin === p.policyLocus);
        assert.equal(tissueName(original.get(p.policyLocus)), change.oldRole);
        assert.equal(tissueName(live), change.newRole);
      }
      if (new Set(copies.map(section)).size > 1) changed++;
    }
  }
  assert.ok(changed > 0);
});

test('archived axial sites reject malformed addresses, duplicate sites, conflicting regions and mixed frame kinds', async t => {
  const w = await basin(t);
  const b = w.population.find(b => segmented(b) && b.blueprintPoints.some(p => depth(p) > 0));
  const bytes = encodeBody(b);
  assert.throws(() => decodeBody(bytes, w.state, rules - 1), /Invalid/);
  for (const edit of [
    p => { p.segmentSite = -8; }, p => { p.segmentSite = 25 * 8; },
    p => { p.segmentSite = 11; }, p => { p.segmentSite = 9.5; },
    p => { p.segmentSite += 2 ** 32; }, p => { delete p.segmentSite; },
    p => { delete p.segmentGroup; }, p => { p.segmentGroup = 0; },
    p => { p.segmentGroup = 25; }, p => { p.segmentGroup = p.segmentGroup % 24 + 1; },
    p => { p.canBeGrabber = !p.canBeGrabber; }, // Conflicting instructions in a shared pair.
    (p, axis) => { p.segmentSite = axis.segmentSite; }, p => { p.frameSite = 17; },
  ]) {
    const copy = decodeBody(bytes, w.state, rules);
    const p = copy.blueprintPoints.find(p => depth(p) > 0);
    edit(p, copy.blueprintPoints.find(q => q.segmentSite === section(p) * 8));
    assert.throws(() => decodeBody(encodeBody(copy), w.state, rules), /Invalid/, String(edit));
  }
});

for (const revision of [rules,MOUTH_LINK_RULES])
test('R'+revision+' pollen and dormant seeds retain segmented tissue through storage and wakeup', async t => {
  const w = await basin(t,revision);
  w.controls.mutation = 0;
  const axial = w.population.filter(segmented);
  // Offer only axial parents for one assisted encounter. Both possible
  // scaffold donors must preserve their original sites at zero mutation.
  for (const b of axial) {
    b.ticksSinceBirth = Math.ceil(.68*b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = false;
    Object.assign(b.dispersalGenes, { allocation:1, affinity:.3, tolerance:.2 });
  }
  while (!w.dispersal.motes.length && w.tick < 20) w.step();
  const grain = w.dispersal.motes.find(m => m.kind === 'pollen');
  assert.ok(grain, 'no pollen released');
  const donor = decodeGamete(encodeGamete(grain.donor), revision);
  assert.deepEqual(anatomy(donor.genome), anatomy(w.living.get(donor.record.id)));
  const mouths = body => body.blueprintSprings.map(s => s.mouth);
  assert.deepEqual(mouths(donor.genome),mouths(w.living.get(donor.record.id)));
  if (revision >= MOUTH_LINK_RULES) {
    assert.ok(mouths(donor.genome).every(Number.isFinite));
    delete donor.genome.blueprintSprings[0].mouth;
    assert.throws(() => decodeGamete(encodeGamete(donor), revision), /Invalid/);
    donor.genome.blueprintSprings[0].mouth = grain.donor.genome.blueprintSprings[0].mouth;
  }
  donor.genome.blueprintPoints[0].segmentSite = -8;
  assert.throws(() => decodeGamete(encodeGamete(donor), revision), /Invalid/);
  const receiver = axial.find(b => b.id !== donor.record.id);
  receiver.dispersalGenes.allocation = 0;
  Object.assign(grain, receiver.massPoints[0].pos, { vx:0, vy:0, threshold:0 });
  w.step();
  const restored = await loadFrames(checkpointFrames(w), undefined, { gpu:false });
  t.after(() => restored.dispose());
  const seed = restored.dispersal.motes.find(m => dormantSeeds.get(m)?.pollenParentId === donor.record.id);
  assert.ok(seed, 'targeted pollination did not yield a dormant seed');
  const embryo = decodeBody(seedFrame(seed, encodeBody), restored.state, revision);
  assert.equal(embryo.pollenParentId, donor.record.id);
  assert.equal(embryo.parentBodyId, receiver.id);
  const frame = w.living.get(embryo.alleleSource.frame);
  assert.ok(segmented(frame));
  assert.deepEqual(anatomy(embryo), anatomy(frame));
  assert.deepEqual(anatomy(seed.embryo), anatomy(frame));
  assert.deepEqual(embryo.springs.map(s => s.mouth),mouths(embryo));
  assert.deepEqual(mouths(seed.embryo),mouths(embryo));
  assert.ok(!dormantSeeds.has(seed));
});
