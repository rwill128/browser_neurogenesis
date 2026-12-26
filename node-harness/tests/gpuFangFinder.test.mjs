import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { RECORD_WORDS } from '../../sim-server/public/observatory/gpuLifecycle.mjs';
import { fangFeeders } from '../../sim-server/public/observatory/gpuAnatomy.mjs';
import { fangUpkeepFactor } from '../../sim-server/public/observatory/gpuFangUpkeep.mjs';
import { DIGESTER, DIGEST_RATE, gutCapacity, huntingLimit } from '../../sim-server/public/observatory/gpuDigestion.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from '../../sim-server/public/observatory/gpuMorphology.mjs';
import { supervisedChrome } from '../../scripts/supervise-chrome.mjs';

test('Fang finder checks lifetime diets, active fangs and credits since birth', () => {
  const records = new Uint32Array(11*RECORD_WORDS), pulse = new Uint32Array(11*4*4);
  const positions = new Float32Array(pulse.length), pigments = positions.slice(), live = positions.slice();
  function body(id,roles,active,meals,born=0) {
    const k = id*16;
    records.set([4*id,roles.length,0,0,id,0,1,0,born],id*RECORD_WORDS);
    roles.forEach((role,j) => {
      const p = k+4*j;
      pigments[p+3] = role;
      live[p+1] = [BLUE_ARMOR,VIOLET_POISON].includes(role%16) ? 0 : 1;
      live[p+2] = Number(j<active);
      pulse.set([meals[j]??0,99,99,99],p);
      positions[p] = p;
    });
  }
  body(1,[-1,15,31],3,[100]); // thorns, including a grown and an added thorn
  body(2,[0,17],1,[95]); // unexpressed mouth
  body(3,[32,18],1,[96]); // added fang and unexpressed chloroplast
  body(4,[5,16],1,[0,99]); // no active fang
  body(5,[0],0,[100]); // dead
  body(6,[0],1,[91],92); // stale timestamp
  body(7,[0,16,32+DIGESTER,16+DIGESTER],3,[82,88]); // added gut and a future bud
  body(8,[0,2,33],3,[100]);
  body(9,[32,32+BLUE_ARMOR,32+VIOLET_POISON,-1],4,[74]); // only fang and thorn store energy
  body(10,[0],1,[101]);
  const digestion = new Float32Array(18*11);
  digestion.set([87,.25,1,0],14*11+4*7);
  const matches = fangFeeders({records:new Float32Array(records.buffer),positions,live,pigments,digestion,
    events:new Float32Array(pulse.buffer)},100);
  assert.deepEqual(matches.map(b=>[b.id,b.strict,b.fangs,b.lastMeal]),[
    [7,true,2,88],[9,true,1,74],[6,true,1,0],[10,true,1,0],
    [8,false,1,100],[3,false,1,96],[2,false,1,95],
  ]);
  assert.equal(matches.at(-1).sites.length,1);
  assert.deepEqual(matches.map(b=>b.activeTissues),[3,2,1,1,3,1,1]);
  assert.deepEqual(matches.slice(0,2).map(b=>[b.guts,b.raw,b.converted]),[[1,87,.25],[0,0,0]]);
  assert.deepEqual([...matches[0].span],[28,4,0,0]);
});

