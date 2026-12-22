import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { indexGrips, gripCohort, matchGrips, forcedGap } from '../gripCohort.mjs';
import { digest, historyWitness } from '../claspHistory.mjs';
import { main, parseArgs, checkPaidTicks } from '../../scripts/grip-cohort.mjs';

const fixture = blocks => indexGrips(blocks,18000);
const born=(id,born=0,parent=null,donor=null,fertilized=null,release=null)=>({id,born,parent,donor,fertilized,release,anatomy:10});
const pair=(a,b,first,ticks=1,ab=0)=>({a,b,first,last:first+ticks-1,ticks,ab,ba:0,contacts:ticks,eligible:0,firstRegion:[2,2]});
const row=(tick,roster=[],pairs=[],washes=[])=>({tick,roster,pairs,washes});
function sample(){
  return fixture([row(18000,[born(0),born(1),born(2),born(3,17700,0),born(4,18000,1)],
    [pair(0,3,17990,11,20)],[{payer:0,target:3}]),
    row(18600,[born(5,18002,3),born(6,18010,0,1,17990,17900),born(7,18010,1,0,18009,17801),
      born(8,18011,0,1,18008,18007),born(9,18012,1)],
      [pair(0,3,18001),pair(1,6,18035),pair(1,7,18040),pair(3,5,18100,100),pair(2,3,18200)]),
    row(19200,[born(10,18601,3)],[pair(3,5,18601,100),pair(3,10,18602)])]);
}

test('admissions include non-meeting children, older seeds, both pollen routes, and right-censoring',()=>{
  const b=sample();
  const {admissions:a,coverage:c}=gripCohort(b);
  assert.deepEqual([a.total,a.complete.n,a.partial],[6,5,1]);
  assert.deepEqual([a.complete.metEither,a.complete.metAnyone,a.complete.pollen.possible],[3,3,3]);
  assert.equal(a.byOrigin.preFertilized.pollen.forward.n,1);
  assert.equal(a.byOrigin.prePollen.bearer.forward.n,1);
  assert.equal(a.byOrigin.newPollen.metEither,0);
  assert.equal(c.priorParentPairs,1);
  assert.equal(c.newParentPartial,1); // 18602 through 19201
  assert.equal(c.fullParents,3);
});

test('multiple sites in a tick, negative flow, opposite direction, and administrative limits',()=>{
  const b=sample();
  b.observe({flows:[[18100,5,0,3,1,-.3],[18100,3,2,5,3,.8],[18100,3,4,5,5,-.1],
    [18603,3,2,5,3,.5],[18699,3,1,5,0,.4],[18700,3,0,5,1,1]],payments:[]});
  const a=gripCohort(b);
  const first=a.admissions.byOrigin.direct.bearer.forward.energy;
  // 18603 exceeds admission+600. 18700 exceeds first grip+599.
  assert.deepEqual([first.open,first.repeat,first.paidTicks,first.amount],[1,0,1,1.1]);
  const r=a.parent.all;
  assert.deepEqual([r.forward.energy.paidTicks,r.forward.energy.amount,r.reverse.energy.amount],[3,2,.1]);
  assert.equal(r.forward.energy.renewed,1);
  assert.equal(a.extension.all.forward.energy.amount,3);
});

test('a paid-tick gap is insufficient unless the recorded pair must have separated',()=>{
  assert.equal(forcedGap([pair(3,4,10,25)],10,34),false);
  assert.equal(forcedGap([pair(3,4,10,3),pair(3,4,20,5)],11,23),true);
  assert.equal(forcedGap([{first:1,last:20,ticks:3}],8,15),true);
  assert.equal(forcedGap([{first:1,last:20,ticks:3}],8,9),false);
  assert.equal(forcedGap([pair(0,1,1)],1,1),false);
});

test('one B per generation opportunity, other partners are counted separately, and direction is material',()=>{
  const b=sample();
  b.observe({flows:[[18100,5,1,3,0,-4],[18200,2,0,3,0,3]],
    payments:[[18100,5,1,3,0,.2],[18200,3,0,2,0,.15]]});
  const {parentToChild:g,thirdParty:d}=gripCohort(b);
  assert.equal(g.opportunities,1);
  assert.deepEqual(g.energy.receivedEarlier.examples[0].ids,[0,3,5]);
  assert.equal(g.wash.receivedEarlier.sent,0);
  assert.equal(g.wash.receivedEarlier.received,1);
  assert.equal(d.energy.receivedEarlier.sent,0);
  assert.equal(d.energy.receivedEarlier.received,1);
  assert.deepEqual(d.wash.receivedEarlier.examples[0].ids,[0,3,2]);
});

