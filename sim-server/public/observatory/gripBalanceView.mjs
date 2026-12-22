import { GRIP_FLOOR, gripBalance } from '../full-sim/js/engine/gripBalance.mjs';
import { pointColor, tissueName } from './tissues.mjs';

const pct=n=>(n*100).toFixed(1)+'%';
const cost=n=>n<.001?n.toPrecision(2):n.toFixed(3);

// The cell doing the work can be on either end, independent of which
// animal gripped the other. Never join two different links by ID alone.
export function workingPartner(rows,id,sending){
  let best,largest=0;
  for(const r of rows??[]){
    if(r.a!==id&&r.b!==id)continue;
    const first=id===r.a;
    if(!(first?r.scrubB:r.scrubA))continue;
    const amount=(first===sending?1:-1)*r.flow;
    const other=first?r.b:r.a;
    if(amount>largest || amount>0&&amount===largest&&other<best){
      best=other;
      largest=amount;
    }
  }
  return best;
}

function endpoint(world,id,i,fraction,paid){
  const cell=world.living.get(id)?.massPoints?.[i];
  if(!cell)return '';
  const name=tissueName(cell)??'Cell';
  return '<div class="gb-end" style="--cell:'+pointColor(cell)+'">'+
    '<b>#'+id+'</b><span>'+name+' '+(i+1)+'</span>'+
    '<i style="--fill:'+Math.min(100,100*fraction)+'%"><b>'+pct(fraction)+'</b></i>'+
    (paid?'<span class="gb-bill">Wash −'+cost(paid)+'</span>':'')+'</div>';
}

export function balanceCard(world,row,id){
  const s=world.gripBalances?.get(row)??gripBalance(row,world.tick);
  if(!s||s.tick!==world.tick)return '';
  const a=row.a===id;
  const left=endpoint(world,id,a?row.i:row.j,a?s.a:s.b,a?s.paidA:s.paidB);
  const right=endpoint(world,a?row.b:row.a,a?row.j:row.i,a?s.b:s.a,a?s.paidB:s.paidA);
  if(!left||!right)return '';
  const f=a?row.flow:-row.flow;
  const description=f?'Energy '+(f>0?'sent':'received'):'No flow';
  const summary=f?'<span aria-hidden="true">'+(f>0?'→':'←')+'</span>'+cost(Math.abs(f)):'No flow';
  const owner=' #'+row.a;
  const strength=s.strength.toFixed(4);
  const hint=s.strength<GRIP_FLOOR+.01?' class="gb-low"':'';
  const gate=s.restriction===null?'No open path':s.restriction?pct(s.restriction)+' reduction':'No reduction';
  return '<div class="gb"><div class="gb-top">Cell reserves before transfer</div>'+
    '<div class="gb-cells">'+left+'<div class="gb-move" aria-label="'+description+
    '"><small>Energy</small>'+summary+'</div>'+right+'</div>'+
    '<div class="gb-status"><span>Pore limits</span><b>'+gate+'</b></div>'+
    '<div class="gb-status"><span>Grip by'+owner+'</span><b'+hint+'>'+
    (strength===GRIP_FLOOR.toFixed(4)?'&gt;'+strength:strength)+'</b></div></div>';
}
