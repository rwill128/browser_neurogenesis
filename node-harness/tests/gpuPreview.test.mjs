import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { addedAnatomy, indexFeedingTraits, orderByShape } from '../../sim-server/public/observatory/gpuAnatomy.mjs';
import { PREY_WORDS } from '../../sim-server/public/observatory/gpuPrey.mjs';
import { DIGESTER, huntingLimit } from '../../sim-server/public/observatory/gpuDigestion.mjs';
import { PURSUIT_WORDS, AVOIDANCE_OFFSET } from '../../sim-server/public/observatory/gpuPursuit.mjs';
import { RECORD_WORDS } from '../../sim-server/public/observatory/gpuLifecycle.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from '../../sim-server/public/observatory/gpuMorphology.mjs';
import { cellRows } from '../../sim-server/public/observatory/gpuCellMix.mjs';

test('Fang avoidance follows live mouths across cell and anatomy finders, independently of movement cells', () => {
  const records = new Uint32Array(4*RECORD_WORDS), live = new Float32Array(8*4);
  const pursuit = new Float32Array(4*PURSUIT_WORDS), pattern = live.slice(), pigments = live.slice();
  for (const [i,roles] of [[1,5],[1,7],[1,10],[1,0]].entries()) {
    records.set([2*i,2,0,0,94-i],i*RECORD_WORDS);
    pursuit.set([i===1 ? -1 : 1,60+i,.75],i*PURSUIT_WORDS+AVOIDANCE_OFFSET);
    for (const [j,role] of roles.entries()) {
      const k = (2*i+j)*4;
      live[k+2] = 1;
      pattern[k+2] = role;
      pigments[k+3] = role + (i%2 ? 32 : 16);
    }
  }
  live[4*5+2] = 0; // Lost foot.
  live[4*6+2] = 0; // Lost mouth, surviving fang.
  const data = {records,live,pursuit};
  const expected = new Map([
    [94,{enabled:true,range:60,strength:.75,motor:true}],
    [93,{enabled:false,range:61,strength:.75,motor:true}],
    [92,{enabled:true,range:62,strength:.75,motor:false}],
  ]);
  assert.deepEqual(indexFeedingTraits({...data,pattern}).avoidance,expected);
  assert.deepEqual(indexFeedingTraits({...data,pigments}).avoidance,expected);
  assert.equal(indexFeedingTraits({records,live,pattern}).avoidance.size,0);
});

test('Prey preferences follow living fangs and distinguish inherited weights from the strongest learned change', () => {
  const records = new Uint32Array(5*RECORD_WORDS), live = new Float32Array(5*3*4);
  const preferences = new Float32Array(5*PREY_WORDS), pursuit = new Float32Array(5*PURSUIT_WORDS);
  const pattern = live.slice(), pigments = live.slice(), digestion = new Float32Array(5*18);
  const weights = Float32Array.of(.5,.75,-1,.25);
  for (const [i,role] of [0,-1,0,0,0].entries()) {
    records.set([3*i,3,0,0,81-i],i*RECORD_WORDS);
    const p=i*PREY_WORDS;
    preferences.set(weights,p);
    preferences.set([-.5,.25,.5,i===3 ? 0 : 50+i],p+20);
    for (const [j,type] of (i===4 ? [DIGESTER,DIGESTER,role] : [1,5,role]).entries()) {
      const k=4*(3*i+j);
      live[k+2]=+(!(i===2 && j===2) && !(i===4 && j===0));
      pattern[k+2]=type;
      pigments[k+3]=type+32;
    }
  }
  preferences[12+3]=.25;
  preferences[12+6]=-.75;
  // The last digestion pass recorded two guts. One is no longer alive.
  digestion.set([80,.25,2,0],14*5+4*4);
  const expected = new Map([
    [81,{weights,cutoff:-.5,mask:6,shift:-.75,perGut:50,guts:0,limit:0,raw:0,converted:0}],
    [77,{weights,cutoff:-.5,mask:0,shift:0,perGut:54,guts:1,limit:huntingLimit(54,1),raw:80,converted:.25}],
  ]);
  for (const roles of [{pattern},{pigments}]) {
    const traits=indexFeedingTraits({records,live,pursuit,preferences,digestion,...roles});
    assert.deepEqual(traits.prey,expected);
    assert.equal(traits.avoidance.get(81).motor,true);
  }
  assert.equal(indexFeedingTraits({records,live,pursuit,pattern}).prey.size,0);
});

