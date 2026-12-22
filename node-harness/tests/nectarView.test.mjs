import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { receiveMeal } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { NECTAR_RULES, nectarCapacity } from '../../sim-server/public/full-sim/js/engine/nectar.mjs';
import { lifetimeSources } from '../../sim-server/public/observatory/feedingWatch.mjs';
import { nectarFor } from '../../sim-server/public/observatory/nectarView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const basin = rules => createBasin({ rules, scale:1, seed:1351, habitat:'basin', controller:'adaptive', gpu:false });

test('leaf stock, paid mouthful and lifetime nectar stay distinct through transfer and replay', async t => {
  const w = await basin(NECTAR_RULES);
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(),'ng-nectar-'));
  t.after(() => rm(dir,{ recursive:true,force:true }));
  const path = join(dir,'grazing.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  w.step();
  const first = packView(w).packet, view = unpackDisplay(first);
  assert.equal(first.nectarRows,undefined);
  const host = w.living.get(0), leaf = host.massPoints[7], i = 7;
  const grazer = w.population.find(b => b !== host && b.massPoints.some(p => p.nodeType === 1));
  const j = grazer.massPoints.findIndex(p => p.nodeType === 1), mouth = grazer.massPoints[j];
  const amount = .25730123456789;
  leaf.nectar = nectarCapacity(host,leaf)/2;
  grazer.energyGainedFromEating += amount;
  grazer.nectarEaten = amount;
  receiveMeal(mouth,amount,w.tick,'nectar');
  const paid = packView(w).packet;
  await writer.capture(w);
  function verify(world, fresh) {
    const b = world.living.get(grazer.id);
    assert.equal(b.nectarEaten,amount);
    assert.equal(lifetimeSources(b,undefined,world.rules).find(row => row[0] === 'Nectar')[1],amount);
    assert.equal(nectarFor(world,world.living.get(host.id))?.[i],fresh ? 128 : undefined);
    const signal = nectarFor(world,b)?.[j];
    if (fresh) assert.ok(signal < 0);
    else assert.equal(signal,undefined);
  }
  verify(w,true);
  verify(unpackDisplay(paid,view),true);
  const saved = unpackRecording(paid);
  verify(saved,true);
  assert.ok(saved.population.every(b => !b.shape));
  w.step();
  leaf.nectar = 0;
  receiveMeal(mouth,.25,w.tick,'plankton');
  grazer.energyGainedFromEating += .25;
  verify(unpackDisplay(packView(w).packet,view),false);
  await writer.capture(w);
  await writer.finish();
  const file = await openReview(new Blob([await readFile(path)]));
  for (const k of [1,0,1]) verify((await file.frame(k)).view,k === 0);
  unpackDisplay(first,view);
  assert.ok(!Object.hasOwn(view.living.get(grazer.id),'nectarEaten'));
});

test('legacy or malformed nectar cannot become a leaf, meal or lifetime receipt', async t => {
  const old = await basin(NECTAR_RULES-1), w = await basin(NECTAR_RULES);
  t.after(() => { old.dispose(); w.dispose(); });
  old.step();
  w.step();
  const prior = packView(old).packet;
  assert.equal(prior.nectarRows,undefined);
  const packet = packView(w).packet, row = [0,0,7,255];
  assert.throws(() => unpackRecording({...prior,nectarRows:[row]}),/nectar/);
  for (const rows of [[], [row,row], [[0,0]], [[0,-1]], [[0,Infinity]], [[0,1e12]],
    [[0,0,1,22]], [[0,0,7,-11]], [[0,0,7,0]], [[0,0,7,256]], [[0,0,7,12,7,12]]])
    assert.throws(() => unpackRecording({...packet,nectarRows:rows}),/nectar/);
});
