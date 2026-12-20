import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { recoilView } from '../../sim-server/public/observatory/recoilView.mjs';

const cells=[{type:N.JET},{type:N.SWIMMER},{type:N.EATER}];
const p={cell:1,x:2,y:0,turn:.1};
const sample={tick:33,pushes:[p],speeds:[0,2]};
const render=(recoil=sample,forward=0)=>recoilView(cells,{recoil,motion:{forward}},33,(k,v)=>k+' '+v);

test('the combined push and each arrow turn with the sensory frame',()=>{
  const pos=cell=>'cell-'+cells.indexOf(cell);
  const straight=render();
  assert.match(straight.arrows(pos),/cell-0 rotate\(-90.00\)/);
  assert.match(straight.chart,/rotate\(-90.00\)/);
  assert.match(straight.chart,/Net push now 2.00 units\/s/);
  assert.match(straight.chart,/Spin added 5.73°\/s clockwise/);
  const left=render(sample,Math.PI/2);
  assert.match(left.arrows(pos),/cell-0 rotate\(-180.00\)/);
  assert.match(left.chart,/rotate\(-180.00\)/);
  const cancel=render({tick:33,pushes:[p,{...p,x:-2,cell:2}],speeds:[0]});
  assert.match(cancel.chart,/Net push now 0.00 units\/s/);
  assert.match(cancel.chart,/Spin added 11.46°\/s clockwise/);
  assert.doesNotMatch(cancel.chart,/rotate|NaN|Infinity/);
  assert.match(cancel.arrows(pos),/cell-1 rotate/);
  const idle=render({tick:33,pushes:[],speeds:[1,0]});
  assert.equal(idle.arrows(pos),'');
  assert.match(idle.chart,/Net push now 0.00 units\/s/);
});

test('stale, corrupt or incomplete recoil stays off the map',()=>{
  for(const changes of [{tick:32},{speeds:[0,3]},{speeds:[NaN,2]},{speeds:[]},
    {speeds:Array(61).fill(2)},{pushes:[null]},{pushes:[p,p]},
    ...[{cell:3},{cell:0},{x:Infinity},{turn:'3'},{y:NaN}].map(m=>({pushes:[{...p,...m}]}))])
    assert.equal(render({...sample,...changes}),undefined);
  assert.equal(render(sample,NaN),undefined);
});