test('Cell rows include rare living tissues and never round their neighbors up to the whole population', () => {
  const cellCounts=Array(15).fill(1), carrierCounts=cellCounts.slice();
  assert.deepEqual(cellRows({cells:0}),[]);
  cellCounts[1]=142601-14;
  const rows=cellRows({cells:142601,cellCounts,carrierCounts});
  assert.equal(new Set(rows.map(r=>r.name)).size,15);
  assert.equal(rows[0].name,'Fangs');
  assert.equal(rows[0].share,'>99.9%');
  assert.equal(rows[1].name,'Thorns');
  assert.ok(rows.slice(1).every(r=>r.share==='<0.01%'));
});

test('Paused anatomy finder distinguishes permanent additions from growth, unexpressed buds and retired slots', () => {
  const records = new Uint32Array(RECORD_WORDS*5), live = new Float32Array(5*4*4);
  const positions = live.slice(), plan = new Float32Array(live.length*3), pigments = live.slice();
  function set(slot,id,core,original,alive,roles) {
    const o = slot*RECORD_WORDS, first = slot*4;
    records.set([first,4,0,0,id,101,7,0],o);
    records.set([core,alive,4,original],o+12);
    records[o+24] = 3;
    for (const [j,role] of roles.entries()) {
      const k = 4*(first+j);
      positions[k] = j;
      live[k+2] = +(j<alive);
      plan[3*k+6] = 1;
      pigments[k+3] = role;
    }
  }
  set(0,8,2,2,4,[0,1,16,17]);     // Growth alone
  set(1,10,4,2,0,[0,1,33,31]);    // Dead, pending recycling
  set(2,20,2,1,3,[0,31,16,17]);   // Thorn beside a later bud
  set(3,31,3,1,3,[2,33,33,16]);   // Two duplicated mouths
  const matches = addedAnatomy({records,live,positions,plan,pigments});
  assert.deepEqual(matches.map(m=>m.id),[31,20]);
  const [first,second] = matches;
  assert.equal(first.parent,101);
  assert.equal(first.children,3);
  assert.equal(first.generation,7);
  assert.equal(first.added,2);
  assert.equal(first.grown,0);
  assert.deepEqual([...first.roles],[['Mouth',2]]);
  assert.deepEqual([...second.roles],[['Thorn',1]]);
  assert.equal(second.grown,1);
  assert.equal(second.sites.length,6);
  // A blue plate may sit beside a later growth stage, a jet or a normal
  // blue-coated organ. The finder counts the role, never the shell value.
  set(4,41,3,1,4,[2,32+BLUE_ARMOR,32+7,16+2]);
  live[4*(4*4+2)+3]=1;
  records[4*RECORD_WORDS+3]=3;
  const edges=Float32Array.of(16,17,5,1,16,18,7,1,16,19,6,1);
  const plate = addedAnatomy({records,live,positions,plan,pigments,edges}).find(b=>b.id===41);
  assert.equal(plate.blue,1);
  assert.equal(plate.blueLinks,1);
  assert.equal(plate.roles.get('Blue armor'),1);
  assert.equal(plate.grown,1);
  // A violet tip can sprout on a blue plate. The resulting stem kills a
  // fang, so it must never be counted as another permanent blue link.
  set(4,41,4,1,4,[2,32+BLUE_ARMOR,32+VIOLET_POISON,32+VIOLET_POISON]);
  records[4*RECORD_WORDS+3]=3;
  edges[4]=17;
  live[4*19+2]=0;
  const charged = addedAnatomy({records,live,positions,plan,pigments,edges}).find(b=>b.id===41);
  assert.equal(charged.blueLinks,1);
  assert.equal(charged.violet,1);
  assert.equal(charged.spent,1);
  assert.equal(charged.roles.get('Poison'),1);
  assert.equal(charged.sites.length,6);
  // A spent tip still belongs to the inherited plan and remains findable.
  set(4,41,2,1,1,[2,32+VIOLET_POISON,16,17]);
  const spent = addedAnatomy({records,live,positions,plan,pigments,edges}).find(b=>b.id===41);
  assert.equal(spent.violet,0);
  assert.equal(spent.spent,1);
  assert.equal(spent.added,1);
  assert.equal(spent.sites.length,2);
  live[4*17+3]=-1;
  const lost = addedAnatomy({records,live,positions,plan,pigments,edges}).find(b=>b.id===41);
  assert.deepEqual([lost.violet,lost.spent,lost.detached],[0,0,1]);
});