test('a previous grip in the same block is not an eligible earlier block',()=>{
  const b=fixture([row(18000,[born(0),born(1,17900,0)]),
    row(18600,[born(2,18005,1)],[pair(0,1,18001,2,2),pair(1,2,18123)]),row(19200)]);
  b.observe({flows:[[18001,0,0,1,0,2],[18123,1,0,2,0,1]],payments:[]});
  assert.equal(gripCohort(b).parentToChild.opportunities,0);
});

test('matching uses precontact features, supports age and exposure checks, no shared IDs and root sensitivity',()=>{
  function p(a,b,first,anatomy=10,region='0/2',ticks=2,birth=0){
    return {a,b,u:{born:birth,anatomy,root:3},v:{born:17000,anatomy},reg:region,end:18600,
      first,initial:{ticks,contacts:ticks,eligible:0}};
  }
  const c=p(0,10,18010), d=p(2,11,18030);
  const ctl=p(3,12,18011,10,'0/2',7),same=p(0,13,18011),other=p(4,14,18020);
  const pool=[same,other,ctl,p(5,10,18010),p(6,12,18010,5,'1/2'),p(7,13,18010,21),p(8,14,18010,10,'0/2',2,650)];
  assert.deepEqual(matchGrips([d,c],pool),[[c,ctl],[d,other]]);
  assert.deepEqual(matchGrips([c],pool,{sameAdult:true}),[[c,same]]);
  assert.deepEqual(matchGrips([c],pool,{exposure:true}),[[c,other]]);
  assert.deepEqual(matchGrips([d,c],pool,{balanced:true}),[[c,ctl]]);
});

test('exploratory earlier service must precede the first grip with any parent, not just the newest child',()=>{
  const b=fixture([row(16800,[born(0),born(1),born(2,16100,0)],[pair(1,2,16400)], [{payer:2,target:1}]),
    row(17400,[],[pair(0,2,17100)], [{payer:0,target:2}]),row(18000),
    row(18600,[born(3,18100,2)],[pair(2,3,18170)]),row(19200)]);
  b.observe({flows:[],payments:[[18170,2,0,3,0,.4]]});
  const r=gripCohort(b);
  const check=r.parentToChild.wash.exploratory.beforeAnyParentGrip;
  assert.equal(check.repeaters.earlierThirdParty,1);
  assert.equal(check.repeaters.earlierChild,0);
});

test('a discordant family contributes once and earlier sending alone is not a receipt',()=>{
  const b=fixture([row(18000,[born(0),born(1,17000,0),born(2,17000,0)],
    [pair(0,1,17500,1,.1),{...pair(0,2,17600),ba:.3}]),
    row(18600,[born(3,18001,1),born(4,18002,2)],[pair(1,3,18100),pair(2,4,18200)]),row(19200)]);
  b.observe({flows:[[18100,1,0,3,0,.1]],payments:[]});
  const x=gripCohort(b).parentToChild.energy.exploratory.siblings;
  assert.equal(x.pairedFamilies,1);
  assert.deepEqual([x.paidMean,x.otherMean],[1,0]);
  assert.deepEqual(x.direction.recipient,{n:1,sent:1});
  assert.deepEqual(x.direction.outbound,{n:1,sent:0});
});

test('same-block incoming energy remains visible but is excluded from sibling negatives',()=>{
  const b=fixture([
    row(18000,[born(0),born(1,17900,0)],[pair(0,1,17990)]),
    row(18600,[born(2,18001,1)],[pair(0,1,18002),pair(1,2,18003)]),
    row(19200),
  ]);
  b.observe({flows:[[18002,0,0,1,0,2],[18003,1,0,2,0,.5]],payments:[]});
  const r=gripCohort(b).parentToChild.energy;
  assert.equal(r.receivedEarlier.n,0);
  assert.equal(r.noPriorReceipt.sent,1);
  assert.equal(r.exploratory.sameBlockEarlierReceipt.sent,1);
  assert.equal(r.exploratory.siblings.direction.neither.n,0);
});

test('CLI requires bounded witnessed intervals and per-directory opening overrides',()=>{
  for(const args of [[],['0','1200','a'],['600','900','a'],['1200','600','a'],
    ['600','1200'],['600','1200','--open=a','b'],['600','1200','b','--open=a','--open=c'],
    ['600','1200','a','--unknown'],['600','1200','a','--json','--check']])
    assert.throws(()=>parseArgs(args));
});

