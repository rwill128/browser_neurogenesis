import { bestBiteCommands } from './biteCommands.mjs';
import { bearingDial } from './foodView.mjs';
import { touchPose } from './touchPose.mjs';

function percent(n) {
  const p = 100*n;
  return p === 0 ? '0%' : p < .01 ? '&lt;0.01%' : p.toFixed(2)+'%';
}

export function biteCommandView(flow, rules, tick, id, reading, energy) {
  const match = bestBiteCommands(flow,rules,tick).get(id);
  if (!match) return '';
  const {row:{a,b},test:t} = match;
  const question = t.intake ? `What if fang ${t.source} received the same food but sent no intake signal?` :
    `What if cell ${t.source} felt the same pressure but lost its direction?`;
  const delta = Math.abs(Math.atan2(Math.sin(t.angle-t.mutedAngle),Math.cos(t.angle-t.mutedAngle)))*180/Math.PI;
  const turn = !t.actual && !t.muted ? 'Both idle' : !t.actual || !t.muted ? 'One idle' :
    delta === 0 ? 'Same direction' : (delta < .005 ? '&lt;0.01' : delta.toFixed(2))+'° apart';
  const impulse = Math.hypot(t.x,t.y);
  return `<div class="shell-contact" id="biteCommand">
    <div class="sectionhead"><h3>After the bite · #${id}</h3><small>Tick ${(t.tick+1).toLocaleString()}</small></div>
    ${reading('#'+a+' bit #'+b+' · t'+t.tick.toLocaleString(),t.paid ? energy(t.paid)+' taken' : 'Blocked')}
    ${touchPose(t,t.toward)}
    <p>${question} Both commands use the same memory, reward and random draw. Only the left one ran.</p>
    <div class="bearing-pair">
      ${bearingDial('Actual command',t.actual,t.angle,t.toward ?? undefined,'#78ebd1')}
      ${bearingDial('Signal muted',t.muted,t.mutedAngle,undefined,'#c7b3ff')}
    </div>
    ${reading((t.jet?'Jet ':'Swimmer ')+t.cell,turn)}
    ${reading('Command difference',percent(t.shift)+' of full thrust')}
    ${reading('Actual impulse',Number(impulse.toPrecision(4))+' mass·units/s')}
    ${reading('Later bites by #'+a+' on #'+b,t.later ? t.later+' · '+energy(t.gain)+' taken' : 'None yet')}
    <small>Largest difference for this animal across new motor commands one tick after a bite in this window.
      Dials show requested push. ${t.intake ? 'Gold marks the feeding cell.' : 'Gold points toward the pressure.'}
      A cell can sense several contacts at once. Impulse and later bites come from the actual run.</small>
  </div>`;
}
