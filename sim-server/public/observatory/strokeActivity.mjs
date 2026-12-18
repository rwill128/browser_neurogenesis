import { strokeAddress } from '../full-sim/js/engine/strokeField.mjs';

// Read only the outer material address, never the embedded supports. The
// lookup stays empty for bodies that grew nothing or lost all their buds.
export function strokeActivity(body) {
  const uses = body.growthProgramState?.siteUses;
  if (!uses?.size || !(body.growthNodesAdded > 0)) return 0;
  let seen;
  for (const point of body.massPoints) {
    const origin = point.policyOrigin;
    if (point.detached || !origin?.startsWith('dev/')) continue;
    const m = /^dev\/(site-\d+-\d+)\/(\d+)\/(\d+)\/([01])\/(?:tip|brace)\//.exec(origin);
    if (!m || !(+m[2] < uses.get(m[1]))) continue;
    const address = strokeAddress(+m[3]);
    if (!address) continue;
    const event = m[1] + '/' + m[2];
    const copy = address.sector * 2 + Number(m[4]);
    seen ??= new Map();
    if (seen.has(event) && seen.get(event) !== copy) return 2;
    seen.set(event, copy);
  }
  return seen ? 1 : 0;
}