test('Finder puts changed parent-child layouts before matches whose birth plan was copied', () => {
  const records = new Uint32Array(RECORD_WORDS*6), live = new Float32Array(6*3*4);
  const positions = live.slice(), plan = new Float32Array(live.length*3), pigments = live.slice(), edges = live.slice();
  function set(slot,id,parent,core,linkEnd=1) {
    const first = slot*3, o = slot*RECORD_WORDS;
    records.set([first,core,slot,1,id,parent],o);
    records.set([core,core,3,2],o+12);
    for (let j=0; j<core; j++) {
      const k = 4*(first+j);
      live[k+2] = 1;
      plan[3*k+6] = 1;
      pigments[k+3] = j<2 ? 2 : 33;
      positions[k] = (slot%2 ? j : -j)+first;
    }
    edges.set([first,first+linkEnd,6,1],slot*4);
  }
  set(0,87,85,3);
  set(1,88,87,3);
  set(2,92,91,2);
  set(3,96,92,3);
  set(4,99,97,3);
  set(5,100,99,3,2);
  const rows = addedAnatomy({records,live,positions,plan,pigments,edges});
  assert.equal(rows[0].id,96);
  assert.equal(rows[0].relative.id,92);
  assert.equal(rows[0].relative.added,0);
  assert.equal(rows[1].id,100);
  assert.equal(rows[1].relative.id,99);
  assert.ok(rows.find(m=>m.id===88).rank<2);
  // Equal counts, roles and links can still mask a moved tip.
  plan[12*5] = .5;
  assert.ok(addedAnatomy({records,live,positions,plan,pigments,edges}).find(m=>m.id===88).rank>=2);
});

async function previewPage(t) {
  const { chromium } = createRequire(new URL('../../sim-server/package.json',import.meta.url))('playwright-core');
  const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu'] });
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
  const url='http://localhost/observatory/?gpu=resident&bench=1&paused=1&size=4&seed=1467904446&habitat=archipelago';
  return {page,errors,url};
}

test('GPU preview opens classic and wider maps in either direction and survives a damaged alternate save', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t => {
  const {page,errors,url}=await previewPage(t);
  const advance=async tick=>{
    await page.locator('#advance').click();
    await page.waitForFunction(n=>window.gpuPreviewStats.census?.tick===n,tick);
  };
  const capture=async (suffix,tick)=>{
    await page.goto(url+suffix);
    await page.waitForFunction(()=>window.gpuPreviewStats?.census?.tick===0);
    if(tick)await advance(tick);
    const saved=page.waitForEvent('download');
    await page.locator('#gpuSave').click();
    return {path:await (await saved).path(),tick,census:await page.evaluate(()=>window.gpuPreviewStats.census)};
  };
  const wide=await capture('',0);
  const classic=await capture('&spacing=classic',1);
  const input=page.locator('#gpuFile');
  // Corrupt the last payload byte, after the header has passed. This
  // exercises rollback after the candidate has configured the canvas.
  const damaged=await readFile(wide.path);
  damaged[damaged.length-1]^=1;
  await page.evaluate(()=>{window.originalDevice=window.gpuPreview.scene.device;});
  await input.setInputFiles({name:'damaged.basin-gpu',mimeType:'application/octet-stream',buffer:damaged});
  await page.waitForFunction(()=>document.querySelector('#gpuFileHint').textContent.includes('damaged'));
  assert.ok(await page.evaluate(()=>window.originalDevice===window.gpuPreview.scene.device));
  await advance(2);
  for (const file of [wide,classic]) {
    await input.setInputFiles(file.path);
    await page.waitForFunction(({tick,width})=>window.gpuPreviewStats.census?.tick===tick &&
      window.gpuPreview.scene.width===width && window.gpuPreviewStats.camera,
    {tick:file.tick,width:file===wide ? 2700 : 2400});
    const {width,height,fieldSize,view,vent,census,bound}=await page.evaluate(()=>{
      const {width,height,fieldSize,foodVents,device}=window.gpuPreview.scene;
      const {camera:view,census}=window.gpuPreviewStats;
      const context=document.querySelector('#water').getContext('webgpu');
      return {width,height,fieldSize,view,vent:foodVents[0],census,bound:context.getConfiguration().device===device};
    });
    assert.ok(bound);
    assert.deepEqual([width,height,fieldSize],file===wide ? [2700,1980,432] : [2400,1760,384]);
    assert.deepEqual([view.x,view.y],[width/2,height/2]);
    assert.equal(new URL(page.url()).searchParams.get('spacing'),file===wide ? null : 'classic');
    assert.deepEqual(census,file.census);
    await page.locator('#gpuFindVent').click();
    await page.waitForFunction(({x,y})=>{
      const c=window.gpuPreviewStats.camera;
      return Math.hypot(c.x-x,c.y-y)<.001;
    },vent);
    assert.equal(await page.locator('#gpuBirthPlans').count(),1);
    await page.locator('#gpuCellMix button[data-role="2"]').click();
    await page.locator('#watchNav').waitFor();
    await page.keyboard.press('Escape');
    await advance(file.tick+1);
    // Restart must use the spacing of the last opened file. Loading it
    // again then follows the normal same-device restore path.
    await page.reload();
    await page.waitForFunction(()=>window.gpuPreviewStats?.census?.tick===0);
    assert.equal(await page.evaluate(()=>window.gpuPreview.scene.width),width);
    await page.evaluate(()=>{window.originalDevice=window.gpuPreview.scene.device;});
    await input.setInputFiles(file.path);
    await page.waitForFunction(t=>window.gpuPreviewStats.census?.tick===t &&
      document.querySelector('#gpuFileHint').textContent.includes('Opened GPU save'),file.tick);
    assert.ok(await page.evaluate(()=>window.originalDevice===window.gpuPreview.scene.device));
  }
  assert.deepEqual(errors,[]);
});

