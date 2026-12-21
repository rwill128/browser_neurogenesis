// The same two cells can exchange energy in opposite directions by
// different routes. Use exact solver receipts, never the HUD's rounding.
import assert from 'node:assert/strict';

export function gripFilmData(clip,trial) {
  const {measure,results:[pair]}=trial;
  const a=pair.a.id,b=pair.b.id;
  assert.equal(clip.gripControl??'normal',trial.mode);
  assert.ok(['normal','closed','unclean','grip-only','apart'].includes(trial.mode) && !trial.control);
  assert.equal(clip.rules,trial.rules);
  assert.ok(Array.isArray(measure.strikes),'Run grip-controls again with strike observations enabled');
  assert.deepEqual([clip.seed,clip.scale,clip.originTick,clip.follow,clip.partner,clip.ticksPerFrame],
    [trial.seed,trial.scale,trial.from,a,b,1]);
  assert.ok(clip.samples.length===clip.frames && clip.frames>1 && measure.frames.length>=clip.frames-1);
  const rows=new Map(),blows=new Map();
  for(const [list,store] of [[measure.links,rows],[measure.strikes,blows]])for(const item of list){
    if(!store.has(item.tick))store.set(item.tick,[]);
    store.get(item.tick).push(item);
  }
  const values=()=>({fromGrip:0,toGrip:0,cleaning:0,fromFang:0,bitten:0,thorn:0});
  const sum=[values(),values()],events=[],frames=[];
  let last=0,clean=false,firstBite=false,firstThorn=false,firstReturn=false;
  const mark=(name,frame)=>events.push({name,frame});
  for(const [frame,sample] of clip.samples.entries()){
    const {tick,exchange}=sample;
    const links=rows.get(tick)??[],hits=blows.get(tick)??[];
    assert.equal(tick,trial.from+frame);
    if(frame)assert.equal(measure.frames[frame-1].tick,tick);
    assert.deepEqual([exchange.a,exchange.b],[a,b]);
    assert.deepEqual(exchange.links,links.map(l=>l.row));
    if(frame)for(const {row} of links){
      assert.notEqual(trial.mode,'apart');
      if(trial.mode==='closed'||trial.mode==='grip-only')assert.equal(row.flow,0);
      if(trial.mode==='unclean'||trial.mode==='grip-only')assert.equal(row.scrubA+row.scrubB,0);
    }
    assert.deepEqual(exchange.strikes,hits.map(({attached,...r})=>r));
    if(links.length && !last && !events.some(e=>e.name==='Attach'))mark('Attach',frame);
    const delta=[values(),values()];
    // Strike settlement precedes this step's grip pass, even on release.
    for(const hit of hits){
      const i=hit.attacker===a?0:1;
      assert.deepEqual([hit.attacker,hit.target],i?[b,a]:[a,b]);
      if(hit.thorn){
        if(!firstThorn)mark('Thorn',frame);
        firstThorn=true;delta[1-i].thorn+=hit.removed;
      } else {
        if(!firstBite)mark('First bite',frame);
        firstBite=true;delta[1-i].bitten+=hit.removed;delta[i].fromFang+=hit.credited;
      }
    }
    for(const {row,i,j,radiusP,radiusQ} of links){
      const side=row.a===a?0:1;
      const p=measure.sites[i],q=measure.sites[j];
      assert.deepEqual([p.body,q.body],[row.a,row.b]);
      assert.ok(radiusP>0 && radiusQ>0);
      delta[side].cleaning+=2*row.scrubB*radiusQ**2;
      delta[1-side].cleaning+=2*row.scrubA*radiusP**2;
      const payer=row.flow>0?side:1-side;
      delta[payer].toGrip+=Math.abs(row.flow);
      delta[1-payer].fromGrip+=Math.abs(row.flow);
    }
    if(!clean && delta.some(x=>x.cleaning>0)){mark('First clean',frame);clean=true}
    if(!firstReturn && delta[0].cleaning && delta[0].fromGrip){mark('Clean + receive',frame);firstReturn=true}
    if(last && !links.length && !events.some(e=>e.name==='Release'))mark('Release',frame);
    last=links.length;
    for(const i of [0,1])for(const key of Object.keys(sum[i]))sum[i][key]+=delta[i][key];
    assert.equal(sum[0].toGrip,exchange.sent);
    assert.equal(sum[0].fromGrip,exchange.received);
    frames.push({tick,grips:last,delta,total:sum.map(x=>({...x}))});
  }
  return {a,b,fps:clip.fps,seed:clip.seed,scale:clip.scale,rules:clip.rules,mode:trial.mode,events,frames};
}
