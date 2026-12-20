// A shared time interval for the two copies. A contact, including an
// unpaid one, can occur in either world. The contact tick itself is kept
// separate because decisions precede integration and the feeding pass.
export function approachWindow(r) {
  if (r.mode!=='receipt' || r.arms?.length!==2 || !r.arms.every(a=>a.pursuit?.target)) return;
  const frames=r.arms[0].frames;
  let boundary=null, event=null, ticks=Math.min(...r.arms.map(a=>a.pursuit.end))-r.start;
  for (const {pursuit:p} of r.arms) {
    const reason=p.contact!=null ? 'touch' : p.reason;
    if (!['touch','taken','death','gone'].includes(reason)) continue;
    const at=(p.contact??p.end)-r.start;
    if (boundary===null || at<boundary || (at===boundary && reason==='touch')) {
      boundary=at;
      event=reason;
    }
  }
  if (boundary!=null) ticks=Math.min(ticks,boundary-1);
  let first=null, peak=null, large=0;
  for (let i=1; i<=ticks; i++) {
    const shift=frames[i].stroke?.shift??0;
    if (shift>=.05) {
      first??=i;
      large++;
    }
    if (shift>0 && (peak==null || shift>frames[peak].stroke.shift)) peak=i;
  }
  return {ticks,first,peak,large,boundary,event};
}