test('Resident preview draws from GPU storage, restores a paused world and reuses its census', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t => {
  const {page,errors,url}=await previewPage(t);
  await page.goto(url);
  await page.waitForFunction(() => window.gpuPreviewStats?.census || document.querySelector('#status').textContent.includes('stopped'));
  assert.ok(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  assert.ok(await page.locator('#archive').isHidden());
  const start = await page.evaluate(() => window.gpuPreviewStats);
  assert.equal(start.ticks,0);
  assert.equal(start.census.tick,0);
  assert.ok(await page.locator('#gpuCensus').isVisible());
  assert.equal(await page.locator('#gpuPopulation').textContent(),'176');
  const mix=page.locator('#gpuCellMix');
  const counts=await mix.locator('tbody tr').evaluateAll(rows=>rows.map(row=>{
    const [cells,share,bodies]=Array.from(row.querySelectorAll('td'),cell=>cell.textContent);
    return [Number(row.querySelector('button').dataset.role),Number(cells.replaceAll(',','')),
      Number(bodies.replaceAll(',','')),parseFloat(share)];
  }));
  const expected=start.census.cellCounts.map((n,i)=>[i-1,n,start.census.carrierCounts[i]])
    .filter(([,n])=>n).sort((a,b)=>b[1]-a[1] || a[0]-b[0]);
  assert.deepEqual(counts.map(row=>row.slice(0,3)),expected);
  for(const [,n,,share] of counts) assert.ok(Math.abs(share-100*n/start.census.cells)<=.051);
  // No geometry transfer until the first click. Even switching tissues
  // and wrapping around a list reuses that single read for this pause.
  await page.evaluate(()=>{
    window.maps=0;
    window.originalMap=GPUBuffer.prototype.mapAsync;
    GPUBuffer.prototype.mapAsync=function(...args){window.maps++;return window.originalMap.apply(this,args);};
  });
  const vent = page.locator('#gpuFindVent');
  const sites = await page.evaluate(()=>window.gpuPreview.scene.foodVents.length);
  assert.ok(sites>1);
  assert.equal(await vent.locator('b').textContent(),sites.toLocaleString());
  const atVent = i=>{
    const { x,y } = window.gpuPreview.scene.foodVents[i];
    const view = window.gpuPreviewStats.camera;
    const canvas = document.querySelector('#water');
    const span = Math.min(canvas.clientWidth,canvas.clientHeight)/view.zoom;
    return Math.hypot(view.x-x,view.y-y)<.001 && span>=300 && span<=440 && !view.focus;
  };
  for (const i of [0,1]) {
    await vent.click();
    await page.waitForFunction(atVent,i);
    assert.equal(await vent.locator('b').textContent(),(i+1)+' / '+sites);
  }
  await vent.evaluate((button,n)=>{for(let i=1;i<n;i++) button.click();},sites);
  await page.waitForFunction(atVent,0);
  assert.equal(await page.evaluate(()=>window.maps),0);
  const nav=page.locator('#watchNav');
  await mix.locator('button[data-role="1"]').click();
  const avoidance = nav.locator('#gpuAvoidance');
  await avoidance.waitFor();
  await vent.evaluate(button=>button.click());
  assert.equal(await vent.locator('b').textContent(),'1 / '+sites);
  assert.match(await avoidance.textContent(),/^Fang avoidance gene · (off|on\n\d+ units · \d+% max steering(\nNo live movement cells)?)$/);
  await page.keyboard.press('Escape');
  await mix.locator('button[data-role="0"]').click();
  const prey = nav.locator('#gpuPrey');
  await prey.waitFor();
  assert.match(await nav.locator('#gpuDigestion').innerText(),/(Hunts below [\d.]+|Inherited threshold) · [\d.]+ per gut/);
  const green = nav.locator('#gpuGreen');
  assert.match(await green.innerText(),/Dye scent · (off|seek (stronger|weaker) · \d+%)/);
  assert.deepEqual(await prey.locator('.prey-scores span').evaluateAll(rows=>rows.map(row=>row.firstChild.textContent.trim())),
    ['Chloroplasts','Mouths','Fangs','Gene match']);
  for (const weight of await prey.locator('b').allTextContents()) assert.match(weight,/^([+−][01]\.\d{2}|≈?0)$/);
  assert.match(await prey.innerText(),/Refuses to bite below −0\.\d\d\s+No learned change from bites$/);
  await page.keyboard.press('Escape');
  await mix.locator('button[data-role="2"]').click();
  await green.waitFor();
  assert.match(await green.innerText(),/Green dye · \d+\/\d+ emitting\s+Light conversion \+0\.0%/);
  await page.keyboard.press('Escape');
  for(const [role,,bodies] of expected.filter(row=>row[2]>1).slice(0,2)) {
    const button=mix.locator('button[data-role="'+role+'"]');
    const name=await button.innerText();
    await button.click();
    await nav.waitFor();
    assert.ok((await page.locator('#watchSubject').innerText()).startsWith(name+' · '));
    const index=nav.locator('output');
    assert.equal(await index.textContent(),'1 / '+bodies);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await index.textContent(),bodies+' / '+bodies);
    await page.keyboard.press('ArrowRight');
    assert.equal(await index.textContent(),'1 / '+bodies);
    await page.keyboard.press('Escape');
    assert.equal(await button.evaluate(el=>document.activeElement===el),true);
  }
  assert.equal(await page.evaluate(()=>{GPUBuffer.prototype.mapAsync=window.originalMap;return window.maps;}),1);
  await page.keyboard.press('0');
  await mix.locator('summary').click();
  assert.ok(await page.locator('#gpuFind').isDisabled());
  assert.ok(await page.locator('#gpuFindArmor').isDisabled());
  assert.ok(await page.locator('#gpuFindPoison').isDisabled());
  assert.equal(await page.locator('#gpuFindCount').textContent(),'0');
  assert.equal(await page.locator('#gpuEdited').textContent(),'0');
  assert.equal(await page.locator('#gpuPassed').textContent(),'0');
  // Move all organs and strands without ever updating a JS mass point.
  // Returning to precisely the same camera must produce different pixels.
  const area = { x:110,y:140,width:730,height:320 };
  const first = await page.screenshot({ clip:area });
  await page.evaluate(async () => {
    const sim = window.gpuPreview;
    const { scene } = sim;
    const { readScene } = await import('./gpuWorld.mjs');
    const { positions:shift } = await readScene(scene,['positions']);
    for (let k=0;k<shift.length;k+=4) {
      shift[k] = (shift[k]+30)%scene.width;
      shift[k+1] = (shift[k+1]+45)%scene.height;
    }
    scene.device.queue.writeBuffer(scene.positions,0,shift);
    sim.submit(0,window.gpuPreviewStats.camera);
    await sim.done();
  });
  assert.notDeepEqual(await page.screenshot({ clip:area }),first);
  await page.locator('#advance').click();
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===1);
  const savedCensus = await page.evaluate(() => window.gpuPreviewStats.census);
  // Keep the byte comparison in Chrome. The file must include the state
  // used to display new growth and any recycled slots, as well as motion.
  await page.evaluate(async () => {
    const { readScene } = await import('./gpuWorld.mjs');
    const s = window.gpuPreview.scene;
    const pursuit=s.tracked.get('Pursuit inclinations and memory');
    const { PURSUIT_WORDS, AVOIDANCE_OFFSET } = await import('./gpuPursuit.mjs');
    const data=await readScene({ device:s.device, pursuit },['pursuit']);
    const switches=new Set();
    for(let j=AVOIDANCE_OFFSET;j<176*PURSUIT_WORDS;j+=PURSUIT_WORDS){
      const [flag,range,strength]=data.pursuit.subarray(j,j+3);
      switches.add(flag);
      if(!(range>=24 && range<=96 && strength>=0 && strength<=1))throw Error('Invalid avoidance traits');
    }
    if(!switches.has(1)||!switches.has(-1)||switches.size!==2)throw Error('Missing founder variation');
    // An explicitly silent variant must stay silent after reopening.
    s.device.queue.writeBuffer(pursuit,4*AVOIDANCE_OFFSET,Float32Array.of(-1,35,.25));
    window.visualSnapshot = () => readScene({
      pursuit,
      device:s.device, positions:s.positions, live:s.live, edges:s.edges,
      pigment:s.tracked.get('Cell identity'), tissue:s.tracked.get('Strand tissue'),
      flow:s.world.fluid.solver.state, scratch:s.world.fluid.solver.temp,
    },['pursuit','positions','live','edges','pigment','tissue','flow','scratch']);
    window.savedVisuals = await window.visualSnapshot();
  });
  const saving = page.waitForEvent('download');
  await page.locator('#gpuSave').click();
  const file = await saving;
  assert.match(file.suggestedFilename(),/\.basin-gpu$/);
  await page.locator('#speed button').last().click();
  await vent.click();
  await page.waitForFunction(atVent,1);
  await page.locator('#play').click();
  await page.waitForFunction(() => window.gpuPreviewStats.ticks>6);
  assert.ok(await page.evaluate(atVent,1));
  assert.ok(await page.locator('#gpuCensus').isHidden());
  await page.locator('#play').click();
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===window.gpuPreview.tick);
  assert.ok(await page.locator('#gpuCensus').isVisible());
  await page.keyboard.press('0');
  const later = await page.evaluate(() => window.gpuPreviewStats.ticks);
  // Both flow planes are owned by the water solver, outside the scene's
  // storage allocator. Overwrite both so even unused scratch space matters.
  await page.evaluate(() => {
    const s = window.gpuPreview.scene;
    const {state,temp} = s.world.fluid.solver;
    for (const plane of [state,temp])
      s.device.queue.writeBuffer(plane,0,new Uint8Array(plane.size).fill(42));
  });
  await page.locator('#gpuFile').setInputFiles({
    name:'invalid.basin-gpu', mimeType:'application/octet-stream', buffer:Buffer.from('wrong format'),
  });
  await page.waitForFunction(() => document.querySelector('#gpuFileHint').textContent.includes('Could not open'));
  assert.equal(await page.evaluate(() => window.gpuPreview.tick),later);
  await page.locator('#gpuFile').setInputFiles(await file.path());
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===1);
  assert.ok(await page.evaluate(async () => {
    const restored = await window.visualSnapshot();
    return Object.entries(restored).every(([key,values]) => {
      const saved = new Uint8Array(window.savedVisuals[key].buffer);
      return new Uint8Array(values.buffer).every((v,i) => v===saved[i]);
    });
  }));
  await page.evaluate(() => {
    const sim = window.gpuPreview;
    sim.census = () => { throw new Error('Panning should reuse the completed census.'); };
  });
  await page.locator('#plus').click();
  await page.waitForFunction(z => window.gpuPreviewStats.camera.zoom>z,start.camera.zoom);
  await page.mouse.move(510,450);
  await page.mouse.down();
  await page.mouse.move(590,480);
  await page.mouse.up();
  await page.waitForFunction(x => window.gpuPreviewStats.camera.x!==x,start.camera.x);
  await page.keyboard.press('0');
  await page.waitForFunction(z => window.gpuPreviewStats.camera.zoom===z,start.camera.zoom);
  assert.equal(await page.evaluate(() => window.gpuPreviewStats.ticks),1);
  assert.ok(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  // Restart with a new WebGPU device. Buffer creation order may differ.
  await page.reload();
  await page.waitForFunction(() => window.gpuPreviewStats?.census?.tick===0);
  await page.locator('#gpuFile').setInputFiles(await file.path());
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===1);
  assert.deepEqual(await page.evaluate(() => window.gpuPreviewStats.census),savedCensus);
  await page.locator('#advance').click();
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===2);
  assert.ok(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  // Reach real mutations without waiting for the frame limiter. Use
  // the production step control to refresh the paused snapshot.
  await page.evaluate(async()=>{
    const sim=window.gpuPreview;
    for(let i=0;i<64;i++){
      sim.submit(64,window.gpuPreviewStats.camera);
      await sim.done();
    }
  });
  await page.locator('#advance').click();
  await page.waitForFunction(()=>window.gpuPreviewStats.census?.tick===4099);
  await page.locator('#gpuFind').click();
  await page.waitForSelector('#gpuBirthPlans');
  assert.equal(await page.locator('#gpuNovelty').textContent(),'New pattern of connections');
  assert.equal(await page.locator('#gpuBirthPlans canvas').count(),2);
  const current=await page.locator('#watchKind').textContent();
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await page.locator('#watchKind').textContent(),current);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('#watchKind').textContent(),current);
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#gpuBirthPlans').isHidden());
  assert.ok(Number(await page.locator('#gpuShapes').textContent())>0);
  // The armor finder should reuse the completed anatomy search, even in
  // a run where no mutation produced surviving armor at this pause.
  const { blueArmor, blueArmorParents, violetPoison, violetReady, preyEaten, cellsEaten, linkKills } =
    await page.evaluate(()=>window.gpuPreviewStats.census);
  assert.ok(preyEaten>0 && cellsEaten>=preyEaten && linkKills<=preyEaten,
    JSON.stringify({preyEaten,cellsEaten,linkKills}));
  assert.equal(await page.locator('#gpuEaten b').textContent(),preyEaten.toLocaleString());
  const kills = await page.locator('#gpuEaten').getAttribute('title');
  assert.ok(kills.includes('Kills through cells · '+(preyEaten-linkKills).toLocaleString()));
  assert.ok(kills.includes('Kills through links · '+linkKills.toLocaleString()));
  assert.ok(kills.includes('Total cells eaten · '+cellsEaten.toLocaleString()));
  assert.ok(blueArmorParents>=0 && blueArmorParents<=blueArmor);
  assert.equal(await page.locator('#gpuArmorCount').textContent(),blueArmor.toLocaleString());
  assert.equal(await page.locator('#gpuFindArmor').isEnabled(),blueArmor>0);
  await page.evaluate(()=>{ GPUBuffer.prototype.mapAsync=()=>{throw Error('Unexpected read during finder switch');}; });
  if (blueArmor) {
    await page.locator('#gpuFindArmor').click();
    await page.waitForSelector('#gpuBirthPlans');
    assert.match(await page.locator('#watchSubject').textContent(),/^[1-9]\d* blue cells? · /);
    assert.equal(await page.locator('#watchNav output').textContent(),'1 / '+blueArmor);
    if (blueArmor>1) {
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('#watchNav output').textContent(),blueArmor+' / '+blueArmor);
    }
    await page.keyboard.press('Escape');
  }
  assert.ok(violetReady>=0 && violetReady<=violetPoison);
  assert.equal(await page.locator('#gpuPoisonCount').textContent(),violetPoison.toLocaleString());
  assert.equal(await page.locator('#gpuFindPoison').isEnabled(),violetPoison>0);
  if (violetPoison) {
    await page.locator('#gpuFindPoison').click();
    await page.waitForSelector('#gpuBirthPlans');
    assert.match(await page.locator('#watchSubject').textContent(),/^Poison · \d+ armed · \d+ spent(?: · [1-9]\d* detached)?$/);
    assert.equal(await page.locator('#watchNav output').textContent(),'1 / '+violetPoison);
    if (violetPoison>1) {
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('#watchNav output').textContent(),violetPoison+' / '+violetPoison);
    }
  }
  assert.deepEqual(errors,[]);
});

