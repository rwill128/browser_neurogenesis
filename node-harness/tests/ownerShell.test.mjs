import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { depositShell } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { contactPatch, wearPatch, validRing } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { seedShell, initShell, sizeShell, packShell, runShell, commitShell } from '../../sim-server/public/observatory/ownerShell.mjs';
import { seedTissues, initTissues, tissueSize, packTissues, readTissues, writeTissues,
  commitTissues } from '../../sim-server/public/observatory/ownerTissues.mjs';

function wounded() {
  const cell = { nodeType:N.PHOTOSYNTHETIC, ageTicks:50, radius:2, coatTarget:.6, shell:.6, localReserve:30 };
  const body = {
    creatureEnergy:90, energyCostFromBaseNodes:7.2, spatialGrid:{ surfaceTick:60 },
    absoluteAgeTicks:60, springs:[],
    surfaceGenes:{ hardness:.5, toxin:.7, resistance:.5 },
    massPoints:[
      { ...cell, venomLoad:.5, reactionArmor:.001, toxinStock:.03 },
      { ...cell, nodeType:N.PREDATOR, fangExtension:.3, edgeWear:.35, toxinLoad:.25,
        rootStrain:.4, fouling:.2, localPower:.7 },
      { ...cell, nodeType:N.PREDATOR, shell:.8, thorn:true, venom:.65, venomStock:.2 },
    ],
  };
  for (const [i,p] of body.massPoints.entries()) {
    const patch = contactPatch(p,{ nx:1, ny:0, width:1.13 },204);
    wearPatch(p,patch,i === 1 ? .599 : .05,i === 0 ? 59 : 1);
  }
  return body;
}

test('worker coating spends once, preserves a recent wound and heals a second ring', t => {
  const rules = config.EVOLUTION_RULES;
  config.EVOLUTION_RULES = 204;
  t.after(() => { config.EVOLUTION_RULES = rules; });
  const body = wounded(), expected = structuredClone(body), initial = structuredClone(body);
  const at = 1 + tissueSize(body), dt = 1/60;
  const data = new Float64Array(new SharedArrayBuffer(8 * (at + sizeShell(body) + 1))).fill(-2);
  const draft = structuredClone(body);
  draft.massPoints = body.massPoints.map(p => ({ radius:p.radius }));
  initTissues(draft,structuredClone(seedTissues(body)));
  initShell(draft,structuredClone(seedShell(body)));
  assert.equal(packTissues(body,data,0),at-1);
  assert.equal(packShell(body,data,at),true);
  readTissues(draft,data,0);
  writeTissues(draft,data,0);
  assert.equal(runShell(draft,data,at,dt),true);
  depositShell(expected,dt,60,true,204);
  assert.deepEqual(body,initial);
  assert.equal(draft.creatureEnergy,expected.creatureEnergy);
  assert.deepEqual(draft.massPoints.map(p=>p.localReserve),expected.massPoints.map(p=>p.localReserve));
  assert.equal(body.massPoints[0].shell,expected.massPoints[0].shell);
  assert.ok(expected.massPoints[1].ring === undefined && initial.massPoints[1].ring);
  assert.ok(expected.massPoints[2].venomStock > initial.massPoints[2].venomStock);
  commitTissues(body,data,0);
  commitShell(body,data,at);
  assert.deepEqual(body,expected);
  assert.ok(body.massPoints.every(p=>validRing(p,204)));
  assert.equal(data[at-1],-2);
  assert.equal(data.at(-1),-2);
});

test('unsupported observers and excess wounds fall back without overwriting adjacent plans', () => {
  const body = wounded();
  body.massPoints = Array.from({length:12}, () => structuredClone(body.massPoints[0]));
  const data = new Float64Array(sizeShell(body)+1).fill(-1);
  assert.equal(packShell(body,data,0),false);
  assert.equal(data.at(-1),-1);
  const audited = wounded();
  audited.spatialGrid.weaponAudit = { spend() {} };
  assert.equal(packShell(audited,data,0),false);
});
