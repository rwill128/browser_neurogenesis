import test from 'node:test';
import assert from 'node:assert/strict';
import {sendsToSeveral,neighborRoutes,gripNetwork} from '../../sim-server/public/observatory/gripNetwork.mjs';
import {claspMatch,claspIndex} from '../../sim-server/public/observatory/claspView.mjs';
const row=(a,b,flow,scrubA=0,scrubB=0)=>({a,b,flow,scrubA,scrubB});
const panel=(rows,id=0,tracked)=>gripNetwork(rows,id,10762,tracked,n=>n<.001?'&lt;0.001':n.toFixed(3));

test('simultaneous outgoing transfers and opposite wash on the same grip',()=>{
  const rows=[
    row(15724,12888,.1049820550750185),
    row(15724,15649,.19419332245836196,.0070495329661811905),
    // The transfer archive does not say who initiated the wash-only grip.
    row(15257,15724,0,.00030974578250917155)
  ];
  assert.ok(sendsToSeveral(rows,15724));
  assert.equal(sendsToSeveral(rows,15649),false);
  assert.deepEqual(neighborRoutes(rows,15724),[
    {other:12888,grips:1,sent:rows[0].flow,received:0,wash:0,washed:0},
    {other:15257,grips:1,sent:0,received:0,wash:rows[2].scrubA,washed:0},
    {other:15649,grips:1,sent:rows[1].flow,received:0,wash:0,washed:rows[1].scrubA}
  ]);
  const html=panel(rows,15724);
  assert.match(html,/0.105 energy/);
  assert.match(html,/sent 0.194 energy, was washed by #15649/);
  assert.match(html,/washed #15257/);
  assert.match(html,/gn-wash">Wash 0.0003/);
  assert.match(html,/gn-wash gn-in">Wash 0.0070/);
  assert.equal(panel([...rows].reverse(),15724),html);
});

test('gross directions are retained across multiple grips and changing initiators',()=>{
  const same=[row(0,17,.1),row(17,0,-.05),row(17,0,.15,.01,.01)];
  assert.equal(sendsToSeveral(same,0),false);
  assert.equal(panel(same),'');
  const rows=[...same,row(42,0,-.0002),row(177,42,.99)];
  assert.equal(sendsToSeveral(rows,0),true);
  assert.deepEqual(neighborRoutes(rows,0)[0],{other:17,grips:3,sent:.1+.05,received:.15,wash:.01,washed:.01});
  const html=panel(rows,0,17);
  assert.match(html,/data-grip-peer="17" data-owner="0" aria-current="true"/);
  assert.match(html,/sent 0.150 energy, received 0.150 energy, washed #17 \(0.01 load removed from #17\), was washed by #17/);
  assert.match(html,/&lt;0.001 energy/);
  assert.doesNotMatch(html,/#177/);
});

test('the two directions at 23,705 convey the different amounts of material cleared',()=>{
  const html=panel([row(47819,45207,-.2657,.0004006066312156641,1.1447100419214172e-7),
    row(45207,47618,1.284)],45207);
  assert.match(html,/title="0.0004006066312156641 load removed from #47819" class="gn-wire gn-wash">Wash 0.0004/);
  assert.match(html,/title="1.1447100419214172e-7 load removed from #45207" class="gn-wire gn-wash gn-trace gn-in">Trace wash/);
  const combined=panel([row(0,1,0,0,.00004),row(1,0,0,.00006),row(0,2,0)]);
  assert.match(combined,/Wash 0.0001/);
  assert.doesNotMatch(combined,/Trace wash/);
});

test('an attached but inactive link never inherits an earlier transfer or wash',()=>{
  const old={...row(0,1,0),cleanA:1,cleanB:2,forward:20,backward:50};
  assert.equal(panel([]),'');
  assert.equal(panel([old]),'');
  assert.equal(sendsToSeveral(undefined,1),false);
  const rows=[old,row(2,1,-.1)];
  assert.equal(sendsToSeveral(rows,1),false);
  const html=panel(rows,1,0);
  assert.match(html,/data-grip-peer="0" data-owner="1" aria-current="true"/);
  assert.match(html,/gn-idle">Attached/);
  assert.doesNotMatch(html,/gn-wash|grip-received/);
});

test('the finder distinguishes sending to several partners from sending and receiving on separate routes',()=>{
  const world={rules:155,clasps:[row(0,1,.4),row(1,0,.2),row(2,0,0)]};
  const match=key=>claspMatch(world,{id:0},key,claspIndex(world));
  assert.ok(!match('claspDifferent') && !match('claspSeveral'));
  world.clasps[2].flow=.2;
  assert.ok(match('claspDifferent') && !match('claspSeveral'));
  world.clasps[2].flow=-.2;
  world.clasps.reverse();
  assert.ok(match('claspDifferent') && match('claspSeveral'));
  world.clasps[1].flow=0;
  assert.ok(!match('claspDifferent') && match('claspSeveral'));
  world.rules=154;
  assert.ok(!match('claspSeveral'));
});