async function spliceTrial(world) {
  const { createScene, readScene } = await import('./observatory/gpuWorld.mjs');
  const { setupLifecycle } = await import('./observatory/gpuLifecycle.mjs');
  const { createGpuBodyView } = await import('./observatory/gpuBodyView.mjs');
  const s = createScene(world,{dynamic:true});
  const { device } = s;
  device.pushErrorScope('validation');
  setupLifecycle(s);
  const view = await createGpuBodyView(s,document.createElement('canvas'));
  try {
    // Run the display hook by itself. Copy one active part and one bud
    // into the inherited core, pass both on, then remove both again.
    const original = s.bodies.find(b => b.stages.length && b.springs.length);
    const source = s.index.get(original.massPoints[0]);
    const edge = s.links.findIndex(l=>l.spring===original.springs[0]);
    const n = original.massPoints.length, m = original.springs.length, core = original.core;
    const a = s.points.length, b = s.links.length;
    function splice(src,edgeSrc,dst,edgeDst,count,links,remove,insert,kind=1) {
      const job = new Uint32Array(36);
      job[0] = 1;
      job.set([src,dst,count,edgeSrc,edgeDst,links],6);
      job.set([core,remove,insert,0,0,n,m,kind,2,core,m-1,1],24);
      device.queue.writeBuffer(s.jobs,0,job);
      const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
      for (const run of s.spawnHooks) run(pass,1);
      pass.end();
      device.queue.submit([encoder.finish()]);
    }
    splice(source,edge,a,b,n+2,m+2,0,2);
    splice(a,b,a+64,b+128,n+2,m+2,0,0);
    splice(a+64,b+128,a+128,b+256,n,m,2,0);
    splice(source,edge,a+192,b+384,n+2,m+2,0,2,7);
    splice(a+192,b+384,a+256,b+512,n+2,m+2,0,0);
    splice(source,edge,a+320,b+640,n+1,m+1,0,1,10);
    splice(a+320,b+640,a+384,b+768,n+1,m+1,0,0);
    const { cells, strands } = await readScene({device,
      cells:s.tracked.get('Cell identity'), strands:s.tracked.get('Strand tissue'),
    },['cells','strands']);
    const same = (v,x,y,len)=>v.subarray(4*x,4*(x+len)).every((val,i)=>val===v[4*y+i]);
    const code = i => cells[4*i+3];
    return {
      original: same(cells,source,a,core),
      dormant: same(cells,source+core,a+core+2,n-core),
      gold: code(a+core)===code(source)+32 && code(a+core+1)===code(source+core)+16,
      newEdges: strands[4*(b+m)+3]===-strands[4*edge+3] && strands[4*(b+m+1)+3]===-strands[4*(edge+m-1)+3],
      passed: same(cells,a,a+64,n+2) && same(strands,b,b+128,m+2),
      pruned: same(cells,source,a+128,n) && same(strands,edge,b+256,m),
      blue: [code(a+192+core),code(a+192+core+1),code(a+256+core),code(a+256+core+1)],
      violet: [code(a+320+core),code(a+384+core)],
    };
  } finally {
    view.destroy();
    s.destroy();
    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
  }
}

test('Resident rendering distinguishes copied organs from buds through inheritance and pruning', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async () => {
  const { startChrome } = await import('../../scripts/webgpu-world.mjs');
  const { launchFeatures } = await import('../../sim-server/public/observatory/worldFeatures.mjs');
  const host = await startChrome({seed:1467904446,scale:4,habitat:'archipelago',...launchFeatures(),
    controller:'genetic'}, {intervene:spliceTrial});
  try {
    assert.deepEqual(await host.intervene(),{
      original:true,dormant:true,gold:true,newEdges:true,passed:true,pruned:true,
      blue:Array(4).fill(32+BLUE_ARMOR),
      violet:Array(2).fill(32+VIOLET_POISON),
    });
  } finally { await host.dispose(); }
});

test('A paused tour shows each new structure once before duplicates and known forms',()=>{
  const bodies=[1,2,3,4,5].map(id=>({id}));
  const novel=new Map([[2,0],[3,0],[4,2],[5,3]]);
  assert.deepEqual(orderByShape(bodies,novel).map(b=>b.id),[2,4,5,1,3]);
  assert.deepEqual(orderByShape(bodies,new Map()),bodies);
});