test('Fang finder shares paused navigation, reuses one read and reports actual feeding', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t => {
  const { chromium } = createRequire(new URL('../../sim-server/package.json',import.meta.url))('playwright-core');
  const browser = await chromium.launch({ channel:'chrome', headless:true, ...supervisedChrome(), args:['--enable-gpu'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport:{ width:960,height:660 } });
  const errors = [];
  page.on('pageerror',e => errors.push(e.message));
  const root = new URL('../../sim-server/public/',import.meta.url);
  await page.route('http://localhost/**',async route => {
    let path = new URL(route.request().url()).pathname.slice(1);
    if (path==='observatory/') path += 'index.html';
    const type = { html:'text/html', css:'text/css', mjs:'text/javascript', js:'text/javascript', svg:'image/svg+xml' };
    const contentType = type[path.split('.').at(-1)];
    if (!contentType || !/^(observatory|full-sim)\//.test(path)) return route.abort();
    const body = await readFile(new URL(path,root));
    return route.fulfill({ contentType,body });
  });
  await page.goto('http://localhost/observatory/?gpu=resident&bench=1&paused=1&size=4&seed=1467904446&habitat=archipelago');
  await page.waitForFunction(() => window.gpuPreviewStats?.census || document.querySelector('#status').textContent.includes('stopped'));
  assert.ok(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  const find = page.locator('#gpuFindFangs'), nav = page.locator('#watchNav');
  await page.evaluate(() => {
    window.reads = 0;
    const map = GPUBuffer.prototype.mapAsync;
    GPUBuffer.prototype.mapAsync = function(...args) {
      window.reads++;
      return map.apply(this,args);
    };
  });
  await find.click();
  await nav.waitFor();
  await page.waitForFunction(()=>window.gpuPreviewStats.camera?.focus?.[1]>0);
  assert.equal(await page.locator('#gpuNovelty').textContent(),'No prey taken since opening');
  const gut = page.locator('#gpuDigestion');
  assert.match(await gut.getAttribute('title'), /10%.*once per tick/);
  const [state,raw,gene,rate,converted] = (await gut.innerText()).split('\n');
  const perGut = Number(gene.match(/ · ([\d.]+) per gut$/)[1]);
  assert.ok(perGut>=6 && perGut<=gutCapacity(1));
  if (state==='Hungry') {
    const n=Number(rate.match(/^(\d+) gut cells? · up to [\d.]+\/tick$/)[1]);
    assert.equal(raw,'Stored prey 0 / '+gutCapacity(n));
    assert.equal(gene,'Hunts below '+huntingLimit(perGut,n)+' · '+perGut+' per gut');
    assert.equal(converted,'Digested 0 this tick');
  } else {
    assert.equal(state,'No gut cells · Cannot hunt');
    assert.equal(raw,'No storage or digestion');
    assert.equal(gene,'Inherited threshold · '+perGut+' per gut');
    assert.equal(rate,undefined);
  }
  assert.match(await page.locator('#watchSubject').textContent(),/fangs? · /);
  const upkeep = nav.locator('small');
  assert.ok(await upkeep.isVisible());
  const [,factor,fangs,cells] = (await upkeep.textContent()).match(/^Fang upkeep (\d\.\d{2})× · (\d+)\/(\d+) cells$/);
  assert.equal(factor,fangUpkeepFactor(Number(fangs),Number(cells)).toFixed(2));
  assert.ok(await page.locator('#gpuBirthPlans').isHidden());
  assert.ok(await page.locator('#gpuBiteKey').isVisible());
  assert.deepEqual(await page.locator('#gpuBiteKey span').allTextContents(),['Took prey','Injured','Blocked','Self-injury']);
  const first = await page.locator('#watchKind').textContent();
  await page.keyboard.press('ArrowLeft');
  assert.notEqual(await page.locator('#watchKind').textContent(),first);
  await nav.locator('[data-step="1"]').click();
  assert.equal(await page.locator('#watchKind').textContent(),first);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!window.gpuPreviewStats.camera?.focus);
  assert.ok(await find.evaluate(el=>document.activeElement===el));
  await find.click();
  assert.equal(await page.locator('#watchKind').textContent(),first);
  assert.equal(await page.evaluate(()=>window.reads),1);
  await page.locator('#closeWatch').click();
  await page.evaluate(async () => {
    const sim = window.gpuPreview;
    for (let i=0;i<8;i++) {
      sim.submit(64,window.gpuPreviewStats.camera);
      await sim.done();
    }
  });
  await page.locator('#advance').click();
  await page.waitForFunction(()=>window.gpuPreviewStats.census?.tick===513);
  await find.click();
  await nav.waitFor();
  const found = await nav.evaluate(el=>{
    const n=Number(el.querySelector('output').textContent.split('/')[1]);
    for (let i=0;i<n;i++) {
      if (el.querySelector('#gpuNovelty.new')) return true;
      el.querySelector('[data-step="1"]').click();
    }
    return false;
  });
  assert.ok(found);
  assert.match(await page.locator('#gpuNovelty').textContent(),/^Took prey /);
  const [after,stock,threshold,speed] = (await gut.innerText()).split('\n');
  const [,stored,capacity] = stock.match(/^Stored prey ([\d.]+) \/ ([\d.]+)$/).map(Number);
  const [,limit,inherited] = threshold.match(/^Hunts below ([\d.]+) · ([\d.]+) per gut$/).map(Number);
  const [,count,maximum] = speed.match(/^(\d+) gut cells? · up to ([\d.]+)\/tick$/).map(Number);
  assert.equal(capacity,gutCapacity(count));
  assert.equal(limit,huntingLimit(inherited,count));
  assert.equal(maximum,Number((count*DIGEST_RATE).toFixed(2)));
  assert.ok(stored<=capacity && limit<=capacity,JSON.stringify({stored,capacity,limit}));
  assert.equal(after,stored>=capacity ? 'Full · Hunting paused' :
    stored>=limit ? 'Satisfied · Hunting paused' : 'Hungry');
  assert.ok(await nav.evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('#zoom').getBoundingClientRect().top));
  await page.setViewportSize({width:390,height:650});
  await page.waitForFunction(()=>document.querySelector('#focus span').getBoundingClientRect().bottom <=
    document.querySelector('#watchNav').getBoundingClientRect().top);
  assert.ok(await page.locator('#focus span').isVisible());
  // Narrow layouts can scroll through the long sensory profile without
  // moving the creature or its navigation controls offscreen.
  await nav.evaluate(el=>{el.firstElementChild.scrollTop=el.firstElementChild.scrollHeight;});
  assert.ok(await nav.evaluate(el=>el.querySelector('#gpuPrey').getBoundingClientRect().bottom<=
    el.querySelector('.watch-steps').getBoundingClientRect().top));
  await page.keyboard.press('ArrowRight');
  assert.equal(await nav.evaluate(el=>el.firstElementChild.scrollTop),0);
  await page.locator('#play').click();
  assert.ok(await nav.isHidden());
  assert.ok(await find.isHidden());
  assert.deepEqual(errors,[]);
});
