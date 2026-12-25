import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, interval } from '../../scripts/summarize-mouth-returns.mjs';

const a={
  seed:17, habitat:'tidelands', scale:4, rules:205,
  start:0, end:600, mouthTicks:100, leafTicks:300, mouth:15, light:60,
  overflow:15, scraps:1, bites:21, strip:900, linkFood:4, physics:0,
  children:{mouthFirst:2,leafFirst:1,neither:0,unknown:0},
  living:{mouthFirst:8,leafFirst:6,neither:3}, maxGen:1, pop:17, births:3,
};
const b={...a,start:600,end:1200,mouthTicks:200,mouth:0,scraps:0,bites:0,births:6};

test('a late window retains unfed cells, excludes link income and distinguishes pooled rates from the median',()=>{
  const summary=compare([a,b,{...a,seed:19,mouthTicks:30}],0,600);
  assert.equal(summary.worlds[0].afterOverflow,1);
  assert.equal(summary.worlds[0].solar,.2);
  assert.equal(summary.pooled.ratio,(30/130)/.2);
  assert.equal(summary.median,(.15/.2+.5/.2)/2);
  assert.equal(summary.pooled.children.mouthFirst,4);
  assert.equal(compare([a,b],600,1200).pooled.ratio,0);
  assert.equal(compare([a,b],0,1200).pooled.ratio,.25);
});

test('incomplete, missing, double counted or corrupted trials never quietly enter the comparison',()=>{
  for (const rows of [[a],[a,a,b],[a,{...b,mouth:NaN}],[a,{...b,start:610}],
    [a,{...b,births:8}],[a,{...b,overflow:81}],[a,{...b,seed:4}],[a,{...b,pop:0}]])
    assert.throws(()=>interval(rows,0,1200));
  for (const extra of [{habitat:'archipelago'}, {rules:204}, {scale:8}, {trial:'pilot'}])
    assert.throws(()=>compare([a,{...a,...extra,seed:19}],0,600),/Mixed/);
  assert.throws(()=>compare([a,b,{...a,seed:20}],0,1200),/Incomplete/);
  assert.throws(()=>compare([{...a,mouthTicks:0}],0,600),/Both organs/);
});

test('consecutive parent and offspring births accumulate while the longest chain stays a maximum',()=>{
  const counts={majority:{mouth:1,leaf:1,other:1},repeat:{mouth:1,leaf:0},longest:{mouth:3,leaf:1}};
  const rows=[{...a,...counts},{...b,...counts}];
  const result=interval(rows,0,1200);
  assert.equal(result.longest.mouth,3);
  assert.equal(result.repeat.mouth,2);
  assert.equal(result.majority.other,2);
  assert.deepEqual(compare(rows,0,1200),compare([result],0,1200));
});

test('a paid approach can straddle a window but cannot be counted without a bite',()=>{
  const x={...a,courses:1,catches:0,descendantCatches:0};
  const y={...b,courses:0,catches:1,descendantCatches:1,bites:1,mouth:2};
  const result=interval([x,y],0,1200);
  assert.equal(result.courses,1);
  assert.equal(result.catches,1);
  assert.equal(result.descendantCatches,1);
  for (const bad of [b,{...y,catches:2},{...y,descendantCatches:2},{...y,courses:-1}])
    assert.throws(()=>interval([x,bad],0,1200),/pursuit/);
  assert.throws(()=>interval([a,y],0,1200),/pursuit/);
});
