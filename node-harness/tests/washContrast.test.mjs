import test from 'node:test';
import assert from 'node:assert/strict';
import pairs from '../../sim-server/public/observatory/washContrastData.mjs';
import {comparison,washContrastScene} from '../../sim-server/public/observatory/washContrastScene.mjs';

test('paired recordings contain two animals and the same sample times in all four arms',()=>{
  assert.deepEqual(pairs.map(p=>[p.seed,p.from,p.elapsed.at(-1)]),[[1339,21354,246],[1340,12365,235]]);
  for(const {elapsed,runs} of pairs){
    assert.equal(elapsed[0],0);
    assert.ok(elapsed.slice(1).every((t,i)=>t>elapsed[i]));
    for(const [mode,pays] of Object.entries({neither:[false,false],onlyA:[true,false],onlyB:[false,true],natural:[true,true]})){
      const run=runs[mode];
      assert.equal(run.length,2);
      run.forEach((r,i)=>{
        assert.equal(r.energy.length,elapsed.length);
        assert.equal(r.energy[0],0);
        assert.ok(r.energy.every(Number.isFinite));
        assert.equal(r.payments>0,pays[i]);
        assert.equal(r.cost>0,pays[i]);
        if(mode==='neither')assert.ok(r.energy.every(n=>n===0));
      });
    }
  }
});

test('1339 displays outgoing costs, both kinds of light and independently measured final energy',()=>{
  const {plot,result,note}=comparison(0,true,true);
  assert.match(result,/Extra gross light<\/th><td>\+0.514<\/td><td>\+0.082/);
  assert.match(result,/Extra usable light<\/th><td>\+0.514<\/td><td>\+0.134/);
  assert.match(result,/Spent washing<\/th><td>−0.068<\/td><td>−0.430/);
  assert.match(result,/Final vs no washing<\/th><td>\+0.446<\/td><td>−0.290/);
  assert.match(note,/#6184 sent 0.006 less energy/);
  assert.match(plot,/#5118 fell to −0.002, then \+0.446 after 246 ticks/);
  assert.equal(plot.match(/<circle /g).length,18);
  assert.match(comparison(0,true,false).result,/−0.063<\/td><td>\+0.074/);
  const b=comparison(0,false,true);
  assert.match(b.result,/Extra gross light<\/th><td>\+0.509<\/td><td>0/);
  assert.match(b.result,/Extra usable light<\/th><td>\+0.509<\/td><td>\+0.053/);
  assert.match(b.result,/\+0.509<\/td><td>−0.365/);
});

test('1340 separates the first 30 ticks of the plot from the full 235-tick result',()=>{
  for(const [a,b] of [[false,false],[false,true],[true,false],[true,true]]){
    const {plot,result,note}=comparison(1,a,b);
    assert.match(plot,/First 30 ticks/);
    assert.equal(plot.match(/<circle /g).length,10);
    assert.match(result,/After 235 ticks/);
    assert.match(result,/Final vs no washing<\/th><td>0<\/td><td>0/);
    assert.match(note,/#4522’s thorn struck its offspring #7005 on a jet at tick 12,485/);
    assert.match(note,/lost 94.6 energy/);
  }
  assert.match(comparison(1,true,true).result,/Extra gross light<\/th><td>\+0.912<\/td><td>\+0.547/);
  assert.match(comparison(1,true,false).result,/Extra usable light<\/th><td>\+0.086<\/td><td>−0.0004/);
  assert.match(comparison(1,false,true).result,/Washes given<\/th><td>0<\/td><td>21/);
});

test('switches select actual replays and reopen at the first original encounter',()=>{
  const buttons=()=>[0,1].map(()=>({setAttribute(k,v){this[k]=v}}));
  const pairs=buttons(),cleaners=buttons(),els={};
  const reset=washContrastScene({
    querySelectorAll:s=>s.includes('pair')?pairs:cleaners,
    querySelector:s=>els[s]??={},
  });
  reset();
  assert.equal(cleaners[0]['aria-label'],'Allow #5118 to wash #6184');
  cleaners[0].onclick();
  assert.equal(els['.wc-result'].innerHTML,comparison(0,false,true).result);
  assert.equal(els['#washThorn'].hidden,true);
  pairs[1].onclick();
  assert.equal(els['#washThorn'].hidden,false);
  assert.equal(cleaners[1]['aria-label'],'Allow #7005 to wash #4522');
  assert.equal(els['.wc-result'].innerHTML,comparison(1,false,true).result);
  cleaners[1].onclick();
  assert.equal(els['.wc-result'].innerHTML,comparison(1,false,false).result);
  reset();
  assert.equal(els['.wc-result'].innerHTML,comparison(0,true,true).result);
});