// Test the real receipt and transfer readers with tiny opaque checkpoint bytes.
async function archive(t,seed,recordEvents=false){
  const path=await mkdtemp(join(tmpdir(),'grip-cohort-'));
  t.after(()=>rm(path,{recursive:true,force:true}));
  const file=name=>join(path,name), witness=historyWitness();
  const stamp={rules:168,seed,scale:12};
  const base={...stamp,mode:'normal',n:3,births:1,deaths:0,generation:1,frames:[],maxError:0,
    mounts:{attempts:[]},examples:{},splits:[],returns:[]};
  const bytes=(amount,cell)=>Buffer.from(JSON.stringify({from:600,to:1200,flows:[[601,2,cell,0,0,-amount]],payments:[]}));
  let log='';
  for(const tick of [600,1200]){
    const n=tick===600?0:1;
    const roster=n?[]:[born(0),born(1),born(2,500,0)];
    const pairs=n?[{...pair(0,2,601,1,1),clean:0}]:[];
    const events={siteTicks:n,flowTicks:n,energy:n,cleanTicks:0,clean:0};
    const transferDigest=n&&recordEvents?await digest([bytes(1,0)]):undefined;
    const line=JSON.stringify({...base,...row(tick,roster,pairs),events,transferDigest})+'\n';
    log+=line;
    witness.add(line);
    const save=file('tick-'+tick+'.ngz');
    await writeFile(save,'checkpoint '+seed+' '+tick);
    await witness.publish(save,{...stamp,tick});
  }
  await writeFile(file('history.log'),log+'{"partial":');
  const transfer=(amount,cell=0)=>writeFile(file('transfers-1200.json.gz'),gzipSync(bytes(amount,cell)));
  await transfer(1);
  return {path,file,transfer};
}

test('a cell swap with identical block totals fails the recorded event digest',async t=>{
  const a=await archive(t,1,true), args=['--check','600','1200',a.path];
  assert.match(await main(args),/1 had recorded event digests/);
  await a.transfer(1,1);
  await assert.rejects(main(args),/Transfer digest mismatch at tick 1200/);
});

test('CLI keeps separate worlds and ignores only bytes after the witnessed end',async t=>{
  const a=await archive(t,1),b=await archive(t,2);
  await rename(a.file('tick-600.ngz'),a.file('start.ngz'));
  const args=['600','1200',a.path,'--open='+a.file('start.ngz'),'--receipt='+a.file('tick-600.history.json'),b.path];
  const reports=JSON.parse(await main([...args,'--json']));
  assert.deepEqual(reports.map(r=>[r.seed,r.parent.all.forward.energy.amount,r.traces.length]),[[1,1,1],[2,1,1]]);
  const networks=JSON.parse(await main(['--networks',...args]));
  assert.deepEqual(networks.map(r=>[r.seed,r.stats.energy,r.series,r.chain.p50,r.directions.other.trials]),
    [1,2].map(seed=>[seed,1,[{end:1200,senders:1,forks:0,chains:0}],null,0]));
  const families=JSON.parse(await main(['--families',...args]));
  assert.deepEqual(families.map(r=>[r.seed,r.sustained.cohort,r.all.categories.all.runs]),[[1,0,0],[2,0,0]]);
  assert.match(await main(args),/## Seed 1[\s\S]+## Seed 2/);
  assert.match(await main(['--check',...args]),/checked 1 transfer block/);
});

test('no missing receipts, modified prefixes or unverified transfer blocks',async t=>{
  const a=await archive(t,1), args=['--check','600','1200',a.path];
  await a.transfer(2);
  await assert.rejects(main(args));
  await rm(a.file('transfers-1200.json.gz'));
  await assert.rejects(main(args),/ENOENT/);
  await a.transfer(1);
  for(const tick of [600,1200]){
    const path=a.file('tick-'+tick+'.ngz');
    await writeFile(path,'tampered');
    await assert.rejects(main(args),/Checkpoint digest mismatch/);
    await writeFile(path,'checkpoint 1 '+tick);
  }
  await writeFile(a.file('history.log'),'different history');
  await assert.rejects(main(args),/Truncated history/);
  await rm(a.file('tick-600.history.json'));
  await assert.rejects(main(args),/ENOENT/);
});

test('paid-tick timing must be compatible with both the grip and directional wash counts',()=>{
  const p={...pair(0,1,15,2),last:25}, w={payer:1,target:0,ticks:2};
  const trace={flows:[[15,0,1,1,2,1]],payments:[[15,1,3,0,1],[25,1,1,0,0]]};
  checkPaidTicks({pairs:[p],washes:[w]},trace);
  assert.throws(()=>checkPaidTicks({pairs:[p],washes:[{...w,ticks:1}]},trace),/Distinct wash ticks/);
  trace.flows[0][0]=20;
  assert.throws(()=>checkPaidTicks({pairs:[p],washes:[w]},trace),/More active ticks/);
});
